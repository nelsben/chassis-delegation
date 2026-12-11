// MOD-553: a worker whose turn the host ended with its permission-check stop is recorded as blocked by the environment, not charged as a no-report. Engine tests; the pure parts are in tests/node/hoststop.node.mjs.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, spawnInput, turnInput, ROOT, SCRATCH, type RunAnswer } from './harness'
import { delivered, nativeRun, records, MB } from './hookskit'
import { budgetCount } from '../hooks/lib/attempts'
import { reportAskText } from '../hooks/lib/reportask'

const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=2-attempts report=chassis.report.v1]]'
const PROMPT = `Your brief is the file ${BRIEF}.`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const WT = `${ROOT}-T-4`
const BRANCH = 'agent/frontend/T-4'
const HEAD = 'abcdef1' + '2'.repeat(33)
const GATE = { prettier: 'npx prettier --check {files}' }
const FULL = { options: { verdictVerbosity: 'full' } } as const
const FULL_GATE = { options: { verdictVerbosity: 'full', gateMap: '{"prettier":"npx prettier --check {files}"}' } } as const
const ASK = reportAskText('T-4')
const STOP = 'Auto mode is unavailable: the permission check gave no verdict ten times in a row, so this call was not run.'
const BLOCKED = "blocked by environment: the host's permission check ended the turn"
const REPORT = (sha: string) => `[[report v=1 task=T-4 subtask=main branch=${BRANCH} pr=none sha=${sha} gate=pass files=a/x.ts]]`

// a worker's transcript: the prompt, then one Bash call per result text (the user row carries the result; the assistant row's call carries it too)
const call = (id: string, text: string) => [
  { role: 'assistant', text: '', toolUses: [{ tool_use_id: id, tool: 'Bash', input: { command: 'ls' }, text }] },
  { role: 'user', text: '', toolUses: [], toolResults: [{ tool_use_id: id, text, isError: false }] },
]
const run = (prompt: string, ...results: string[]) => [{ role: 'user', text: prompt, toolUses: [] }, ...results.flatMap((t, i) => call(`toolu_${i}`, t))]
const stopped = () => run(PROMPT, 'src ok', STOP)

const ledgerOf = (w: { files: Map<string, string> }) => (w.files.get(LEDGER) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
const verdictRows = (w: { files: Map<string, string> }) => ledgerOf(w).filter(r => r.task === 'T-4' && typeof r.verdict === 'string')
const raised = (w: { files: Map<string, string> }) => ledgerOf(w).filter(r => r.kind === 'reminder' && r.event === 'raised' && r.name === 'reportAsk')
const rows = (w: { appended: { type: string; text: string }[]; logs: string[] }) => [...w.appended.filter(a => a.type === 'user').map(a => a.text), ...w.logs].filter(t => t.startsWith('chassis-delegation: verdict='))
const asks = (w: { sent: { to: unknown; text: string }[] }) => w.sent.filter(m => m.text === ASK)
const repoFile = (early: string[]) => JSON.stringify({ gateMap: GATE, early })

type Over = { early?: string[]; transcript?: unknown[]; run?: (argv: string[]) => RunAnswer | undefined; cwd?: string }
const boot = async ($: any, on: Parameters<typeof world>[0], o: Over = {}) => {
  const w = world(on, {
    files: { [BRIEF]: HEADER + '\nbody', ...(o.early ? { [REPO_FILE]: repoFile(o.early) } : {}) },
    dirs: { [WT]: [] },
    run: o.run ?? nativeRun(),
    agentId: 'agent-4',
    ...(o.transcript !== undefined ? { transcripts: { 'agent-4': o.transcript } } : {}),
  })
  await $.session.start(sessionStart)
  await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: o.cwd ?? WT }))
  return w
}

describe('MOD-553: the host ended the worker turn', () => {
  test('the last tool result is the stop and the turn ends with an empty answer: the row says blocked by environment and resume agent, the attempt carries blocked and is not counted', FULL, async ($, on) => {
    const w = await boot($, on, { transcript: stopped() })
    await $.turn.complete(turnInput('agent-4', ''))
    const got = rows(w)
    expect(got).toHaveLength(1)
    const lines = got[0]?.split('\n') ?? []
    expect(lines[0]).toContain(BLOCKED)
    expect(lines[0]).toContain('next=resume agent=agent-4')
    expect(lines[0]).toContain("when the host's permission check answers again (attempt 1 is not counted)")
    const blocked = `${BLOCKED} (${STOP.slice(0, 80)})`
    expect(lines).toContain(`note: ${blocked}; the host ended the worker's turn before it could report, so nothing was judged`)
    const recs = records(w, 'T-4')
    expect(recs).toHaveLength(1)
    expect(recs[0]).toMatchObject({ attempt: 1, verdict: 'unverified', blocked })
    expect(budgetCount(recs as never, 'main')).toBe(0)
    expect(verdictRows(w)).toHaveLength(1)
    expect(w.sent).toHaveLength(0)
  })

  test('the one-line form says the same', async ($, on) => {
    const w = await boot($, on, { transcript: stopped() })
    await $.turn.complete(turnInput('agent-4', ''))
    expect(delivered(w)).toContain(BLOCKED)
    expect(delivered(w)).toContain('resume agent=agent-4')
  })

  test('early names reportAsk: the worker is sent nothing, the record has no reportAsked, no reminder is raised, and the row is written', FULL, async ($, on) => {
    const w = await boot($, on, { early: ['reportAsk'], transcript: stopped() })
    await $.turn.complete(turnInput('agent-4', 'I could not run the last command.'))
    expect(asks(w)).toHaveLength(0)
    expect(w.sent).toHaveLength(0)
    expect(raised(w)).toHaveLength(0)
    expect([...w.store.values()].some(v => (v as { reportAsked?: unknown } | null)?.reportAsked !== undefined)).toBe(false)
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain(BLOCKED)
    expect(records(w, 'T-4')[0]).toHaveProperty('blocked')
  })

  test('after that row a message to the worker is a resume attempt; its hand-back with a report line is judged on it, one of the budget of 2 used', FULL_GATE, async ($, on) => {
    ;(on as unknown as (n: string, o: unknown, h: unknown) => void)('tool.call', { tool: 'SendMessage' }, async () => ({ result: 'queued' }))
    const w = await boot($, on, { transcript: stopped(), run: nativeRun({ gate: 0 }) })
    await $.turn.complete(turnInput('agent-4', ''))
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'SendMessage', to: 'agent-4', message: 'go on' } as never)
    expect(records(w, 'T-4').map(r => [r.attempt, r.kind])).toEqual([[1, 'spawn'], [2, 'resume']])
    w.transcripts.set('agent-4', [...stopped(), { role: 'user', text: 'go on', toolUses: [] }, { role: 'assistant', text: 'Done.', toolUses: [] }])
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT('1234abcd')}`, undefined, 'turn-2'))
    const got = rows(w)
    expect(got).toHaveLength(2)
    // the row names the attempt's number (2); the blocked attempt 1 is not counted, so one of the budget's 2 is used
    expect(got[1]?.split('\n')[0]).toContain('verdict=consistent task=T-4 attempt=2/2')
    expect(budgetCount(records(w, 'T-4') as never, 'main')).toBe(1)
    expect(records(w, 'T-4').map(r => [r.attempt, r.verdict])).toEqual([[1, 'unverified'], [2, 'consistent']])
  })

  test('(a) an ordinary last tool result and no report line: a no-report as today', FULL, async ($, on) => {
    const w = await boot($, on, { transcript: run(PROMPT, STOP, 'src ok') })
    await $.turn.complete(turnInput('agent-4', 'All done.'))
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain(' verdict=no-report ')
    expect(rows(w)[0]).not.toContain(BLOCKED)
    expect(records(w, 'T-4')[0]).not.toHaveProperty('blocked')
  })

  test('(a) the same with reportAsk named: the worker is asked as today', FULL, async ($, on) => {
    const w = await boot($, on, { early: ['reportAsk'], transcript: run(PROMPT, STOP, 'src ok') })
    await $.turn.complete(turnInput('agent-4', 'All done.'))
    expect(asks(w)).toHaveLength(1)
    expect(rows(w)).toHaveLength(0)
  })

  test('(b) the stop is an earlier result of the run and an ordinary result follows it: a no-report as today', FULL, async ($, on) => {
    const w = await boot($, on, { transcript: run(PROMPT, 'src ok', STOP, 'src ok again') })
    await $.turn.complete(turnInput('agent-4', ''))
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain(' verdict=no-report ')
    expect(rows(w)[0]).not.toContain(BLOCKED)
  })

  test('(c) the stop ends an earlier run, before the last prompt row, and the current run has none: a no-report as today', FULL, async ($, on) => {
    const w = await boot($, on, { transcript: [...run(PROMPT, 'src ok', STOP), ...run('go on', 'src ok')] })
    await $.turn.complete(turnInput('agent-4', ''))
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain(' verdict=no-report ')
    expect(rows(w)[0]).not.toContain(BLOCKED)
  })

  test('(d) the turn text holds a report line and the last tool result is the stop: judged from the report line as today', FULL_GATE, async ($, on) => {
    const w = await boot($, on, { transcript: stopped(), run: nativeRun({ gate: 0 }) })
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT('1234abcd')}`))
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain('verdict=consistent task=T-4 attempt=1/2')
    expect(rows(w)[0]).not.toContain(BLOCKED)
    expect(records(w, 'T-4')[0]).not.toHaveProperty('blocked')
  })

  test('(e) the transcript cannot be read (a deny): a no-report as today', FULL, async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(turnInput('agent-4', ''))
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain(' verdict=no-report ')
    expect(rows(w)[0]).not.toContain(BLOCKED)
  })

  test('an ad hoc spawn whose transcript ends on the stop is never recorded as blocked', FULL, async ($, on) => {
    const w = world(on, { files: {}, run: nativeRun(), agentId: 'agent-9', transcripts: { 'agent-9': run('look around', STOP) } })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: 'look around' }))
    await $.turn.complete(turnInput('agent-9', ''))
    expect(rows(w)).toHaveLength(0)
    expect(delivered(w)).not.toContain(BLOCKED)
  })

  test('a worker asked once, ending again with no report, the stop last and a commit past the base: judged from git as today, not blocked', FULL, async ($, on) => {
    const git = (argv: string[]): RunAnswer | undefined => {
      if (argv[0] === 'npx') return { exitCode: 0, stdout: 'a/x.ts: not formatted\n' }
      if (argv[0] !== 'git') return undefined
      const sub = argv.slice(3)
      const last = sub[sub.length - 1] ?? ''
      if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref') return { exitCode: 0, stdout: `${BRANCH}\n` }
      if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) return { exitCode: 0, stdout: `${HEAD}\n` }
      if (sub[0] === 'rev-parse' && last === 'origin/main') return { exitCode: 0, stdout: `${MB}\n` }
      if (sub[0] === 'rev-parse') return { exitCode: 0, stdout: `${HEAD}\n` }
      if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${MB}\n` }
      if (sub[0] === 'merge-base' && last === 'origin/main') return { exitCode: 1, stdout: '' }
      if (sub[0] === 'diff') return { exitCode: 0, stdout: sub.includes('--name-status') ? 'M\ta/x.ts\n' : 'a/x.ts\n' }
      if (sub[0] === 'log') return { exitCode: 0, stdout: `${'3'.repeat(40)}\n` }
      if (sub[0] === 'status') return { exitCode: 0, stdout: '' }
      return undefined
    }
    const w = await boot($, on, { early: ['reportAsk', 'gitVerify'], run: git })
    await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.')) // no transcript yet: asked once
    expect(asks(w)).toHaveLength(1)
    w.transcripts.set('agent-4', stopped())
    await $.turn.complete(turnInput('agent-4', '', undefined, 'turn-2'))
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain('judged from git')
    expect(rows(w)[0]).not.toContain('blocked by environment')
    expect(verdictRows(w)).toMatchObject([{ attempt: 1, verdict: 'consistent', judgedFrom: 'git' }])
  })
})
