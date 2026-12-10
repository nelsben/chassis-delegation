// MOD-624: the outcome signal and its line. Pure.
import { test, expect, describe } from './kit.mjs'

const L = () => import('../../hooks/lib/landnudge.ts')

describe('MOD-624: outcomeSignal', () => {
  test('a decision or described work is a signal; thanks is not; a slash prompt is not', async () => {
    const { outcomeSignal } = await L()
    expect(outcomeSignal('agreed, go with the second one')).toBe(true)
    expect(outcomeSignal('thanks')).toBe(false)
    expect(outcomeSignal('/delegation we decided this')).toBe(false)
    expect(outcomeSignal('we decided to drop #12 menu')).toBe(true)
    expect(outcomeSignal('the merge button is broken on dark mode')).toBe(true)
  })
  test('statesDecision matches each word whole, in any case, and not inside longer words', async () => {
    const { statesDecision } = await L()
    for (const w of ['decided', 'decision', 'agreed', 'approved', 'go with', 'we will', 'instead of']) {
      expect(statesDecision(`ok ${w} now`)).toBe(true)
      expect(statesDecision(w.toUpperCase())).toBe(true)
    }
    expect(statesDecision('undecided')).toBe(false)
    expect(statesDecision('disagreed')).toBe(false)
  })
  test('outcomeLine, both texts', async () => {
    const { outcomeLine } = await L()
    expect(outcomeLine(12)).toBe('lead: record this on #12 (decision, discovery or design) or say it is not project work')
    expect(outcomeLine()).toBe('lead: pick a focus epic (tree tool, focus: true) and record this there, or say it is not project work')
  })
})
