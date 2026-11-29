// MOD-431: the reviewSpawn option. `mod` lets the mod start the reviewer itself (the verdict tool starts it through $.agent.spawn)
// on Claude Code 2.1.332 or later; the verdict row then carries one stand-in line in place of the reviewer's spawn block.
// Pure: no `$` here. Every call to the engine is in hooks/register.ts.
import type { SpawnCall } from './dispatch'

/** The first Claude Code release from which the mod's own hooks hear and see an agent the mod starts. */
export const REVIEW_SPAWN_MIN = '2.1.332'

/** True when the leading major.minor.patch of `version` is at or above `min`'s. A missing or unparseable version is never at or above. */
export function engineAtLeast(version: string | undefined, min: string): boolean {
  const have = typeof version === 'string' ? /^(\d+)\.(\d+)\.(\d+)/.exec(version) : null
  const want = /^(\d+)\.(\d+)\.(\d+)/.exec(min)
  if (!have || !want) return false
  for (let i = 1; i <= 3; i++) {
    const a = Number(have[i])
    const b = Number(want[i])
    if (a !== b) return a > b
  }
  return true
}

/** The mod starts the reviewer: the option is `mod` and the engine is at or above the floor. */
export const reviewByModOn = (mode: string | undefined, version: string | undefined): boolean => mode === 'mod' && engineAtLeast(version, REVIEW_SPAWN_MIN)

/** MOD-439: the mod starts a dispatched worker: workerSpawn is `mod` and the engine is at or above the same floor as the reviewer's. */
export const workerByModOn = (mode: string | undefined, version: string | undefined): boolean => mode === 'mod' && engineAtLeast(version, REVIEW_SPAWN_MIN)

/** The note said once per load when the option is `mod` on an engine below the floor (or one whose version cannot be read). */
export const olderEngineNote = (version: string | undefined): string =>
  `note: reviewSpawn=mod needs Claude Code ${REVIEW_SPAWN_MIN} or later (this is ${version ? version : 'unknown'}); the brain makes the reviewer's call`

/** The stand-in line the verdict row carries in place of the reviewer's spawn block. */
export const reviewByModLine = (task: string, subtask?: string): string => `review: call the verdict tool with task=${task}${subtask === undefined || subtask === '' || subtask === 'main' ? '' : ` subtask=${subtask}`}: the mod starts the reviewer and returns its row (reviewSpawn=mod)`

/** The SpawnCall inside a spawn block (the JSON between its json fence lines), or undefined when there is no fence, the JSON does not parse, or a field is not a non-empty string. */
export function callOfBlock(block: string): SpawnCall | undefined {
  const m = /```json\n([\s\S]*?)\n```/.exec(block)
  if (!m) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(m[1] as string)
  } catch {
    return undefined
  }
  if (parsed === null || typeof parsed !== 'object') return undefined
  const o = parsed as Record<string, unknown>
  const ok = (v: unknown): v is string => typeof v === 'string' && v !== ''
  if (!ok(o.prompt) || !ok(o.model) || !ok(o.description) || !ok(o.subagent_type)) return undefined
  return { subagent_type: o.subagent_type, model: o.model, description: o.description, prompt: o.prompt }
}

/** `text` with the stand-in line for `task` removed, with the line break before it. Unchanged when the line is absent. */
export function withoutStandIn(text: string, task: string, subtask?: string): string {
  const line = reviewByModLine(task, subtask)
  if (text === line) return ''
  return text.includes(`\n${line}`) ? text.replace(`\n${line}`, '') : text.replace(line, '')
}

/** `text` with the first copy of `block` removed, with the line break before it. Unchanged when the block is absent or undefined. */
export function withoutBlock(text: string, block: string | undefined): string {
  if (block === undefined || block === '') return text
  const at = text.indexOf(block)
  if (at < 0) return text
  if (at > 0 && text[at - 1] === '\n') return text.slice(0, at - 1) + text.slice(at + block.length)
  const after = text.slice(at + block.length)
  return text.slice(0, at) + (after.startsWith('\n') ? after.slice(1) : after)
}

/** The verdict tool's answer once the review is in: the worker's row with neither stand-in nor block, then the review's row. */
export function modReviewAnswer(o: { text: string; task: string; subtask?: string; block?: string; reviewRow: string }): string {
  return `${withoutBlock(withoutStandIn(o.text, o.task, o.subtask), o.block)}\n${o.reviewRow}`
}

/** The verdict tool's answer when the review is not yet in and the wait ran out. */
export const reviewStillRunning = (label: string, seconds: number): string => `${label}: review still running after ${seconds}s; call verdict again`

/** The answer when the reviewer's agent stopped without handing back. */
export const reviewerStopped = (label: string, sha: string): string => `${label}: the reviewer stopped without handing back; dispatch verify=${sha === '' ? 'none' : sha} runs a fresh review`

/** The verdict tool's answer when the mod could not start the reviewer: the block again, so the brain can make the call. */
export function spawnFailedAnswer(o: { text: string; task: string; subtask?: string; block: string; reason: string }): string {
  const base = withoutStandIn(o.text, o.task, o.subtask)
  const withBlock = base.includes(o.block) ? base : `${base}\n${o.block}`
  const first = o.reason.split('\n')[0] ?? ''
  return `${withBlock}\nreview: the mod could not start the reviewer (${first.slice(0, 200)}); make the Agent call above`
}

/**
 * MOD-435: the verdict tool's answer when the verdict row says the mod starts the reviewer and it could neither start one nor find one:
 * the worker's row (the stand-in line removed), the reviewer's spawn block, then the note, so the brain makes the call. Never the stand-in alone.
 */
export function unstartedAnswer(o: { text: string; task: string; subtask?: string; block: string; reason: string }): string {
  const base = withoutStandIn(o.text, o.task, o.subtask)
  const first = (o.reason.split('\n')[0] ?? '').slice(0, 200)
  return `${base.includes(o.block) ? base : `${base}\n${o.block}`}\nnote: the mod could not start the reviewer (${first}); make this Agent call`
}

const withNote = (base: string, note: string): string => (base === '' ? note : `${base}\n${note}`)

/**
 * MOD-456 (#662): the note when the verdict row says the mod starts the reviewer and neither the store nor the ledger holds the attempt:
 * the row (the stand-in line removed) and one line that says how to recover. `dispatch verify=` writes no store record, so it is not the advice.
 */
export function unstartedGoneAnswer(o: { text: string; task: string; subtask?: string }): string {
  return withNote(withoutStandIn(o.text, o.task, o.subtask), `note: the mod could not start the reviewer (its attempt record is gone and the ledger names none); dispatch ${o.task} again to give it a fresh record`)
}

/** MOD-456: the same note when the review block could not be built (`why` is the first line of the reason, cut to 200 characters). */
export function unstartedFailedAnswer(o: { text: string; task: string; subtask?: string; why: string }): string {
  return withNote(withoutStandIn(o.text, o.task, o.subtask), `note: the mod could not start the reviewer (${(o.why.split('\n')[0] ?? '').slice(0, 200)}); dispatch ${o.task} again to give it a fresh record`)
}

/** How many polls in a row the reviewer's agent must be seen not running, with no verdict on its record, before it counts as stopped. */
export const REVIEW_STOPPED_POLLS = 3

/** One step of the verdict tool's wait for a review: its row when it is in, else stopped, timed out, or wait (with the new not-running count). */
export type ReviewWait = { kind: 'row'; text: string } | { kind: 'stopped' } | { kind: 'timeout' } | { kind: 'wait'; stoppedPolls: number }
export function reviewWaitStep(o: { reviewRow?: string; known: boolean; running: boolean; stoppedPolls: number; waitedMs: number; leftMs: number }): ReviewWait {
  if (o.reviewRow !== undefined && o.reviewRow !== '') return { kind: 'row', text: o.reviewRow }
  const stoppedPolls = o.known && !o.running ? o.stoppedPolls + 1 : 0
  if (stoppedPolls >= REVIEW_STOPPED_POLLS) return { kind: 'stopped' }
  if (o.waitedMs >= o.leftMs) return { kind: 'timeout' }
  return { kind: 'wait', stoppedPolls }
}
