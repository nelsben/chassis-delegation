// MOD-482: the stop-time report ask: when a worker's turn end is asked for its report line. Pure.
import { test, expect, describe } from './kit.mjs'

const R = () => import('../../hooks/lib/reportask.ts')
const BASE = { briefed: true, judged: false, asked: false, holdsOwnRun: false, text: 'All done, the gate is green.', task: 'T-1' }
const REPORT = '[[report v=1 task=T-1 subtask=main branch=agent/mod/T-1 pr=none sha=abc1234 gate=pass files=a.ts]]'

describe('MOD-482: shouldAskReport', () => {
  test('a briefed, unjudged attempt whose text has no report line, no pause line, no waiting words and no usage-limit words gives true; the same text with a report line gives false', async () => {
    const { shouldAskReport } = await R()
    expect(shouldAskReport(BASE)).toBe(true)
    expect(shouldAskReport({ ...BASE, text: `${BASE.text}\n${REPORT}` })).toBe(false)
  })
  test('each single condition that fails gives false', async () => {
    const { shouldAskReport } = await R()
    expect(shouldAskReport({ ...BASE, briefed: false })).toBe(false)
    expect(shouldAskReport({ ...BASE, judged: true })).toBe(false)
    expect(shouldAskReport({ ...BASE, asked: true })).toBe(false)
    expect(shouldAskReport({ ...BASE, holdsOwnRun: true })).toBe(false)
    expect(shouldAskReport({ ...BASE, text: '' })).toBe(false)
    expect(shouldAskReport({ ...BASE, text: '   \n ' })).toBe(false)
    expect(shouldAskReport({ ...BASE, text: 'Waiting on the bench.\n[[pause v=1 task=T-1 reason=my render]]' })).toBe(false)
    expect(shouldAskReport({ ...BASE, text: 'The bench is running in the background.\n\nWaiting on the background job to finish.' })).toBe(false)
    expect(shouldAskReport({ ...BASE, text: "You've hit your usage limit. Your limit resets at 3pm." })).toBe(false)
  })
  test('a pause line for another task does not parse for this one, so it is asked', async () => {
    const { shouldAskReport } = await R()
    expect(shouldAskReport({ ...BASE, text: 'Done.\n[[pause v=1 task=T-9 reason=other]]' })).toBe(true)
  })
  test('an amend line alone is neither a report line nor a pause line', async () => {
    const { shouldAskReport } = await R()
    expect(shouldAskReport({ ...BASE, text: 'Done.\n[[amend v=1 scope+=a.ts reason=needed]]' })).toBe(true)
  })
})

describe('MOD-482: reportAskText', () => {
  test('holds the report marker with the task id and no placeholder', async () => {
    const { reportAskText } = await R()
    const t = reportAskText('T-1')
    expect(t).toContain('[[report v=1 task=T-1')
    expect(t).not.toContain('<ID>')
    expect(t.startsWith('chassis-delegation: your reply has no report line, so your work cannot be checked yet. Do not redo any work.')).toBe(true)
    expect(t.endsWith('Write nothing after that line.')).toBe(true)
  })
})

describe('MOD-482: the note line', () => {
  test('is the word-for-word text', async () => {
    const { REPORT_ASKED_NOTE } = await R()
    expect(REPORT_ASKED_NOTE).toBe('note: the worker was asked once for its report line and gave none')
  })
})
