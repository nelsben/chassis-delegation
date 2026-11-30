// MOD-459 (#695): after a lost store record, the next attempt number and a reviewer's answer come from the ledger. Pure: no engine, no `$`.
import { test, expect, describe } from './kit.mjs'
import * as L from '../../hooks/lib/storeloss.ts'

const spawn = (attempt, extra = {}) => ({ event: 'spawn', task: 'T-1', subtask: 'main', attempt, at: 100 * attempt, ...extra })
const judged = (attempt, kind, extra = {}) => ({ task: 'T-1', subtask: 'main', attempt, kind, verdict: 'consistent', at: 100 * attempt + 50, ...extra })
const review = (attempt, extra = {}) => ({ task: 'T-1', subtask: 'main', attempt, kind: 'review', at: 100 * attempt + 60, review: { confirmed: 3, refuted: 0, unverifiable: 0 }, next: 'accept', ...extra })

describe('MOD-459: ledgerAttemptFloor', () => {
  test('spawn rows for T-1 main at attempts 1 and 2, no merged row after them: the floor is 2', () => {
    const rows = [spawn(1), spawn(2)]
    expect(L.ledgerAttemptFloor(rows, 'T-1', 'main')).toBe(2)
  })
  test('rows before the newest merged row are not counted', () => {
    const rows = [spawn(1), judged(1, 'spawn'), { kind: 'merged', task: 'T-1', at: 500 }, spawn(2, { at: 600 })]
    expect(L.ledgerAttemptFloor(rows, 'T-1', 'main')).toBe(2)
    expect(L.ledgerAttemptFloor([spawn(1), { kind: 'merged', task: 'T-1', at: 500 }], 'T-1', 'main')).toBe(0)
  })
  test("another subtask's and a replay's rows are not counted", () => {
    const rows = [spawn(1, { subtask: 'other' }), spawn(4, { replay: true }), spawn(2)]
    expect(L.ledgerAttemptFloor(rows, 'T-1', 'main')).toBe(2)
    expect(L.ledgerAttemptFloor([spawn(3, { subtask: 'other' })], 'T-1', 'main')).toBe(0)
  })
  test('a review row is not counted', () => {
    expect(L.ledgerAttemptFloor([review(5), judged(1, 'spawn')], 'T-1', 'main')).toBe(1)
  })
  test('a resume or verify row is counted', () => {
    expect(L.ledgerAttemptFloor([judged(3, 'resume'), judged(4, 'verify')], 'T-1', 'main')).toBe(4)
  })
  test('no rows give 0', () => {
    expect(L.ledgerAttemptFloor([], 'T-1', 'main')).toBe(0)
  })
})

describe('MOD-459: reviewRowOf', () => {
  test('the newest matching row is taken', () => {
    const rows = [review(1, { at: 110, next: 'old' }), review(1, { at: 130, next: 'new' })]
    expect(L.reviewRowOf(rows, { task: 'T-1', subtask: 'main', attempt: 1, after: 100 })?.next).toBe('new')
  })
  test('a row at or before after is not taken', () => {
    const rows = [review(1, { at: 110 })]
    expect(L.reviewRowOf(rows, { task: 'T-1', subtask: 'main', attempt: 1, after: 110 })).toBeUndefined()
    expect(L.reviewRowOf(rows, { task: 'T-1', subtask: 'main', attempt: 1, after: 109 })).toBeDefined()
    const judgedLater = [review(1, { at: 110, verdictAt: 90 })]
    expect(L.reviewRowOf(judgedLater, { task: 'T-1', subtask: 'main', attempt: 1, after: 100 })).toBeUndefined()
  })
  test('a row without counts is not taken', () => {
    expect(L.reviewRowOf([review(1, { review: undefined })], { task: 'T-1', subtask: 'main', attempt: 1, after: 0 })).toBeUndefined()
  })
})
