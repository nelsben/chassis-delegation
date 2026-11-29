// MOD-456 (#662): a task whose latest ledger row waits on its review or merge keeps its attempt records through the store prune. Pure.
import { test, expect, describe } from './kit.mjs'
import * as R from '../../hooks/lib/retention.ts'

const DAY = 24 * 60 * 60 * 1000
const NOW = 1_800_000_000_000
const verdict = (task, at, next, extra = {}) => ({ task, subtask: 'main', attempt: 1, kind: 'spawn', verdict: 'consistent', at, ...(next !== undefined ? { next } : {}), ...extra })
const merged = (task, at) => ({ kind: 'merged', task, sha: 'c654608', at })
const awaiting = rows => [...R.awaitingTasks(rows, NOW)].sort()

describe('MOD-456: awaitingTasks', () => {
  test('a consistent verdict with next review and no merged row after it gives the task', () => {
    expect(awaiting([verdict('T-1', NOW - DAY, 'review')])).toEqual(['T-1'])
  })
  test('a merged row after the verdict takes the task out', () => {
    expect(awaiting([verdict('T-1', NOW - DAY, 'review'), merged('T-1', NOW - DAY + 1)])).toEqual([])
  })
  test('a merged row at the same at takes the task out', () => {
    expect(awaiting([verdict('T-1', NOW - DAY, 'review'), merged('T-1', NOW - DAY)])).toEqual([])
  })
  test('a merged row before the verdict does not', () => {
    expect(awaiting([merged('T-1', NOW - 2 * DAY), verdict('T-1', NOW - DAY, 'review')])).toEqual(['T-1'])
  })
  test('a verdict row older than RETAIN_MS is not awaiting', () => {
    expect(awaiting([verdict('T-1', NOW - R.RETAIN_MS - 1, 'review')])).toEqual([])
    expect(awaiting([verdict('T-1', NOW - R.RETAIN_MS, 'review')])).toEqual(['T-1'])
  })
  test('next stop is not awaiting', () => {
    expect(awaiting([verdict('T-1', NOW - DAY, 'stop — budget exhausted for T-1 (3 attempts)')])).toEqual([])
  })
  test('next accept is awaiting: it waits on the merge', () => {
    expect(awaiting([verdict('T-1', NOW - DAY, 'accept')])).toEqual(['T-1'])
  })
  test('another word is not awaiting', () => {
    expect(awaiting([verdict('T-1', NOW - DAY, 'nothing to do')])).toEqual([])
  })
  test('resume agent=x is awaiting', () => {
    expect(awaiting([verdict('T-1', NOW - DAY, 'resume agent=ae4d3b95a0f092ccc')])).toEqual(['T-1'])
  })
  test('approve, verify and check are awaiting', () => {
    expect(awaiting([verdict('A-1', NOW - DAY, 'approve the amend (append it)'), verdict('A-2', NOW - DAY, 'verify sha=e752258b'), verdict('A-3', NOW - DAY, 'check the diff')])).toEqual(['A-1', 'A-2', 'A-3'])
  })
  test('the latest row carrying next decides: a later stop ends the wait', () => {
    expect(awaiting([verdict('T-1', NOW - 2 * DAY, 'review'), verdict('T-1', NOW - DAY, 'stop — budget exhausted')])).toEqual([])
  })
  test('rows that tie on at are taken in file order', () => {
    expect(awaiting([verdict('T-1', NOW - DAY, 'stop'), verdict('T-1', NOW - DAY, 'review')])).toEqual(['T-1'])
    expect(awaiting([verdict('T-1', NOW - DAY, 'review'), verdict('T-1', NOW - DAY, 'stop')])).toEqual([])
  })
  test('a row with no next, and a row with no at, are skipped', () => {
    expect(awaiting([verdict('T-1', NOW - DAY, 'review'), verdict('T-1', NOW - 1000, undefined), { task: 'T-1', next: 'stop' }])).toEqual(['T-1'])
  })
  test('two tasks are judged independently', () => {
    const rows = [verdict('T-1', NOW - DAY, 'review'), verdict('T-2', NOW - DAY, 'review'), merged('T-2', NOW - 1000), verdict('T-3', NOW - DAY, 'stop')]
    expect(awaiting(rows)).toEqual(['T-1'])
  })
})
