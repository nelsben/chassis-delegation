// MOD-444: the brain seat record, the two-brain warning and the id clash check. Pure.
import { test, expect, describe } from './kit.mjs'

const B = () => import('../../hooks/lib/brainseat.ts')
const MIN = 60_000

describe('MOD-444: otherBrains', () => {
  test('names a session whose record is under 60 minutes old and is not this session', async () => {
    const { otherBrains } = await B()
    const seats = { mine: { at: 1_000_000, action: 'dispatch MOD-1' }, other: { at: 1_000_000 - 5 * MIN, action: 'card MOD-2' } }
    const got = otherBrains(seats, 'mine', 1_000_000)
    expect(got).toEqual([{ sessionId: 'other', at: 1_000_000 - 5 * MIN, action: 'card MOD-2' }])
  })
  test('this session\'s own record is never returned', async () => {
    const { otherBrains } = await B()
    expect(otherBrains({ mine: { at: 10, action: 'merge MOD-1' } }, 'mine', 20)).toEqual([])
  })
  test('a record 61 minutes old is not returned', async () => {
    const { otherBrains } = await B()
    expect(otherBrains({ old: { at: 0, action: 'card MOD-3' } }, 'mine', 61 * MIN)).toEqual([])
  })
  test('the newest first', async () => {
    const { otherBrains } = await B()
    const seats = { a: { at: 100, action: 'x' }, b: { at: 300, action: 'y' } }
    expect(otherBrains(seats, 'mine', 400).map(o => o.sessionId)).toEqual(['b', 'a'])
  })
})

describe('MOD-444: noteSeat and parseSeats', () => {
  test('noteSeat sets this session and drops entries older than 24 hours, keeps the rest', async () => {
    const { noteSeat } = await B()
    const day = 24 * 60 * MIN
    const seats = { stale: { at: 0, action: 'a' }, kept: { at: day - MIN, action: 'b' } }
    const next = noteSeat(seats, 'mine', 'dispatch MOD-9', day + MIN)
    expect(Object.keys(next).sort()).toEqual(['kept', 'mine'])
    expect(next.mine).toEqual({ at: day + MIN, action: 'dispatch MOD-9' })
    expect(seats.stale).toBeDefined()
  })
  test('parseSeats gives {} for broken JSON and drops malformed entries', async () => {
    const { parseSeats } = await B()
    expect(parseSeats('{not json')).toEqual({})
    expect(parseSeats('[1,2]')).toEqual({})
    expect(parseSeats('null')).toEqual({})
    expect(parseSeats(JSON.stringify({ ok: { at: 5, action: 'card MOD-1' }, noAt: { action: 'x' }, badAt: { at: 'soon', action: 'x' }, noAction: { at: 5 } }))).toEqual({ ok: { at: 5, action: 'card MOD-1' } })
  })
})

describe('MOD-444: warning text', () => {
  test('seatWarning is pinned word for word, minutes at least 1', async () => {
    const { seatWarning } = await B()
    const other = { sessionId: 'abcdef0123456789', at: 0, action: 'card MOD-7' }
    expect(seatWarning(other, 10 * 1000)).toBe('warning: another session (abcdef01) acted as brain in this repo 1 min ago (card MOD-7). Two brains in one repo collide on card ids and releases: check with it before you cut a card or a release.')
    expect(seatWarning(other, 12 * MIN + 30 * 1000)).toContain('this repo 12 min ago')
  })
  test('idClashWarning is pinned', async () => {
    const { idClashWarning } = await B()
    expect(idClashWarning('MOD-9', 'agents/tasks/MOD-9-other.md', 'origin/main')).toBe('warning: card id MOD-9 is already used by agents/tasks/MOD-9-other.md on origin/main')
  })
})

describe('MOD-444: clashingCard', () => {
  test('ignores the card\'s own file name and a name that only shares a prefix', async () => {
    const { clashingCard } = await B()
    expect(clashingCard(['MOD-444-x.md'], 'MOD-44', 'MOD-44-x.md')).toBe(undefined)
    expect(clashingCard(['MOD-444-x.md'], 'MOD-444', 'MOD-444-x.md')).toBe(undefined)
    expect(clashingCard(['MOD-444-x.md', 'MOD-444-other.md'], 'MOD-444', 'MOD-444-x.md')).toBe('MOD-444-other.md')
    expect(clashingCard(['MOD-44.md'], 'MOD-44', 'MOD-44-x.md')).toBe('MOD-44.md')
  })
})
