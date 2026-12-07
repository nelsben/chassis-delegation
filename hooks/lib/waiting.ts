// MOD-556 (#825): the waiting list: the passed cards that have no closing record, whichever session ran them. Pure: no `$`, no module state.

import { checkOf, passedUnclosed, type PassedTask } from './landsweep'
import { agoText } from './work'
import { firstWord } from './statusmap'
import { shellQuote } from './identity'
import type { LedgerRow } from './storeloss'

/** How a task's work was closed: landed (a merged row), accepted (any other accept row), set aside (its last accept row says so), or still waiting (passed, no closing row). */
export type Closing = 'landed' | 'accepted' | 'set aside' | 'waiting'

/** `landed` when the task has a merged row or an accept row whose `how` is `merged`; else, with any other accept row, the last one in ledger order decides: `set aside` for `how: set-aside`, else `accepted`; else `waiting` when it passed and nothing closes it; else undefined. Replay rows are skipped. */
export function closingOf(rows: readonly LedgerRow[], task: string): Closing | undefined {
  let merged = false
  let accepted: Closing | undefined
  for (const row of rows) {
    if (row.task !== task || row.replay) continue
    if (row.kind === 'merged' || (row.kind === 'accept' && row.how === 'merged')) merged = true
    else if (row.kind === 'accept') accepted = row.how === 'set-aside' ? 'set aside' : 'accepted'
  }
  if (merged) return 'landed'
  if (accepted) return accepted
  return passedUnclosed(rows).some(p => p.task === task) ? 'waiting' : undefined
}

/** MOD-101: a token shaped like an existing task id (PREFIX-N, with an optional /subtask). */
export const ACCEPT_ID = /^[A-Z][A-Z0-9]*-\d+[a-z]?(\/[A-Za-z0-9_-]+)?$/

/** MOD-557 (#826): the words of `/delegation setaside`: the leading id-shaped words are the ids, the rest (joined by one space) is the reason; no ids when the first word is not id-shaped. */
export function splitIdsReason(rest: string): { ids: string[]; reason: string } {
  const words = rest.split(/\s+/).filter(Boolean)
  let n = 0
  while (n < words.length && ACCEPT_ID.test(words[n] as string)) n++
  return { ids: words.slice(0, n), reason: words.slice(n).join(' ') }
}

/** MOD-557 (#826): what `accept` and `setaside` do for a task with no attempt record in the store, from the ledger: the record to write (`rec`, from the task's passed verdict row) when it is waiting; its closed state when a row closes it; nothing for an unknown task. */
export function closeFromLedger(rows: readonly LedgerRow[], task: string): { rec: { task: string; subtask: string; attempt: number; sha?: string } } | { state: 'landed' | 'accepted' | 'set aside' } | undefined {
  const state = closingOf(rows, task)
  if (state === undefined) return undefined
  if (state !== 'waiting') return { state }
  const p = passedUnclosed(rows).find(x => x.task === task)
  if (!p) return undefined
  const c = checkOf(p.row)
  return { rec: { task: c.task, subtask: c.subtask, attempt: c.attempt, ...(c.sha ? { sha: c.sha } : {}) } }
}

/** The tasks the landing sweep's second part looks at: the passed ones with no closing record, without the tasks `owed` holds (the session's own owed rows), in the same order. */
export const waitingSet = (rows: readonly LedgerRow[], owed: ReadonlySet<string>): PassedTask[] => passedUnclosed(rows).filter(p => !owed.has(p.task))

export type WaitingRow = { task: string; subtask: string; at?: number; root?: string; sha?: string }

/** One row per task of the set, oldest first by the verdict's time (else the row's time); a row with no time first; ties keep the set's order. */
export function waitingList(set: readonly PassedTask[]): WaitingRow[] {
  const rows = set.map(p => {
    const c = checkOf(p.row)
    const at = c.verdictAt ?? c.at
    return { task: c.task, subtask: c.subtask, ...(at !== undefined ? { at } : {}), ...(c.root ? { root: c.root } : {}), ...(c.sha ? { sha: c.sha } : {}) }
  })
  return rows.map((r, i) => ({ r, i })).sort((a, b) => (a.r.at ?? -Infinity) - (b.r.at ?? -Infinity) || a.i - b.i).map(x => x.r)
}

/** `<n> min` under an hour, `<n> h` under a day, else `<n> d`; whole numbers rounded down; a negative value reads `0 min`. */
export function ageText(ms: number): string {
  const age = Math.max(0, ms)
  if (age < 3_600_000) return `${Math.floor(age / 60_000)} min`
  if (age < 86_400_000) return `${Math.floor(age / 3_600_000)} h`
  return `${Math.floor(age / 86_400_000)} d`
}

/** The state section's line: undefined for an empty list, else the count and the age of the oldest row that has a time (`?` when none has). */
export function waitingLine(list: readonly WaitingRow[], now: number): string | undefined {
  if (list.length === 0) return undefined
  const oldest = list.find(r => r.at !== undefined)
  return `waiting: ${list.length} passed with no closing record, oldest ${oldest?.at !== undefined ? ageText(now - oldest.at) : '?'}`
}

const LIST_CAP = 50
const trimSlash = (p: string): string => p.replace(/\/+$/, '')

/** The answer of `/delegation waiting`: a header, one line per row (at most 50), and `… <n> more` when rows were left out. */
export function waitingText(list: readonly WaitingRow[], o: { now: number; here: string; looked: Readonly<Record<string, number>>; owed: ReadonlySet<string> }): string {
  if (list.length === 0) return 'waiting: none'
  const here = trimSlash(o.here)
  const line = (r: WaitingRow): string => {
    const id = r.subtask === 'main' ? r.task : `${r.task}/${r.subtask}`
    const root = r.root === undefined ? undefined : trimSlash(r.root)
    const repo = root === undefined || root === here ? 'here' : (root.split('/').filter(Boolean).at(-1) ?? 'here')
    const looked = o.owed.has(r.task) ? 'owed here' : o.looked[r.task] !== undefined ? `looked ${agoText(o.looked[r.task] as number, o.now)}` : 'not this session'
    return [id, r.at !== undefined ? ageText(o.now - r.at) : '?', repo, r.sha ? r.sha.slice(0, 7) : 'no sha', looked].join(' · ')
  }
  const more = list.length - LIST_CAP
  return [`waiting: ${list.length} passed with no closing record`, ...list.slice(0, LIST_CAP).map(line), ...(more > 0 ? [`… ${more} more`] : [])].join('\n')
}

/** MOD-558 (#829): a card's text with its front matter `status:` line set to `word`, or undefined when the card is left alone (no front matter, no `status:` line there, or a status that does not read queued, claimed or blocked). Only that line changes. */
export function cardEnded(text: string, word: 'accepted' | 'set-aside'): string | undefined {
  const lines = text.split(/(?<=\n)/)
  const bare = (l: string): string => l.replace(/\r?\n$/, '')
  if (bare(lines[0] ?? '') !== '---') return undefined
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i] as string
    if (bare(l) === '---') return undefined
    const m = /^status:(.*?)(\r?\n)?$/.exec(l)
    if (!m) continue
    if (!['queued', 'claimed', 'blocked'].includes(firstWord(m[1] as string) ?? '')) return undefined
    if (!lines.slice(i + 1).some(x => bare(x) === '---')) return undefined
    return [...lines.slice(0, i), `status: ${word}${m[2] ?? ''}`, ...lines.slice(i + 1)].join('')
  }
  return undefined
}

/** MOD-558 (#829): the one line that commits the card files `accept` or `setaside` wrote (the mod runs no git itself). MOD-584 (#881): the root and each card path are quoted where they need it. */
export const commitLine = (root: string, cards: readonly { id: string; rel: string }[], word: 'accepted' | 'set-aside'): string => {
  const rels = cards.map(c => shellQuote(c.rel)).join(' ')
  const repo = shellQuote(root)
  return `commit: git -C ${repo} add -- ${rels} && git -C ${repo} commit -m 'cards: ${cards.map(c => c.id).join(' ')} ${word}' -- ${rels}`
}
