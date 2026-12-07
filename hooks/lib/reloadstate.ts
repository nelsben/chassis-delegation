// MOD-454: the mod's held state across a plugin reload. A reload runs `register` and `session.start` again, so the module
// variables start over; the snapshot keeps the ones a reload must not lose. Pure: no `$`, so register.ts does the store calls.

import type { ReloadSnapshot as StoredSnapshot } from '../types'
import type { WaitState } from './waitstate'

// MOD-569: the snapshot with the said set (hooks/types is read-only to this card; the stored type is the base).
export type ReloadSnapshot = StoredSnapshot & { waitSaid?: string[] }

type ReloadWake = ReloadSnapshot['wakes'][number]

export const RELOAD_CAPS = { wakes: 50, messaged: 100, commented: 200, announced: 200, waits: 50 } as const

/** The variables as register.ts holds them; `loads` is this process's count (1 for a fresh start). */
export type ReloadVars = {
  loads?: number
  heldWakes: { text: string; ready: string; seq: number; read?: boolean; spawn?: { key: string } }[]
  wakeSeq: number
  messaged: Map<string, { seq: number; at: number }>
  rateHeld?: { at: number; resetsAt?: string }
  commentedVerdicts: Set<string>
  announced: Set<string>
  waitStates: Map<string, WaitState>
  /** MOD-569: workers whose said wait their own call ended. */
  waitSaid?: Set<string>
}

const lastN = <T>(xs: T[], n: number): T[] => (xs.length > n ? xs.slice(xs.length - n) : xs)

/** The snapshot of the variables, every list capped to its newest entries (MOD-454 item 2). */
export function snapshotReload(vars: ReloadVars): ReloadSnapshot {
  const wakes: ReloadWake[] = lastN(vars.heldWakes, RELOAD_CAPS.wakes).map(h => ({
    text: h.text,
    ready: h.ready,
    seq: h.seq,
    ...(h.read !== undefined ? { read: h.read } : {}),
    ...(h.spawn !== undefined ? { spawnKey: h.spawn.key } : {}),
  }))
  const messaged = [...vars.messaged.entries()]
    .sort((a, b) => a[1].seq - b[1].seq)
    .slice(-RELOAD_CAPS.messaged)
    .map(([k, v]): [string, { seq: number; at: number }] => [k, { seq: v.seq, at: v.at }])
  const waits = [...vars.waitStates.entries()]
    .sort((a, b) => a[1].since - b[1].since)
    .slice(-RELOAD_CAPS.waits)
    .map(([k, v]): [string, WaitState] => [k, { since: v.since, ...(v.stalled ? { stalled: true as const } : {}) }])
  const said = lastN([...(vars.waitSaid ?? [])], RELOAD_CAPS.waits)
  return {
    loads: vars.loads ?? 1,
    wakes,
    wakeSeq: vars.wakeSeq,
    messaged,
    ...(vars.rateHeld !== undefined ? { rateHeld: { ...vars.rateHeld } } : {}),
    commented: lastN([...vars.commentedVerdicts], RELOAD_CAPS.commented),
    announced: lastN([...vars.announced], RELOAD_CAPS.announced),
    waits,
    ...(said.length > 0 ? { waitSaid: said } : {}),
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function restoreWake(v: unknown): ReloadWake | undefined {
  if (!isObj(v) || !isStr(v.text) || !isStr(v.ready) || !isNum(v.seq)) return undefined
  if (v.read !== undefined && typeof v.read !== 'boolean') return undefined
  if (v.spawnKey !== undefined && !isStr(v.spawnKey)) return undefined
  return {
    text: v.text,
    ready: v.ready,
    seq: v.seq,
    ...(v.read !== undefined ? { read: v.read } : {}),
    ...(v.spawnKey !== undefined ? { spawnKey: v.spawnKey } : {}),
  }
}

function restoreRate(v: unknown): { at: number; resetsAt?: string } | undefined {
  if (!isObj(v) || !isNum(v.at)) return undefined
  if (v.resetsAt !== undefined && !isStr(v.resetsAt)) return undefined
  return { at: v.at, ...(v.resetsAt !== undefined ? { resetsAt: v.resetsAt } : {}) }
}

/** A value read back from the store: undefined unless it is an object with a numeric `loads`; a malformed entry is dropped (MOD-454 item 2). */
export function restoreReload(value: unknown): ReloadSnapshot | undefined {
  if (!isObj(value) || !isNum(value.loads)) return undefined
  const list = <T>(xs: unknown, keep: (x: unknown) => T | undefined, cap: number): T[] =>
    (Array.isArray(xs) ? xs.map(keep).filter((x): x is T => x !== undefined) : []).slice(-cap)
  const wakes = list(value.wakes, restoreWake, RELOAD_CAPS.wakes)
  const messaged = list<[string, { seq: number; at: number }]>(value.messaged, x => {
    if (!Array.isArray(x) || x.length !== 2 || !isStr(x[0]) || !isObj(x[1]) || !isNum(x[1].seq) || !isNum(x[1].at)) return undefined
    return [x[0], { seq: x[1].seq, at: x[1].at }]
  }, RELOAD_CAPS.messaged)
  const strings = (xs: unknown, cap: number): string[] => list<string>(xs, x => (isStr(x) ? x : undefined), cap)
  const waits = list<[string, WaitState]>(value.waits, x => {
    if (!Array.isArray(x) || x.length !== 2 || !isStr(x[0]) || !isObj(x[1]) || !isNum(x[1].since)) return undefined
    return [x[0], { since: x[1].since, ...(x[1].stalled === true ? { stalled: true as const } : {}) }]
  }, RELOAD_CAPS.waits)
  const rate = restoreRate(value.rateHeld)
  const waitSaid = strings(value.waitSaid, RELOAD_CAPS.waits)
  return {
    loads: value.loads,
    wakes,
    wakeSeq: isNum(value.wakeSeq) ? value.wakeSeq : wakes.reduce((m, w) => Math.max(m, w.seq), 0),
    messaged,
    ...(rate !== undefined ? { rateHeld: rate } : {}),
    commented: strings(value.commented, RELOAD_CAPS.commented),
    announced: strings(value.announced, RELOAD_CAPS.announced),
    waits,
    ...(waitSaid.length > 0 ? { waitSaid } : {}),
  }
}
