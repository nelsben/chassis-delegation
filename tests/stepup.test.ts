// MOD-551: a task that stops at its budget on gate failures is offered one attempt one tier up; the stop row carries the offer line, the judged record and its ledger row carry the offer. Engine tests.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, spawnInput, turnInput, ROOT, SCRATCH } from './harness'
import { records, nativeRun } from './hookskit'

const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=2-attempts report=chassis.report.v1]]'
const PROMPT = `Your brief is the file ${BRIEF}.`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const GATE = { prettier: 'npx prettier --check {files}' }
const REPORT = (sha: string, files = 'a/x.ts', gate = 'pass') => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=${gate} files=${files}]]`
const FULL = { options: { verdictVerbosity: 'full' } } as const
const OFFER = 'offer: one more attempt at frontier, once for this task and not counted against the budget: dispatch task=T-4 stepUp=true (or /dispatch T-4 --step-up)'

type On = Parameters<typeof world>[0]

const rows = (w: { appended: { type: string; text: string }[]; logs: string[] }) => [...w.appended.filter(a => a.type === 'user').map(a => a.text), ...w.logs].filter(t => t.startsWith('chassis-delegation: verdict='))
const ledgerOf = (w: { files: Map<string, string> }) => (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)

/** Two attempts at budget 2, both refuted on the gate at standard: the worker hands back, the main assistant sends the resume, the worker hands back again at a new sha. */
const twoAttemptsRefuted = async ($: any, on: On) => {
  const w = world(on, {
    files: { [BRIEF]: HEADER + '\nbody', [REPO_FILE]: JSON.stringify({ gateMap: GATE, early: [] }) },
    run: nativeRun(),
    agentId: 'agent-4',
  })
  await $.session.start(sessionStart)
  await $.agent.spawn(spawnInput({ prompt: PROMPT }))
  await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
  const sent = (await $.session.send({ to: 'agent-4', text: 'fix the gate', origin: { kind: 'model' } } as never)) as { isDelivered?: boolean }
  expect(sent.isDelivered).toBe(true)
  await $.turn.complete(turnInput('agent-4', 'Done again.\n' + REPORT('5678efgh')))
  return w
}

describe('MOD-551: the step-up offer on the stop row', () => {
  test('a stop row for gate failures at the budget carries the offer line, naming frontier', FULL, async ($, on) => {
    const w = await twoAttemptsRefuted($, on)
    const row = rows(w).at(-1) ?? ''
    expect(row.split('\n')[0]).toContain('next=stop — budget exhausted for T-4 (2 attempts)')
    expect(row).toContain(OFFER)
    expect(row).not.toContain('by the mod')
  })

  test('the judged record and its ledger row carry the offer and its tier', FULL, async ($, on) => {
    const w = await twoAttemptsRefuted($, on)
    expect(records(w, 'T-4').at(-1)).toMatchObject({ attempt: 2, kind: 'resume', verdict: 'refuted', offer: 'step-up', offerTier: 'frontier' })
    expect(ledgerOf(w).at(-1)).toMatchObject({ offer: 'step-up', offerTier: 'frontier' })
  })
})
