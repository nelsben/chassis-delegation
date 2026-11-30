// MOD-464 (#700): an attempt numbered past its budget prints as `4 (budget 2)`, not the fraction `4/2`. Pure.
import { test, expect, describe } from './kit.mjs'

describe('MOD-464: attemptOf', () => {
  test('past the budget prints the budget in words', async () => {
    const { attemptOf } = await import('../../hooks/lib/attempts.ts')
    expect(attemptOf(4, 2)).toBe('4 (budget 2)')
  })
  test('within the budget stays a fraction', async () => {
    const { attemptOf } = await import('../../hooks/lib/attempts.ts')
    expect(attemptOf(2, 2)).toBe('2/2')
    expect(attemptOf(1, 2)).toBe('1/2')
  })
  test('attemptFraction keeps the verify form and uses the new form past the budget', async () => {
    const { attemptFraction } = await import('../../hooks/lib/verify.ts')
    expect(attemptFraction({ attempt: 4, budget: 2, kind: 'verify', counted: 1 })).toBe('4 (verify, counted 1/2)')
    expect(attemptFraction({ attempt: 4, budget: 2, kind: 'resume' })).toBe('4 (budget 2)')
    expect(attemptFraction({ attempt: 2, budget: 2 })).toBe('2/2')
  })
  test('quietLine and reviewLine', async () => {
    const { quietLine, reviewLine } = await import('../../hooks/lib/quiet.ts')
    const q = { task: 'T-1', verdict: 'consistent', lines: [], next: 'accept' }
    expect(quietLine({ ...q, attempt: 4, budget: 2 })).toContain('attempt 4 (budget 2) consistent')
    expect(quietLine({ ...q, attempt: 1, budget: 2 })).toContain('attempt 1/2 consistent')
    const r = { task: 'T-1', counts: undefined, next: 'accept' }
    expect(reviewLine({ ...r, attempt: 4, budget: 2 })).toContain('attempt 4 (budget 2) reviewed')
    expect(reviewLine({ ...r, attempt: 1, budget: 2 })).toContain('attempt 1/2 reviewed')
  })
  test('mergeRejudged joins a prior line in either form', async () => {
    const { mergeRejudged } = await import('../../hooks/lib/cleanstop.ts')
    const sha = 'abcdef1234567'
    for (const [prior, said] of [
      ['chassis-delegation: T-1 attempt 4 (budget 2) refuted on gate · next=resume', 'T-1 attempt 4 (budget 2) refuted on gate'],
      ['chassis-delegation: T-1 attempt 1/2 refuted on gate · next=resume', 'T-1 attempt 1/2 refuted on gate'],
    ]) {
      const out = mergeRejudged([
        { line: prior, at: 1, task: 'T-1', attempt: 4, verdict: 'refuted', sha },
        { line: 'chassis-delegation: T-1 attempt 4 consistent', at: 2, task: 'T-1', attempt: 4, verdict: 'consistent', sha, rejudge: true },
      ])
      expect(out).toHaveLength(1)
      expect(out[0].line).toBe(`${said}, then re-judged consistent at the same sha (a false refute)`)
    }
  })
})

describe('MOD-464: the live row cell and the work timeline', () => {
  const cell = async (attempt, budget) => {
    const { worktreeRows } = await import('../../hooks/lib/live.ts')
    const rec = { task: 'T-1', subtask: 'main', attempt, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'refuted', at: 1 }
    const rows = worktreeRows({ root: '/r', porcelain: '', records: attempt > 0 ? [rec] : [], queue: attempt > 0 ? [] : [{ task: 'T-1' }], liveAt: {}, now: 10, budget })
    return rows.find(r => r.task === 'T-1').attempt
  }
  test('the live row cell: over budget, within budget and zero', async () => {
    expect(await cell(4, 2)).toBe('4 (budget 2)')
    expect(await cell(2, 2)).toBe('2/2')
    expect(await cell(0, 2)).toBe('0/2')
  })
  test('the work timeline line: over budget, within budget and no budget', async () => {
    const { workActivity } = await import('../../hooks/lib/work.ts')
    const line = r => workActivity([{ task: 'T-1', event: 'spawn', alias: 'sonnet', at: 5, ...r }], 'T-1', 10)[0].text
    expect(line({ attempt: 4, budget: 2 })).toBe('Dispatched to sonnet · attempt 4 (budget 2)')
    expect(line({ attempt: 1, budget: 2 })).toBe('Dispatched to sonnet · attempt 1/2')
    expect(line({ attempt: 3 })).toBe('Dispatched to sonnet · attempt 3')
  })
})
