// GH-2 (GH-2): where a worker's hand-back reaches the mod.
//
// A worker that ends its run with SubagentHandback leaves its report in that
// call's `message`, not in its turn's answer. Foreground, the Agent result
// carries it (`handbackReport.text`). Background, `turn.complete` carries the
// answer alone, and a `tool.call` hook for SubagentHandback (a tool the
// engine's tool list does not name) saw nothing in the live runs of GH-2.
// The call sits in the worker's own transcript, which
// `$.session.messages({ agentId })` reads. Pure: the caller reads the
// transcript and hands the rows in.

import { extractReport } from './brief'
import { HOST_STOP } from './identity'
import { detectRateLimit } from './verify'
import { extractPause, saysWaiting } from './waitstate'

export const HANDBACK_TOOL = 'SubagentHandback'

/** One transcript row, as `$.session.messages({ agentId })` gives it: the fields read here. */
export type TranscriptRow = {
  role?: unknown
  text?: unknown
  toolUses?: unknown
  toolResults?: unknown
}

type ToolUse = { tool?: unknown; input?: unknown; isError?: unknown }

const isPrompt = (r: TranscriptRow) => r.role === 'user' && !(Array.isArray(r.toolResults) && r.toolResults.length > 0)

/** The rows of the run the transcript ends on: after the last prompt row. */
const runRows = (rows: readonly TranscriptRow[]): readonly TranscriptRow[] => rows.slice(rows.reduce((at, r, i) => (isPrompt(r) ? i + 1 : at), 0))

/**
 * The hand-back messages of the run the transcript ends on, in order: each
 * SubagentHandback call's `message` after the run's prompt (the last user row
 * that carries no tool results: the brief, or a resume). An earlier run's
 * hand-back is never read again, and a call that errored (refused, withheld)
 * delivered nothing, so it is left out.
 */
export function handbackMessages(rows: readonly TranscriptRow[]): string[] {
  const out: string[] = []
  for (const r of runRows(rows)) {
    if (r.role !== 'assistant' || !Array.isArray(r.toolUses)) continue
    for (const use of r.toolUses as ToolUse[]) {
      if (use?.tool !== HANDBACK_TOOL || use.isError === true) continue
      const message = (use.input as { message?: unknown } | undefined)?.message
      if (typeof message === 'string' && message.trim() !== '') out.push(message)
    }
  }
  return out
}

/**
 * Everything a worker said at the end of its run, in the order it said it:
 * the turn's answer, then each hand-back (the SubagentHandback call ends the
 * run, so a delivered one is its last word). `extractReport` takes the last
 * `[[report]]` of it, so the last report wins across answer and hand-back. A
 * text met twice (one hand-back seen by two routes) is kept once.
 */
export function workerSaid(answer: string, handbacks: readonly string[]): string {
  const seen = new Set<string>()
  const parts: string[] = []
  for (const p of [answer, ...handbacks]) {
    if (!p || seen.has(p)) continue
    seen.add(p)
    parts.push(p)
  }
  return parts.join('\n')
}

/** MOD-338: the choices a worker listed in its hand-back. */
export type HandbackChoices = { stated: boolean; count: number; lines: string[] }

const CHOICE_LINE = /^ *(?:[-*] +)?`?choice:(.*)$/i

/**
 * MOD-338: the decisions a worker says the card left open, one `choice: <open> -> <picked>` line each,
 * read from the text above the last `[[report`. `choice: none` states there were none. Counted, never judged.
 */
export function handbackChoices(text: string): HandbackChoices {
  const at = text.lastIndexOf('[[report')
  const head = at === -1 ? text : text.slice(0, at)
  const seen = new Set<string>()
  const found: string[] = []
  let none = false
  for (const raw of head.split('\n')) {
    const m = CHOICE_LINE.exec(raw)
    if (!m) continue
    const body = m[1]!.trim().replace(/`$/, '').trim()
    if (body === '') continue
    if (/^none\.?$/i.test(body)) {
      none = true
      continue
    }
    if (seen.has(body)) continue
    seen.add(body)
    found.push(body)
  }
  return { stated: none || found.length > 0, count: found.length, lines: found.slice(0, 12).map(l => l.slice(0, 160)) }
}

/** MOD-366: what the worker said its advisor call changed. */
export type HandbackAdvisor = { said: 'changed' | 'no-change' | 'other'; what?: string }

const ADVISOR_LINE = /^ *(?:[-*] +)?`?advisor:(.*)$/i

/** MOD-366: the last `advisor:` line above the last `[[report`; undefined when there is none. Self-report: counted, never judged. */
export function handbackAdvisor(text: string): HandbackAdvisor | undefined {
  const at = text.lastIndexOf('[[report')
  const head = at === -1 ? text : text.slice(0, at)
  let body: string | undefined
  for (const raw of head.split('\n')) {
    const m = ADVISOR_LINE.exec(raw)
    if (!m) continue
    const b = m[1]!.trim().replace(/`$/, '').trim()
    if (b !== '') body = b
  }
  if (body === undefined) return undefined
  if (/^no change/i.test(body)) return { said: 'no-change' }
  if (/^changed/i.test(body)) {
    const what = body.slice('changed'.length).trim().slice(0, 160)
    return what === '' ? { said: 'changed' } : { said: 'changed', what }
  }
  return { said: 'other', what: body.slice(0, 160) }
}

/** MOD-499: the lines above the last `[[report` that start with `<word>:` (a bullet or backticks allowed): how many distinct, and the first six, each cut to 160. */
function markedLines(text: string, word: string): { count: number; lines: string[] } {
  const at = text.lastIndexOf('[[report')
  const head = at === -1 ? text : text.slice(0, at)
  const LINE = new RegExp(`^ *(?:[-*] +)?\`?${word}:(.*)$`, 'i')
  const seen = new Set<string>()
  const found: string[] = []
  for (const raw of head.split('\n')) {
    const m = LINE.exec(raw)
    if (!m) continue
    const body = m[1]!.trim().replace(/`$/, '').trim()
    if (body === '' || seen.has(body)) continue
    seen.add(body)
    found.push(body)
  }
  return { count: found.length, lines: found.slice(0, 6).map(l => l.slice(0, 160)) }
}

/** MOD-369: the `tried:` lines a worker lists above the last `[[report`: how many, and the first six, each cut to 160. Counted, never judged. */
export function handbackTried(text: string): { count: number; lines: string[] } {
  return markedLines(text, 'tried')
}

/** MOD-411: the `tested:` lines a worker lists above the last `[[report`: what it ran beyond the gate, or could not run. How many, and the first six, each cut to 160. Recorded, never judged. */
export function handbackTested(text: string): { count: number; lines: string[] } {
  return markedLines(text, 'tested')
}

/**
 * MOD-553: the text of the last tool result of the run the transcript ends on when it is the host's permission-check stop
 * (its text, leading white space dropped, starts HOST_STOP); else nothing. A result is read from both places it sits: a user
 * row's `toolResults` entry and an assistant row's answered `toolUses` entry (one with a text); the last in row order wins.
 */
export function hostStopOf(rows: readonly TranscriptRow[]): string | undefined {
  let last: unknown
  for (const r of runRows(rows)) {
    const list = r.role === 'user' ? r.toolResults : r.role === 'assistant' ? r.toolUses : undefined
    if (!Array.isArray(list)) continue
    for (const x of list as { text?: unknown }[]) if (r.role === 'user' ? x !== null && typeof x === 'object' : typeof x?.text === 'string') last = x.text
  }
  return typeof last === 'string' && last.trimStart().startsWith(HOST_STOP) ? last : undefined
}

/** MOD-553: a turn's text with no report line, no pause line, no waiting words and no usage-limit words (empty text counts). */
export const silentEnd = (text: string, task: string): boolean => extractReport(text) === undefined && extractPause(text, task) === undefined && !saysWaiting(text) && detectRateLimit(text) === undefined
