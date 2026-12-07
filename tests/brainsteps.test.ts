// MOD-555 (#810): a ledger row's brain stamp includes the model requests of the brain's turn in progress.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, stepInput, usage, spawnInput, turnInput, SCRATCH, ROOT } from './harness'
import { brainTurn } from '../hooks/lib/brain'
import { round4 } from '../hooks/lib/cost'

describe('MOD-555: the brain stamp moves inside a turn', () => {
  const FABLE = 'claude-fable-5-1'
  const BRAIN_KEY = 'delegation.brain.0'
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const REPORT = '[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=1234abcd gate=pass files=a/x.ts]]'
  const mainTurn = (u: ReturnType<typeof usage>) => ({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer', usage: u }) as never
  const u0 = usage(FABLE, 100_000, 10_000)
  const s1 = usage(FABLE, 50_000, 2_000)
  const s2 = usage(FABLE, 70_000, 3_000)
  const rowsOf = (w: { files: Map<string, string> }) => (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
  const judged = (w: { files: Map<string, string> }) => rowsOf(w).filter(r => r.event !== 'spawn' && typeof r.verdict === 'string')
  const spawned = (w: { files: Map<string, string> }) => rowsOf(w).filter(r => r.event === 'spawn')
  type Brain = { usd: number; turns: number }
  const brainOf = (r: Record<string, unknown> | undefined) => r?.brain as Brain

  /** A world whose bottom step hook answers with the usage in `box.next` (null when unset). */
  function build(on: Parameters<typeof world>[0]) {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, agentId: 'agent-4', model: FABLE, skip: ['turn.step'] })
    const box: { next: ReturnType<typeof usage> | null } = { next: null }
    ;(on as unknown as (n: string, h: unknown) => void)('turn.step', async function* (_$: unknown, e: { turnId: string; index: number }) {
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'tool_use', usage: box.next }
    })
    return { w, box }
  }

  test('two main-loop steps with a usage, then a spawn and its hand-back in the same turn: both rows carry the stored usd plus the steps', async ($, on) => {
    const { w, box } = build(on)
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(u0))
    const stored = w.store.get(BRAIN_KEY) as { usd: number; turns: number }
    expect(stored.turns).toBe(1)
    w.storeSets = {}
    w.usageCalls = 0
    box.next = s1
    for await (const chunk of $.turn.step(stepInput(undefined, 'medium'))) void chunk
    box.next = s2
    for await (const chunk of $.turn.step(stepInput(undefined, 'medium'))) void chunk
    expect(w.storeSets[BRAIN_KEY] ?? 0).toBe(0)
    expect(w.usageCalls).toBe(0)
    const steps = brainTurn(brainTurn(undefined, s1, 'medium', 1), s2, 'medium', 1)
    expect(steps.usd).toBeGreaterThan(0)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', REPORT))
    const want = round4(stored.usd + steps.usd)
    expect(spawned(w)).toHaveLength(1)
    expect(brainOf(spawned(w)[0]).usd).toBe(want)
    expect(brainOf(spawned(w)[0]).turns).toBe(1)
    expect(judged(w)).toHaveLength(1)
    expect(brainOf(judged(w)[0]).usd).toBe(want)
    expect(brainOf(judged(w)[0]).turns).toBe(1)
    expect(w.storeSets[BRAIN_KEY] ?? 0).toBe(0)
  })

  test('the turn then ends with its usage: the next stamped row has the stored usd (the steps are not counted twice) and turns 2', async ($, on) => {
    const { w, box } = build(on)
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(u0))
    box.next = s1
    for await (const chunk of $.turn.step(stepInput(undefined, 'medium'))) void chunk
    box.next = s2
    for await (const chunk of $.turn.step(stepInput(undefined, 'medium'))) void chunk
    await $.turn.complete(mainTurn(usage(FABLE, 120_000, 5_000)))
    const stored = w.store.get(BRAIN_KEY) as { usd: number; turns: number }
    expect(stored.turns).toBe(2)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', REPORT))
    expect(brainOf(judged(w)[0]).usd).toBe(round4(stored.usd))
    expect(brainOf(judged(w)[0]).turns).toBe(2)
  })

  test('a subagent step adds nothing to the stamp', async ($, on) => {
    const { w, box } = build(on)
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(u0))
    const stored = w.store.get(BRAIN_KEY) as { usd: number }
    box.next = s1
    for await (const chunk of $.turn.step(stepInput('agent-9', 'medium'))) void chunk
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', REPORT))
    expect(brainOf(judged(w)[0]).usd).toBe(round4(stored.usd))
  })

  test('a main-loop step whose result has usage null adds nothing', async ($, on) => {
    const { w, box } = build(on)
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(u0))
    const stored = w.store.get(BRAIN_KEY) as { usd: number }
    box.next = null
    for await (const chunk of $.turn.step(stepInput(undefined, 'medium'))) void chunk
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', REPORT))
    expect(brainOf(judged(w)[0]).usd).toBe(round4(stored.usd))
  })

  test('a step with a usage before the first finished turn still gives no stamp', async ($, on) => {
    const { w, box } = build(on)
    await $.session.start(sessionStart)
    box.next = s1
    for await (const chunk of $.turn.step(stepInput(undefined, 'medium'))) void chunk
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', REPORT))
    expect('brain' in (judged(w)[0] ?? {})).toBe(false)
  })
})
