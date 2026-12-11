// MOD-590: a worker's turn stopped from outside is a labelled pause and is not asked for its report. Engine tests (the pure words are in tests/node/turnend.node.mjs).
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, spawnInput, turnInput, ROOT, SCRATCH } from './harness'
import { delivered, nativeRun, records } from './hookskit'
import { reportAskText } from '../hooks/lib/reportask'

const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
const REPORT = '[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=1234abcd gate=pass files=a/x.ts]]'
const PROMPT = `Your brief is the file ${BRIEF}.`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const ASK = reportAskText('T-4')
const GATE = { prettier: 'npx prettier --check {files}' }
const FULL = { options: { verdictVerbosity: 'full' } } as const
const AB = 'the turn was stopped from outside (interrupted); the mod cannot tell by whom'
const ABORTED_NOTE = `note: ${AB}`

const ledgerOf = (w: { files: Map<string, string> }) => (w.files.get(LEDGER) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
const pauseRows = (w: { files: Map<string, string> }) => ledgerOf(w).filter(r => r.task === 'T-4' && r.kind === 'pause')
const verdictRows = (w: { files: Map<string, string> }) => ledgerOf(w).filter(r => r.task === 'T-4' && typeof r.verdict === 'string')
const rows = (w: { appended: { type: string; text: string }[]; logs: string[] }) => [...w.appended.filter(a => a.type === 'user').map(a => a.text), ...w.logs].filter(t => t.startsWith('chassis-delegation: verdict='))
const asks = (w: { sent: { to: unknown; text: string }[] }) => w.sent.filter(m => m.text === ASK)
const boot = async ($: any, on: Parameters<typeof world>[0], early: string[] = ['reportAsk']) => {
  const w = world(on, { files: { [BRIEF]: HEADER + '\nbody', [REPO_FILE]: JSON.stringify({ gateMap: GATE, early }) }, run: nativeRun(), agentId: 'agent-4' })
  ;(on as unknown as (n: string, h: unknown) => void)('tool.call', async () => ({ result: 'ok' }))
  await $.session.start(sessionStart)
  await $.agent.spawn(spawnInput({ prompt: PROMPT }))
  return w
}
const ended = (answer: string, turnId: string, o: { isAborted?: boolean; reason?: string } = { isAborted: true, reason: 'aborted' }) => ({ ...(turnInput('agent-4', answer, undefined, turnId) as object), ...o }) as never

describe('MOD-590: a turn stopped from outside', () => {
  test('an aborted empty turn end is a pause: nothing sent to the worker, next=ask the person, the attempt stays 1, the ledger pause row says aborted', FULL, async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(ended('', 'turn-1'))
    expect(w.sent).toHaveLength(0)
    expect(asks(w)).toHaveLength(0)
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toBe('chassis-delegation: verdict=paused task=T-4 attempt=1/3 pause=1/2 next=ask the person — stopped from outside (interrupted)')
    expect(records(w, 'T-4')[0]).toMatchObject({ attempt: 1, verdict: 'pending' })
    expect(pauseRows(w)).toMatchObject([{ pause: 1, reason: 'stopped from outside (interrupted)', ended: 'aborted' }])
    expect(verdictRows(w)).toHaveLength(0)
  })

  test('after a background start it is not held as a wait: the paused row arrives', FULL, async ($, on) => {
    const w = await boot($, on)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'npm test', run_in_background: true, agentId: 'agent-4' } as never)
    await $.turn.complete(ended('', 'turn-1'))
    expect(delivered(w)).not.toContain('waiting on its own background job')
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain('verdict=paused')
    expect(rows(w)[0]).toContain('next=ask the person')
  })

  test('three aborted empty turn ends in one attempt: pause 1/2, pause 2/2, then a charged no-report row', FULL, async ($, on) => {
    const w = await boot($, on)
    for (let i = 1; i <= 3; i++) await $.turn.complete(ended('', `turn-${i}`))
    const r = rows(w)
    expect(r).toHaveLength(3)
    expect(r[0]).toContain('pause=1/2')
    expect(r[1]).toContain('pause=2/2')
    expect(r[2]).toContain('verdict=no-report')
    expect(r[2]?.split('\n')).toContain(ABORTED_NOTE)
    expect(r[2]).toContain('pause cap: pause 3 in attempt 1 is charged as an attempt')
    expect(r[2]).toContain('next=ask the person before resuming agent=agent-4')
    expect(asks(w)).toHaveLength(0)
    expect(verdictRows(w)).toMatchObject([{ attempt: 1, verdict: 'no-report', ended: 'aborted' }])
  })

  test('an aborted turn end that carries a report line is judged as today, with the note and ended on the ledger row', FULL, async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(ended(`Done.\n${REPORT}`, 'turn-1'))
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).not.toContain('verdict=paused')
    expect(rows(w)[0]?.split('\n')).toContain(ABORTED_NOTE)
    expect(verdictRows(w)).toMatchObject([{ attempt: 1, ended: 'aborted' }])
    expect(pauseRows(w)).toHaveLength(0)
  })
})

describe('MOD-590: a turn that ended on an error', () => {
  test('without reportAsk the row is no-report with the error note and the ledger row says error', FULL, async ($, on) => {
    const w = await boot($, on, [])
    await $.turn.complete(ended('I ran out', 'turn-1', { isAborted: false, reason: 'error' }))
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain('verdict=no-report')
    expect(rows(w)[0]?.split('\n')).toContain('note: the turn ended on an error (an API failure or the context limit)')
    expect(verdictRows(w)).toMatchObject([{ attempt: 1, verdict: 'no-report', ended: 'error' }])
  })

  test('with reportAsk the worker is asked, as today', FULL, async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(ended('I ran out', 'turn-1', { isAborted: false, reason: 'error' }))
    expect(asks(w)).toHaveLength(1)
    expect(rows(w)).toHaveLength(0)
  })
})

describe('MOD-590: an ordinary turn end', () => {
  test('writes no ended field and no note', FULL, async ($, on) => {
    const w = await boot($, on, [])
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT}`, undefined, 'turn-1'))
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).not.toContain('note: the turn')
    expect(verdictRows(w)).toHaveLength(1)
    expect('ended' in (verdictRows(w)[0] ?? {})).toBe(false)
  })
})
