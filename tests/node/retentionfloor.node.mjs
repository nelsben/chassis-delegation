// MOD-514 (#734): over PRESSURE_BYTES a task whose newest dated record is under 24 hours old loses nothing
// (1 hour when 24 cannot bring the store under TARGET_BYTES), and a pending attempt holds its task for 24 hours. Pure.
import { test, expect, describe } from './kit.mjs'
import * as retention from '../../hooks/lib/retention.ts'

const { retentionPlan, storeBytes, PRESSURE_BYTES, TARGET_BYTES, PENDING_HOLD_MS, PRESSURE_FLOOR_MS, PRESSURE_FLOOR_MIN_MS } = retention

const MIN = 60 * 1000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const NOW = 1_800_000_000_000
const KB = 1024

// a task's three records: its attempt list, its spawn and the agent pointer
const task = (id, at, { pad = '', verdict = 'consistent' } = {}) => [
  [`delegation.tasks.${id}`, [{ task: id, attempt: 1, verdict, at, verdictAt: at, toolUseId: `k-${id}`, agentId: `ag-${id}`, ...(pad ? { pad } : {}) }]],
  [`delegation.spawn.k-${id}`, { key: `k-${id}`, task: id, agentId: `ag-${id}`, at }],
  [`delegation.agent.ag-${id}`, `k-${id}`],
]
const keysOf = id => [`delegation.tasks.${id}`, `delegation.spawn.k-${id}`, `delegation.agent.ag-${id}`]
// the rest of the store plus an unprunable global key sized so the whole store is `extra` bytes over PRESSURE_BYTES
function withJunk(rest, extra = 50 * KB) {
  const base = storeBytes([['delegation.junk', ''], ...rest])
  return [['delegation.junk', 'x'.repeat(Math.max(0, PRESSURE_BYTES + extra - base))], ...rest]
}
const plan = (entries, open = []) => retentionPlan({ entries, now: NOW, open })

describe('MOD-514: the constants', () => {
  test('a pending hold and the first floor are 24 hours, the second floor is 1 hour', () => {
    expect(PENDING_HOLD_MS).toBe(DAY)
    expect(PRESSURE_FLOOR_MS).toBe(DAY)
    expect(PRESSURE_FLOOR_MIN_MS).toBe(HOUR)
  })
})

describe('MOD-514: the pressure floor', () => {
  test('over pressure with the target out of reach, a closed task one minute old loses no record', () => {
    const entries = withJunk(task('T-1', NOW - MIN))
    const p = plan(entries)
    expect(p.before).toBeGreaterThan(PRESSURE_BYTES)
    expect(p.delete).toEqual([])
    expect(p.after).toBeGreaterThan(TARGET_BYTES)
  })
  test('the same task with records 25 hours old loses them', () => {
    const p = plan(withJunk(task('T-1', NOW - 25 * HOUR)))
    for (const k of keysOf('T-1')) expect(p.delete).toContain(k)
    expect(p.delete.length).toBe(3)
  })
  test('a record exactly 24 hours old is not recent', () => {
    const p = plan(withJunk(task('T-1', NOW - DAY)))
    expect(p.delete.length).toBe(3)
  })
  test('the newest record of the task decides: an old spawn of a task with a fresh attempt stays', () => {
    const entries = withJunk([...task('T-1', NOW - MIN), [`delegation.spawn.k-old`, { key: 'k-old', task: 'T-1', agentId: 'ag-old', at: NOW - 3 * DAY }]])
    expect(plan(entries).delete).toEqual([])
  })
  test('a closed task 2 hours old keeps its records when older closed records are enough to reach the target', () => {
    const entries = withJunk([...task('T-2h', NOW - 2 * HOUR), ...task('T-big', NOW - 3 * DAY, { pad: 'y'.repeat(700 * KB) })])
    const p = plan(entries)
    expect(p.after).toBeLessThan(TARGET_BYTES)
    for (const k of keysOf('T-big')) expect(p.delete).toContain(k)
    for (const k of keysOf('T-2h')) expect(p.delete).not.toContain(k)
  })
  test('the same task loses them when they are not enough (the 1 hour floor), and a task one minute old still keeps its records', () => {
    const entries = withJunk([...task('T-2h', NOW - 2 * HOUR), ...task('T-min', NOW - MIN), ...task('T-old', NOW - 3 * DAY, { pad: 'y'.repeat(20 * KB) })])
    const p = plan(entries)
    for (const k of keysOf('T-old')) expect(p.delete).toContain(k)
    for (const k of keysOf('T-2h')) expect(p.delete).toContain(k)
    for (const k of keysOf('T-min')) expect(p.delete).not.toContain(k)
  })
  test('an undated record of a recent task is kept; the same record of a task 25 hours old goes', () => {
    const undated = [['delegation.cardClass.T-1', { class: 'x' }]]
    // a spawn with no attempt record gives the task a timestamp but leaves cardClass without one
    const spawnOnly = at => [['delegation.spawn.k-T-1', { key: 'k-T-1', task: 'T-1', agentId: 'ag-T-1', at }]]
    const recent = plan(withJunk([...spawnOnly(NOW - MIN), ...undated]))
    expect(recent.delete).toEqual([])
    const stale = plan(withJunk([...spawnOnly(NOW - 25 * HOUR), ...undated]))
    expect(stale.delete).toContain('delegation.cardClass.T-1')
    expect(stale.delete).toContain('delegation.spawn.k-T-1')
  })
})

describe('MOD-514: a pending attempt holds its task for 24 hours', () => {
  test('a pending attempt 23 hours old holds its task', () => {
    const p = plan(withJunk(task('T-1', NOW - 23 * HOUR, { verdict: 'pending' })))
    expect(p.delete).toEqual([])
  })
  test('a pending attempt 25 hours old does not, and its records go like any closed task\'s', () => {
    const p = plan(withJunk(task('T-1', NOW - 25 * HOUR, { verdict: 'pending' })))
    expect(p.delete.length).toBe(3)
  })
  test('under pressure only: a task with a pending attempt 25 hours old loses nothing below PRESSURE_BYTES', () => {
    const entries = task('T-1', NOW - 25 * HOUR, { verdict: 'pending' })
    const p = plan(entries)
    expect(p.before).toBeLessThan(PRESSURE_BYTES)
    expect(p.delete).toEqual([])
  })
})

describe('MOD-514: what does not change', () => {
  test('a task in open keeps its records at any age', () => {
    expect(plan(withJunk(task('T-1', NOW - 30 * DAY)), ['T-1']).delete).toEqual([])
    expect(plan(withJunk(task('T-1', NOW - MIN)), ['T-1']).delete).toEqual([])
  })
  test('a record past its retention time goes below pressure', () => {
    const p = plan(task('T-1', NOW - 8 * DAY))
    expect(p.before).toBeLessThan(PRESSURE_BYTES)
    expect(p.delete.length).toBe(3)
  })
  test('delete lists the dated keys by age, then the undated keys in the order they were dropped', () => {
    const rest = [
      ['delegation.spawn.k-A', { key: 'k-A', task: 'T-A', agentId: 'ag-A', at: NOW - 2 * DAY }],
      ['delegation.spawn.k-B', { key: 'k-B', task: 'T-B', agentId: 'ag-B', at: NOW - 3 * DAY }],
      ['delegation.postedRow.adhoc-0000000b:1:1', { row: 'r' }],
      ['delegation.postedRow.adhoc-0000000a:1:1', { row: 'r' }],
    ]
    const p = plan(withJunk(rest))
    expect(p.delete).toEqual(['delegation.spawn.k-B', 'delegation.spawn.k-A', 'delegation.postedRow.adhoc-0000000a:1:1', 'delegation.postedRow.adhoc-0000000b:1:1'])
  })
})
