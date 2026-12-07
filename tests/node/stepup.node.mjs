// MOD-551: a task that stops at its budget on gate, red or sha failures only is offered one attempt one tier up. Pure.
import { test, expect, describe } from './kit.mjs'

const A = () => import('../../hooks/lib/attempts.ts')
const rec = (over = {}) => ({ task: 'T-1', subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'refuted', firstFailed: 'gate', at: 1, ...over })

describe('MOD-551: stepUpOffer', () => {
  test('two attempts refuted on the gate at standard offer frontier', async () => {
    const { stepUpOffer } = await A()
    expect(stepUpOffer([rec(), rec({ attempt: 2 })], 'main')).toBe('frontier')
  })
  test('the same two with one refuted on scope give no offer', async () => {
    const { stepUpOffer } = await A()
    expect(stepUpOffer([rec(), rec({ attempt: 2, firstFailed: 'scope' })], 'main')).toBe(undefined)
  })
  test('a sha or red refute escalates too', async () => {
    const { stepUpOffer } = await A()
    expect(stepUpOffer([rec({ firstFailed: 'sha' }), rec({ attempt: 2, firstFailed: 'red' })], 'main')).toBe('frontier')
  })
  test('a no-report among the counted attempts gives no offer', async () => {
    const { stepUpOffer } = await A()
    expect(stepUpOffer([rec({ verdict: 'no-report', firstFailed: undefined }), rec({ attempt: 2 })], 'main')).toBe(undefined)
  })
  test('an over-spend among the counted attempts gives no offer', async () => {
    const { stepUpOffer } = await A()
    expect(stepUpOffer([rec({ verdict: 'over-spend', firstFailed: undefined }), rec({ attempt: 2 })], 'main')).toBe(undefined)
  })
  test('a last tier of frontier or premium gives no offer', async () => {
    const { stepUpOffer } = await A()
    expect(stepUpOffer([rec({ tier: 'frontier', alias: 'opus' }), rec({ attempt: 2, tier: 'frontier', alias: 'opus' })], 'main')).toBe(undefined)
    expect(stepUpOffer([rec({ tier: 'premium', alias: 'fable' })], 'main')).toBe(undefined)
  })
  test('a task that already has a record carrying stepUp gets no offer', async () => {
    const { stepUpOffer } = await A()
    expect(stepUpOffer([rec(), rec({ attempt: 2, stepUp: true, tier: 'frontier', alias: 'opus' }), rec({ attempt: 3, verdict: 'refuted', firstFailed: 'gate', tier: 'frontier', alias: 'opus' })], 'main')).toBe(undefined)
  })
  test('a confirmed failed gate counts as a gate failure', async () => {
    const { stepUpOffer } = await A()
    expect(stepUpOffer([rec({ verdict: 'consistent', reportGate: 'fail', firstFailed: undefined }), rec({ attempt: 2, verdict: 'consistent', reportGate: 'fail', firstFailed: undefined })], 'main')).toBe('frontier')
  })
  test('no counted attempt gives no offer', async () => {
    const { stepUpOffer } = await A()
    expect(stepUpOffer([], 'main')).toBe(undefined)
  })
})

describe('MOD-551: the step-up command and tool', () => {
  test('--step-up alone and the tool stepUp give the same parsed value', async () => {
    const { parseDispatchArgs, parseDispatchTool } = await import('../../hooks/lib/dispatch.ts')
    const cmd = parseDispatchArgs('BE-101 --step-up')
    expect(cmd).toEqual({ id: 'BE-101', dryRun: false, base: 'origin/main', stepUp: true })
    expect(parseDispatchTool({ task: 'BE-101', stepUp: true })).toEqual(cmd)
  })
  test('--step-up with any other option is refused by both parsers', async () => {
    const { parseDispatchArgs, parseDispatchTool, STEP_UP_ALONE } = await import('../../hooks/lib/dispatch.ts')
    expect(STEP_UP_ALONE).toBe('--step-up takes no other option')
    expect(parseDispatchArgs('BE-101 --step-up --dry-run').error).toBe(STEP_UP_ALONE)
    expect(parseDispatchArgs('BE-101 --step-up --base origin/main').error).toBe(STEP_UP_ALONE)
    expect(parseDispatchArgs('BE-101 --step-up --verify 96014e3b').error).toBe(STEP_UP_ALONE)
    expect(parseDispatchTool({ task: 'BE-101', stepUp: true, dryRun: true }).error).toBe(STEP_UP_ALONE)
    expect(parseDispatchTool({ task: 'BE-101', stepUp: true, verify: '96014e3b' }).error).toBe(STEP_UP_ALONE)
  })
  test('the offer goes to the stepped-up attempt only once, and a taken offer plans it', async () => {
    const { stepUpRefusal, stepUpPlanned, stepUpLine } = await import('../../hooks/lib/attempts.ts')
    const counted = [rec(), rec({ attempt: 2, offer: 'step-up', offerTier: 'frontier' })]
    expect(stepUpRefusal([rec()], 'main')).toBe('no-offer')
    expect(stepUpRefusal(counted, 'main')).toBe(undefined)
    expect(stepUpPlanned(counted, 'main')).toBe(undefined)
    const taken = [rec(), rec({ attempt: 2, offer: 'taken', offerTier: 'frontier' })]
    expect(stepUpPlanned(taken, 'main')).toBe('frontier')
    const stepped = [...taken, rec({ attempt: 3, tier: 'frontier', alias: 'opus', stepUp: true })]
    expect(stepUpRefusal(stepped, 'main')).toBe('used')
    expect(stepUpPlanned(stepped, 'main')).toBe(undefined)
    expect(stepUpLine('frontier', 'BE-101')).toBe('offer: one more attempt at frontier, once for this task and not counted against the budget: dispatch task=BE-101 stepUp=true (or /dispatch BE-101 --step-up)')
  })
})
