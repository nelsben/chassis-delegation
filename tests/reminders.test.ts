// MOD-527: each of the four limited reminders writes one raised row when it is appended; two in one turn give one row and one hold.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, composeInput, usage, ROOT, HOME, NOW, SCRATCH, spawnInput, turnInput, bandProps, type RunAnswer } from './harness'
import { delivered, nativeRun } from './hookskit'
import { markMerged } from '../hooks/lib/mergecmd'

const FABLE = 'claude-fable-5-1'
const MIN = 60_000
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const BASH = './bench.sh --scene 3 --frames 600 --out /tmp/one.csv'
const FRESH = 'start a fresh session at the next phase boundary'
const DRIVE = 'bench.sh --scene 3'
const EDIT = 'the brain edited hooks/lib/a.ts itself'
const NOTE = 'write the review note'

const mainTurn = (u: ReturnType<typeof usage>) => ({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer', usage: u }) as never
const passed = () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never
const ledgerOf = (w: { files: Map<string, string> }) => (w.files.get(LEDGER) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
const raised = (w: { files: Map<string, string> }, name?: string) => ledgerOf(w).filter(r => r.kind === 'reminder' && r.event === 'raised' && (name === undefined || r.name === name))
const outcomes = (w: { files: Map<string, string> }, name?: string) => ledgerOf(w).filter(r => r.kind === 'reminder' && r.event === 'outcome' && (name === undefined || r.name === name))
const count = (w: { appended: { text: string }[] }, part: string) => w.appended.filter(a => a.text.includes(part)).length
const edit = { tool: 'Edit', file_path: `${ROOT}/hooks/lib/a.ts`, old_string: 'a', new_string: 'b' } as never
const startTurn = ($: { turn: { start: (e: never) => Promise<unknown> } }, id: string) => $.turn.start({ text: '', turnId: id } as never)
const bashThrice = async ($: { tool: { call: (e: never) => Promise<unknown> } }) => {
  for (let i = 0; i < 3; i++) await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: BASH } as never)
}
/** A fable brain at 510K context: the repeat-command row, the fresh-session row and the own-edit row can each be due. */
const fableWorld = (on: Parameters<typeof world>[0], extra: Parameters<typeof world>[1] = {}) => {
  const w = world(on, { model: FABLE, ...extra })
  w.context = { window: 1_000_000, percent: 51 }
  on('tool.call', { tool: 'Bash' }, passed)
  on('tool.call', { tool: 'Edit' }, passed)
  return w
}
const shownRow = { options: { delegateOnly: 'warn' } }

describe('MOD-527: each limited reminder writes one raised row', () => {
  test('driveWarn', async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await bashThrice($ as never)
    expect(count(w, DRIVE)).toBe(1)
    const rows = raised(w, 'driveWarn')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'reminder', event: 'raised', name: 'driveWarn', audience: 'brain', sessionId: 'sess-1' })
    expect(typeof rows[0]?.rid).toBe('string')
    expect(typeof rows[0]?.at).toBe('number')
    for (const k of ['task', 'subtask', 'attempt', 'agentId']) expect(k in (rows[0] ?? {})).toBe(false)
  })

  test('freshSession', async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 510_000, 0)))
    expect(count(w, FRESH)).toBe(1)
    expect(raised(w, 'freshSession')).toHaveLength(1)
    await startTurn($, 'turn-2')
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 520_000, 0)))
    expect(count(w, FRESH)).toBe(1)
    expect(raised(w, 'freshSession')).toHaveLength(1)
  })

  test('brainEdit: one a turn, one raised row each', shownRow, async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)
    expect(count(w, EDIT)).toBe(1)
    expect(raised(w, 'brainEdit')).toHaveLength(1)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    await startTurn($, 'turn-2')
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)
    expect(count(w, EDIT)).toBe(2)
    // two raises of one reminder in one session are two rows
    expect(raised(w, 'brainEdit')).toHaveLength(2)
    expect(new Set(raised(w).map(r => r.rid)).size).toBe(2)
  })

  const BC = `${HOME}/.claude/harness/breadcrumbs/sess-1.jsonl`
  const crumbs = Array.from({ length: 40 }, (_, i) => `{"ts":${i},"kind":"correction","detail":"x"}`).join('\n') + '\n'
  const verdict = (task: string, at: number) => ({ task, attempt: 1, verdict: 'consistent', line: `${task} consistent`, at })
  const notesWorld = (on: Parameters<typeof world>[0]) =>
    world(on, { files: { [BC]: crumbs }, listAgents: true, store: { 'delegation.recent.sess-1': [verdict('T-1', NOW - 40 * MIN), verdict('T-2', NOW - 30 * MIN)] } })
  const mainDone = { answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer' } as never

  test('notesPrompt', async ($, on) => {
    const w = notesWorld(on)
    await $.session.start(sessionStart)
    await $.turn.complete(mainDone)
    await w.clock.advance(20 * MIN)
    expect(count(w, NOTE)).toBe(1)
    const rows = raised(w, 'notesPrompt')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'reminder', event: 'raised', name: 'notesPrompt', audience: 'brain' })
  })
})

describe('MOD-527: two limited reminders in one turn', () => {
  test('driveWarn then brainEdit: one row appended, one raised row, the edit row waits and its flag stays unset', shownRow, async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await bashThrice($ as never)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)
    expect(count(w, DRIVE)).toBe(1)
    expect(count(w, EDIT)).toBe(0)
    expect(ledgerOf(w).filter(r => r.kind === 'reminder')).toHaveLength(1)
    expect(raised(w, 'driveWarn')).toHaveLength(1)
    expect(w.debugLogs.filter(l => l.includes('reminder brainEdit held'))).toHaveLength(1)
    // due again at its next chance: the next turn
    await startTurn($, 'turn-2')
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)
    expect(count(w, EDIT)).toBe(1)
    expect(raised(w, 'brainEdit')).toHaveLength(1)
  })

  test('brainEdit then driveWarn: the repeat-command row waits and its warned flag stays unset, so the next run speaks', shownRow, async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)
    await bashThrice($ as never)
    expect(count(w, EDIT)).toBe(1)
    expect(count(w, DRIVE)).toBe(0)
    expect(raised(w)).toHaveLength(1)
    expect(w.debugLogs.filter(l => l.includes('reminder driveWarn held')).length).toBeGreaterThan(0)
    await startTurn($, 'turn-2')
    await bashThrice($ as never)
    expect(count(w, DRIVE)).toBe(1)
    expect(raised(w, 'driveWarn')).toHaveLength(1)
  })

  test('driveWarn then freshSession at the turn end: the fresh-session row is held, then appended at the next turn end it is due', async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await bashThrice($ as never)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 510_000, 0)))
    expect(count(w, DRIVE)).toBe(1)
    expect(count(w, FRESH)).toBe(0)
    expect(raised(w)).toHaveLength(1)
    expect(w.store.has('delegation.freshSession.sess-1')).toBe(false)
    expect(w.debugLogs.filter(l => l.includes('reminder freshSession held'))).toHaveLength(1)
    await startTurn($, 'turn-2')
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 520_000, 0)))
    expect(count(w, FRESH)).toBe(1)
    expect(w.store.get('delegation.freshSession.sess-1')).toBe(true)
    expect(raised(w, 'freshSession')).toHaveLength(1)
    expect(raised(w)).toHaveLength(2)
  })

  test('freshSession shown at the turn end holds the review-note prompt after it; the next turn lets it through', async ($, on) => {
    const BC = `${HOME}/.claude/harness/breadcrumbs/sess-1.jsonl`
    const crumbs = Array.from({ length: 40 }, (_, i) => `{"ts":${i},"kind":"correction","detail":"x"}`).join('\n') + '\n'
    const verdict = (task: string, at: number) => ({ task, attempt: 1, verdict: 'consistent', line: `${task} consistent`, at })
    const w = world(on, { model: FABLE, files: { [BC]: crumbs }, listAgents: true, store: { 'delegation.recent.sess-1': [verdict('T-1', NOW - 40 * MIN)] } })
    w.context = { window: 1_000_000, percent: 51 }
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 510_000, 0)))
    await w.clock.advance(20 * MIN)
    expect(count(w, FRESH)).toBe(1)
    expect(count(w, NOTE)).toBe(0)
    expect(raised(w)).toHaveLength(1)
    expect(w.debugLogs.some(l => l.includes('reminder notesPrompt held'))).toBe(true)
    await startTurn($, 'turn-2')
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 520_000, 0)))
    await w.clock.advance(20 * MIN)
    expect(count(w, NOTE)).toBe(1)
    expect(raised(w, 'notesPrompt')).toHaveLength(1)
  })
})

describe('MOD-527: the ledgerFile option', () => {
  test('off: the reminder is still shown and no row is written', { options: { ledgerFile: false } }, async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 510_000, 0)))
    expect(count(w, FRESH)).toBe(1)
    expect(w.files.has(LEDGER)).toBe(false)
    expect(delivered(w)).toContain(FRESH)
  })
})

// ---- MOD-528: the five reminders that are not limited ---------------------------------------------
const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
const WAITING = 'The bench is running in the background.\n\nWaiting on the background job to finish.'
const WAIT_OPTS = { wakeOnVerdict: true, waitStallMin: 20 }
const gitAnswers = (argv: string[]): RunAnswer | undefined => (argv[0] === 'npx' ? { exitCode: 0, stdout: '' } : undefined)

describe('MOD-528: spendWarn', () => {
  const SONNET = 'claude-sonnet-5-5'
  const SPEND_HEADER = HEADER.replace(' budget=', ' spend=2 budget=')
  const spendWorld = (on: Parameters<typeof world>[0]) => {
    const w = world(on, { files: { [BRIEF]: SPEND_HEADER + '\nbody' }, run: nativeRun(), agentId: 'agent-4' })
    ;(on as unknown as (n: string, h: unknown) => void)('tool.call', async () => ({ result: 'ok' }))
    return w
  }

  test('a worker\'s spend warning writes one raised row named spendWarn with the worker\'s task, attempt and agent id', { options: { gateMap: '{"prettier":"npx prettier --check {files}"}' } }, async ($, on) => {
    const w = spendWorld(on)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'working', usage(SONNET, 600_000, 100_000))) // $2.20 of a $2 ceiling
    expect(count(w, 'spend warning') + count(w, 'wrap up')).toBeGreaterThan(0)
    const rows = raised(w, 'spendWarn')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'reminder', event: 'raised', name: 'spendWarn', audience: 'worker', task: 'T-4', subtask: 'main', attempt: 1, agentId: 'agent-4' })
    // a second turn over the ceiling does not warn again: one raise per warning
    await $.turn.complete(turnInput('agent-4', 'more', usage(SONNET, 100_000, 0), 'turn-2'))
    expect(raised(w, 'spendWarn')).toHaveLength(1)
    // the brain's copy of the warning is a result row, not a reminder: nothing else is raised
    expect(raised(w)).toHaveLength(1)
  })

  // ---- MOD-529: the outcome of the spend warning ----
  const GATE = { options: { gateMap: '{"prettier":"npx prettier --check {files}"}' } }
  const REPORT = '[[report v=1 task=T-4 subtask=main branch=b pr=none sha=abc1234 gate=pass files=a]]'
  const warned = async ($: any, on: Parameters<typeof world>[0]) => {
    const w = spendWorld(on)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'working', usage(SONNET, 600_000, 100_000)))
    expect(raised(w, 'spendWarn')).toHaveLength(1)
    return w
  }

  test('a spend warning followed by a turn that ends with a report line writes an outcome row with followed true and the raise\'s rid', GATE, async ($, on) => {
    const w = await warned($, on)
    expect(outcomes(w)).toHaveLength(0)
    // a turn without a report line settles nothing
    await $.turn.complete(turnInput('agent-4', 'still going', undefined, 'turn-2'))
    expect(outcomes(w)).toHaveLength(0)
    await $.turn.complete(turnInput('agent-4', `done\n${REPORT}`, undefined, 'turn-3'))
    expect(outcomes(w)).toMatchObject([{ kind: 'reminder', event: 'outcome', name: 'spendWarn', followed: true, rid: raised(w, 'spendWarn')[0]?.rid, sessionId: 'sess-1' }])
    expect(typeof outcomes(w)[0]?.at).toBe('number')
  })

  test('a spend warning followed by the over-spend verdict writes an outcome row with followed false and the raise\'s rid', GATE, async ($, on) => {
    const w = await warned($, on)
    await $.turn.complete(turnInput('agent-4', 'more', usage(SONNET, 600_000, 100_000), 'turn-2')) // past twice the ceiling
    expect(ledgerOf(w).some(r => r.verdict === 'over-spend')).toBe(true)
    expect(outcomes(w)).toMatchObject([{ name: 'spendWarn', followed: false, rid: raised(w, 'spendWarn')[0]?.rid }])
    // one outcome per raise
    await $.turn.complete(turnInput('agent-4', `done\n${REPORT}`, undefined, 'turn-3'))
    expect(outcomes(w)).toHaveLength(1)
  })

  test('ledgerFile off: the warning is still shown and no row is written', { options: { gateMap: '{"prettier":"npx prettier --check {files}"}', ledgerFile: false } }, async ($, on) => {
    const w = spendWorld(on)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'working', usage(SONNET, 600_000, 100_000)))
    expect(delivered(w)).toContain('$2 ceiling')
    expect(w.files.has(LEDGER)).toBe(false)
  })
})

describe('MOD-528: stall', () => {
  const stallWorld = (on: Parameters<typeof world>[0], extra: Parameters<typeof world>[1] = {}) => world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: gitAnswers, agentId: 'agent-4', ...extra })
  const spawnWorker = ($: { agent: { spawn: (x: never) => Promise<unknown> } }) => $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }) as never)

  test('the stalled row writes one raised row named stall with the worker\'s task, subtask, attempt and agent id; the earlier waiting row writes none', { options: WAIT_OPTS }, async ($, on) => {
    const w = stallWorld(on)
    await $.session.start(sessionStart)
    await spawnWorker($)
    await $.turn.complete(turnInput('agent-4', WAITING))
    expect(count(w, 'T-4 waiting on')).toBe(1)
    expect(raised(w, 'stall')).toHaveLength(0)
    await w.clock.advance(20 * MIN)
    expect(count(w, 'T-4 stalled')).toBe(1)
    const rows = raised(w, 'stall')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'reminder', event: 'raised', name: 'stall', audience: 'brain', task: 'T-4', subtask: 'main', attempt: 1, agentId: 'agent-4' })
    // a repeat wait after the stall says nothing and writes nothing
    await $.turn.complete(turnInput('agent-4', WAITING, undefined, 'turn-w2'))
    expect(raised(w, 'stall')).toHaveLength(1)
  })

  test('a stall row and a limited reminder in one turn are both shown: two raised rows', { options: WAIT_OPTS }, async ($, on) => {
    const w = fableWorld(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: gitAnswers, agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await spawnWorker($)
    await bashThrice($ as never)
    expect(count(w, DRIVE)).toBe(1)
    await $.turn.complete(turnInput('agent-4', WAITING))
    await w.clock.advance(20 * MIN)
    expect(count(w, 'T-4 stalled')).toBe(1)
    expect(raised(w, 'driveWarn')).toHaveLength(1)
    expect(raised(w, 'stall')).toHaveLength(1)
    expect(raised(w)).toHaveLength(2)
    // the stall did not use up the turn: a second limited reminder is still held only by the first limited one
    expect(w.debugLogs.filter(l => l.includes('reminder stall held'))).toHaveLength(0)
  })

  test('ledgerFile off: the stalled row is still shown and no row is written', { options: { ...WAIT_OPTS, ledgerFile: false } }, async ($, on) => {
    const w = stallWorld(on)
    await $.session.start(sessionStart)
    await spawnWorker($)
    await $.turn.complete(turnInput('agent-4', WAITING))
    await w.clock.advance(20 * MIN)
    expect(count(w, 'T-4 stalled')).toBe(1)
    expect(w.files.has(LEDGER)).toBe(false)
  })
})

describe('MOD-528: landNudge', () => {
  const PROMPT = 'the merge button is broken on dark mode'
  const mount = async ($: any) => {
    try {
      return await $.ui.mount({ plugin: 'chassis-delegation', surface: 'terminal', component: 'AbovePrompt', props: bandProps() } as never)
    } catch {
      return undefined
    }
  }

  test('the lead line set at the end of a turn whose prompt described work writes one raised row, however often the band redraws', async ($, on) => {
    const w = world(on)
    await $.session.start(sessionStart)
    await $.prompt.submit({ text: PROMPT } as never)
    expect(raised(w, 'landNudge')).toHaveLength(0)
    await $.turn.complete({ turnId: 't1', answer: 'ok' } as never)
    expect(raised(w, 'landNudge')).toHaveLength(1)
    expect(raised(w, 'landNudge')[0]).toMatchObject({ kind: 'reminder', event: 'raised', name: 'landNudge', audience: 'brain' })
    for (let i = 0; i < 3; i++) expect(await (await mount($))?.find({ type: 'Text', text: /lead: propose landing this/ })).toBeDefined()
    expect(raised(w, 'landNudge')).toHaveLength(1)
  })

  test('a prompt that did not describe work, or one followed by a land call, writes none', async ($, on) => {
    const w = world(on)
    await $.session.start(sessionStart)
    await $.prompt.submit({ text: 'thanks' } as never)
    await $.turn.complete({ turnId: 't1', answer: 'ok' } as never)
    expect(raised(w, 'landNudge')).toHaveLength(0)
  })

  // ---- MOD-529: the outcome of the lead line ----
  const TOOL = (n: string) => `mcp__chassis-delegation__${n}`
  const lead = async ($: any, on: Parameters<typeof world>[0]) => {
    const w = world(on)
    await $.session.start(sessionStart)
    await $.prompt.submit({ text: PROMPT } as never)
    await $.turn.complete({ turnId: 't1', answer: 'ok' } as never)
    expect(raised(w, 'landNudge')).toHaveLength(1)
    return w
  }

  test('a land nudge cleared by a card call writes an outcome row with followed true and the raise\'s rid', async ($, on) => {
    const w = await lead($, on)
    expect(outcomes(w)).toHaveLength(0)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL('card'), title: 'The thing works', why: 'Because.', doneWhen: ['it works'], scope: ['a/**'], redTest: 'x' } as never)
    const rows = outcomes(w, 'landNudge')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'reminder', event: 'outcome', name: 'landNudge', followed: true, rid: raised(w, 'landNudge')[0]?.rid, sessionId: 'sess-1' })
    expect(typeof rows[0]?.at).toBe('number')
  })

  for (const tool of ['land']) {
    test(`a land nudge cleared by a ${tool} call is followed too`, async ($, on) => {
      const w = await lead($, on)
      await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL(tool) } as never)
      expect(outcomes(w, 'landNudge')).toMatchObject([{ followed: true, rid: raised(w, 'landNudge')[0]?.rid }])
    })
  }

  test('a land nudge the next prompt finds still set writes an outcome row with followed false and the raise\'s rid', async ($, on) => {
    const w = await lead($, on)
    await $.prompt.submit({ text: 'thanks' } as never)
    expect(outcomes(w)).toMatchObject([{ kind: 'reminder', event: 'outcome', name: 'landNudge', followed: false, rid: raised(w, 'landNudge')[0]?.rid, sessionId: 'sess-1' }])
    // one outcome per raise: a land call after it writes nothing more
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL('card'), title: 'x', why: 'y', doneWhen: ['z'], scope: ['a/**'], redTest: 'x' } as never)
    expect(outcomes(w)).toHaveLength(1)
  })

  for (const tool of ['dispatch', 'verdict', 'merge']) {
    test(`a land nudge cleared by a ${tool} call writes no outcome row`, async ($, on) => {
      const w = await lead($, on)
      await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL(tool) } as never)
      expect(outcomes(w)).toHaveLength(0)
      // the raise was dropped: the next prompt writes none either
      await $.prompt.submit({ text: 'thanks' } as never)
      expect(outcomes(w)).toHaveLength(0)
    })
  }

  test('a prompt the mod sends itself settles nothing', async ($, on) => {
    const w = await lead($, on)
    await $.prompt.submit({ text: 'wake', origin: { kind: 'plugin', name: 'chassis-delegation' } } as never)
    expect(outcomes(w)).toHaveLength(0)
    await $.prompt.submit({ text: 'thanks' } as never)
    expect(outcomes(w)).toHaveLength(1)
  })

  test('the raises waiting for an outcome are in memory only: no store key is added', async ($, on) => {
    const w = await lead($, on)
    const before = [...w.store.keys()].sort()
    // a raise whose outcome was not seen (a turn passes, the session just goes on): no row, no error
    await $.turn.start({ text: '', turnId: 't2' } as never)
    expect(outcomes(w)).toHaveLength(0)
    await $.prompt.submit({ text: 'thanks' } as never)
    expect(outcomes(w)).toHaveLength(1)
    expect([...w.store.keys()].sort()).toEqual(before)
  })

  test('ledgerFile off: no outcome row is written', { options: { ledgerFile: false } }, async ($, on) => {
    const w = world(on)
    await $.session.start(sessionStart)
    await $.prompt.submit({ text: PROMPT } as never)
    await $.turn.complete({ turnId: 't1', answer: 'ok' } as never)
    await $.prompt.submit({ text: 'thanks' } as never)
    expect(w.files.has(LEDGER)).toBe(false)
  })

  test('ledgerFile off: the line is still set and no row is written', { options: { ledgerFile: false } }, async ($, on) => {
    const w = world(on)
    await $.session.start(sessionStart)
    await $.prompt.submit({ text: PROMPT } as never)
    await $.turn.complete({ turnId: 't1', answer: 'ok' } as never)
    expect(await (await mount($))?.find({ type: 'Text', text: /lead: propose landing this/ })).toBeDefined()
    expect(w.files.has(LEDGER)).toBe(false)
  })
})

describe('MOD-528: parentNudge', () => {
  const ID = 'MOD-1'
  const WT = `${ROOT}-${ID}`
  const CARD_NAME = `${ID}-a-thing.md`
  const CARD_PATH = `${ROOT}/docs/cards/${CARD_NAME}`
  const HEAD = 'def5678def5678def5678def5678def5678def56'
  const TWIN = '9999999999999999999999999999999999999999'
  const TREE = 'aaaa111122223333444455556666777788889999'
  const CARD = ['---', `id: ${ID}`, 'title: The thing works', 'domain: mod', 'tier: standard', 'status: queued', 'issue: 52', 'parent: 50', 'scope: [hooks/register.ts]', 'gate: validate', '---', '## Why', '', 'Because.', '', '## Done when', '', '- The thing works.', ''].join('\n')
  const REPO_FILE = JSON.stringify({ gateMap: { validate: 'claude plugin validate {worktree}' }, domains: ['mod'], cardDir: 'docs/cards' })
  const RECORD = { task: ID, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 60_000, sha: 'abc1234', root: ROOT, sessionId: 'sess-1' }
  const PORCELAIN = [`worktree ${ROOT}`, 'HEAD 1111111111111111111111111111111111111111', 'branch refs/heads/main', '', `worktree ${WT}`, `HEAD ${HEAD}`, `branch refs/heads/agent/mod/${ID}`, ''].join('\n')
  const is = (argv: string[], ...want: string[]) => argv.join(' ') === want.join(' ')
  const VIEW = ['gh', 'issue', 'view', '50', '--repo', 'acme/acme-app', '--json', 'number,title,state,labels,body,subIssues,parent']
  const run = (siblingState: string) => (argv: string[]): RunAnswer | undefined => {
    if (is(argv, 'git', '-C', ROOT, 'worktree', 'list', '--porcelain')) return { exitCode: 0, stdout: PORCELAIN }
    if (is(argv, 'git', '-C', ROOT, 'check-ignore', '-q', '--', `docs/cards/${CARD_NAME}`)) return { exitCode: 1, stdout: '' }
    if (is(argv, 'git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD')) return { exitCode: 0, stdout: 'main\n' }
    if (is(argv, 'git', '-C', ROOT, 'status', '--porcelain')) return { exitCode: 0, stdout: `?? docs/cards/${CARD_NAME}\n` }
    if (is(argv, 'git', '-C', ROOT, 'remote', 'get-url', 'origin')) return { exitCode: 0, stdout: 'git@github.com:acme/acme-app.git\n' }
    if (is(argv, 'git', '-C', WT, 'rev-parse', 'HEAD')) return { exitCode: 0, stdout: `${HEAD}\n` }
    if (is(argv, 'git', '-C', WT, 'log', '-1', '--format=%T%x09%s', 'HEAD')) return { exitCode: 0, stdout: `${TREE}\tcards: ${ID} merged\n` }
    if (is(argv, 'git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/main')) return { exitCode: 0, stdout: `${TWIN}\t${TREE}\tcards: ${ID} merged\n1234567123456712345671234567123456712345\tbbbb\tolder\n` }
    if (is(argv, 'git', '-C', ROOT, 'show', `${TWIN}:docs/cards/${CARD_NAME}`)) return { exitCode: 0, stdout: markMerged(CARD) }
    if (is(argv, ...VIEW)) return { exitCode: 0, stdout: JSON.stringify({ number: 50, title: 'F', state: 'OPEN', labels: [], body: '', subIssues: { nodes: [{ number: 51, title: 'a', state: siblingState }, { number: 52, title: 'b', state: 'OPEN' }], totalCount: 2 } }) }
    return undefined
  }
  const cmd = (args: string) => ({ command: 'delegation', args: `merge ${args}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const ledgerRow = JSON.stringify({ task: ID, subtask: 'main', attempt: 1, kind: 'spawn', verdict: 'consistent', sha: 'abc1234', next: 'accept' }) + '\n'
  const finish = async ($: any, on: Parameters<typeof world>[0], siblingState: string, extra: Parameters<typeof world>[1] = {}) => {
    const w = world(on, { files: { [`${ROOT}/.chassis-delegation.json`]: REPO_FILE, [CARD_PATH]: CARD, [LEDGER]: ledgerRow }, dirs: { [`${ROOT}/docs/cards`]: [CARD_NAME] }, store: { [`delegation.tasks.${ID}`]: [RECORD] }, run: run(siblingState), ...extra })
    await $.session.start(sessionStart)
    await $.command.run(cmd(ID))
    await $.command.run(cmd(`${ID} --finish`))
    return w
  }

  test('the lead line a merge finish sets for a parent with open tasks writes one raised row named parentNudge with the finished task', async ($, on) => {
    const w = await finish($, on, 'OPEN')
    const rows = raised(w, 'parentNudge')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'reminder', event: 'raised', name: 'parentNudge', audience: 'brain', task: ID })
  })

  test('MOD-624: with planRoutine named a finish that would set the parent line raises no parentNudge row', async ($, on) => {
    const w = await finish($, on, 'OPEN', { files: { [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: { validate: 'claude plugin validate {worktree}' }, domains: ['mod'], cardDir: 'docs/cards', early: ['planRoutine'] }), [CARD_PATH]: CARD, [LEDGER]: ledgerRow } })
    expect(raised(w, 'parentNudge')).toHaveLength(0)
  })

  test('a finish that leaves the parent with no open task sets no line and writes none', async ($, on) => {
    const w = await finish($, on, 'CLOSED')
    expect(raised(w, 'parentNudge')).toHaveLength(0)
  })

  // ---- MOD-529: the outcome of the parent line ----
  const CARD_CALL = { tool: 'mcp__chassis-delegation__card', title: 'x', why: 'y', doneWhen: ['z'], scope: ['a/**'], redTest: 'x' } as never

  test('a parent line cleared by a card call writes an outcome row with followed true and the raise\'s rid', async ($, on) => {
    const w = await finish($, on, 'OPEN')
    expect(outcomes(w)).toHaveLength(0)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(CARD_CALL)
    expect(outcomes(w)).toMatchObject([{ kind: 'reminder', event: 'outcome', name: 'parentNudge', followed: true, rid: raised(w, 'parentNudge')[0]?.rid, sessionId: 'sess-1' }])
  })

  test('a parent line the next prompt finds still set writes one outcome row with followed false and the raise\'s rid; a land call after it writes nothing more', async ($, on) => {
    const w = await finish($, on, 'OPEN')
    await $.prompt.submit({ text: 'thanks' } as never)
    expect(outcomes(w)).toMatchObject([{ name: 'parentNudge', followed: false, rid: raised(w, 'parentNudge')[0]?.rid }])
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(CARD_CALL)
    await $.prompt.submit({ text: 'thanks again' } as never)
    expect(outcomes(w)).toHaveLength(1)
  })

  test('a parent line cleared by a dispatch call writes no outcome row; a verdict or merge call leaves the line and its raise waiting', async ($, on) => {
    const w = await finish($, on, 'OPEN')
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__verdict' } as never)
    expect(outcomes(w)).toHaveLength(0)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__dispatch' } as never)
    expect(outcomes(w)).toHaveLength(0)
    await $.prompt.submit({ text: 'thanks' } as never)
    expect(outcomes(w)).toHaveLength(0)
  })

  test('ledgerFile off: no row is written', { options: { ledgerFile: false } }, async ($, on) => {
    const w = await finish($, on, 'OPEN')
    expect(raised(w)).toHaveLength(0)
  })
})

describe('MOD-528: readyFallback', () => {
  const brief = (task: string) => `[[brief v=1 task=${task} subtask=main purpose=build tier=standard]]\nDo it.`
  const report = (task: string) => `[[report v=1 task=${task} subtask=main branch=b pr=none sha=abc1234 gate=pass files=a]]`
  const three = async ($: any) => {
    await $.agent.spawn(spawnInput({ prompt: brief('T-1'), tool_use_id: 'toolu_A0000001' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-2'), tool_use_id: 'toolu_B0000002' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-3'), tool_use_id: 'toolu_C0000003' }))
  }

  test('a plain ready line for a queued task writes one raised row named readyFallback with that task', async ($, on) => {
    const w = world(on, { listAgents: true })
    await $.session.start(sessionStart)
    await three($)
    expect(raised(w, 'readyFallback')).toHaveLength(0)
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    expect(count(w, 'ready: T-3 — run its spawn block')).toBe(1)
    const rows = raised(w, 'readyFallback')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'reminder', event: 'raised', name: 'readyFallback', audience: 'brain', task: 'T-3' })
    expect('subtask' in (rows[0] ?? {})).toBe(false)
  })

  // ---- MOD-529: the outcome of the ready line ----
  const readyLine = async ($: any, on: Parameters<typeof world>[0]) => {
    const w = world(on, { listAgents: true })
    await $.session.start(sessionStart)
    await three($)
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    expect(raised(w, 'readyFallback')).toHaveLength(1)
    return w
  }
  const mainDone = { answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer' } as never

  test('a ready line followed by a spawn row for its task writes an outcome row with followed true and the raise\'s rid', async ($, on) => {
    const w = await readyLine($, on)
    expect(outcomes(w)).toHaveLength(0)
    await $.agent.spawn(spawnInput({ prompt: brief('T-3'), tool_use_id: 'toolu_C0000004' }))
    expect(outcomes(w)).toMatchObject([{ kind: 'reminder', event: 'outcome', name: 'readyFallback', followed: true, rid: raised(w, 'readyFallback')[0]?.rid, sessionId: 'sess-1' }])
    await startTurn($, 'turn-2')
    await $.turn.complete(mainDone)
    expect(outcomes(w)).toHaveLength(1)
  })

  test('a ready line whose first turn ends with no spawn row for its task writes an outcome row with followed false and the raise\'s rid', async ($, on) => {
    const w = await readyLine($, on)
    // the turn the raise was made in does not count
    await $.turn.complete(mainDone)
    expect(outcomes(w)).toHaveLength(0)
    await startTurn($, 'turn-2')
    await $.turn.complete(mainDone)
    expect(outcomes(w)).toMatchObject([{ name: 'readyFallback', followed: false, rid: raised(w, 'readyFallback')[0]?.rid }])
    // a spawn row after it writes nothing more
    await $.agent.spawn(spawnInput({ prompt: brief('T-3'), tool_use_id: 'toolu_C0000004' }))
    expect(outcomes(w)).toHaveLength(1)
  })

  test('the line for a task the mod starts itself writes none', { options: { maxWorkers: 1, workerSpawn: 'mod' } }, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { listAgents: true })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: brief('T-1'), tool_use_id: 'toolu_A0000001' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-2'), tool_use_id: 'toolu_B0000002' }))
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    expect(count(w, 'ready: T-2 — the mod starts it now')).toBe(1)
    expect(raised(w, 'readyFallback')).toHaveLength(0)
  })

  test('the held line during a usage limit writes none', async ($, on) => {
    const w = world(on, { listAgents: true })
    await $.session.start(sessionStart)
    await three($)
    await $.turn.complete(turnInput('agent-1', "API Error: 429 You've hit your weekly limit · resets 3pm"))
    expect(w.appended.some(a => /held: T-3 queued/.test(a.text))).toBe(true)
    expect(raised(w, 'readyFallback')).toHaveLength(0)
  })

  test('ledgerFile off: the line is still shown and no row is written', { options: { ledgerFile: false } }, async ($, on) => {
    const w = world(on, { listAgents: true })
    await $.session.start(sessionStart)
    await three($)
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    expect(count(w, 'ready: T-3 — run its spawn block')).toBe(1)
    expect(w.files.has(LEDGER)).toBe(false)
  })
})

// ---- MOD-530: the outcome of the drive warning, the brain-edit warning, the stall row and the notes prompt ----
describe('MOD-530: driveWarn', () => {
  const warnedDrive = async ($: any, on: Parameters<typeof world>[0]) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await bashThrice($ as never)
    expect(raised(w, 'driveWarn')).toHaveLength(1)
    expect(outcomes(w)).toHaveLength(0)
    return w
  }

  test('a drive warning whose command is run again in the same turn writes an outcome row with followed false and the raise\'s rid', async ($, on) => {
    const w = await warnedDrive($, on)
    // another command settles nothing; the same command with a different leading cd or assignment is the same command
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'ls' } as never)
    expect(outcomes(w)).toHaveLength(0)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: `cd ${ROOT} && ${BASH}` } as never)
    expect(outcomes(w)).toMatchObject([{ kind: 'reminder', event: 'outcome', name: 'driveWarn', followed: false, rid: raised(w, 'driveWarn')[0]?.rid, sessionId: 'sess-1' }])
    // one outcome per raise: the turn's end and the next turn write nothing more
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    await startTurn($, 'turn-2')
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    expect(outcomes(w)).toHaveLength(1)
  })

  test('a drive warning whose command is not run again by the end of the turn that counts writes an outcome row with followed true and the raise\'s rid', async ($, on) => {
    const w = await warnedDrive($, on)
    // the turn the raise was made in does not count
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    expect(outcomes(w)).toHaveLength(0)
    await startTurn($, 'turn-2')
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'ls' } as never)
    expect(outcomes(w)).toHaveLength(0)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    expect(outcomes(w)).toMatchObject([{ name: 'driveWarn', followed: true, rid: raised(w, 'driveWarn')[0]?.rid }])
    // a later run of the command writes nothing more
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: BASH } as never)
    expect(outcomes(w)).toHaveLength(1)
  })

  test('a raise with no later turn of the main assistant writes no outcome row and no error; the waiting raise is in memory only', async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    const before = [...w.store.keys()].sort()
    await bashThrice($ as never)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    expect(raised(w, 'driveWarn')).toHaveLength(1)
    expect(outcomes(w)).toHaveLength(0)
    expect([...w.store.keys()].sort().filter(k => !before.includes(k) && !/brain|drive/.test(k))).toEqual([])
  })

  test('ledgerFile off: the warning is shown and no outcome row is written', { options: { ledgerFile: false } }, async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await bashThrice($ as never)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: BASH } as never)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    expect(count(w, DRIVE)).toBe(1)
    expect(w.files.has(LEDGER)).toBe(false)
  })
})

describe('MOD-530: brainEdit', () => {
  test('a second brain edit inside the span writes an outcome row with followed false and the raise\'s rid; the edit that raised it is not counted', shownRow, async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)
    expect(raised(w, 'brainEdit')).toHaveLength(1)
    expect(outcomes(w)).toHaveLength(0)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)
    expect(outcomes(w)).toMatchObject([{ kind: 'reminder', event: 'outcome', name: 'brainEdit', followed: false, rid: raised(w, 'brainEdit')[0]?.rid, sessionId: 'sess-1' }])
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    await startTurn($, 'turn-2')
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    expect(outcomes(w)).toHaveLength(1)
  })

  test('no further brain edit by the end of the turn that counts writes an outcome row with followed true and the raise\'s rid', shownRow, async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    expect(outcomes(w)).toHaveLength(0)
    await startTurn($, 'turn-2')
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'ls' } as never)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    expect(outcomes(w)).toMatchObject([{ name: 'brainEdit', followed: true, rid: raised(w, 'brainEdit')[0]?.rid }])
  })
})

describe('MOD-530: stall', () => {
  const REPORT_T4 = '[[report v=1 task=T-4 subtask=main branch=b pr=none sha=abc1234 gate=pass files=a]]'
  const stalled = async ($: any, on: Parameters<typeof world>[0]) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: gitAnswers, agentId: 'agent-4' })
    ;(on as unknown as (n: string, h: unknown, k?: unknown) => void)('tool.call', async () => ({ result: 'ok' }))
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }) as never)
    await $.turn.complete(turnInput('agent-4', WAITING))
    await w.clock.advance(20 * MIN)
    expect(raised(w, 'stall')).toHaveLength(1)
    expect(outcomes(w)).toHaveLength(0)
    return w
  }
  const mainDone = { answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer' } as never

  test('the turn that counts ends with no message and no stop, and the worker still stalled: an outcome row with followed false and the raise\'s rid', { options: WAIT_OPTS }, async ($, on) => {
    const w = await stalled($, on)
    await startTurn($, 'turn-2')
    expect(outcomes(w)).toHaveLength(0)
    await $.turn.complete(mainDone)
    expect(outcomes(w)).toMatchObject([{ kind: 'reminder', event: 'outcome', name: 'stall', followed: false, rid: raised(w, 'stall')[0]?.rid, sessionId: 'sess-1' }])
    await startTurn($, 'turn-3')
    await $.turn.complete(mainDone)
    expect(outcomes(w)).toHaveLength(1)
  })

  test('a message to the worker inside the span writes an outcome row with followed true and the raise\'s rid', { options: WAIT_OPTS }, async ($, on) => {
    const w = await stalled($, on)
    // a message to another worker settles nothing
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'SendMessage', to: 'agent-9', message: 'go' } as never)
    expect(outcomes(w)).toHaveLength(0)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'SendMessage', to: 'agent-4', message: 'go on' } as never)
    expect(outcomes(w)).toMatchObject([{ name: 'stall', followed: true, rid: raised(w, 'stall')[0]?.rid }])
    await startTurn($, 'turn-2')
    await $.turn.complete(mainDone)
    expect(outcomes(w)).toHaveLength(1)
  })

  test('the brain stopping the worker inside the span writes an outcome row with followed true and the raise\'s rid', { options: WAIT_OPTS }, async ($, on) => {
    const w = await stalled($, on)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'TaskStop', task_id: 'agent-9' } as never)
    expect(outcomes(w)).toHaveLength(0)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'TaskStop', task_id: 'agent-4' } as never)
    expect(outcomes(w)).toMatchObject([{ name: 'stall', followed: true, rid: raised(w, 'stall')[0]?.rid }])
  })

  test('a worker that hands back before the turn that counts ends writes no outcome row for its stall raise', { options: WAIT_OPTS }, async ($, on) => {
    const w = await stalled($, on)
    await $.turn.complete(turnInput('agent-4', `done\n${REPORT_T4}`, undefined, 'turn-h'))
    await startTurn($, 'turn-2')
    await $.turn.complete(mainDone)
    expect(outcomes(w)).toHaveLength(0)
    // and a message afterwards settles nothing: the raise is gone
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'SendMessage', to: 'agent-4', message: 'late' } as never)
    expect(outcomes(w)).toHaveLength(0)
  })

  test('ledgerFile off: no outcome row is written', { options: { ...WAIT_OPTS, ledgerFile: false } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: gitAnswers, agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }) as never)
    await $.turn.complete(turnInput('agent-4', WAITING))
    await w.clock.advance(20 * MIN)
    await startTurn($, 'turn-2')
    await $.turn.complete(mainDone)
    expect(count(w, 'T-4 stalled')).toBe(1)
    expect(w.files.has(LEDGER)).toBe(false)
  })
})

describe('MOD-530: notesPrompt', () => {
  const BC = `${HOME}/.claude/harness/breadcrumbs/sess-1.jsonl`
  const crumbs = Array.from({ length: 40 }, (_, i) => `{"ts":${i},"kind":"correction","detail":"x"}`).join('\n') + '\n'
  const verdict = (task: string, at: number) => ({ task, attempt: 1, verdict: 'consistent', line: `${task} consistent`, at })
  const NOTE_MD = '# Round\n\n## For the mod owner\n\n- The dispatch queue gave no row when a slot freed\n'
  const delegation = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const mainDone = { answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer' } as never
  const prompted = async ($: any, on: Parameters<typeof world>[0]) => {
    const w = world(on, { files: { [BC]: crumbs, [`${ROOT}/note.md`]: NOTE_MD, [`${ROOT}/plain.md`]: '# Notes\n- nothing\n' }, listAgents: true, store: { 'delegation.recent.sess-1': [verdict('T-1', NOW - 40 * MIN), verdict('T-2', NOW - 30 * MIN)] } })
    await $.session.start(sessionStart)
    await $.turn.complete(mainDone)
    await w.clock.advance(20 * MIN)
    expect(raised(w, 'notesPrompt')).toHaveLength(1)
    expect(outcomes(w)).toHaveLength(0)
    return w
  }

  test('an ingest that writes a findings file while the raise is waiting writes an outcome row with followed true and the raise\'s rid', async ($, on) => {
    const w = await prompted($, on)
    // a refused ingest settles nothing
    await $.command.run(delegation('debrief ingest plain.md'))
    await $.command.run(delegation('debrief ingest missing.md'))
    expect(outcomes(w)).toHaveLength(0)
    await $.command.run(delegation('debrief ingest note.md'))
    expect([...w.files.keys()].some(k => k.endsWith('.findings.json'))).toBe(true)
    expect(outcomes(w)).toMatchObject([{ kind: 'reminder', event: 'outcome', name: 'notesPrompt', followed: true, rid: raised(w, 'notesPrompt')[0]?.rid, sessionId: 'sess-1' }])
    // one outcome per raise
    await $.command.run(delegation('debrief ingest note.md'))
    expect(outcomes(w)).toHaveLength(1)
  })

  test('the prompt raised again in the same session while the earlier raise is waiting writes an outcome row with followed false for the earlier one; the later one waits', async ($, on) => {
    const w = await prompted($, on)
    const first = raised(w, 'notesPrompt')[0]?.rid
    w.store.set('delegation.recent.sess-1', [verdict('T-1', NOW - 40 * MIN), verdict('T-2', NOW - 30 * MIN), verdict('T-3', NOW + 60 * MIN)])
    await w.clock.advance(100 * 60 * MIN)
    await startTurn($, 'turn-2')
    await $.turn.complete(mainDone)
    await w.clock.advance(20 * MIN)
    expect(raised(w, 'notesPrompt')).toHaveLength(2)
    const second = raised(w, 'notesPrompt')[1]?.rid
    expect(second).not.toBe(first)
    expect(outcomes(w)).toMatchObject([{ name: 'notesPrompt', followed: false, rid: first }])
    // the later raise is still waiting: an ingest settles it
    await $.command.run(delegation('debrief ingest note.md'))
    expect(outcomes(w)).toMatchObject([{ followed: false, rid: first }, { followed: true, rid: second }])
  })

  test('no ingest and no second raise writes no outcome row, whatever turns pass', async ($, on) => {
    const w = await prompted($, on)
    await startTurn($, 'turn-2')
    await $.turn.complete(mainDone)
    expect(outcomes(w)).toHaveLength(0)
  })
})

describe('MOD-624: recordOutcome', () => {
  const ME = 'mine-session-0001'
  const FOCUS = `${ROOT}/.delegation/focus.json`
  const REPO = `${ROOT}/.chassis-delegation.json`
  const TOOL = (n: string) => `mcp__chassis-delegation__${n}`
  const CARD_CALL = { tool: TOOL('card'), title: 'x', why: 'y', doneWhen: ['z'], scope: ['a/**'], redTest: 'x' } as never
  const DECIDED = 'we decided to drop the menu'
  const LEAD = 'lead: record this on #12 (decision, discovery or design) or say it is not project work'
  const setup = (on: Parameters<typeof world>[0], over: { early?: string[]; focus?: boolean } = {}) =>
    world(on, {
      sessionId: ME,
      files: { [REPO]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], early: over.early ?? ['planRoutine'] }), ...(over.focus === false ? {} : { [FOCUS]: JSON.stringify({ [ME]: { issue: 12, title: 'Export rework', at: NOW } }) }) },
      run: async (argv: string[]) => (argv[0] === 'gh' ? { exitCode: 1, stdout: '', stderr: 'no' } : undefined),
    })
  const sect = async ($: any) => ((await $.prompt.compose(composeInput(['Agent']))).sections.at(-1)?.text ?? '') as string
  const lines = (t: string) => t.split('\n')
  const mount = async ($: any) => {
    try {
      return await $.ui.mount({ plugin: 'chassis-delegation', surface: 'terminal', component: 'AbovePrompt', props: bandProps() } as never)
    } catch {
      return undefined
    }
  }
  const raise = async ($: any, text = DECIDED) => {
    await $.session.start(sessionStart)
    await $.prompt.submit({ text } as never)
    await $.turn.start({ text, turnId: 't1' } as never)
    await $.turn.complete({ turnId: 't1', answer: 'ok' } as never)
  }

  test('a decision prompt and a turn with no call: one raised row, the line after the focus line, the band shows it', async ($, on) => {
    const w = setup(on)
    await raise($)
    expect(raised(w, 'recordOutcome')).toHaveLength(1)
    expect(raised(w, 'landNudge')).toHaveLength(0)
    const t = lines(await sect($))
    const i = t.findIndex(l => l.startsWith('- focus:'))
    expect(i).toBeGreaterThan(0)
    expect(t[i + 1]).toBe(`- ${LEAD}`)
    expect(await (await mount($))?.find({ type: 'Text', text: LEAD })).toBeDefined()
    expect(raised(w, 'recordOutcome')).toHaveLength(1)
  })

  test('the next turn calls the card tool: followed true, and the line is gone', async ($, on) => {
    const w = setup(on)
    await raise($)
    await $.turn.start({ text: '', turnId: 't2' } as never)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(CARD_CALL)
    expect(outcomes(w, 'recordOutcome')).toMatchObject([{ followed: true, rid: raised(w, 'recordOutcome')[0]?.rid }])
    expect(await sect($)).not.toContain('- lead:')
  })

  test('a writing entry call settles the raise as followed; a dry run does not', async ($, on) => {
    const w = setup(on)
    await raise($)
    await $.turn.start({ text: '', turnId: 't2' } as never)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL('entry'), issue: 12, kind: 'decision', title: 'x', dryRun: true } as never)
    expect(outcomes(w, 'recordOutcome')).toHaveLength(0)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL('entry'), issue: 12, kind: 'decision', title: 'x' } as never)
    expect(outcomes(w, 'recordOutcome')).toMatchObject([{ followed: true, rid: raised(w, 'recordOutcome')[0]?.rid }])
  })

  test('the next turn calls nothing: followed false, and the turn after has no line', async ($, on) => {
    const w = setup(on)
    await raise($)
    await $.turn.start({ text: '', turnId: 't2' } as never)
    await $.turn.complete({ turnId: 't2', answer: 'ok' } as never)
    expect(outcomes(w, 'recordOutcome')).toMatchObject([{ followed: false, rid: raised(w, 'recordOutcome')[0]?.rid }])
    expect(await sect($)).not.toContain('- lead:')
    expect(raised(w, 'recordOutcome')).toHaveLength(1)
  })

  test('no focus: the no-focus text', async ($, on) => {
    const w = setup(on, { focus: false })
    await raise($)
    expect(raised(w, 'recordOutcome')).toHaveLength(1)
    expect(await sect($)).toContain('- lead: pick a focus epic (tree tool, focus: true) and record this there, or say it is not project work')
  })

  test('a prompt that describes work raises no landNudge', async ($, on) => {
    const w = setup(on)
    await raise($, 'the merge button is broken on dark mode')
    expect(raised(w, 'landNudge')).toHaveLength(0)
    expect(raised(w, 'recordOutcome')).toHaveLength(1)
  })

  test('a turn whose prompt carries the signal and calls the card tool raises nothing', async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    await $.prompt.submit({ text: DECIDED } as never)
    await $.turn.start({ text: DECIDED, turnId: 't1' } as never)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(CARD_CALL)
    await $.turn.complete({ turnId: 't1', answer: 'ok' } as never)
    expect(raised(w, 'recordOutcome')).toHaveLength(0)
    expect(await sect($)).not.toContain('- lead:')
  })

  test('without planRoutine: the prompt raises landNudge and no recordOutcome', async ($, on) => {
    const w = setup(on, { early: [] })
    await raise($, 'the merge button is broken on dark mode')
    expect(raised(w, 'landNudge')).toHaveLength(1)
    expect(raised(w, 'recordOutcome')).toHaveLength(0)
  })
})
