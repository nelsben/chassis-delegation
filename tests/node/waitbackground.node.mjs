// MOD-570: a turn end after a background start is a wait, whatever the worker's words. Pure: hooks/lib/waitstate.ts and hooks/lib/steps.ts.
import { test, expect, describe } from './kit.mjs'
import { isBackgroundStart, heldByBackground, saysWaiting } from '../../hooks/lib/waitstate.ts'
import { newStepRecord, stepAfter } from '../../hooks/lib/steps.ts'

const REPORT = '[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=1234abcd gate=pass files=a/x.ts]]'
const PAUSE = '[[pause v=1 task=T-4 reason=my render]]'
const LIMIT = "You've hit your usage limit. Please wait for the background job; resets at 5pm."
const call = over => ({ tool: 'Bash', paths: [], command: '', gate: false, commit: false, outside: 0, ...over })

describe('MOD-570: what a background start is', () => {
  test('a Bash call with run_in_background true and a plain result is a start; an error result is not', () => {
    expect(isBackgroundStart('Bash', { command: 'npm test', run_in_background: true }, { result: 'ok' })).toBe(true)
    expect(isBackgroundStart('Bash', { command: 'npm test', run_in_background: true }, { result: 'ok', isError: true })).toBe(false)
    expect(isBackgroundStart('Bash', { command: 'npm test' }, { result: 'ok' })).toBe(false)
  })
  test('a Monitor call is a start; an error result is not', () => {
    expect(isBackgroundStart('Monitor', { command: 'tail -f out.log' }, { result: 'ok' })).toBe(true)
    expect(isBackgroundStart('Monitor', { command: 'tail -f out.log' }, { result: 'ok', isError: true })).toBe(false)
  })
  test('a Bash result that says the platform moved the command to the background is a start', () => {
    expect(isBackgroundStart('Bash', { command: 'npm test' }, { result: 'Command did not complete within its 120s timeout and was moved to the background (ID: b1)' })).toBe(true)
    expect(isBackgroundStart('Bash', { command: 'npm test' }, { result: { stdout: 'Command was moved to the background (ID: b2) after running for 30s' } })).toBe(true)
  })
  test('the words "in the background" in a result are not a start, and a Read is not', () => {
    expect(isBackgroundStart('Bash', { command: 'npm test' }, { result: 'the suite is still running in the background' })).toBe(false)
    expect(isBackgroundStart('Read', { file_path: '/x' }, { result: 'ok' })).toBe(false)
    expect(isBackgroundStart('Read', { run_in_background: true }, { result: 'ok' })).toBe(false)
  })
})

describe('MOD-570: the held rule', () => {
  test('plain words are not a wait by the word test', () => {
    expect(saysWaiting('Gate started.')).toBe(false)
  })
  test('one background start, no mark, plain text is held', () => {
    expect(heldByBackground('Gate started.', 1, false)).toBe(true)
    expect(heldByBackground('Gate started.', 3, false)).toBe(true)
  })
  test('each condition failing alone is not held', () => {
    expect(heldByBackground('Gate started.', 0, false)).toBe(false)
    expect(heldByBackground('Gate started.', 1, true)).toBe(false)
    expect(heldByBackground(`Done.\n${REPORT}`, 1, false)).toBe(false)
    expect(heldByBackground(`Stopped.\n${PAUSE}`, 1, false)).toBe(false)
    expect(heldByBackground(LIMIT, 1, false)).toBe(false)
  })
})

describe('MOD-570: the count on the step record', () => {
  test('two background calls give 2; a call with no flag leaves the key absent', () => {
    let rec = newStepRecord(undefined, '/repo/wt')
    expect('background' in rec).toBe(false)
    rec = stepAfter(rec, call({}))
    expect('background' in rec).toBe(false)
    rec = stepAfter(rec, call({ background: true }))
    rec = stepAfter(rec, call({ background: true }))
    expect(rec.background).toBe(2)
    rec = stepAfter(rec, call({}))
    expect(rec.background).toBe(2)
  })
})
