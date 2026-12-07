// MOD-74: the rows that say which model a worker runs on, and the `running:` section of /delegation status. Pure text.

import { attemptOf } from './attempts'
import { aliasLabel } from './tier'

export type StartKind = 'started' | 'resumed' | 'queue'

/** MOD-78: `<glyph> ` to put immediately before an alias; nothing when the glyph is off or absent. */
export const glyphBefore = (glyph: string | undefined): string => (glyph ? `${glyph} ` : '')

/**
 * `MOD-1 started · sonnet (standard) · attempt 1/2 · effort medium` (a resume says `resumed`, a queued start
 * `started from queue`). MOD-114: `effort` is the level the worker's steps are rewritten to (absent: the engine's);
 * `nudge` is the brain's own effort clause, last.
 */
export function startedRow(i: { label: string; alias: string; tier: string; attempt: number; budget: number; kind: StartKind; glyph?: string; effort?: string; explore?: string; why?: string; nudge?: string }): string {
  const verb = i.kind === 'resumed' ? 'resumed' : i.kind === 'queue' ? 'started from queue' : 'started'
  return `chassis-delegation: ${i.label} ${verb} · ${glyphBefore(i.glyph)}${aliasLabel(i.alias)} (${i.tier}) · attempt ${attemptOf(i.attempt, i.budget)}${i.effort ? ` · effort ${i.effort}` : ''}${i.explore ? ` · ${i.explore}` : ''}${i.why ? ` · ${i.why.slice(0, 60)}` : ''}${i.nudge ? ` · ${i.nudge}` : ''}`
}

/** `MOD-1 handed back · sonnet · 12 min · $1.40 · verifying · land after the verdict`; `$?` while the spend is not known. MOD-114: `nudge` rides last. */
export function handedBackRow(i: { label: string; alias: string; minutes: number; usd?: number; glyph?: string; nudge?: string }): string {
  const usd = i.usd !== undefined && Number.isFinite(i.usd) ? `$${i.usd.toFixed(2)}` : '$?'
  return `chassis-delegation: ${i.label} handed back · ${glyphBefore(i.glyph)}${aliasLabel(i.alias)} · ${i.minutes} min · ${usd} · verifying · land after the verdict${i.nudge ? ` · ${i.nudge}` : ''}`
}

/** silent suppresses the started and handed-back rows; line and full post them. */
export const postsRows = (verbosity: string): boolean => verbosity !== 'silent'

export type RunningWorker = { label: string; alias: string; tier: string; state: 'running' | 'verifying' | 'queued'; minutes: number; usd?: number; glyph?: string; step?: string; ceiling?: number }

/** `T-1 · sonnet (standard) · running · 12 min · $1.40`. MOD-543: a running worker with a step shows it for `running`, and its ceiling follows the dollars (`gate run 2 · 14 min · $0.42 of $10.00`). */
export function runningLine(w: RunningWorker): string {
  const usd = w.usd !== undefined && Number.isFinite(w.usd) ? `$${w.usd.toFixed(2)}` : '$?'
  const run = w.state === 'running'
  return `${w.label} · ${glyphBefore(w.glyph)}${aliasLabel(w.alias)} (${w.tier}) · ${run && w.step ? w.step : w.state} · ${w.minutes} min · ${usd}${run && w.ceiling !== undefined && w.ceiling > 0 ? ` of $${w.ceiling.toFixed(2)}` : ''}`
}

/** The first lines of /delegation status: one per live, verifying or queued worker, then `brain: <model>`; `running: none · brain: <model>` when none. */
export function runningSection(workers: readonly RunningWorker[], brain: string | undefined, brainGlyph?: string): string[] {
  const b = `${brain && brain !== '' ? glyphBefore(brainGlyph) + brain : 'unknown'}`
  if (workers.length === 0) return [`running: none · brain: ${b}`]
  return ['running:', ...workers.map(runningLine), `brain: ${b}`]
}

/** MOD-296 (#398): the plain id a suffixed task id (`<id> <suffix>`, a spawn recorded under its agent) names; undefined for a plain id. */
export const plainTaskOf = (task: string): string | undefined => {
  const at = task.indexOf(' ')
  return at > 0 ? task.slice(0, at) : undefined
}

/** A ledger or attempt row as the supersession rule reads it (rows are oldest first). */
export type SupersedableRow = { task: string; attempt: number; kind?: string; verdict?: string }

/** The rows that close a task's suffixed rows: an accept, a merge, or a consistent or reviewed verdict. */
export const closesTask = (r: SupersedableRow): boolean => r.kind === 'accept' || r.kind === 'merged' || r.verdict === 'consistent' || r.verdict === 'reviewed'

/**
 * MOD-296 (#398): the suffixed rows a later row for their plain id closes. A suffixed row whose plain id has a later
 * accept, merged, consistent or reviewed row is read as closed, with the reason `superseded by <plain> attempt <n>`
 * (n of the nearest such later row). Keyed by the row's index in `rows`; a plain row is never in the map.
 */
export function supersededRows(rows: readonly SupersedableRow[]): Map<number, string> {
  const out = new Map<number, string>()
  const closer = new Map<string, number>() // plain id -> attempt of the nearest later closing row, scanning back
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i] as SupersedableRow
    const plain = plainTaskOf(r.task)
    if (plain === undefined) {
      if (closesTask(r)) closer.set(r.task, r.attempt)
      continue
    }
    const n = closer.get(plain)
    if (n !== undefined) out.set(i, `superseded by ${plain} attempt ${n}`)
  }
  return out
}
