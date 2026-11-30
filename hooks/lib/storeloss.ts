// MOD-94 (#157, #159): what keeps a worker counted and judged when the host refused its store record.
// The spawn hook appends a spawn row to the session root's ledger; a hand-back or the verdict tool that finds
// no store record (and nothing in the hook's own memory) rebuilds the attempt from the newest such row plus
// the brief it names. Pure: no `$`.

/** Where a verdict's attempt came from when its store record did not read back. */
export type Fallback = 'memory' | 'ledger'

import type { BrainStamp } from './brain'

/** One spawn row: `event: spawn` marks it (never `kind`, which a verdict row takes from its attempt record). */
export type SpawnRow = {
  event: 'spawn'
  task: string
  subtask: string
  attempt: number
  lineage: number
  budget: number
  tier: string
  alias: string
  purpose: string
  at: number
  agentId?: string
  toolUseId?: string
  briefPath?: string
  /** MOD-308 (#395): the brief's hash at the spawn. */
  briefHash?: string
  cwd?: string
  /** MOD-44: the other local repo the task is for. */
  repo?: string
  description?: string
  subagentType?: string
  resolvedModel?: string
  spend?: number
  resources?: string[]
  here?: string
  replay?: true
  base?: string
  /** MOD-274: the card's class, and an exploratory attempt's mark and the pair it moved from. */
  class?: string
  /** MOD-341: the merged cards this card repairs, and whether the card has an issue link. */
  fixes?: string[]
  linked?: boolean
  /** MOD-374 (#512): the spike this card was planned from. */
  spike?: string
  explore?: true
  exploreFrom?: string
  /** MOD-491: the pair the adaptive rule named for this card at spawn, or `none`; recorded only, never applied. */
  wouldApply?: string
  sessionId?: string
  /** MOD-348: the brain's running total at the spawn. */
  brain?: BrainStamp
}

/** The fields of a spawn record a spawn row is made from. */
export type SpawnFields = Omit<SpawnRow, 'event' | 'sessionId' | 'replay'> & { replay?: boolean }

/** The spawn row for a briefed spawn that just started (`sessionId` when known). */
export function spawnRow(s: SpawnFields, sessionId?: string): SpawnRow {
  return {
    event: 'spawn',
    task: s.task,
    subtask: s.subtask,
    attempt: s.attempt,
    lineage: s.lineage,
    budget: s.budget,
    tier: s.tier,
    alias: s.alias,
    purpose: s.purpose,
    at: s.at,
    ...(s.agentId ? { agentId: s.agentId } : {}),
    ...(s.toolUseId ? { toolUseId: s.toolUseId } : {}),
    ...(s.briefPath ? { briefPath: s.briefPath } : {}),
    ...(s.briefHash ? { briefHash: s.briefHash } : {}),
    ...(s.cwd ? { cwd: s.cwd } : {}),
    ...(s.repo ? { repo: s.repo } : {}),
    ...(s.description ? { description: s.description } : {}),
    ...(s.subagentType ? { subagentType: s.subagentType } : {}),
    ...(s.resolvedModel ? { resolvedModel: s.resolvedModel } : {}),
    ...(s.spend !== undefined ? { spend: s.spend } : {}),
    ...(s.resources && s.resources.length > 0 ? { resources: [...s.resources] } : {}),
    ...(s.here ? { here: s.here } : {}),
    ...(s.replay ? { replay: true as const, ...(s.base ? { base: s.base } : {}) } : {}),
    ...(s.class ? { class: s.class } : {}),
    ...(s.fixes && s.fixes.length > 0 ? { fixes: [...s.fixes] } : {}),
    ...(typeof s.linked === 'boolean' ? { linked: s.linked } : {}),
    ...(s.spike ? { spike: s.spike } : {}),
    ...(s.explore ? { explore: true as const, ...(s.exploreFrom ? { exploreFrom: s.exploreFrom } : {}) } : {}),
    ...(s.wouldApply ? { wouldApply: s.wouldApply } : {}),
    ...(s.brain ? { brain: s.brain } : {}),
    ...(sessionId ? { sessionId } : {}),
  }
}

/** Is a parsed ledger line a spawn row? */
export const isSpawnRow = (r: unknown): r is SpawnRow => {
  if (!r || typeof r !== 'object') return false
  const o = r as Record<string, unknown>
  return o.event === 'spawn' && typeof o.task === 'string' && typeof o.attempt === 'number'
}

/** One parsed ledger line. */
export type LedgerRow = Record<string, unknown>

/** MOD-247: the rows of a ledger's text, in file order: a blank line, a line that is not JSON and a JSON value that is not an object are not rows. Parsed once per file change by the caller. */
export function parseLedger(text: string): LedgerRow[] {
  const out: LedgerRow[] = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    try {
      const row = JSON.parse(line) as unknown
      if (row && typeof row === 'object' && !Array.isArray(row)) out.push(row as LedgerRow)
    } catch {
      // a line that is not JSON is not a row
    }
  }
  return out
}

const sameAttempt = (a: Record<string, unknown>, b: SpawnRow): boolean =>
  a.task === b.task && (a.subtask ?? 'main') === b.subtask && a.attempt === b.attempt && Boolean(a.replay) === Boolean(b.replay)

/**
 * The verdict row the ledger holds for a spawn row's attempt, written after it (a reviewer's row is not the
 * worker's verdict); undefined while the attempt is open.
 */
export function verdictAfter(rows: readonly LedgerRow[], row: SpawnRow): { verdict: string; next?: string } | undefined {
  const at = rows.findIndex(r => isSpawnRow(r) && sameAttempt(r, row) && r.toolUseId === row.toolUseId && r.agentId === row.agentId)
  for (const r of rows.slice(at < 0 ? 0 : at + 1).reverse()) {
    if (typeof r.verdict !== 'string' || r.kind === 'review' || isSpawnRow(r) || !sameAttempt(r, row)) continue
    return { verdict: r.verdict, ...(typeof r.next === 'string' ? { next: r.next } : {}) }
  }
  return undefined
}

export type RowQuery = { agentId?: string; toolUseId?: string } | { task: string; subtask: string }

/**
 * The newest spawn row for an agent (its id, or the spawn's tool_use_id), or for a task and subtask. A task's
 * row is matched only by a query naming the task: a hand-back is matched by its agent alone.
 */
export function latestSpawnRow(ledger: readonly LedgerRow[], q: RowQuery): SpawnRow | undefined {
  const rows = ledger.filter(isSpawnRow)
  for (const r of rows.reverse()) {
    if ('task' in q) {
      if (r.task === q.task && r.subtask === q.subtask && !r.replay) return r
    } else if ((q.agentId !== undefined && r.agentId === q.agentId) || (q.toolUseId !== undefined && r.toolUseId === q.toolUseId)) return r
  }
  return undefined
}

/** The spawn record's fields a spawn row gives back (the caller adds what a store record holds besides). */
export function fieldsOfRow(r: SpawnRow): SpawnFields & { key: string } {
  return {
    key: r.toolUseId ?? `ledger-${r.task}-${r.subtask}-${r.attempt}`,
    task: r.task,
    subtask: r.subtask,
    attempt: r.attempt,
    lineage: typeof r.lineage === 'number' ? r.lineage : r.attempt,
    budget: r.budget,
    tier: r.tier,
    alias: r.alias,
    purpose: r.purpose ?? 'build',
    at: r.at,
    ...(r.agentId ? { agentId: r.agentId } : {}),
    ...(r.toolUseId ? { toolUseId: r.toolUseId } : {}),
    ...(r.briefPath ? { briefPath: r.briefPath } : {}),
    ...(r.cwd ? { cwd: r.cwd } : {}),
    ...(r.repo ? { repo: r.repo } : {}),
    ...(r.description ? { description: r.description } : {}),
    ...(r.subagentType ? { subagentType: r.subagentType } : {}),
    ...(r.resolvedModel ? { resolvedModel: r.resolvedModel } : {}),
    ...(typeof r.spend === 'number' ? { spend: r.spend } : {}),
    ...(Array.isArray(r.resources) && r.resources.length > 0 ? { resources: [...r.resources] } : {}),
    ...(r.here ? { here: r.here } : {}),
    ...(r.replay ? { replay: true, ...(r.base ? { base: r.base } : {}) } : {}),
  }
}

/** What a verdict reached through the fallback says on its row's tail. */
export const fallbackTail = (from: Fallback): string => `(from ${from === 'ledger' ? 'the ledger' : 'memory'}: the store had no record)`

/** MOD-515: the `claim gate:` lines a ledger verdict row's `gates` give, for a review brief built with no verdict lines. */
export function gateClaimsOfRow(gates: unknown): string[] {
  if (!Array.isArray(gates)) return []
  const out: string[] = []
  for (const g of gates) {
    if (!g || typeof g !== 'object') continue
    const { id, ok, line } = g as { id?: unknown; ok?: unknown; line?: unknown }
    if (typeof id !== 'string' || id === '' || typeof ok !== 'boolean') continue
    const first = typeof line === 'string' ? (line.split('\n')[0] ?? '').trim() : ''
    out.push(`claim gate: ${ok ? 'held' : 'failed'} — ${id} ${ok ? 'passed' : 'failed'} (from the ledger${first !== '' ? `: ${first}` : ''})`)
  }
  return out
}

/** The debug line, once per verdict reached through the fallback. */
export const fallbackLog = (label: string, attempt: number, from: Fallback): string =>
  `${label} attempt ${attempt}: judged from ${from === 'ledger' ? 'the ledger spawn row and the brief' : "the hook's memory"}; the store had no record`

/** `text` with the tail on the end of its first line (a verdict row's own line; any lines under it stay as they are). */
export function withTail(text: string, tail: string): string {
  const nl = text.indexOf('\n')
  return nl < 0 ? `${text} ${tail}` : `${text.slice(0, nl)} ${tail}${text.slice(nl)}`
}

/** The verdict tool's answer for an attempt the ledger judged in an earlier process. */
export const ledgerJudgedLine = (plugin: string, label: string, attempt: number, verdict: string, next?: string): string =>
  `${plugin}: ${label} attempt ${attempt} ${verdict}${next ? ` · next=${next}` : ''} ${fallbackTail('ledger')}`

/**
 * MOD-459 (#695): the highest attempt the ledger holds for a task's subtask since its newest merged row: a spawn start or a judged
 * attempt (kind spawn, resume or verify); a review row, a replay's row and a row of another subtask are not counted. 0 when none.
 * The next spawn of a task whose store records are gone is one above it.
 */
export function ledgerAttemptFloor(rows: readonly LedgerRow[], task: string, subtask: string): number {
  let mergedAt: number | undefined
  for (const r of rows) {
    if (r.kind === 'merged' && r.task === task && typeof r.at === 'number' && (mergedAt === undefined || r.at > mergedAt)) mergedAt = r.at
  }
  let floor = 0
  for (const r of rows) {
    if (r.task !== task || (r.subtask ?? 'main') !== subtask || r.replay === true || typeof r.attempt !== 'number') continue
    const judged = r.event === 'spawn' || r.kind === 'spawn' || r.kind === 'resume' || r.kind === 'verify'
    if (!judged) continue
    if (mergedAt !== undefined && !(typeof r.at === 'number' && r.at > mergedAt)) continue
    if (r.attempt > floor) floor = r.attempt
  }
  return floor
}

/** MOD-459 (#695): the time an attempt was judged in the ledger: its newest verdict row's `at`; undefined when the ledger holds none. */
export function verdictAtOf(rows: readonly LedgerRow[], task: string, subtask: string, attempt: number): number | undefined {
  for (const r of [...rows].reverse()) {
    if (typeof r.verdict !== 'string' || isSpawnRow(r) || r.kind === 'review' || r.replay === true) continue
    if (r.task !== task || (r.subtask ?? 'main') !== subtask || r.attempt !== attempt) continue
    if (typeof r.at === 'number') return r.at
  }
  return undefined
}

/**
 * MOD-459 (#695): the newest review row of an attempt whose reviewer's store record is gone. It must carry numeric counts, and its
 * verdictAt (else its at) must be later than `after`, the time the attempt was judged: a review of an earlier judging does not count.
 */
export function reviewRowOf(rows: readonly LedgerRow[], q: { task: string; subtask: string; attempt: number; after: number }): LedgerRow | undefined {
  for (const r of [...rows].reverse()) {
    if (r.kind !== 'review' || r.task !== q.task || (r.subtask ?? 'main') !== q.subtask || r.attempt !== q.attempt) continue
    const c = r.review as Record<string, unknown> | undefined
    if (!c || typeof c.confirmed !== 'number' || typeof c.refuted !== 'number' || typeof c.unverifiable !== 'number') continue
    const at = typeof r.verdictAt === 'number' ? r.verdictAt : typeof r.at === 'number' ? r.at : undefined
    if (at === undefined || at <= q.after) continue
    return r
  }
  return undefined
}
