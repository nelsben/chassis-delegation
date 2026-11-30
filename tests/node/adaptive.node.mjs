// MOD-275: the mod suggests the cheapest (model, effort) pair that passes for a card class: a Wilson lower bound on the pass rate
// and a cost-gap test, over the attempt-1 cards MOD-274 let explore. Pure. The suggestion is proven by a simulation built to fail.
import { test, expect, describe } from './kit.mjs'

const A = () => import('../../hooks/lib/adaptive.ts')
import { simulate as simulateWith, MEAN_USD, FEW_SEEDS, MANY_SEEDS, DOMINANT, CLASSES, RATE, DEFAULT, CHEAP } from './adaptivesim.mjs'

const equal = () => RATE
// MOD-277: scenarios that define a pair's quality by its first attempt alone run without the rescue (rescue: false), so a lower
// rate shows as a lower pass rate. Everything else runs with the rescue (a failed card retries at the default pair, the card
// confirms if the retry does, the usd sums), the way the ledger counts cards now.
const NO_RESCUE = { rescue: false }
// MOD-490: scenarios that share parameters share one simulation per seed. `key` names the scenario's parameters (the rate and the mean
// usd per pair), so two tests with the same key read the same ledger.
const memo = new Map()
const sim = (key, seed, rate, opts = {}, cheapCostsDefault = false) => {
  const k = `${key}:${seed}`
  if (!memo.has(k)) {
    memo.set(k, (async () => {
      const was = MEAN_USD[CHEAP]
      if (cheapCostsDefault) MEAN_USD[CHEAP] = MEAN_USD[DEFAULT]
      try {
        return await simulateWith(seed, rate, undefined, opts)
      } finally {
        MEAN_USD[CHEAP] = was
      }
    })())
  }
  return memo.get(k)
}
const SCENARIOS = {
  equal: seed => sim('equal', seed, equal),
  lower15: seed => sim('lower15', seed, pair => (pair === DEFAULT ? RATE : RATE - 0.15), NO_RESCUE),
  lower7: seed => sim('lower7', seed, pair => (pair === DEFAULT ? RATE : RATE - 0.07), NO_RESCUE),
  lower50Rescued: seed => sim('lower50Rescued', seed, pair => (pair === DEFAULT ? RATE : RATE - 0.5)),
  equalCost: seed => sim('equalCost', seed, equal, {}, true),
  at90EqualCost: seed => sim('at90EqualCost', seed, () => 0.9, {}, true),
  at90Cheaper15Lower: seed => sim('at90Cheaper15Lower', seed, pair => (pair === DEFAULT ? 0.9 : 0.75), NO_RESCUE),
  drop20: seed => sim('drop20', seed, (pair, i) => (pair === DEFAULT || i < 150 ? RATE : RATE - 0.2), NO_RESCUE),
}
const name = s => (s === undefined ? 'none' : `${s.alias}/${s.effort}`)
/** The share of MANY_SEEDS on which the dominant class gets a suggestion in a scenario, and the pairs it names. */
const hitRate = async scenario => {
  const { suggest } = await A()
  let hits = 0
  const named = new Set()
  for (const seed of MANY_SEEDS) {
    const n = name(suggest((await SCENARIOS[scenario](seed)).rows, DOMINANT))
    if (n !== 'none') hits++
    named.add(n)
  }
  return { rate: hits / MANY_SEEDS.length, hits, named }
}

describe('MOD-275: the suggestion is proven by a simulation built to be able to fail', () => {
  test('(i) a cheaper pair with an equal true rate: the dominant class suggests the true cheapest pair on nearly every seed, the four minor classes none', async () => {
    const { suggest } = await A()
    const { rate, named } = await hitRate('equal')
    expect(rate).toBeGreaterThanOrEqual(0.95)
    for (const n of named) expect(['none', CHEAP]).toContain(n)
    for (const seed of MANY_SEEDS) {
      const { rows } = await SCENARIOS.equal(seed)
      for (const cls of CLASSES.slice(1)) expect(suggest(rows, cls)).toBeUndefined()
    }
  })

  test('(ii) the cheaper pair 15 points lower: none on every seed', async () => {
    expect((await hitRate('lower15')).hits).toBe(0)
  })

  test('(iii) the cheaper pair 7 points lower: a pair on at most 5% of seeds', async () => {
    expect((await hitRate('lower7')).rate).toBeLessThanOrEqual(0.05)
  })

  test('(v) all pairs equal in rate and cost: a pair on at most 10% of seeds', async () => {
    expect((await hitRate('equalCost')).rate).toBeLessThanOrEqual(0.1)
  })

  test('both pairs at a true 0.90 and equal in cost, rescue on: a pair on at most 10% of seeds', async () => {
    expect((await hitRate('at90EqualCost')).rate).toBeLessThanOrEqual(0.1)
  })

  test('the default at 0.90 and the cheaper pair at 0.75, no rescue: none on every seed', async () => {
    expect((await hitRate('at90Cheaper15Lower')).hits).toBe(0)
  })
})

describe('MOD-277: the simulation counts a rescue', () => {
  test('(vi) the cheaper pair 15 points lower on its first attempt, rescued by the default: the card is confirmed and its usd includes the rescue', async () => {
    const { cardOutcomes } = await import('../../hooks/lib/choice.ts')
    let rescued = 0
    for (const seed of FEW_SEEDS) {
      const run = await sim('rescue15', seed, pair => (pair === DEFAULT ? RATE : RATE - 0.15))
      const mine = cardOutcomes(run.rows, DOMINANT)
      const cheap = mine.filter(c => c.explored && `${c.alias}/${c.effort}` === CHEAP)
      for (const c of cheap) {
        const attempts = run.rows.filter(r => r.task === c.task)
        if (attempts.length === 1) continue
        rescued++
        expect(attempts.map(r => r.attempt)).toEqual([1, 2])
        expect(attempts[0].verdict).toBe('refuted')
        expect(c.confirmed).toBe(true)
        expect(c.usd).toBeCloseTo(attempts[0].usd + attempts[1].usd, 8)
      }
    }
    expect(rescued).toBeGreaterThan(0)
  })
  test('(vii) the cheaper pair 50 points lower, rescued: every card confirms, but a half-rescued card costs more than the default: none on every seed', async () => {
    expect((await hitRate('lower50Rescued')).hits).toBe(0)
  })
  test('(viii) a standard-tier class with two candidates: every explored card goes to the tier-down pair until it has 30, then to the effort-down pair', async () => {
    const { explorePlan } = await import('../../hooks/lib/explore.ts')
    const { cardOutcomes } = await import('../../hooks/lib/choice.ts')
    const aliasOfTier = t => ({ economy: 'haiku', standard: 'sonnet', frontier: 'opus', premium: 'fable' })[t]
    const rows = []
    const seen = []
    for (let i = 0; i < 400; i++) {
      const task = `V-${i}`
      const plan = explorePlan({ task, attempt: 1, hasEffort: false, hasReason: false, tier: 'standard', kind: 'feature', className: 'feature/wide', explore: 0.5, baseEffort: 'medium', maxEffort: 'high', aliasOfTier, rows })
      if (!plan) {
        rows.push({ kind: 'spawn', task, attempt: 1, alias: 'sonnet', effort: 'medium', class: 'feature/wide', verdict: 'consistent', usd: 0.9 })
        continue
      }
      const tierCards = cardOutcomes(rows, 'feature/wide').filter(c => c.explored && c.counted && c.alias === 'haiku' && c.effort === 'medium').length
      seen.push([plan.axis, tierCards])
      // every third explored card fails its first attempt and is rescued on the default pair: it still counts, for the pair it ran
      const fail = seen.length % 3 === 0
      rows.push({ kind: 'spawn', task, attempt: 1, alias: plan.alias, effort: plan.effort, class: 'feature/wide', explore: true, exploreFrom: 'sonnet/medium', verdict: fail ? 'refuted' : 'consistent', ...(fail ? { firstFailed: 'gate' } : {}), usd: 0.5 })
      if (fail) rows.push({ kind: 'spawn', task, attempt: 2, alias: 'sonnet', effort: 'medium', class: 'feature/wide', verdict: 'consistent', usd: 0.9 })
    }
    expect(seen.filter(([axis]) => axis === 'tier').length).toBe(30)
    for (const [axis, tierCards] of seen) expect(axis).toBe(tierCards < 30 ? 'tier' : 'effort')
    expect(seen.slice(0, 30).every(([axis]) => axis === 'tier')).toBe(true)
    expect(seen.slice(30).length).toBeGreaterThan(10)
    expect(seen.slice(30).every(([axis]) => axis === 'effort')).toBe(true)
  })
})

describe('MOD-275: the simulation over many seeds (rates, not a lucky seed)', () => {
  test('an equal rate is suggested on nearly every seed and never as the wrong pair; 15 points lower never; an equal cost rarely', async () => {
    const equalRun = await hitRate('equal')
    expect(equalRun.rate).toBeGreaterThanOrEqual(0.95)
    for (const n of equalRun.named) expect(['none', CHEAP]).toContain(n)
    expect((await hitRate('lower15')).hits).toBe(0)
    expect((await hitRate('equalCost')).rate).toBeLessThanOrEqual(0.1)
  })
  test('a 20-point drop after card 150 is withdrawn within 30 cards on nearly every seed', async () => {
    const { suggest } = await A()
    let had = 0
    let gone = 0
    for (const seed of MANY_SEEDS) {
      const run = await SCENARIOS.drop20(seed)
      if (!suggest(run.rows.slice(0, run.ends[149]), DOMINANT)) continue
      had++
      if (!suggest(run.rows.slice(0, run.ends[179]), DOMINANT)) gone++
    }
    expect(had / MANY_SEEDS.length).toBeGreaterThanOrEqual(0.7)
    expect(gone / had).toBeGreaterThanOrEqual(0.9)
  })
})

describe('MOD-275: the suggestion function, on hand-built ledgers', () => {
  const row = (task, alias, effort, pass, usd, over = {}) => ({
    kind: 'spawn', task, attempt: 1, tier: 'standard', alias, effort, class: 'feature/wide', effortSource: 'tier',
    verdict: pass ? 'consistent' : 'refuted', ...(pass ? {} : { firstFailed: 'gate' }), usd, ...over,
  })
  const explored = (task, alias, effort, pass, usd) => row(task, alias, effort, pass, usd, { effortSource: 'explore', explore: true, exploreFrom: 'sonnet/medium' })
  /** `n` default cards at $0.89, `n` explored cards on sonnet/low at $0.50, all passing. */
  const ledger = (n, m = n) => [
    ...Array.from({ length: n }, (_, i) => row(`D-${i}`, 'sonnet', 'medium', true, 0.89 + (i % 2 ? 0.1 : -0.1))),
    ...Array.from({ length: m }, (_, i) => explored(`E-${i}`, 'sonnet', 'low', true, 0.5 + (i % 2 ? 0.05 : -0.05))),
  ]

  test('the red case: an equal rate returns the cheaper pair with the numbers it used; none exists yet', async () => {
    const { suggest } = await A()
    const s = suggest(ledger(60, 60), 'feature/wide')
    expect(s).toMatchObject({ class: 'feature/wide', alias: 'sonnet', effort: 'low', n: 60, defaultAlias: 'sonnet', defaultEffort: 'medium', defaultRate: 1 })
    expect(s.lowerBound > 0.9 && s.lowerBound < 1).toBe(true)
    expect(s.usdPerConfirmed).toBeCloseTo(0.5, 1)
    expect(s.defaultUsdPerConfirmed).toBeCloseTo(0.89, 1)
  })
  test('n under 20 returns none, and 20 is enough when the bound holds', async () => {
    const { suggest } = await A()
    expect(suggest(ledger(60, 19), 'feature/wide')).toBeUndefined()
    expect(suggest(ledger(60, 200), 'feature/wide')).toBeDefined()
    expect(suggest(ledger(19, 60), 'feature/wide')).toBeUndefined()
  })
  test('the default pair is never suggested; another class and no class give none', async () => {
    const { suggest } = await A()
    const s = suggest(ledger(60, 60), 'feature/wide')
    expect(`${s.alias}/${s.effort}`).not.toBe('sonnet/medium')
    expect(suggest(ledger(60, 60), 'bug/narrow')).toBeUndefined()
    expect(suggest([], 'feature/wide')).toBeUndefined()
  })
  test('hand-set cards (effort: or a reason) and cards on another tier are not in the population', async () => {
    const { suggest } = await A()
    const hand = ledger(60, 60).map(r => (r.explore ? r : { ...r, effortSource: 'card' }))
    expect(suggest(hand, 'feature/wide')).toBeUndefined()
    const reasoned = ledger(60, 60).map(r => (r.explore ? r : { ...r, tierReason: 'hard' }))
    expect(suggest(reasoned, 'feature/wide')).toBeUndefined()
    const economy = ledger(60, 60).map(r => ({ ...r, tier: 'economy' }))
    expect(suggest(economy, 'feature/wide')).toBeUndefined()
  })
  // MOD-512: an exploratory card that ran one tier down ran on economy; the draw already required standard, so it stays in the evidence
  const tierDown = (n, m = n, exploring = true) => [
    ...Array.from({ length: n }, (_, i) => row(`D-${i}`, 'sonnet', 'medium', true, 0.89 + (i % 2 ? 0.1 : -0.1))),
    ...Array.from({ length: m }, (_, i) => {
      const r = row(`T-${i}`, 'haiku', 'medium', true, 0.5 + (i % 2 ? 0.05 : -0.05), { tier: 'economy' })
      return exploring ? { ...r, effortSource: 'explore', explore: true, exploreFrom: 'sonnet/medium' } : r
    }),
  ]
  test('MOD-512: a cheaper tier-down pair from explored economy cards is suggested; the same rows without explore give none', async () => {
    const { suggest } = await A()
    expect(suggest(tierDown(60, 60), 'feature/wide')).toMatchObject({ alias: 'haiku', effort: 'medium', defaultAlias: 'sonnet', defaultEffort: 'medium' })
    expect(suggest(tierDown(60, 60, false), 'feature/wide')).toBeUndefined()
  })

  test('the cost gap must exceed two standard errors of the difference of the two means', async () => {
    const { suggest } = await A()
    // 60 default cards at $0.89 +- 0.10 (se 0.0130) against 60 explored cards at a mean +- 0.05 (se 0.0065): one combined se is 0.0146
    const at = mean => ledger(60, 60).map(r => (r.explore ? { ...r, usd: mean + (Number(r.task.slice(2)) % 2 ? 0.05 : -0.05) } : r))
    // a gap of 0.04 is 2.7 combined errors: suggested
    expect(suggest(at(0.85), 'feature/wide')).toMatchObject({ alias: 'sonnet', effort: 'low' })
    // a gap of 0.02 is 1.4 combined errors (and 3 errors of the candidate alone, which the old rule accepted): none
    expect(suggest(at(0.87), 'feature/wide')).toBeUndefined()
    // same mean, wide spread: no gap
    const noisy = ledger(60, 60).map(r => (r.explore ? { ...r, usd: Number(r.task.slice(2)) % 2 ? 0.05 : 1.7 } : r))
    expect(suggest(noisy, 'feature/wide')).toBeUndefined()
    // dearer than the default: none
    expect(suggest(ledger(60, 60).map(r => (r.explore ? { ...r, usd: 1.5 } : r)), 'feature/wide')).toBeUndefined()
  })
  test('a gap above one combined standard error and below two: none', async () => {
    const { suggest } = await A()
    // default cards at 0.89 +- 0.10, explored at 0.866 +- 0.05: a gap of 0.024 against a combined se of 0.0146 (1.6)
    const rows = ledger(60, 60).map(r => (r.explore ? { ...r, usd: 0.866 + (Number(r.task.slice(2)) % 2 ? 0.05 : -0.05) } : r))
    expect(suggest(rows, 'feature/wide')).toBeUndefined()
  })
  test('a default pair with one confirmed card, or one priced card, gives none', async () => {
    const { suggest } = await A()
    const oneConfirmed = [
      ...Array.from({ length: 30 }, (_, i) => row(`D-${i}`, 'sonnet', 'medium', i === 0, 0.89 + (i % 2 ? 0.1 : -0.1))),
      ...ledger(0, 60),
    ]
    expect(suggest(oneConfirmed, 'feature/wide')).toBeUndefined()
    const onePriced = ledger(60, 60).map((r, i) => (!r.explore && i > 0 ? { ...r, usd: undefined } : r))
    expect(suggest(onePriced, 'feature/wide')).toBeUndefined()
  })
  test('the cheapest of the qualifying pairs is returned', async () => {
    const { suggest } = await A()
    const more = Array.from({ length: 60 }, (_, i) => explored(`H-${i}`, 'haiku', 'medium', true, 0.2 + (i % 2 ? 0.02 : -0.02)))
    expect(suggest([...ledger(60, 60), ...more], 'feature/wide')).toMatchObject({ alias: 'haiku', effort: 'medium' })
  })
  test('a pair whose lower bound is more than 5 points under the default\'s rate is not suggested', async () => {
    const { suggest } = await A()
    const worse = ledger(60, 60).map((r, i) => (r.explore && i % 10 === 0 ? { ...r, verdict: 'refuted', firstFailed: 'gate' } : r))
    expect(suggest(worse, 'feature/wide')).toBeUndefined()
  })
  test('cards refuted on scope, files, branch or pr are left out of the rate', async () => {
    const { suggest } = await A()
    const scoped = Array.from({ length: 20 }, (_, i) => ({ ...explored(`Z-${i}`, 'sonnet', 'low', false, 0.5), firstFailed: 'scope' }))
    const withScope = [...ledger(60, 60), ...scoped]
    expect(suggest(withScope, 'feature/wide')).toMatchObject({ alias: 'sonnet', effort: 'low', n: 60 })
  })
  test('a recent failure on the suggested pair withdraws it', async () => {
    const { suggest } = await A()
    const rows = ledger(60, 60)
    rows.push({ ...explored('E-late', 'sonnet', 'low', false, 0.5) })
    expect(suggest(rows, 'feature/wide')).toBeUndefined()
  })
  test('the Wilson 90% lower bound is the standard score interval', async () => {
    const { wilsonLower } = await A()
    expect(wilsonLower(24, 24)).toBeCloseTo(24 / (24 + 1.6449 ** 2), 3)
    expect(wilsonLower(0, 10)).toBe(0)
    expect(wilsonLower(5, 10)).toBeCloseTo(0.2693, 3)
    expect(wilsonLower(0, 0)).toBe(0)
  })
  test('the suggestion line names the pair, the class and the numbers', async () => {
    const { suggestionLine } = await A()
    expect(
      suggestionLine({ class: 'feature/wide', alias: 'sonnet', effort: 'low', n: 24, lowerBound: 0.91, defaultRate: 0.96, usdPerConfirmed: 0.52, defaultUsdPerConfirmed: 0.89 }),
    ).toBe('suggest sonnet/low for feature/wide (n 24, lower bound 91% vs default 96%, $0.52 vs $0.89 per confirmed card)')
  })
})

describe('MOD-275: the adaptive option', () => {
  test('off or suggest; apply is reserved and refused with a line saying it is not shipped yet', async () => {
    const { adaptiveMode, ADAPTIVE_MODES, APPLY_NOT_SHIPPED } = await A()
    expect(ADAPTIVE_MODES).toEqual(['off', 'suggest'])
    expect(adaptiveMode('off')).toBe('off')
    expect(adaptiveMode('suggest')).toBe('suggest')
    expect(adaptiveMode(' Suggest ')).toBe('suggest')
    expect(adaptiveMode('apply')).toBe('suggest')
    expect(adaptiveMode(undefined)).toBe('suggest')
    expect(APPLY_NOT_SHIPPED).toMatch(/apply is not shipped yet/)
  })
})

describe('MOD-491: the pair the adaptive rule would have applied is recorded, and how long it has held is read back', () => {
  const row = (task, alias, effort, pass, usd, over = {}) => ({
    kind: 'spawn', task, attempt: 1, tier: 'standard', alias, effort, class: 'feature/wide', effortSource: 'tier',
    verdict: pass ? 'consistent' : 'refuted', ...(pass ? {} : { firstFailed: 'gate' }), usd, ...over,
  })
  const explored = (task, alias, effort, pass, usd) => row(task, alias, effort, pass, usd, { effortSource: 'explore', explore: true, exploreFrom: 'sonnet/medium' })
  const ledger = (n, m = n) => [
    ...Array.from({ length: n }, (_, i) => row(`D-${i}`, 'sonnet', 'medium', true, 0.89 + (i % 2 ? 0.1 : -0.1))),
    ...Array.from({ length: m }, (_, i) => explored(`E-${i}`, 'sonnet', 'low', true, 0.5 + (i % 2 ? 0.05 : -0.05))),
  ]
  const input = (over = {}) => ({ mode: 'suggest', rows: ledger(60, 60), cls: 'feature/wide', attempt: 1, tier: 'standard', kind: 'feature', hasEffort: false, hasReason: false, ownPair: 'sonnet/medium', ...over })

  test('the red case: an eligible attempt-1 card whose class has a suggestion from its own pair gets that suggestion; with none it gets none', async () => {
    const { wouldApplyOf } = await A()
    expect(wouldApplyOf(input())).toBe('sonnet/low')
    expect(wouldApplyOf(input({ rows: ledger(60, 5) }))).toBe('none')
    expect(wouldApplyOf(input({ rows: [] }))).toBe('none')
  })
  test('undefined for off, attempt 2, hasEffort, hasReason, an economy tier, kind release, docs, spike and no class', async () => {
    const { wouldApplyOf } = await A()
    for (const over of [{ mode: 'off' }, { attempt: 2 }, { hasEffort: true }, { hasReason: true }, { tier: 'economy' }, { tier: 'premium' }, { kind: 'release' }, { kind: 'docs' }, { kind: 'spike' }, { cls: undefined }]) {
      expect(wouldApplyOf(input(over))).toBeUndefined()
    }
    expect(wouldApplyOf(input({ tier: 'frontier', ownPair: 'sonnet/medium' }))).toBe('sonnet/low')
  })
  test('none when the suggestion\'s default pair is not the pair the card runs on', async () => {
    const { wouldApplyOf } = await A()
    expect(wouldApplyOf(input({ ownPair: 'opus/high' }))).toBe('none')
  })

  describe('heldRun', () => {
    const DAY = 86_400_000
    const t0 = Date.UTC(2026, 10, 1)
    const sp = (task, wouldApply, day, over = {}) => ({ kind: 'spawn', task, attempt: 1, class: 'feature/wide', at: t0 + day * DAY, ...(wouldApply === undefined ? {} : { wouldApply }), ...over })
    const now = t0 + 10 * DAY

    test('no logged rows: undefined', async () => {
      const { heldRun } = await A()
      expect(heldRun([], 'feature/wide', now)).toBeUndefined()
      expect(heldRun([sp('A', undefined, 1), { kind: 'spawn', task: 'B', attempt: 2, wouldApply: 'x/y', class: 'feature/wide', at: t0 }], 'feature/wide', now)).toBeUndefined()
    })
    test('a trailing run of three cards on one pair after a none: cards 3, since the first of the three', async () => {
      const { heldRun } = await A()
      const rows = [sp('A', 'none', 1), sp('B', 'sonnet/low', 3), sp('C', 'sonnet/low', 5), sp('D', 'sonnet/low', 7)]
      expect(heldRun(rows, 'feature/wide', now)).toEqual({ pair: 'sonnet/low', since: t0 + 3 * DAY, cards: 3, days: 7 })
    })
    test('a last card of none: undefined', async () => {
      const { heldRun } = await A()
      expect(heldRun([sp('A', 'sonnet/low', 1), sp('B', 'none', 2)], 'feature/wide', now)).toBeUndefined()
    })
    test('a different pair earlier ends the run', async () => {
      const { heldRun } = await A()
      const r = heldRun([sp('A', 'haiku/low', 1), sp('B', 'sonnet/low', 2), sp('C', 'sonnet/low', 4)], 'feature/wide', now)
      expect(r).toMatchObject({ pair: 'sonnet/low', cards: 2, since: t0 + 2 * DAY })
    })
    test('two rows of one task count once (the earliest), and the spawn-event row and verdict row of one attempt count once', async () => {
      const { heldRun } = await A()
      const rows = [
        sp('A', 'sonnet/low', 1), sp('A', 'sonnet/low', 2),
        { event: 'spawn', task: 'B', attempt: 1, class: 'feature/wide', at: t0 + 3 * DAY, wouldApply: 'sonnet/low' },
        sp('B', 'sonnet/low', 3.5),
      ]
      expect(heldRun(rows, 'feature/wide', now)).toMatchObject({ cards: 2, since: t0 + 1 * DAY })
    })
    test('another class\'s rows are ignored, and a row with no class takes classOf', async () => {
      const { heldRun } = await A()
      const rows = [sp('A', 'sonnet/low', 1), sp('X', 'none', 5, { class: 'bug/narrow' }), sp('B', 'sonnet/low', 6, { class: undefined })]
      expect(heldRun(rows, 'feature/wide', now)).toMatchObject({ cards: 1, since: t0 + 1 * DAY })
      expect(heldRun(rows, 'feature/wide', now, task => (task === 'B' ? 'feature/wide' : undefined))).toMatchObject({ cards: 2 })
    })
  })
})
