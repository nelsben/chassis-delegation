// MOD-535 (#766): the landing check of every passed card that has no closing record. Pure: the set of such tasks from the ledger's rows,
// the batch of them a sweep looks at (from a cursor the caller holds in memory), and what a task's last judged row gives the probe. No `$`.

import type { LedgerRow } from './storeloss'

/** How many tasks of the set the second part of a sweep looks at. */
export const SWEEP_BATCH = 20
/** Once the cursor has gone round the set with no landing found, the second part runs this often. */
export const QUIET_MS = 60 * 60_000

/** A task of the set and its last judged ledger row. */
export type PassedTask = { task: string; row: LedgerRow }

const subOf = (row: LedgerRow): string => (typeof row.subtask === 'string' ? row.subtask : 'main')

/**
 * Every task (a task and its subtask are one entry) whose last judged row is `consistent` and that has no closing record (an `accept` or a `merged` row).
 * A judged row carries `verdict` and is neither a spawn row nor a `review` row. Out of the set: a task whose later review row for that attempt has a `next`
 * other than `accept`, a task with a spawn row newer than its last judged row (it runs again), and every row of a replay. In order of first judged row.
 */
export function passedUnclosed(rows: readonly LedgerRow[]): PassedTask[] {
  const closed = new Set<string>()
  const last = new Map<string, { row: LedgerRow; at: number }>()
  const spawned = new Map<string, number>()
  const reviews: { task: string; sub: string; attempt: unknown; next: unknown; at: number }[] = []
  rows.forEach((row, at) => {
    const task = row.task
    if (typeof task !== 'string' || task === '' || row.replay) return
    if (row.kind === 'accept' || row.kind === 'merged') closed.add(task)
    else if (row.event === 'spawn') spawned.set(task, at)
    else if (typeof row.verdict !== 'string') return
    else if (row.kind === 'review') reviews.push({ task, sub: subOf(row), attempt: row.attempt, next: row.next, at })
    else last.set(task, { row, at })
  })
  const out: PassedTask[] = []
  for (const [task, l] of last) {
    if (closed.has(task) || l.row.verdict !== 'consistent' || (spawned.get(task) ?? -1) > l.at) continue
    if (reviews.some(r => r.task === task && r.at > l.at && r.sub === subOf(l.row) && r.attempt === l.row.attempt && typeof r.next === 'string' && r.next !== 'accept')) continue
    out.push({ task, row: l.row })
  }
  return out
}

/** The cursor of the second part, held in memory by the caller: the tasks reached in this round, whether a landing was found in it, whether the last round found none, when the part last ran, the set it last saw, and when each task of it was last looked at. */
export type SweepState = { visited: readonly string[]; found: boolean; quiet: boolean; lastRunAt?: number; known: readonly string[]; looked: Readonly<Record<string, number>> }

export const freshSweep = (): SweepState => ({ visited: [], found: false, quiet: false, known: [], looked: {} })

/**
 * The next batch: up to twenty tasks of the set not yet reached in this round, in the set's order, so each task is reached before any is looked at twice.
 * A round that found no landing makes the part quiet: it then runs once an hour, until a landing is found or a task new to the set appears. An empty batch: nothing to look at now.
 */
export function nextBatch(tasks: readonly string[], st: SweepState, now: number): { batch: string[]; state: SweepState } {
  const quiet = st.quiet && tasks.every(t => st.known.includes(t))
  const looked = Object.fromEntries(tasks.flatMap(t => (st.looked[t] !== undefined ? [[t, st.looked[t] as number]] : [])))
  if (quiet && st.lastRunAt !== undefined && now - st.lastRunAt < QUIET_MS) return { batch: [], state: { ...st, quiet, known: tasks, looked } }
  let seen = st.visited.filter(t => tasks.includes(t))
  if (tasks.length > 0 && seen.length >= tasks.length) seen = []
  const batch = tasks.filter(t => !seen.includes(t)).slice(0, SWEEP_BATCH)
  for (const t of batch) looked[t] = now
  return { batch, state: { ...st, quiet, visited: [...seen, ...batch], lastRunAt: now, known: tasks, looked } }
}

/** The state once a batch was checked and `landed` of its tasks had landed: a round that has reached every task of the set ends, quiet when no landing was found in it; a landing found ends the quiet at once. */
export function afterBatch(tasks: readonly string[], st: SweepState, landed: number): SweepState {
  const found = st.found || landed > 0
  if (tasks.every(t => st.visited.includes(t))) return { ...st, visited: [], found: false, quiet: !found }
  return { ...st, found, quiet: landed > 0 ? false : st.quiet }
}

/** What a task's last judged row gives the check, as retireProbe takes them; a value an older row lacks is undefined. */
export function checkOf(row: LedgerRow): { task: string; subtask: string; attempt: number; sha?: string; baseSha?: string; root?: string; at?: number; patchId?: string; verdictAt?: number } {
  const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)
  const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
  const [sha, baseSha, root, patchId] = [str(row.sha), str(row.baseSha), str(row.root), str(row.patchId)]
  const [at, verdictAt] = [num(row.at), num(row.verdictAt)]
  return { task: String(row.task), subtask: subOf(row), attempt: num(row.attempt) ?? 1, ...(sha ? { sha } : {}), ...(baseSha ? { baseSha } : {}), ...(root ? { root } : {}), ...(at !== undefined ? { at } : {}), ...(patchId ? { patchId } : {}), ...(verdictAt !== undefined ? { verdictAt } : {}) }
}
