// MOD-527: each of the four limited reminders writes one raised row when it is appended; two in one turn give one row and one hold.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, usage, ROOT, HOME, NOW } from './harness'
import { delivered } from './hookskit'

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
const count = (w: { appended: { text: string }[] }, part: string) => w.appended.filter(a => a.text.includes(part)).length
const edit = { tool: 'Edit', file_path: `${ROOT}/hooks/lib/a.ts`, old_string: 'a', new_string: 'b' } as never
const startTurn = ($: { turn: { start: (e: never) => Promise<unknown> } }, id: string) => $.turn.start({ text: '', turnId: id } as never)
const bashThrice = async ($: { tool: { call: (e: never) => Promise<unknown> } }) => {
  for (let i = 0; i < 3; i++) await $.tool.call({ tool: 'Bash', command: BASH } as never)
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
    await bashThrice($)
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
    await $.tool.call(edit)
    await $.tool.call(edit)
    expect(count(w, EDIT)).toBe(1)
    expect(raised(w, 'brainEdit')).toHaveLength(1)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 100_000, 0)))
    await startTurn($, 'turn-2')
    await $.tool.call(edit)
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
    await bashThrice($)
    await $.tool.call(edit)
    expect(count(w, DRIVE)).toBe(1)
    expect(count(w, EDIT)).toBe(0)
    expect(ledgerOf(w).filter(r => r.kind === 'reminder')).toHaveLength(1)
    expect(raised(w, 'driveWarn')).toHaveLength(1)
    expect(w.debugLogs.filter(l => l.includes('reminder brainEdit held'))).toHaveLength(1)
    // due again at its next chance: the next turn
    await startTurn($, 'turn-2')
    await $.tool.call(edit)
    expect(count(w, EDIT)).toBe(1)
    expect(raised(w, 'brainEdit')).toHaveLength(1)
  })

  test('brainEdit then driveWarn: the repeat-command row waits and its warned flag stays unset, so the next run speaks', shownRow, async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await $.tool.call(edit)
    await bashThrice($)
    expect(count(w, EDIT)).toBe(1)
    expect(count(w, DRIVE)).toBe(0)
    expect(raised(w)).toHaveLength(1)
    expect(w.debugLogs.filter(l => l.includes('reminder driveWarn held')).length).toBeGreaterThan(0)
    await startTurn($, 'turn-2')
    await bashThrice($)
    expect(count(w, DRIVE)).toBe(1)
    expect(raised(w, 'driveWarn')).toHaveLength(1)
  })

  test('driveWarn then freshSession at the turn end: the fresh-session row is held, then appended at the next turn end it is due', async ($, on) => {
    const w = fableWorld(on)
    await $.session.start(sessionStart)
    await bashThrice($)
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
