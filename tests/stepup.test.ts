// MOD-551: a task that stops at its budget on gate failures is offered one attempt one tier up; the stop row carries the offer line, the judged record and its ledger row carry the offer. Engine tests.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, spawnInput, turnInput, commandInput, brainSpawn, ROOT, SCRATCH } from './harness'
import { budgetCount, type AttemptRecord } from '../hooks/lib/attempts'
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

describe('MOD-551: taking the offer with dispatch --step-up', () => {
  const tasksDir = `${ROOT}/agents/tasks`
  const OPTIONS = { briefDir: `${SCRATCH}/briefs`, verdictVerbosity: 'full' as const, gateMap: '{"check":"checker {outdir}"}' }
  const TOOL = 'mcp__chassis-delegation__dispatch'
  const OPS_OFFER = OFFER.replace(/T-4/g, 'OPS-1')
  const NO_OFFER = 'step-up refused: OPS-1 has no step-up on offer; the offer rides on a stop row'
  const USED = 'step-up refused: OPS-1 was already stepped up once; raise budget= in the brief to continue'
  const CARD = ['---', 'id: OPS-1', 'title: OPS-1', 'domain: ops', 'tier: standard', 'status: queued', 'repo: none', 'scope: [/out/hair/**]', 'forbid: []', 'red_test: none', 'gate: check', 'budget: 2-attempts', '---', '## Why', '', 'Outside the repo.', ''].join('\n')
  const NOREPO_REPORT = '[[report v=1 task=OPS-1 subtask=main branch=none pr=none sha=none gate=pass red=none files=none]]'
  const ofTask = (w: { store: Map<string, unknown> }) => records(w, 'OPS-1') as unknown as AttemptRecord[]
  const textOf = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
  const setup = (on: On) =>
    world(on, {
      files: { [`${tasksDir}/OPS-1-x.md`]: CARD },
      dirs: { [tasksDir]: ['OPS-1-x.md'] },
      trees: ['/out/hair'],
      run: argv => (argv[0] === 'checker' ? { exitCode: 1, stdout: 'checker: a file is wrong\n' } : undefined),
      store: { 'delegation.agentTypes': ['general-purpose', 'ops'] },
    })

  /** A card at budget 2 dispatched, spawned at standard, its gate red: the worker hands back, the main assistant resumes it, it hands back again; the stop row carries the offer. */
  const atTheStop = async ($: any, on: On) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    await brainSpawn($, String((await $.command.run(commandInput('OPS-1'))).text))
    await $.turn.complete(turnInput('agent-1', `Done.\n${NOREPO_REPORT}`))
    const sent = (await $.session.send({ to: 'agent-1', text: 'fix the gate', origin: { kind: 'model' } } as never)) as { isDelivered?: boolean }
    expect(sent.isDelivered).toBe(true)
    await $.turn.complete(turnInput('agent-1', `Done again.\n${NOREPO_REPORT}`))
    expect(rows(w).at(-1)).toContain(OPS_OFFER)
    expect(ofTask(w).map(r => r.tier)).toEqual(['standard', 'standard'])
    return w
  }

  test('--step-up after the stop row starts one attempt at frontier whose record carries stepUp; the budget count does not move', { options: OPTIONS }, async ($, on) => {
    const w = await atTheStop($, on)
    expect(budgetCount(ofTask(w), 'main')).toBe(2)
    const out = String((await $.command.run(commandInput('OPS-1 --step-up'))).text)
    expect(out).toContain('spawn: Agent')
    expect(ofTask(w).at(-1)).toMatchObject({ offer: 'taken' })
    await brainSpawn($, out, { tool_use_id: 'toolu_STEPUP001' })
    const held = ofTask(w)
    expect(held).toHaveLength(3)
    expect(held[2]).toMatchObject({ attempt: 3, kind: 'spawn', tier: 'frontier', stepUp: true })
    expect(held[2]?.explore).toBeUndefined()
    expect(held[1]).toMatchObject({ offer: 'taken', offerTier: 'frontier' })
    expect(budgetCount(held, 'main')).toBe(2)
  })

  test('the tool with stepUp true takes the same step and gives the same record', { options: OPTIONS }, async ($, on) => {
    const w = await atTheStop($, on)
    const out = textOf(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'OPS-1', stepUp: true } as never))
    expect(out).toContain('spawn: Agent')
    await brainSpawn($, out, { tool_use_id: 'toolu_STEPUP002' })
    const held = ofTask(w)
    expect(held[2]).toMatchObject({ attempt: 3, kind: 'spawn', tier: 'frontier', stepUp: true })
    expect(budgetCount(held, 'main')).toBe(2)
  })

  test('a second --step-up once the stepped-up attempt exists is refused with the second line', { options: OPTIONS }, async ($, on) => {
    const w = await atTheStop($, on)
    await brainSpawn($, String((await $.command.run(commandInput('OPS-1 --step-up'))).text), { tool_use_id: 'toolu_STEPUP003' })
    expect(ofTask(w)).toHaveLength(3)
    expect(String((await $.command.run(commandInput('OPS-1 --step-up'))).text)).toContain(USED)
    expect(textOf(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'OPS-1', stepUp: true } as never))).toContain(USED)
    expect(ofTask(w)).toHaveLength(3)
  })

  test('--step-up on a task with no offer is refused with the first line and starts nothing', { options: OPTIONS }, async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    const fresh = String((await $.command.run(commandInput('OPS-1 --step-up'))).text)
    expect(fresh).toContain(NO_OFFER)
    expect(fresh).not.toContain('spawn: Agent')
    await brainSpawn($, String((await $.command.run(commandInput('OPS-1'))).text))
    expect(textOf(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'OPS-1', stepUp: true } as never))).toContain(NO_OFFER)
    expect(ofTask(w)).toHaveLength(1)
  })

  test('a stepped-up attempt refuted on the gate gets the stop row with no offer line, and a resume to that worker is refused as at the budget', { options: OPTIONS }, async ($, on) => {
    const w = await atTheStop($, on)
    await brainSpawn($, String((await $.command.run(commandInput('OPS-1 --step-up'))).text), { tool_use_id: 'toolu_STEPUP005' })
    await $.turn.complete(turnInput('agent-2', `Done at frontier.\n${NOREPO_REPORT}`))
    const row = rows(w).at(-1) ?? ''
    expect(row.split('\n')[0]).toContain('next=stop — budget exhausted for OPS-1 (2 attempts)')
    expect(row).not.toContain('offer: ')
    expect(ofTask(w).at(-1)).toMatchObject({ stepUp: true, verdict: 'refuted' })
    expect(ofTask(w).at(-1)?.offer).toBeUndefined()
    const sent = (await $.session.send({ to: 'agent-2', text: 'fix the gate', origin: { kind: 'model' } } as never)) as { isDelivered?: boolean; reason?: string }
    expect(sent.isDelivered).toBe(false)
    expect(sent.reason).toContain('budget')
  })
})
