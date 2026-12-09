// 4C: per-session metrics bookkeeping and the sparkline series (pure).
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import {
  emptyMetrics,
  fillMetrics,
  SERIES,
  type Metrics,
} from '../hooks/lib/metrics'

const T0 = 1_000_000

describe('4C: one session metrics object', () => {
  test('starts empty with its first-seen time', () => {
    expect(emptyMetrics(T0)).toEqual({
      firstSeen: T0,
      dispatches: 0,
      verdicts: { consistent: 0, unverified: 0, refuted: 0, falseRefuted: 0 },
      spawns: { haiku: 0, sonnet: 0, opus: 0 },
      escalations: { resume: 0, respawn: 0 },
      debriefs: 0,
      compactions: 0,
      usd: 0,
      consistentBy: { haiku: 0, sonnet: 0, opus: 0 },
    })
  })
})

describe('MOD-520: a record saved by an older version', () => {
  test('one that still holds evals loads with no error and the field is dropped', () => {
    const old = { ...emptyMetrics(T0), debriefs: 2, evals: { run: 3, failed: 1 } } as unknown as Partial<Metrics>
    const filled = fillMetrics(old, T0 + 5)
    expect(filled).toEqual({ ...emptyMetrics(T0), debriefs: 2 })
    expect('evals' in filled).toBe(false)
  })
})

describe('4B: the six sparkline series', () => {
  const m = (over: Partial<Metrics>): Metrics => ({ ...emptyMetrics(T0), ...over })
  test('dispatches, refuted share, cheapest consistent tier share, owed work, compactions, dollars', () => {
    const a = m({ dispatches: 3, verdicts: { consistent: 3, unverified: 0, refuted: 1, falseRefuted: 0 }, spawns: { haiku: 0, sonnet: 4, opus: 2 }, consistentBy: { haiku: 0, sonnet: 2, opus: 1 }, debriefs: 1, compactions: 2, usd: 4.5 })
    const empty = m({})
    expect(SERIES.map(s => s.key)).toEqual(['steps', 'verdicts', 'tiers', 'owed', 'compaction', 'spend'])
    const values = (x: Metrics) => SERIES.map(s => s.value(x))
    expect(values(a)).toEqual([3, 0.25, 4 / 6, 1, 2, 4.5])
    // no verdict, no consistent spawn: no share at all (not a zero)
    expect(values(empty)).toEqual([0, null, null, 0, 0, 0])
  })
})
