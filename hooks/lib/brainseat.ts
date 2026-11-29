// MOD-444 (#640): the brain seat record. Two sessions in one repo's brain seat collide on card ids and releases; the
// record names who acted as brain and when, and the tools warn (nothing is refused). Pure.

/** One session's last brain act in a repo: when, and which tool it was (`dispatch MOD-1`, `card MOD-2`, `merge MOD-3`). */
export type BrainSeat = { at: number; action: string }
/** The record: keyed by session id. */
export type BrainSeats = Record<string, BrainSeat>

/** A session counts as in the seat for an hour after its last brain act. */
export const SEAT_FRESH_MS = 60 * 60_000
/** A session is warned about once in this window (the same pair, in one session). */
export const SEAT_WARN_MS = 30 * 60_000
/** A record older than a day is dropped the next time any session writes. */
const SEAT_KEEP_MS = 24 * 60 * 60_000

/** The file's JSON as a record; `{}` for anything else, and an entry without a numeric `at` and a string `action` is dropped. */
export function parseSeats(text: string): BrainSeats {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return {}
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  const out: BrainSeats = {}
  for (const [id, raw] of Object.entries(parsed as Record<string, unknown>)) {
    if (raw === null || typeof raw !== 'object') continue
    const at = (raw as { at?: unknown }).at
    const action = (raw as { action?: unknown }).action
    if (typeof at === 'number' && Number.isFinite(at) && typeof action === 'string') out[id] = { at, action }
  }
  return out
}

/** The record with this session's act set, and every entry older than a day removed. A new map; the input is not changed. */
export function noteSeat(seats: BrainSeats, sessionId: string, action: string, at: number): BrainSeats {
  const out: BrainSeats = {}
  for (const [id, seat] of Object.entries(seats)) {
    if (id !== sessionId && at - seat.at <= SEAT_KEEP_MS) out[id] = seat
  }
  out[sessionId] = { at, action }
  return out
}

/** The other sessions' records under an hour old, newest first. This session's own record is never returned. */
export function otherBrains(seats: BrainSeats, sessionId: string, at: number): { sessionId: string; at: number; action: string }[] {
  return Object.entries(seats)
    .filter(([id, seat]) => id !== sessionId && at - seat.at < SEAT_FRESH_MS)
    .map(([id, seat]) => ({ sessionId: id, at: seat.at, action: seat.action }))
    .sort((a, b) => b.at - a.at)
}

/** The warning for one other session, word for word; minutes are whole and at least 1. */
export function seatWarning(other: { sessionId: string; at: number; action: string }, at: number): string {
  const id8 = other.sessionId.slice(0, 8)
  const minutes = Math.max(1, Math.floor((at - other.at) / 60_000))
  return `warning: another session (${id8}) acted as brain in this repo ${minutes} min ago (${other.action}). Two brains in one repo collide on card ids and releases: check with it before you cut a card or a release.`
}

/** The warning when a dispatched card's id is already used by another card file on the base. */
export function idClashWarning(task: string, path: string, base: string): string {
  return `warning: card id ${task} is already used by ${path} on ${base}`
}

/** The first name that is this card id's (the id, then `-` or `.`) and is not the card's own file name, else undefined. */
export function clashingCard(names: readonly string[], task: string, ownName: string): string | undefined {
  return names.find(n => n !== ownName && (n.startsWith(`${task}-`) || n.startsWith(`${task}.`)))
}
