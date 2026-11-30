// MOD-89 (#157, #159): what the mod deletes from its own store, so a `$.store.set` is never refused at the
// host's cap (4 MiB of JSON text in all). Pure: register.ts reads the store, calls the plan, and deletes the keys
// it returns through `$.store.delete`, never the store file.

import { LOCK_RETRY_MS, lockHeld } from './storewrite'

export const MIB = 1024 * 1024
/** The host's cap: `$.store.set` rejects once the store's JSON text passes it. */
export const STORE_CAP_BYTES = 4 * MIB
/** A closed task's records are kept this long after their newest timestamp. */
export const RETAIN_MS = 7 * 24 * 60 * 60 * 1000
/** MOD-128: a rationing day record (`delegation.ration.<kind>.<day>`) is kept this long after its lastAt, and never belongs to a task. */
export const RATION_RETAIN_MS = 14 * 24 * 60 * 60 * 1000
/** Over this, closed records younger than RETAIN_MS go too, oldest first ... */
export const PRESSURE_BYTES = 3.5 * MIB
/** ... until the store is under this. */
export const TARGET_BYTES = 3 * MIB
/** MOD-514: a pending attempt holds its task open this long after its newest timestamp. */
export const PENDING_HOLD_MS = 24 * 60 * 60 * 1000
/** MOD-514: under pressure, a task whose newest dated record is younger than this loses nothing ... */
export const PRESSURE_FLOOR_MS = 24 * 60 * 60 * 1000
/** ... and when that floor cannot bring the store under TARGET_BYTES, this one applies in its place. */
export const PRESSURE_FLOOR_MIN_MS = 60 * 60 * 1000

export type StoreEntry = readonly [key: string, value: unknown]
export type RetentionInput = {
  entries: readonly StoreEntry[]
  /** The open tasks: running workers, pending verdicts, queued spawns; a task id or a label (`T-1`, `T-1/api`, `T-1@replay-…`). */
  open: Iterable<string>
  now: number
  /** MOD-233: the live session's keys; the plan never deletes them, whatever their age. */
  keep?: readonly string[]
}
export type RetentionPlan = {
  /** The keys to delete, oldest first. */
  delete: string[]
  /** The store's indented JSON text (as the host writes it) before and after, in UTF-8 bytes. */
  before: number
  after: number
}

/** UTF-8 byte length of a string (no TextEncoder: the plugin runtime need not have one). */
export function utf8Bytes(s: string): number {
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0x80) n += 1
    else if (c < 0x800) n += 2
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      n += 4
      i++
    } else n += 3
  }
  return n
}

/**
 * MOD-427: one key's share of the store's indented text: two spaces, `"key": `, then the value's own two-space
 * indented text with every line after its first indented two more (the separator between keys is counted by storeBytes).
 */
export function entryBytes(key: string, value: unknown): number {
  const p = JSON.stringify(value, null, 2) ?? 'null'
  let lines = 0
  for (let i = p.indexOf('\n'); i !== -1; i = p.indexOf('\n', i + 1)) lines += 1
  return 2 + utf8Bytes(JSON.stringify(key)) + 2 + utf8Bytes(p) + 2 * lines
}

/** The store as the host measures it: `JSON.stringify(store, null, 2)`, in UTF-8 bytes (the cap applies to that text). */
export function storeBytes(entries: readonly StoreEntry[]): number {
  return entries.length === 0 ? 2 : 4 + 2 * (entries.length - 1) + entries.reduce((n, [k, v]) => n + entryBytes(k, v), 0)
}

const P = 'delegation.'
/** Per-task families keyed by the task id (MOD-97: `<ID>@<repo>` for a task of another repo). */
const BY_TASK = ['classifier', 'effort', 'tierReason', 'effortReason', 'cardClass', 'outside', 'taskRepo', 'mergePrep'].map(f => `${P}${f}.`)
/** Per-attempt families keyed by the attempt key (`<label>[@replay…]:<lineage>:<attempt>`). */
const BY_ATTEMPT = ['posted', 'postedRow'].map(f => `${P}${f}.`)
/** Per-brief families keyed by the brief path (`…/<ID>.brief.md`, `…/<ID>.replay.brief.md`). */
const BY_BRIEF = ['handoff', 'replay', 'baseSha'].map(f => `${P}${f}.`)
const TASKS = `${P}tasks.`
const SPAWN = `${P}spawn.`
const AGENT = `${P}agent.`
const NAME = `${P}agentName.`
const COST = `${P}cost.`
/** MOD-217: a worker's write log, keyed by its agent id like its cost. */
const WRITES = `${P}writes.`
/** MOD-305: paths that changed under a watched root during a command that never named it, keyed like the write log. */
const FOREIGN = `${P}foreign.`
/** MOD-420: paths changed while a worker and a sibling ran in one checkout, keyed like the write log. */
const BOTH = `${P}both.`
const RATION = `${P}ration.`
/** MOD-233: session-level families keyed by the session id; aged out after RATION_RETAIN_MS by their newest timestamp. brain, postAsk and freshSession are not among them. */
const SESSION = ['recent', 'debrief', 'merged', 'notes', 'friction'].map(f => `${P}${f}.`)
const retainFor = (key: string): number => (key.startsWith(RATION) || SESSION.some(p => key.startsWith(p)) ? RATION_RETAIN_MS : RETAIN_MS)

/** The task id of a task label or key: `T-1/api`, `T-1@replay-ab12`, `T-1:1:2`, `T-1@/other` are all T-1. */
export const taskOfLabel = (label: string): string => label.split(/[/@:]/)[0] ?? label

const taskOfBrief = (path: string): string | undefined => /([^/\\]+?)(?:\.replay)?\.brief\.md$/.exec(path)?.[1]

const TS_FIELDS = ['at', 'verdictAt', 'retireTriedAt', 'retireCheckedAt', 'finishedAt', 'lastAt']
/** The newest timestamp a value carries (an array: over its items); undefined when none. */
function ownTs(v: unknown): number | undefined {
  if (Array.isArray(v)) return newest(v.map(ownTs))
  if (!v || typeof v !== 'object') return undefined
  const o = v as Record<string, unknown>
  // MOD-233: a friction record keeps its timestamps in events[].at
  const events = Array.isArray(o.events) ? ownTs(o.events) : undefined
  const accepted = o.accepted && typeof o.accepted === 'object' ? (o.accepted as Record<string, unknown>).at : undefined
  return newest([...TS_FIELDS.map(f => o[f]), accepted].map(x => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)).concat(events))
}
function newest(xs: readonly (number | undefined)[]): number | undefined {
  let best: number | undefined
  for (const x of xs) if (x !== undefined && (best === undefined || x > best)) best = x
  return best
}

/** `owned`: the key belongs to one of the plan's families (a task, attempt, brief or agent record), not a session-level, ration or global key. */
type Meta = { key: string; task?: string; ts?: number; bytes: number; owned?: boolean }

/** Each key's task and newest timestamp: its own, else (and at least) that of the record it hangs off. */
function metas(entries: readonly StoreEntry[]): Meta[] {
  const values = new Map(entries)
  const str = (k: string): string | undefined => {
    const v = values.get(k)
    return typeof v === 'string' ? v : undefined
  }
  // a task's newest timestamp, and the newest attempt by its spawn's tool_use_id or agent id
  const taskTs = new Map<string, number>()
  const attemptTs = new Map<string, number>()
  for (const [k, v] of entries) {
    if (!k.startsWith(TASKS) || !Array.isArray(v)) continue
    const t = ownTs(v)
    // MOD-97: a task's records for another repo (`<ID>@<repo>`) are that task's too
    const task = taskOfLabel(k.slice(TASKS.length))
    if (t !== undefined) taskTs.set(task, Math.max(taskTs.get(task) ?? t, t))
    for (const r of v) {
      const rt = ownTs(r)
      if (rt === undefined || !r || typeof r !== 'object') continue
      for (const id of [(r as Record<string, unknown>).toolUseId, (r as Record<string, unknown>).agentId]) {
        if (typeof id === 'string') attemptTs.set(id, Math.max(attemptTs.get(id) ?? rt, rt))
      }
    }
  }
  const spawnMeta = (spawnKey: string | undefined): { task?: string; ts?: number } => {
    if (spawnKey === undefined) return {}
    const v = values.get(SPAWN + spawnKey)
    if (!v || typeof v !== 'object') return {}
    const s = v as Record<string, unknown>
    const task = typeof s.task === 'string' ? s.task : undefined
    const agentId = typeof s.agentId === 'string' ? s.agentId : undefined
    return { ...(task ? { task } : {}), ts: newest([ownTs(s), attemptTs.get(spawnKey), agentId ? attemptTs.get(agentId) : undefined]) }
  }
  const withTask = (task: string | undefined, own: number | undefined): { task?: string; ts?: number } =>
    ({ ...(task ? { task } : {}), ts: newest([own, task ? taskTs.get(task) : undefined]) })

  return entries.map(([key, value]) => {
    const bytes = entryBytes(key, value)
    let m: { task?: string; ts?: number } = {}
    if (key.startsWith(TASKS)) m = { task: taskOfLabel(key.slice(TASKS.length)), ts: ownTs(value) }
    else if (key.startsWith(SPAWN)) m = spawnMeta(key.slice(SPAWN.length))
    else if (key.startsWith(AGENT)) m = spawnMeta(typeof value === 'string' ? value : undefined)
    else if (key.startsWith(NAME)) m = spawnMeta(typeof value === 'string' ? str(AGENT + value) : undefined)
    else if (key.startsWith(COST)) m = spawnMeta(str(AGENT + key.slice(COST.length)))
    else if (key.startsWith(WRITES)) m = spawnMeta(str(AGENT + key.slice(WRITES.length)))
    else if (key.startsWith(FOREIGN)) m = spawnMeta(str(AGENT + key.slice(FOREIGN.length)))
    else if (key.startsWith(BOTH)) m = spawnMeta(str(AGENT + key.slice(BOTH.length)))
    else if (BY_ATTEMPT.some(p => key.startsWith(p))) m = withTask(taskOfLabel(key.slice(key.indexOf('.', P.length) + 1)), ownTs(value))
    else if (BY_TASK.some(p => key.startsWith(p))) m = withTask(taskOfLabel(key.slice(key.indexOf('.', P.length) + 1)), ownTs(value))
    else if (BY_BRIEF.some(p => key.startsWith(p))) m = withTask(taskOfBrief(key.slice(key.indexOf('.', P.length) + 1)), ownTs(value))
    else if (key.startsWith(RATION) || SESSION.some(p => key.startsWith(p))) return { key, bytes, ...(ownTs(value) !== undefined ? { ts: ownTs(value) as number } : {}) }
    else return { key, bytes } // session-level and global keys: never the plan's
    return { key, bytes, owned: true, ...(m.task ? { task: m.task } : {}), ...(m.ts !== undefined ? { ts: m.ts } : {}) }
  })
}

/** The tasks the plan never touches: the open ones given, and (a worker of another session) any with a pending attempt no older than PENDING_HOLD_MS (MOD-514: 24 hours, not RETAIN_MS). */
function openTasks(entries: readonly StoreEntry[], open: Iterable<string>, now: number): Set<string> {
  const out = new Set([...open].map(taskOfLabel))
  for (const [k, v] of entries) {
    if (!k.startsWith(TASKS) || !Array.isArray(v)) continue
    const pending = v.some(r => r && typeof r === 'object' && (r as Record<string, unknown>).verdict === 'pending' && now - (ownTs(r) ?? -Infinity) <= PENDING_HOLD_MS)
    if (pending) out.add(taskOfLabel(k.slice(TASKS.length)))
  }
  return out
}

/** The first words of a verdict row's `next` that mean the task still waits on someone: its review, an accept or approve call, a resume, a verify or a check. `stop` and anything else do not. */
const AWAITING_WORDS = new Set(['review', 'accept', 'approve', 'resume', 'verify', 'check'])

/**
 * MOD-456 (#662): the tasks that wait on their review or their merge, read from the ledger's rows (file order). A task is in it when
 * its latest row carrying `next` (latest by `at`, by file order when two tie) is within RETAIN_MS of `now`, the first word of that
 * `next` is review, accept, approve, resume, verify or check, and no `kind: 'merged'` row for the task has an `at` at or after it.
 * Such a task needs its attempt records for both the review and the merge, so the prune keeps them (pruneOnce adds these to `open`).
 */
export function awaitingTasks(rows: readonly Record<string, unknown>[], now: number): string[] {
  const latest = new Map<string, { at: number; next: string }>()
  const mergedAt = new Map<string, number>()
  for (const r of rows) {
    if (!r || typeof r !== 'object' || typeof r.task !== 'string' || typeof r.at !== 'number' || !Number.isFinite(r.at)) continue
    if (r.kind === 'merged') mergedAt.set(r.task, Math.max(mergedAt.get(r.task) ?? r.at, r.at))
    if (typeof r.next !== 'string') continue
    const was = latest.get(r.task)
    if (!was || r.at >= was.at) latest.set(r.task, { at: r.at, next: r.next })
  }
  const out: string[] = []
  for (const [task, { at, next }] of latest) {
    if (now - at > RETAIN_MS) continue
    if (!AWAITING_WORDS.has(next.trim().split(/\s+/)[0] ?? '')) continue
    const m = mergedAt.get(task)
    if (m !== undefined && m >= at) continue
    out.push(task)
  }
  return out
}

const byAge = (a: Meta, b: Meta): number => (a.ts as number) - (b.ts as number) || (a.task ?? '').localeCompare(b.task ?? '') || a.key.localeCompare(b.key)

/**
 * The keys to delete, oldest first. A per-task record goes once its newest timestamp is more than RETAIN_MS old
 * and its task is not open; over PRESSURE_BYTES, first the records of the plan's families that have no timestamp
 * (their task record or agent pointer is gone: MOD-420) and whose task is not open go, in key order, then closed
 * records younger than RETAIN_MS, oldest first, until the store is under TARGET_BYTES. MOD-514: neither pass takes a record
 * of a task whose newest dated record is under PRESSURE_FLOOR_MS old; when that leaves the store at TARGET_BYTES or more,
 * both passes run again with PRESSURE_FLOOR_MIN_MS in its place. Below PRESSURE_BYTES a record
 * with no timestamp stays. An open task's records, the `keep` keys, the session-level and ration keys without a
 * timestamp and the global keys (adhoc, evals, alias, updateCheck, brain, postAsk, prune) are never in it. MOD-233: a session-level key (recent,
 * debrief, merged, notes, friction) goes RATION_RETAIN_MS after its newest timestamp, pressure or not.
 */
export function retentionPlan(input: RetentionInput): RetentionPlan {
  const { entries, now } = input
  const before = storeBytes(entries)
  const open = openTasks(entries, input.open, now)
  const keep = new Set(input.keep ?? [])
  const all = metas(entries)
  const closed = all.filter(m => m.ts !== undefined && !keep.has(m.key) && !(m.task !== undefined && open.has(m.task)))
  const old = closed.filter(m => now - (m.ts as number) > retainFor(m.key))
  const gone = new Set(old.map(m => m.key))
  let count = entries.length
  let size = before
  const drop = (m: Meta) => {
    gone.add(m.key)
    size -= m.bytes + (count > 1 ? 2 : 0)
    count -= 1
  }
  for (const m of old) {
    size -= m.bytes + (count > 1 ? 2 : 0)
    count -= 1
  }
  const undated: Meta[] = []
  if (before > PRESSURE_BYTES) {
    // MOD-514: a task's newest dated record, over every meta that carries the task (the open and keep ones too)
    const newestOf = new Map<string, number>()
    for (const m of all) if (m.task !== undefined && m.ts !== undefined) newestOf.set(m.task, Math.max(newestOf.get(m.task) ?? m.ts, m.ts))
    // one round per floor; the second only when the first left the store at or over the target
    for (const floor of [PRESSURE_FLOOR_MS, PRESSURE_FLOOR_MIN_MS]) {
      if (size < TARGET_BYTES) break
      const recent = (m: Meta): boolean => {
        const t = m.task === undefined ? undefined : newestOf.get(m.task)
        return t !== undefined && now - t < floor
      }
      // MOD-420: no timestamp to age by, so they go first, in key order; the plan's families only, never an open task's
      const loose = all.filter(m => m.owned && m.ts === undefined && !gone.has(m.key) && !keep.has(m.key) && !(m.task !== undefined && open.has(m.task)) && !recent(m)).sort((a, b) => a.key.localeCompare(b.key))
      for (const m of loose) {
        if (size < TARGET_BYTES) break
        drop(m)
        undated.push(m)
      }
      // a task's records that share a timestamp go together, so a spawn is not left without its agent pointer
      const young = closed.filter(m => !gone.has(m.key) && m.task !== undefined && !recent(m)).sort(byAge)
      for (let i = 0; i < young.length && size >= TARGET_BYTES; ) {
        const head = young[i] as Meta
        for (; i < young.length && young[i]!.task === head.task && young[i]!.ts === head.ts; i++) drop(young[i] as Meta)
      }
    }
  }
  const order = closed.filter(m => gone.has(m.key)).sort(byAge)
  return { delete: [...order.map(m => m.key), ...undated.map(m => m.key)], before, after: size }
}

/** x.xx, rounded down so a store under the cap never reads as 4.00. */
export const mib = (bytes: number): string => (Math.floor((bytes / MIB) * 100) / 100).toFixed(2)
export const prunedLine = (n: number, before: number, after: number): string => `store: pruned ${n} records (${mib(before)} MiB to ${mib(after)} MiB of 4 MiB)`
export const storeLine = (bytes: number): string => `store: ${mib(bytes)} MiB of 4 MiB`
export const refusedWritesLine = (n: number, key: string): string => `store: ${n} writes refused this session (last ${key})`
/** MOD-429: a refusal for a held lock names the lock and the tries, not the store's size. */
export const refusedRow = (key: string, reason: string): string => lockHeld(reason)
  ? `store write failed: ${key} (${reason}); another session held the store's lock through ${LOCK_RETRY_MS.length + 1} tries, so this record was not saved`
  : `store write failed: ${key} (${reason}); new workers may have no verdict until the store is pruned`

/** MOD-233: a posted verdict older than this keeps one summary line, not its text. */
export const VERDICT_TEXT_MS = 24 * 60 * 60 * 1000
/** MOD-427: under pressure that cannot be deleted away, a posted verdict this old is cut to its summary line. */
export const PRESSURE_TEXT_MS = 60 * 60 * 1000

export type SlimPlan = {
  /** The spawn records to rewrite: key and new value (verdictBlock and verdictLine gone, verdictSummary set). */
  rewrite: { key: string; value: Record<string, unknown> }[]
  /** The postedRow keys whose value is no longer kept. */
  drop: string[]
}

/**
 * MOD-233: a spawn whose verdict was posted (`posted(attemptKey)` true) and judged more than `windowMs` (default
 * VERDICT_TEXT_MS; MOD-427: PRESSURE_TEXT_MS under pressure) ago, whatever the state of its task, keeps `verdictSummary`, the first line of its block, in place of the block, the line and the postedRow value.
 * Idempotent: a record with no verdictBlock is not listed. `attemptKeyOf` is the spawn's attempt key.
 */
export function slimSpawns(entries: readonly StoreEntry[], now: number, attemptKeyOf: (spawn: Record<string, unknown>) => string, windowMs: number = VERDICT_TEXT_MS): SlimPlan {
  const values = new Map(entries)
  const judged = new Map<string, number>()
  for (const [k, v] of entries) {
    if (!k.startsWith(TASKS) || !Array.isArray(v)) continue
    for (const r of v) {
      const t = ownTs(r)
      if (t === undefined || !r || typeof r !== 'object') continue
      for (const id of [(r as Record<string, unknown>).toolUseId, (r as Record<string, unknown>).agentId]) if (typeof id === 'string') judged.set(id, Math.max(judged.get(id) ?? t, t))
    }
  }
  const out: SlimPlan = { rewrite: [], drop: [] }
  for (const [k, v] of entries) {
    if (!k.startsWith(SPAWN) || !v || typeof v !== 'object') continue
    const s = v as Record<string, unknown>
    if (typeof s.verdictBlock !== 'string' || s.verdictBlock === '') continue
    const key = typeof s.key === 'string' ? s.key : k.slice(SPAWN.length)
    const at = newest([judged.get(key), typeof s.agentId === 'string' ? judged.get(s.agentId) : undefined, typeof s.at === 'number' ? s.at : undefined])
    if (at === undefined || now - at <= windowMs) continue
    const ak = attemptKeyOf(s)
    if (values.get(`${P}posted.${ak}`) !== true) continue
    const { verdictBlock, verdictLine: _line, verdictSpawn: _spawn, ...rest } = s
    out.rewrite.push({ key: k, value: { ...rest, verdictSummary: verdictBlock.split('\n')[0] ?? '' } })
    if (values.has(`${P}postedRow.${ak}`)) out.drop.push(`${P}postedRow.${ak}`)
  }
  return out
}

/** MOD-243: the full scan runs at least this often, whatever the estimate says. */
export const FULL_SCAN_MS = 24 * 60 * 60 * 1000
/** MOD-427: while the last scan found the store over this, the scan is due every WATCH_SCAN_MS. */
export const WATCH_BYTES = 2.5 * MIB
export const WATCH_SCAN_MS = 10 * 60 * 1000
/** MOD-243: `delegation.prune`, written after each full prune: when it ran and the store's bytes after it. */
export type PruneRecord = { at: number; bytes: number }
export const isPruneRecord = (v: unknown): v is PruneRecord =>
  !!v && typeof v === 'object' && typeof (v as PruneRecord).at === 'number' && Number.isFinite((v as PruneRecord).at) && typeof (v as PruneRecord).bytes === 'number' && Number.isFinite((v as PruneRecord).bytes)

/**
 * MOD-243: whether the full scan is worth it. Yes when a write was refused, when there is no prune record or no
 * estimate, when the estimate is over PRESSURE_BYTES, when the last scan found over WATCH_BYTES and is WATCH_SCAN_MS
 * old (MOD-427), or when the last scan is 24 h old (or in the future).
 */
export function scanDue(input: { last: PruneRecord | undefined; estimate: number | undefined; now: number; refused: boolean }): boolean {
  if (input.refused || !input.last || input.estimate === undefined) return true
  if (input.estimate > PRESSURE_BYTES) return true
  const age = input.now - input.last.at
  if (input.last.bytes > WATCH_BYTES && age >= WATCH_SCAN_MS) return true
  return age < 0 || age >= FULL_SCAN_MS
}

/** MOD-243: the running estimate of the store's bytes: a base (the last full scan's) and what this process wrote or deleted since. */
export class SizeEstimate {
  private base: number | undefined
  private delta = 0
  private readonly sizes = new Map<string, number>()
  /** The base is the store's bytes at a full scan (or the last prune record's); the delta and the known sizes restart. */
  reset(base: number | undefined): void {
    this.base = base
    this.delta = 0
    this.sizes.clear()
  }
  /** Sets the base only when none is known (the prune record read); writes already counted stay. */
  seed(base: number | undefined): void {
    if (this.base === undefined) this.base = base
  }
  get known(): boolean {
    return this.base !== undefined
  }
  /** A write of `value` at `key`: its bytes replace what this process knew of it (a key it never saw adds its separator, 2 bytes, too). */
  set(key: string, value: unknown): void {
    const was = this.sizes.get(key)
    const now = entryBytes(key, value)
    this.delta += was === undefined ? now + 2 : now - was
    this.sizes.set(key, now)
  }
  /** A delete subtracts what this process knew of the key (nothing, for one it never saw: the estimate stays high). */
  delete(key: string): void {
    const was = this.sizes.get(key)
    if (was === undefined) return
    this.delta -= was + 2
    this.sizes.delete(key)
  }
  get bytes(): number | undefined {
    return this.base === undefined ? undefined : Math.max(2, this.base + this.delta)
  }
}
