// MOD-590: a turn stopped from outside is a labelled pause. Pure.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/turnend.ts')
const wait = () => import('../../hooks/lib/waitstate.ts')

describe('MOD-590: endedOf', () => {
  test('the four reasons', async () => {
    const { endedOf } = await lib()
    expect(endedOf({ isAborted: false, reason: 'aborted' })).toBe('aborted')
    expect(endedOf({ isAborted: false, reason: 'error' })).toBe('error')
    expect(endedOf({ isAborted: false, reason: 'refusal' })).toBe('refusal')
    expect(endedOf({ isAborted: false, reason: 'answer' })).toBe(undefined)
  })
  test('the flag alone, and an event with neither field', async () => {
    const { endedOf } = await lib()
    expect(endedOf({ isAborted: true })).toBe('aborted')
    expect(endedOf({ isAborted: true, reason: 'answer' })).toBe('aborted')
    expect(endedOf({})).toBe(undefined)
  })
})

describe('MOD-590: the words', () => {
  test('the three notes', async () => {
    const { endedNote } = await lib()
    expect(endedNote('aborted')).toBe('note: the turn was stopped from outside (interrupted); the mod cannot tell by whom')
    expect(endedNote('error')).toBe('note: the turn ended on an error (an API failure or the context limit)')
    expect(endedNote('refusal')).toBe('note: the turn ended on a refusal')
  })
  test('the two next texts and the reason', async () => {
    const { INTERRUPT_NEXT, INTERRUPT_REASON, interruptCapNext } = await lib()
    expect(INTERRUPT_NEXT).toBe('ask the person')
    expect(INTERRUPT_REASON).toBe('stopped from outside (interrupted)')
    expect(interruptCapNext('agent-4')).toBe('ask the person before resuming agent=agent-4')
  })
})

describe('MOD-590: pauseRow with and without next', () => {
  const p = { task: 'T-4', attempt: 1, budget: 3, n: 1, reason: 'stopped from outside (interrupted)', waited: 0 }
  test('next: ask the person prints the long row of the card, with no wait text', async () => {
    const { pauseRow } = await wait()
    expect(pauseRow({ ...p, next: 'ask the person' })).toBe('chassis-delegation: verdict=paused task=T-4 attempt=1/3 pause=1/2 next=ask the person — stopped from outside (interrupted)')
  })
  test('no next is next=resume and the wait text as today', async () => {
    const { pauseRow } = await wait()
    const row = pauseRow({ ...p, reason: 'my render' })
    expect(row).toContain('pause=1/2 next=resume — my render\n')
    expect(row.split('\n')).toHaveLength(2)
  })
  test('the short row of the card', async () => {
    const { interruptQuiet } = await lib()
    expect(interruptQuiet({ task: 'T-4', attempt: '1/3', n: 2, cap: 3 })).toBe('chassis-delegation: T-4 attempt 1/3 paused (2/2) · next=ask the person — stopped from outside (interrupted)')
  })
})
