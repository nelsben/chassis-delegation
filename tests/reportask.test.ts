// MOD-482: a briefed background worker whose turn ends with no report line is asked for it once (the repo file's early list names reportAsk), and the next turn end is judged. Engine tests (the pure decision is in tests/node/reportask.node.mjs).
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, usage, spawnInput, turnInput, ROOT, SCRATCH, type RunAnswer } from './harness'
import { delivered, nativeRun, records } from './hookskit'
import { reportAskText, REPORT_ASKED_NOTE } from '../hooks/lib/reportask'

const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
const SPEND_HEADER = HEADER.replace(' budget=', ' spend=2 budget=')
const REPORT = '[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=1234abcd gate=pass files=a/x.ts]]'
const PAUSE = '[[pause v=1 task=T-4 reason=my render]]'
const PROMPT = `Your brief is the file ${BRIEF}.`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const SONNET = 'claude-sonnet-5-5'
const ASK = reportAskText('T-4')
const GATE = { prettier: 'npx prettier --check {files}' }
const repoFile = (early: string[] = ['reportAsk']) => JSON.stringify({ gateMap: GATE, early })
const FULL = { options: { verdictVerbosity: 'full' } } as const

const ledgerOf = (w: { files: Map<string, string> }) => (w.files.get(LEDGER) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
const raised = (w: { files: Map<string, string> }) => ledgerOf(w).filter(r => r.kind === 'reminder' && r.event === 'raised' && r.name === 'reportAsk')
const outcomes = (w: { files: Map<string, string> }) => ledgerOf(w).filter(r => r.kind === 'reminder' && r.event === 'outcome' && r.name === 'reportAsk')
const verdictRows = (w: { files: Map<string, string> }) => ledgerOf(w).filter(r => r.task === 'T-4' && typeof r.verdict === 'string')
const rows = (w: { appended: { type: string; text: string }[]; logs: string[] }) => [...w.appended.filter(a => a.type === 'user').map(a => a.text), ...w.logs].filter(t => t.startsWith('chassis-delegation: verdict='))
const asks = (w: { sent: { to: unknown; text: string }[] }) => w.sent.filter(m => m.text === ASK)
const files = (header = HEADER, early?: string[] | null) => ({ [BRIEF]: header + '\nbody', ...(early === null ? {} : { [REPO_FILE]: repoFile(early) }) })
const boot = async ($: any, on: Parameters<typeof world>[0], o: { header?: string; early?: string[] | null; extra?: Parameters<typeof world>[1] } = {}) => {
  const w = world(on, { files: files(o.header, o.early), run: nativeRun(), agentId: 'agent-4', ...o.extra })
  await $.session.start(sessionStart)
  await $.agent.spawn(spawnInput({ prompt: PROMPT }))
  return w
}
const KEY = (w: { store: Map<string, unknown> }) => [...w.store.keys()].find(k => k.startsWith('delegation.spawn.')) ?? ''

describe('MOD-482: the report ask', () => {
  test('early names reportAsk: plain text gets one message, no verdict; the next turn end with a report line is judged, the ledger row carries reportAsked and the outcome says followed', FULL, async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.'))
    expect(asks(w)).toHaveLength(1)
    expect(asks(w)[0]?.to).toBe('agent-4')
    expect(rows(w)).toHaveLength(0)
    expect(verdictRows(w)).toHaveLength(0)
    expect(records(w, 'T-4')[0]).toMatchObject({ attempt: 1, verdict: 'pending' })
    expect(raised(w)).toHaveLength(1)
    expect(raised(w)[0]).toMatchObject({ kind: 'reminder', event: 'raised', name: 'reportAsk', audience: 'worker', task: 'T-4', subtask: 'main', attempt: 1, agentId: 'agent-4' })
    expect(outcomes(w)).toHaveLength(0)
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT}`, undefined, 'turn-2'))
    expect(asks(w)).toHaveLength(1)
    expect(rows(w)).toHaveLength(1)
    expect(verdictRows(w)).toHaveLength(1)
    expect(verdictRows(w)[0]).toMatchObject({ attempt: 1, reportAsked: true })
    expect(outcomes(w)).toMatchObject([{ kind: 'reminder', event: 'outcome', name: 'reportAsk', followed: true, rid: raised(w)[0]?.rid }])
  })

  test('the same worker ending twice with plain text: one ask, then a no-report row holding the note line, a ledger row with reportAsked and an outcome that says not followed', FULL, async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(turnInput('agent-4', 'All done.'))
    await $.turn.complete(turnInput('agent-4', 'Really done.', undefined, 'turn-2'))
    expect(asks(w)).toHaveLength(1)
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain(' verdict=no-report ')
    expect(rows(w)[0]?.split('\n')).toContain(REPORT_ASKED_NOTE)
    expect(verdictRows(w)).toMatchObject([{ attempt: 1, verdict: 'no-report', reportAsked: true }])
    expect(outcomes(w)).toMatchObject([{ name: 'reportAsk', followed: false, rid: raised(w)[0]?.rid }])
    // a third turn end asks nothing and writes no second outcome
    await $.turn.complete(turnInput('agent-4', 'Again.', undefined, 'turn-3'))
    expect(asks(w)).toHaveLength(1)
    expect(outcomes(w)).toHaveLength(1)
  })

  test('the quiet form of the row carries the note line too', async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(turnInput('agent-4', 'All done.'))
    await $.turn.complete(turnInput('agent-4', 'Really done.', undefined, 'turn-2'))
    expect(delivered(w).split('\n')).toContain(REPORT_ASKED_NOTE)
  })

  test('a pause line at the next turn end is followed', async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(turnInput('agent-4', 'Started the render.'))
    expect(asks(w)).toHaveLength(1)
    await $.turn.complete(turnInput('agent-4', `Waiting.\n${PAUSE}`, undefined, 'turn-2'))
    expect(outcomes(w)).toMatchObject([{ name: 'reportAsk', followed: true }])
    expect(verdictRows(w)).toHaveLength(0)
  })

  test('without the name in early: no message, and the no-report row is written at the first turn end, as today', FULL, async ($, on) => {
    const w = await boot($, on, { early: [] })
    await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.'))
    expect(w.sent).toHaveLength(0)
    expect(raised(w)).toHaveLength(0)
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain(' verdict=no-report ')
    expect(rows(w)[0]).not.toContain('asked once')
    expect(verdictRows(w)[0]).not.toHaveProperty('reportAsked')
  })

  test('with no repo file at all: the same', FULL, async ($, on) => {
    const w = await boot($, on, { early: null })
    await $.turn.complete(turnInput('agent-4', 'All done.'))
    expect(w.sent).toHaveLength(0)
    expect(verdictRows(w)).toMatchObject([{ verdict: 'no-report' }])
  })

  test('a turn end with a report line is judged at once and asks nothing', FULL, async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT}`))
    expect(w.sent).toHaveLength(0)
    expect(raised(w)).toHaveLength(0)
    expect(verdictRows(w)).toHaveLength(1)
    expect(verdictRows(w)[0]).not.toHaveProperty('reportAsked')
  })

  test('a turn end where the spend wrap-up was delivered: the wrap-up goes, the ask does not', async ($, on) => {
    const w = await boot($, on, { header: SPEND_HEADER })
    await $.turn.complete(turnInput('agent-4', 'working', usage(SONNET, 600_000, 100_000))) // $2.20 of a $2 ceiling
    expect(w.sent.filter(m => m.text.includes('wrap up'))).toHaveLength(1)
    expect(asks(w)).toHaveLength(0)
    expect(raised(w)).toHaveLength(0)
    expect(records(w, 'T-4')[0]).toMatchObject({ attempt: 1, verdict: 'pending' })
  })

  test('a turn end held as a wait: no ask', async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(turnInput('agent-4', 'The bench is running in the background.\n\nWaiting on the background job to finish.'))
    expect(w.sent).toHaveLength(0)
    expect(raised(w)).toHaveLength(0)
    expect(records(w, 'T-4')[0]).toMatchObject({ attempt: 1, verdict: 'pending' })
  })

  test('a turn end after a background start: no ask', async ($, on) => {
    const w = world(on, { files: files(), run: nativeRun(), agentId: 'agent-4' })
    ;(on as unknown as (n: string, h: unknown) => void)('tool.call', async () => ({ result: 'ok' }))
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: PROMPT }))
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'npm test', run_in_background: true, agentId: 'agent-4' } as never)
    await $.turn.complete(turnInput('agent-4', 'Gate started.'))
    expect(asks(w)).toHaveLength(0)
    expect(raised(w)).toHaveLength(0)
    expect(records(w, 'T-4')[0]).toMatchObject({ attempt: 1, verdict: 'pending' })
  })

  test('an ask that is not delivered: the turn end is judged as today, nothing is raised and the attempt is not marked asked', FULL, async ($, on) => {
    const sends: string[] = []
    const w = world(on, { files: files(), run: nativeRun(), agentId: 'agent-4', skip: ['session.send'] })
    ;(on as unknown as (n: string, h: unknown) => void)('session.send', (_$: unknown, e: { text: string }) => (sends.push(e.text), { isDelivered: false, reason: 'agent busy' }))
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: PROMPT }))
    await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.'))
    expect(sends).toEqual([ASK])
    expect(raised(w)).toHaveLength(0)
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain(' verdict=no-report ')
    expect(rows(w)[0]).not.toContain('asked once')
    expect(verdictRows(w)[0]).not.toHaveProperty('reportAsked')
    expect(w.debugLogs.some(l => l.includes('report ask not delivered'))).toBe(true)
  })

  test('an ask whose send throws: the turn end is judged as today', FULL, async ($, on) => {
    const w = world(on, { files: files(), run: nativeRun(), agentId: 'agent-4', skip: ['session.send'] })
    ;(on as unknown as (n: string, h: unknown) => void)('session.send', () => {
      throw new Error('send broke')
    })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: PROMPT }))
    await $.turn.complete(turnInput('agent-4', 'All done.'))
    expect(raised(w)).toHaveLength(0)
    expect(verdictRows(w)).toMatchObject([{ verdict: 'no-report' }])
    expect(w.debugLogs.some(l => l.includes('report ask not'))).toBe(true)
  })

  test('the ask is not an attempt: the attempt number and the task attempt count are the same before and after', async ($, on) => {
    const w = await boot($, on)
    const before = records(w, 'T-4').map(r => [r.attempt, r.kind, r.verdict])
    const spawnBefore = w.store.get(KEY(w)) as { attempt: number }
    await $.turn.complete(turnInput('agent-4', 'All done.'))
    expect(asks(w)).toHaveLength(1)
    expect(records(w, 'T-4').map(r => [r.attempt, r.kind, r.verdict])).toEqual(before)
    const spawnAfter = w.store.get(KEY(w)) as { attempt: number; reportAsked?: number }
    expect(spawnAfter.attempt).toBe(spawnBefore.attempt)
    expect(spawnAfter.reportAsked).toBe(1)
  })

  test('after a reload (the stored spawn record is all that is left) a second plain turn end is not asked again', FULL, async ($, on) => {
    const w = await boot($, on)
    // the state a reload leaves: the stored record says attempt 1 was asked; the mod holds nothing else of the ask
    w.store.set(KEY(w), { ...(w.store.get(KEY(w)) as object), reportAsked: 1 })
    await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.'))
    expect(asks(w)).toHaveLength(0)
    expect(raised(w)).toHaveLength(0)
    expect(rows(w)[0]?.split('\n')).toContain(REPORT_ASKED_NOTE)
    expect(verdictRows(w)).toMatchObject([{ verdict: 'no-report', reportAsked: true }])
    expect(outcomes(w)).toHaveLength(0) // the waiting list is memory only: a reload leaves the raise with no outcome
  })

  test('the ask is written to the stored spawn record when it is delivered', async ($, on) => {
    const w = await boot($, on)
    expect((w.store.get(KEY(w)) as { reportAsked?: number }).reportAsked).toBeUndefined()
    await $.turn.complete(turnInput('agent-4', 'All done.'))
    expect((w.store.get(KEY(w)) as { reportAsked?: number }).reportAsked).toBe(1)
  })
})

describe('MOD-482: a hand-back closed as done is not asked', () => {
  const WT = `${ROOT}-T-4`
  const MB = 'b'.repeat(40)
  /** The worker's repo answered from memory; `refs` the exit of a branch lookup (0 present, 1 absent). */
  const repo = (refs: () => number) => {
    let head = ''
    return (argv: string[]): RunAnswer | undefined => {
      if (argv[0] === 'npx') return { exitCode: 0, stdout: '' }
      if (argv[0] !== 'git') return undefined
      const sub = argv.slice(3)
      const last = sub[sub.length - 1] ?? ''
      if (sub[0] === 'rev-parse' && last.startsWith('refs/')) return { exitCode: refs(), stdout: refs() === 0 ? `${head}\n` : '' }
      if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) {
        head = last.slice(0, -'^{commit}'.length).padEnd(40, '0')
        return { exitCode: 0, stdout: `${head}\n` }
      }
      if (sub[0] === 'rev-parse' && sub[1] === '--verify') return { exitCode: 0, stdout: `${last === 'origin/main' ? MB : head}\n` }
      if (sub[0] === 'merge-base' && sub[1] === '--is-ancestor') return { exitCode: last === 'origin/main' ? 1 : 0, stdout: '' }
      if (sub[0] === 'merge-base') return { exitCode: 0, stdout: `${MB}\n` }
      if (sub[0] === 'diff') return { exitCode: 0, stdout: 'A\ta/x.ts\n' }
      return undefined
    }
  }

  test('a task whose earlier attempt is retired as merged: the late plain hand-back gets the closed row and no ask', async ($, on) => {
    const w = world(on, { files: files(), dirs: { [WT]: [] }, run: repo(() => 0), agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT}`))
    expect(records(w, 'T-4')[0]).toMatchObject({ attempt: 1 })
    expect(records(w, 'T-4')[0]?.verdict).not.toBe('pending')
    w.store.set(`delegation.tasks.T-4@${ROOT}`, records(w, 'T-4').map(r => ({ ...r, retired: 'merged' })))
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT, tool_use_id: 'toolu_02AGAIN' }))
    await $.turn.complete(turnInput('agent-2', 'Late plain text.'))
    expect(w.sent).toHaveLength(0)
    expect(raised(w)).toHaveLength(0)
    expect(delivered(w)).toContain('hand-back after the task closed (merged)')
  })

  test('a hand-back whose worktree folder and branch are gone: closed, no ask', async ($, on) => {
    const w = world(on, { files: files(), run: repo(() => 1), agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'Done.'))
    expect(w.sent).toHaveLength(0)
    expect(raised(w)).toHaveLength(0)
    expect(delivered(w)).toContain('hand-back after the task closed (branch gone)')
  })
})
