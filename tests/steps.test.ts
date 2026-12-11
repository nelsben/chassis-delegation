// MOD-543: a running worker shows its step (the state line and /delegation), and its verdict row records what the hook saw of the run (`seen`).
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, usage, workerCall, composeInput, sessionStart, ROOT, SCRATCH, type RunAnswer } from './harness'
import { nativeRun } from './hookskit'

const WT = `${ROOT}-T-9`
const BRIEF = `${SCRATCH}/briefs/T-9.brief.md`
const HEADER = '[[brief v=1 task=T-9 subtask=main purpose=build tier=standard model=sonnet scope=a/**,tests/** forbid=b/** red_test="tests/a.test.ts: the new marks" gate=prettier spend=10 budget=3-attempts report=chassis.report.v1]]'
const REPORT = '[[report v=1 task=T-9 subtask=main branch=agent/mod/T-9 pr=none sha=1234abcd gate=pass files=a/x.ts]]'
const OPTIONS = { verdictVerbosity: 'full', gateMap: '{"prettier":"npx prettier --check {files}"}' } as never
const status = { command: 'delegation', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never

type Dollar = Parameters<NonNullable<Parameters<typeof test>[2]>>[0]
type On = Parameters<NonNullable<Parameters<typeof test>[2]>>[1]

/** The run answers: the worker's branch, else the native verifier's. */
const runOf = () => {
  const native = nativeRun({ gate: 0 })
  return (argv: string[]): RunAnswer | undefined => (argv[3] === 'rev-parse' && argv[4] === '--abbrev-ref' ? { exitCode: 0, stdout: 'agent/mod/T-9\n' } : native(argv))
}
/** The engine's tool, at the bottom of the stack. */
const bottom = (on: On): void => {
  ;(on as unknown as (n: string, h: unknown) => void)('tool.call', async () => ({ result: 'ok' }))
}
const ledgerRows = (w: { files: Map<string, string> }) => (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
/** The attempt's verdict row (the spawn row carries the verdict). */
const verdictRow = (w: { files: Map<string, string> }) => ledgerRows(w).find(r => r.kind === 'spawn')
const stateOf = async ($: Dollar): Promise<string> => (await $.prompt.compose(composeInput(['Agent', 'Read']))).sections.at(-1)?.text ?? ''
const runningLineOf = async ($: Dollar): Promise<string> => String((await $.command.run(status)).text).split('\n').find(l => l.startsWith('T-9 ')) ?? ''
const setup = async ($: Dollar, on: On, mode?: string, header = HEADER) => {
  const w = world(on, { files: { [BRIEF]: header + '\nbody' }, run: runOf(), agentId: 'agent-1', listAgents: true, model: 'claude-opus-4-7' })
  bottom(on)
  await $.session.start(sessionStart)
  await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.`, tool_use_id: 'toolu_A0000009', cwd: WT, ...(mode ? { permissionMode: mode } : {}) }))
  return w
}
const call = (w: Awaited<ReturnType<typeof setup>>, $: Dollar, input: Record<string, unknown>) => workerCall($ as never, w, 'agent-1', input)

/** The calls every test sends: 2 reads, a red-test write, a source write, two gates, a redirect outside, one into /tmp, a commit. */
const SENT = [
  { tool: 'Read', file_path: `${WT}/a/x.ts` },
  { tool: 'Grep', pattern: 'x' },
  { tool: 'Write', file_path: `${WT}/tests/a.test.ts` },
  { tool: 'Edit', file_path: `${WT}/a/x.ts` },
  { tool: 'Bash', command: 'npx prettier --check a/x.ts' },
  { tool: 'Bash', command: 'claude plugin test /x' },
  { tool: 'Bash', command: 'echo hi > /elsewhere/out.txt' },
  { tool: 'Bash', command: 'echo hi > /tmp/scratch.txt' },
  { tool: 'Bash', command: 'git commit -m x' },
]
const STEPS = ['started', 'started', 'red saved', 'building', 'gate run 1', 'gate run 2', 'gate run 2', 'gate run 2', 'committed']

describe('MOD-543: a running worker shows its step', () => {
  test('the state line ends with the step and /delegation shows it with the dollars against the ceiling', { options: OPTIONS }, async ($, on) => {
    const w = await setup($, on)
    expect(await stateOf($)).toMatch(/^- running: T-9 standard agent agent-1 since [^\n]*Z$/m)
    expect(await runningLineOf($)).toMatch(/^T-9 · 🔵 sonnet \(standard\) · running · \d+ min · \$\d+\.\d\d of \$10\.00$/)
    for (const [i, input] of SENT.entries()) {
      const r = await call(w, $, input)
      expect(r.seen && r.result.deny).toBeFalsy()
      await w.clock.advance(3001) // the state section is cached for 3 s
      const state = (await stateOf($)).split('\n').find(l => l.startsWith('- running: T-9')) ?? ''
      expect(state).toMatch(new RegExp(` · ${STEPS[i]}$`))
      expect(await runningLineOf($)).toMatch(new RegExp(`^T-9 · 🔵 sonnet \\(standard\\) · ${STEPS[i]} · \\d+ min · \\$\\d+\\.\\d\\d of \\$10\\.00$`))
    }
  })

  test('a worker that says it waits shows waiting; its next call shows its step again', { options: OPTIONS }, async ($, on) => {
    const w = await setup($, on)
    await call(w, $, SENT[0] as Record<string, unknown>)
    await $.turn.complete(turnInput('agent-1', 'The bench is running in the background.\n\nWaiting on the background job to finish.', undefined, 'turn-w1'))
    for (const a of w.agents) a.status = 'running' // the harness marks a turn's agent completed; the worker is back at work in the background
    await w.clock.advance(3001)
    expect((await stateOf($)).split('\n').find(l => l.startsWith('- running: T-9')) ?? '').toMatch(/ · waiting$/)
    await call(w, $, SENT[1] as Record<string, unknown>)
    await w.clock.advance(3001)
    const line = (await stateOf($)).split('\n').find(l => l.startsWith('- running: T-9')) ?? ''
    expect(line).toMatch(/ · started$/)
    expect(line).not.toMatch(/ · waiting$/)
  })

  test('a worker the hook saw no call from keeps its two lines, except the ceiling', { options: OPTIONS }, async ($, on) => {
    await setup($, on)
    const state = (await stateOf($)).split('\n').find(l => l.startsWith('- running: T-9')) ?? ''
    expect(state).toMatch(/^- running: T-9 standard agent agent-1 since \d{4}-\d\d-\d\d \d\d:\d\dZ$/)
    expect(await runningLineOf($)).toContain(' · running · ')
  })

  test('a brief with no spend ceiling shows no "of"', { options: OPTIONS }, async ($, on) => {
    await setup($, on, undefined, HEADER.replace(' spend=10', ''))
    expect(await runningLineOf($)).toMatch(/^T-9 · 🔵 sonnet \(standard\) · running · \d+ min · \$\d+\.\d\d$/)
  })
})

describe('MOD-543: the verdict row records what the hook saw', () => {
  const SEEN = { calls: 9, reads: 2, writes: 2, shell: 5, gateRuns: 2, commits: 1, outside: 1 }
  const run = async ($: Dollar, w: Awaited<ReturnType<typeof setup>>) => {
    for (const input of SENT) await call(w, $, input)
    await $.turn.complete(turnInput('agent-1', REPORT, usage('claude-sonnet-5-5', 500_000, 50_000)))
    return verdictRow(w)
  }

  test('seen holds the seven counts, each equal to what was sent; a redirect outside is not refused, one into /tmp counts nothing', { options: OPTIONS }, async ($, on) => {
    const w = await setup($, on)
    expect((await run($, w))?.seen).toEqual(SEEN)
  })

  test('a background start the worker makes rides seen as background', { options: OPTIONS }, async ($, on) => {
    const w = await setup($, on)
    for (const input of [...SENT, { tool: 'Bash', command: 'npm test', run_in_background: true }]) await call(w, $, input)
    await $.turn.complete(turnInput('agent-1', REPORT, usage('claude-sonnet-5-5', 500_000, 50_000)))
    expect(verdictRow(w)?.seen).toEqual({ ...SEEN, calls: 10, shell: 6, background: 1 })
  })

  test('a worker spawned in auto mode gives the same seen as the default mode', { options: OPTIONS }, async ($, on) => {
    const w = await setup($, on, 'auto')
    expect((await run($, w))?.seen).toEqual(SEEN)
  })

  test('a worker whose only call was its hand-back has no seen', { options: OPTIONS }, async ($, on) => {
    const w = await setup($, on)
    await call(w, $, { tool: 'SubagentHandback', message: REPORT })
    await $.turn.complete(turnInput('agent-1', REPORT, usage('claude-sonnet-5-5', 500_000, 50_000)))
    const rec = verdictRow(w)
    expect(rec).toMatchObject({ verdict: 'unverified' })
    expect(rec).not.toHaveProperty('seen')
  })

  test('a mod loaded after the attempt started marks seen partial', { options: OPTIONS }, async ($, on) => {
    const w = await setup($, on)
    await w.clock.advance(60_000)
    await $.session.start(sessionStart) // a reload: the session starts again with the worker running
    expect((await run($, w))?.seen).toEqual({ ...SEEN, partial: true })
  })

  test('nothing new is stored: the calls add the write log only, and the verdict adds the keys any verdict adds', { options: OPTIONS }, async ($, on) => {
    const w = await setup($, on)
    const kind = (k: string): string => k.replace(/agent-\d+|T-\d+[^.]*/g, '*')
    const before = new Set([...w.store.keys()].map(kind))
    for (const input of SENT) await call(w, $, input)
    const added = () => [...new Set([...w.store.keys()].map(kind))].filter(k => !before.has(k))
    expect(added()).toEqual(['delegation.writes.*'])
    await $.turn.complete(turnInput('agent-1', REPORT, usage('claude-sonnet-5-5', 500_000, 50_000)))
    expect(added()).toEqual(['delegation.writes.*', 'delegation.cost.*', 'delegation.recent.sess-1', 'delegation.posted.*', 'delegation.postedRow.*'])
  })
})
