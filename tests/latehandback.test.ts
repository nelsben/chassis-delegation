// MOD-554: a judged worker that hands back again at the commit already judged leaves one row and a `late` mark; no verdict changes. Engine tests; the pure parts are in tests/node/latehandback.node.mjs.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, spawnInput, turnInput, mainTurn, ROOT, SCRATCH, type RunAnswer } from './harness'
import { delivered, records, isVerifyStart, nativeRun, MB } from './hookskit'
import { reportAskText } from '../hooks/lib/reportask'

const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
const PROMPT = `Your brief is the file ${BRIEF}.`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const SHA = '1234abcd'
const REPORT = (sha = SHA) => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=pass files=a/x.ts]]`
const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
const OPTS = { options: { ...GM, wakeOnVerdict: true } } as const
const ROW = (sha: string, report: boolean) =>
  `chassis-delegation: T-4 handed back again at the judged commit ${sha} with ${report ? 'a' : 'no'} report line: nothing was judged again. To judge it again: dispatch task=T-4 verify=${sha} (or /dispatch T-4 --verify ${sha})`
const ledgerOf = (w: { files: Map<string, string> }) => (w.files.get(LEDGER) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
const lateRows = (w: { files: Map<string, string> }) => ledgerOf(w).filter(r => r.kind === 'late')
const appendedLate = (w: { appended: { text: string }[]; logs: string[] }) => delivered(w).split('\n').filter(l => l.includes('handed back again at the judged commit'))
const KEY = (w: { store: Map<string, unknown> }) => [...w.store.keys()].find(k => k.startsWith('delegation.spawn.')) ?? ''
const verifyStarts = (w: { runs: { argv: string[] }[] }) => w.runs.filter(r => isVerifyStart(r.argv)).length

/** The verifier's repo: origin/main is not an ancestor, so the verdict is a plain consistent. */
const repo = () => {
  const base = nativeRun({ gate: 0 })
  return (argv: string[]): RunAnswer | undefined => (argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? { exitCode: argv.at(-1) === 'origin/main' ? 1 : 0, stdout: '' } : base(argv))
}

/** A worker judged consistent at turn `turn-agent-4`, the clock a second on. */
const judged = async ($: any, on: Parameters<typeof world>[0]) => {
  const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: repo(), agentId: 'agent-4' })
  await $.agent.spawn(spawnInput({ prompt: PROMPT }))
  await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT()))
  await w.clock.advance(1000)
  return w
}
const again = ($: any, text: string, turn: string) => $.turn.complete(turnInput('agent-4', text, undefined, turn))

describe('MOD-554: a judged worker hands back again at the judged commit', () => {
  test('a later turn with a new turn id that ends with a report line naming the judged sha leaves one row that says handed back again at the judged commit, and its record carries late', OPTS, async ($, on) => {
    const w = await judged($, on)
    const verifiesBefore = verifyStarts(w)
    const before = records(w, 'T-4')[0] as Record<string, unknown>
    await again($, 'Done again.\n' + REPORT(), 'turn-2')
    expect(appendedLate(w)).toEqual([ROW(SHA, true)])
    const after = records(w, 'T-4')
    expect(after).toHaveLength(1)
    expect(after[0]).toMatchObject({ attempt: 1, verdict: 'consistent', sha: SHA, late: 'report' })
    expect(typeof after[0]?.lateAt).toBe('number')
    expect(after[0]?.verdict).toBe(before.verdict)
    expect(after[0]?.sha).toBe(before.sha)
    expect(lateRows(w)).toHaveLength(1)
    expect(lateRows(w)[0]).toMatchObject({ kind: 'late', task: 'T-4', subtask: 'main', attempt: 1, sha: SHA, late: 'report', agentId: 'agent-4' })
    expect(lateRows(w)[0]).not.toHaveProperty('verdict')
    expect(typeof lateRows(w)[0]?.at).toBe('number')
    expect(verifyStarts(w)).toBe(verifiesBefore)
    expect((w.store.get(KEY(w)) as { attempt: number }).attempt).toBe(1)
  })

  test('a verdict judged from git: the same row, the mark, a ledger row that carries judgedFrom, no second verify', { options: { ...GM, wakeOnVerdict: true, early: ['reportAsk', 'gitVerify'] } as never }, async ($, on) => {
    const HEAD = 'abcdef1' + '2'.repeat(33)
    const WT = `${ROOT}-T-4`
    const gitRun = (argv: string[]): RunAnswer | undefined => {
      if (argv[0] === 'npx') return { exitCode: 0, stdout: '' }
      if (argv[0] !== 'git') return undefined
      const sub = argv.slice(3)
      const last = sub[sub.length - 1] ?? ''
      if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref') return { exitCode: 0, stdout: 'agent/frontend/T-4\n' }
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
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody', [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: { prettier: 'npx prettier --check {files}' }, early: ['reportAsk', 'gitVerify'] }) }, dirs: { [WT]: [] }, run: gitRun, agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.'))
    expect(w.sent.filter(m => m.text === reportAskText('T-4'))).toHaveLength(1)
    await $.turn.complete(turnInput('agent-4', 'Really done.', undefined, 'turn-2'))
    expect(records(w, 'T-4')[0]).toMatchObject({ judgedFrom: 'git', sha: HEAD, verdict: 'consistent' })
    await w.clock.advance(1000)
    const verifiesBefore = verifyStarts(w)
    await again($, `Done.\n${REPORT(HEAD.slice(0, 7))}`, 'turn-3')
    expect(appendedLate(w)).toEqual([ROW(HEAD, true)])
    expect(records(w, 'T-4')).toHaveLength(1)
    expect(records(w, 'T-4')[0]).toMatchObject({ verdict: 'consistent', judgedFrom: 'git', late: 'report' })
    expect(lateRows(w)).toHaveLength(1)
    expect(lateRows(w)[0]).toMatchObject({ judgedFrom: 'git', sha: HEAD, late: 'report' })
    expect(verifyStarts(w)).toBe(verifiesBefore)
  })

  test('a report naming a newer sha is a resume attempt as today: no late mark, no late row', OPTS, async ($, on) => {
    const w = await judged($, on)
    await again($, 'More.\n' + REPORT('9999999'), 'turn-2')
    expect(records(w, 'T-4').map(r => [r.attempt, r.kind])).toEqual([
      [1, 'spawn'],
      [2, 'resume'],
    ])
    for (const r of records(w, 'T-4')) expect(r).not.toHaveProperty('late')
    expect(lateRows(w)).toHaveLength(0)
    expect(appendedLate(w)).toHaveLength(0)
  })

  test('a third turn end at the judged sha, with another new turn id, adds no row and no ledger row', OPTS, async ($, on) => {
    const w = await judged($, on)
    await again($, 'Done again.\n' + REPORT(), 'turn-2')
    const shown = w.appended.length
    const submitted = w.submitted.length
    await again($, 'And again.\n' + REPORT(), 'turn-3')
    expect(w.appended.length).toBe(shown)
    expect(appendedLate(w)).toHaveLength(1)
    expect(w.submitted.length).toBe(submitted)
    expect(lateRows(w)).toHaveLength(1)
    expect(records(w, 'T-4')).toHaveLength(1)
  })

  test('no message from the main assistant since the verdict: the row is appended and no turn of the main assistant starts', OPTS, async ($, on) => {
    const w = await judged($, on)
    const submitted = w.submitted.length
    await again($, 'Done again.\n' + REPORT(), 'turn-2')
    expect(appendedLate(w)).toHaveLength(1)
    expect(w.submitted.length).toBe(submitted)
  })

  test('a message delivered to the worker after a consistent verdict, then a turn end with no report line: the row says with no report line, late is none, and the main assistant is woken with the row', OPTS, async ($, on) => {
    const w = await judged($, on)
    const submitted = w.submitted.length
    expect(((await $.session.send({ to: 'agent-4', text: 'status?', origin: { kind: 'model' } } as never)) as { isDelivered?: boolean }).isDelivered).toBe(true)
    await w.clock.advance(1000)
    await again($, 'Noted, I changed nothing.', 'turn-2')
    expect(appendedLate(w)).toEqual([ROW(SHA, false)])
    expect(records(w, 'T-4')).toHaveLength(1)
    expect(records(w, 'T-4')[0]).toMatchObject({ verdict: 'consistent', sha: SHA, late: 'none' })
    expect(lateRows(w)).toHaveLength(1)
    expect(lateRows(w)[0]).toMatchObject({ late: 'none' })
    expect(w.submitted.length).toBe(submitted + 1)
    expect(w.submitted.at(-1)?.text).toContain(ROW(SHA, false))
  })

  test('a message delivered to the worker, then the main assistant\'s turn ends, then the worker ends with no report line and a new turn id: the row, late is none, and the main assistant is woken', OPTS, async ($, on) => {
    const w = await judged($, on)
    const submitted = w.submitted.length
    await $.session.send({ to: 'agent-4', text: 'status?', origin: { kind: 'model' } } as never)
    await w.clock.advance(1000)
    await $.turn.complete(mainTurn())
    await w.clock.advance(1000)
    await again($, 'Noted, I changed nothing.', 'turn-2')
    expect(appendedLate(w)).toEqual([ROW(SHA, false)])
    expect(records(w, 'T-4')[0]).toMatchObject({ verdict: 'consistent', late: 'none' })
    expect(w.submitted.length).toBe(submitted + 1)
    expect(w.submitted.at(-1)?.text).toContain(ROW(SHA, false))
  })

  test('a reviewed attempt can still hand back late: the reviewer\'s hand-back is recorded, then a new turn with a report line at the judged sha leaves the row and late is report', { options: { ...GM, wakeOnVerdict: true, review: 'on' } as never }, async ($, on) => {
    const w = await judged($, on)
    await $.agent.spawn(spawnInput({ prompt: '[[review-of v=1 task=T-4 subtask=main attempt=1 worker=agent-4 sha=1234abcd handback=transcript]]\nReview it.', tool_use_id: 'toolu_REVIEW01' }))
    await $.turn.complete(turnInput('agent-2', 'confirmed: a/x.ts gains the parser — a/x.ts:12\n[[review v=1 task=T-4 attempt=1 sha=1234abcd confirmed=1 refuted=0 unverifiable=0]]'))
    expect(ledgerOf(w).some(r => r.kind === 'review')).toBe(true)
    await w.clock.advance(1000)
    await again($, 'Done again.\n' + REPORT(), 'turn-2')
    expect(appendedLate(w)).toEqual([ROW(SHA, true)])
    expect(records(w, 'T-4').find(r => r.kind === 'spawn')).toMatchObject({ late: 'report' })
    expect(lateRows(w)).toHaveLength(1)
  })

  test('today (a): a second turn end with the same turn id as the judged one leaves nothing', OPTS, async ($, on) => {
    const w = await judged($, on)
    await again($, 'Done again.\n' + REPORT(), 'turn-agent-4')
    expect(appendedLate(w)).toHaveLength(0)
    expect(lateRows(w)).toHaveLength(0)
    expect(records(w, 'T-4')[0]).not.toHaveProperty('late')
  })

  test('today (b): a later turn end with no report line and no message since the verdict leaves nothing', OPTS, async ($, on) => {
    const w = await judged($, on)
    await again($, 'Noted, I changed nothing.', 'turn-2')
    expect(appendedLate(w)).toHaveLength(0)
    expect(lateRows(w)).toHaveLength(0)
    expect(records(w, 'T-4')[0]).not.toHaveProperty('late')
  })

  test('today (c): a later turn end whose text says the worker waits leaves nothing', OPTS, async ($, on) => {
    const w = await judged($, on)
    await $.session.send({ to: 'agent-4', text: 'status?', origin: { kind: 'model' } } as never)
    await w.clock.advance(1000)
    await again($, 'Waiting for the background job to finish.', 'turn-2')
    expect(appendedLate(w)).toHaveLength(0)
    expect(lateRows(w)).toHaveLength(0)
    expect(records(w, 'T-4')[0]).not.toHaveProperty('late')
  })

  test('today (d): a spawn judged with no turn id recorded leaves nothing', OPTS, async ($, on) => {
    const w = await judged($, on)
    const { verdictTurn: _t, ...rest } = w.store.get(KEY(w)) as Record<string, unknown>
    w.store.set(KEY(w), rest)
    await again($, 'Done again.\n' + REPORT(), 'turn-2')
    expect(appendedLate(w)).toHaveLength(0)
    expect(lateRows(w)).toHaveLength(0)
    expect(records(w, 'T-4')[0]).not.toHaveProperty('late')
  })
})
