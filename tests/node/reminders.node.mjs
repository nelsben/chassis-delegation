// MOD-527: the reminder list, the raised row and the one-per-turn limit. Pure.
import { test, expect, describe } from './kit.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const R = () => import('../../hooks/lib/reminders.ts')
const LIMITED = ['driveWarn', 'freshSession', 'brainEdit', 'notesPrompt']

describe('MOD-527: the list', () => {
  test('holds exactly the twelve names', async () => {
    const { REMINDERS } = await R()
    expect(REMINDERS.map(r => r.name)).toEqual(['driveWarn', 'freshSession', 'brainEdit', 'notesPrompt', 'readyFallback', 'stall', 'landNudge', 'parentNudge', 'recordOutcome', 'advisorCue', 'spendWarn', 'reportAsk'])
  })
  test('exactly four are limited, and only spendWarn and reportAsk have the audience worker', async () => {
    const { REMINDERS } = await R()
    expect(REMINDERS.filter(r => r.limited).map(r => r.name)).toEqual(LIMITED)
    expect(REMINDERS.filter(r => r.audience === 'worker').map(r => r.name)).toEqual(['spendWarn', 'reportAsk'])
    expect(REMINDERS.filter(r => r.audience === 'brain')).toHaveLength(10)
  })
  test('every entry says what acted on means; two say it is not decided yet', async () => {
    const { REMINDERS } = await R()
    for (const r of REMINDERS) expect(typeof r.followed === 'string' && r.followed.length > 0).toBe(true)
    expect(REMINDERS.filter(r => r.followed === 'not decided yet').map(r => r.name)).toEqual(['freshSession', 'advisorCue'])
  })
})

describe('MOD-527: the turn mark', () => {
  test('two limited reminders asked for in one turn give one show and one hold, and after the reset both can show again', async () => {
    const { clearedTurnMark, reminderTurn } = await R()
    let mark = clearedTurnMark()
    const first = reminderTurn(mark, 'driveWarn')
    expect(first.show).toBe(true)
    mark = first.mark
    const second = reminderTurn(mark, 'brainEdit')
    expect(second.show).toBe(false)
    mark = second.mark
    // the hold keeps the first one's mark: a third is held too
    expect(reminderTurn(mark, 'notesPrompt').show).toBe(false)
    // after the reset both can show again (one per turn)
    mark = clearedTurnMark()
    const again = reminderTurn(mark, 'brainEdit')
    expect(again.show).toBe(true)
    expect(reminderTurn(clearedTurnMark(), 'driveWarn').show).toBe(true)
  })
  test('the first to fire is the one shown, whichever it is', async () => {
    const { clearedTurnMark, reminderTurn } = await R()
    for (const a of LIMITED) {
      const t = reminderTurn(clearedTurnMark(), a)
      expect(t.show).toBe(true)
      for (const b of LIMITED) expect(reminderTurn(t.mark, b).show).toBe(false)
    }
  })
  test('a reminder that is not limited always shows and does not use up the turn', async () => {
    const { clearedTurnMark, reminderTurn } = await R()
    for (const name of ['readyFallback', 'stall', 'landNudge', 'parentNudge', 'recordOutcome', 'advisorCue', 'spendWarn']) {
      const t = reminderTurn(clearedTurnMark(), name)
      expect(t.show).toBe(true)
      expect(reminderTurn(t.mark, 'driveWarn').show).toBe(true)
      const used = reminderTurn(reminderTurn(clearedTurnMark(), 'driveWarn').mark, name)
      expect(used.show).toBe(true)
      expect(reminderTurn(used.mark, 'brainEdit').show).toBe(false)
    }
  })
  test('the cleared mark is not shared: using one turn does not change the next cleared mark', async () => {
    const { clearedTurnMark, reminderTurn } = await R()
    reminderTurn(clearedTurnMark(), 'driveWarn')
    expect(reminderTurn(clearedTurnMark(), 'driveWarn').show).toBe(true)
  })
})

describe('MOD-527: the raised row', () => {
  test('holds kind, event, name, rid, the audience from the list, at and sessionId; the four optional fields only when given', async () => {
    const { raisedRow } = await R()
    expect(raisedRow({ name: 'driveWarn', rid: 'r1', at: 5, sessionId: 's1' })).toEqual({ kind: 'reminder', event: 'raised', name: 'driveWarn', rid: 'r1', audience: 'brain', at: 5, sessionId: 's1' })
    expect(raisedRow({ name: 'spendWarn', rid: 'r2', at: 6, sessionId: 's1' }).audience).toBe('worker')
    const full = raisedRow({ name: 'spendWarn', rid: 'r3', at: 7, sessionId: 's1', task: 'T-1', subtask: 'main', attempt: 2, agentId: 'a-9' })
    expect(full).toMatchObject({ task: 'T-1', subtask: 'main', attempt: 2, agentId: 'a-9' })
    const bare = raisedRow({ name: 'freshSession', rid: 'r4', at: 8, sessionId: 's1' })
    for (const k of ['task', 'subtask', 'attempt', 'agentId']) expect(k in bare).toBe(false)
  })
  test('a row of every name in the list carries the list audience', async () => {
    const { REMINDERS, raisedRow } = await R()
    for (const r of REMINDERS) expect(raisedRow({ name: r.name, rid: 'x', at: 1, sessionId: 's' }).audience).toBe(r.audience)
  })
  test('two raises of one reminder in one session are two rows: the duplicate check has no key for them', async () => {
    const { raisedRow } = await R()
    const { ledgerHas } = await import('../../hooks/lib/attempts.ts')
    const one = raisedRow({ name: 'driveWarn', rid: 'a', at: 1, sessionId: 's' })
    const two = raisedRow({ name: 'driveWarn', rid: 'b', at: 2, sessionId: 's' })
    expect(ledgerHas([one], two)).toBe(false)
    expect(ledgerHas([one], one)).toBe(false)
  })
  test('rids made by reminderRid differ within a session', async () => {
    const { reminderRid } = await R()
    expect(reminderRid('driveWarn', 100, 1)).not.toBe(reminderRid('driveWarn', 100, 2))
    expect(reminderRid('driveWarn', 100, 1)).not.toBe(reminderRid('brainEdit', 100, 1))
  })
})

// ---- MOD-529: the outcome of four reminders ----
const FOUR = ['landNudge', 'parentNudge', 'spendWarn', 'readyFallback']
const wait = (list, name, rid, f = {}) => list.concat([{ name, rid, ...f }])

describe('MOD-529: the outcome row', () => {
  test('holds kind, event, name, rid, followed, at and sessionId, and nothing else', async () => {
    const { outcomeRow } = await R()
    expect(outcomeRow({ name: 'landNudge', rid: 'r1', followed: true, at: 5, sessionId: 's1' })).toEqual({ kind: 'reminder', event: 'outcome', name: 'landNudge', rid: 'r1', followed: true, at: 5, sessionId: 's1' })
    expect(outcomeRow({ name: 'spendWarn', rid: 'r2', followed: false, at: 6, sessionId: 's1' }).followed).toBe(false)
  })
  test('the duplicate check has no key for it, so two outcomes in one session are two rows', async () => {
    const { outcomeRow } = await R()
    const { ledgerHas } = await import('../../hooks/lib/attempts.ts')
    const one = outcomeRow({ name: 'landNudge', rid: 'a', followed: true, at: 1, sessionId: 's' })
    expect(ledgerHas([one], outcomeRow({ name: 'landNudge', rid: 'b', followed: false, at: 2, sessionId: 's' }))).toBe(false)
  })
  test('the four names say what followed means; none is empty or "not decided yet"', async () => {
    const { REMINDERS } = await R()
    for (const name of FOUR) {
      const f = REMINDERS.find(r => r.name === name)?.followed ?? ''
      expect(f.length > 0 && f !== 'not decided yet').toBe(true)
    }
  })
})

describe('MOD-529: which waiting raises an event settles', () => {
  test('the lead line: a land or card call is followed; the next prompt is not', async () => {
    const { settle } = await R()
    for (const tool of ['land', 'card']) {
      const r = settle(wait([], 'landNudge', 'a'), { on: 'tool', tool })
      expect(r.outcomes).toEqual([{ name: 'landNudge', rid: 'a', followed: true }])
      expect(r.waiting).toEqual([])
    }
    const p = settle(wait([], 'landNudge', 'a'), { on: 'prompt' })
    expect(p.outcomes).toEqual([{ name: 'landNudge', rid: 'a', followed: false }])
    expect(p.waiting).toEqual([])
  })
  test('the lead line: a dispatch, verdict or merge call drops the raise with no row', async () => {
    const { settle } = await R()
    for (const tool of ['dispatch', 'verdict', 'merge']) {
      const r = settle(wait([], 'landNudge', 'a'), { on: 'tool', tool })
      expect(r).toEqual({ waiting: [], outcomes: [] })
    }
  })
  test('the parent line: a land or card call is followed, the next prompt is not, a dispatch drops it, a verdict or merge leaves it', async () => {
    const { settle } = await R()
    for (const tool of ['land', 'card']) expect(settle(wait([], 'parentNudge', 'a'), { on: 'tool', tool }).outcomes).toEqual([{ name: 'parentNudge', rid: 'a', followed: true }])
    expect(settle(wait([], 'parentNudge', 'a'), { on: 'prompt' }).outcomes).toEqual([{ name: 'parentNudge', rid: 'a', followed: false }])
    expect(settle(wait([], 'parentNudge', 'a'), { on: 'tool', tool: 'dispatch' })).toEqual({ waiting: [], outcomes: [] })
    for (const tool of ['verdict', 'merge']) {
      const r = settle(wait([], 'parentNudge', 'a'), { on: 'tool', tool })
      expect(r.outcomes).toEqual([])
      expect(r.waiting).toHaveLength(1)
    }
  })
  test('the spend warning: a report from that worker and attempt is followed; the over-spend verdict for the attempt is not', async () => {
    const { settle } = await R()
    const list = wait([], 'spendWarn', 'a', { task: 'T-1', subtask: 'main', attempt: 2, agentId: 'ag-1' })
    expect(settle(list, { on: 'report', agentId: 'ag-1', attempt: 2 }).outcomes).toEqual([{ name: 'spendWarn', rid: 'a', followed: true }])
    expect(settle(list, { on: 'report', agentId: 'ag-2', attempt: 2 }).outcomes).toEqual([])
    expect(settle(list, { on: 'report', agentId: 'ag-1', attempt: 3 }).outcomes).toEqual([])
    expect(settle(list, { on: 'overSpend', task: 'T-1', subtask: 'main', attempt: 2 }).outcomes).toEqual([{ name: 'spendWarn', rid: 'a', followed: false }])
    expect(settle(list, { on: 'overSpend', task: 'T-1', subtask: 'main', attempt: 1 }).outcomes).toEqual([])
    expect(settle(list, { on: 'overSpend', task: 'T-2', subtask: 'main', attempt: 2 }).outcomes).toEqual([])
  })
  test('the ready line: a spawn row for its task is followed at any time; the end of the first turn that starts after the raise is not', async () => {
    const { settle } = await R()
    const list = wait([], 'readyFallback', 'a', { task: 'T-3' })
    expect(settle(list, { on: 'spawn', task: 'T-3' }).outcomes).toEqual([{ name: 'readyFallback', rid: 'a', followed: true }])
    expect(settle(list, { on: 'spawn', task: 'T-4' }).outcomes).toEqual([])
    // a turn that was already running when the raise was made does not count
    expect(settle(list, { on: 'turnEnd' })).toEqual({ waiting: list, outcomes: [] })
    const started = settle(list, { on: 'turnStart' })
    expect(started.outcomes).toEqual([])
    expect(started.waiting).toEqual([{ name: 'readyFallback', rid: 'a', task: 'T-3', counting: true }])
    const ended = settle(started.waiting, { on: 'turnEnd' })
    expect(ended).toEqual({ waiting: [], outcomes: [{ name: 'readyFallback', rid: 'a', followed: false }] })
    // a spawn row between the turn's start and its end is followed
    expect(settle(started.waiting, { on: 'spawn', task: 'T-3' }).outcomes).toEqual([{ name: 'readyFallback', rid: 'a', followed: true }])
  })
  test('more than one raise waiting for one task: each is settled with its own row', async () => {
    const { settle } = await R()
    let list = wait([], 'readyFallback', 'a', { task: 'T-3' })
    list = wait(list, 'readyFallback', 'b', { task: 'T-3' })
    list = wait(list, 'readyFallback', 'c', { task: 'T-4' })
    const r = settle(list, { on: 'spawn', task: 'T-3' })
    expect(r.outcomes).toEqual([{ name: 'readyFallback', rid: 'a', followed: true }, { name: 'readyFallback', rid: 'b', followed: true }])
    expect(r.waiting.map(w => w.rid)).toEqual(['c'])
  })
  test('an event settles only the reminders it applies to', async () => {
    const { settle } = await R()
    let list = wait([], 'landNudge', 'l')
    list = wait(list, 'spendWarn', 's', { task: 'T-1', attempt: 1, agentId: 'ag-1' })
    list = wait(list, 'readyFallback', 'r', { task: 'T-3' })
    const r = settle(list, { on: 'prompt' })
    expect(r.outcomes).toEqual([{ name: 'landNudge', rid: 'l', followed: false }])
    expect(r.waiting.map(w => w.rid)).toEqual(['s', 'r'])
  })
})

describe('MOD-529: one outcome per raise, and the list', () => {
  test('a second event for a raise that already has its outcome writes nothing', async () => {
    const { settle } = await R()
    const first = settle(wait([], 'parentNudge', 'a'), { on: 'prompt' })
    expect(first.outcomes).toHaveLength(1)
    for (const ev of [{ on: 'prompt' }, { on: 'tool', tool: 'card' }, { on: 'tool', tool: 'land' }]) expect(settle(first.waiting, ev).outcomes).toEqual([])
    const spend = settle(wait([], 'spendWarn', 'b', { task: 'T-1', attempt: 1, agentId: 'ag-1' }), { on: 'report', agentId: 'ag-1', attempt: 1 })
    expect(settle(spend.waiting, { on: 'overSpend', task: 'T-1', attempt: 1 }).outcomes).toEqual([])
  })
  test('a lead line set again drops the older raise with no row, for both lead lines', async () => {
    const { waitFor, settle } = await R()
    for (const name of ['landNudge', 'parentNudge']) {
      const list = waitFor(waitFor([], { name, rid: 'old' }), { name, rid: 'new' })
      expect(list.map(w => w.rid)).toEqual(['new'])
      expect(settle(waitFor([], { name, rid: 'old' }), { on: 'lineSet', name })).toEqual({ waiting: [], outcomes: [] })
    }
    // the other lead line's raise stays
    expect(settle(waitFor([], { name: 'landNudge', rid: 'l' }), { on: 'lineSet', name: 'parentNudge' }).waiting).toHaveLength(1)
  })
  test('the list holds at most 200: past it the oldest is dropped with no row', async () => {
    const { waitFor, settle, WAITING_MAX } = await R()
    expect(WAITING_MAX).toBe(200)
    let list = []
    for (let i = 0; i < 205; i++) list = waitFor(list, { name: 'readyFallback', rid: `r${i}`, task: `T-${i}` })
    expect(list).toHaveLength(200)
    expect(list[0].rid).toBe('r5')
    expect(settle(list, { on: 'spawn', task: 'T-0' })).toEqual({ waiting: list, outcomes: [] })
  })
  test('a reminder with no outcome never joins the list, and the list given is not changed', async () => {
    const { waitFor } = await R()
    const list = [{ name: 'readyFallback', rid: 'a', task: 'T-1' }]
    for (const name of ['freshSession', 'advisorCue']) expect(waitFor(list, { name, rid: 'x' })).toEqual(list)
    for (const name of FOUR) waitFor(list, { name, rid: 'x' })
    expect(list).toHaveLength(1)
  })
})

// ---- MOD-530: the outcome of the drive warning, the brain-edit warning, the stall row and the notes prompt ----
const NEW_FOUR = ['driveWarn', 'brainEdit', 'stall', 'notesPrompt']
const one = (name, f = {}) => wait([], name, 'a', f)
const outcome = (name, followed) => [{ name, rid: 'a', followed }]

describe('MOD-530: the list', () => {
  test('the four join the waiting list; only freshSession and advisorCue have no outcome', async () => {
    const { waitFor, REMINDERS } = await R()
    for (const name of NEW_FOUR) expect(waitFor([], { name, rid: 'x' })).toEqual([{ name, rid: 'x' }])
    expect(REMINDERS.filter(r => r.followed === 'not decided yet').map(r => r.name)).toEqual(['freshSession', 'advisorCue'])
  })
  test('the followed sentence of each of the four is filled in, and the ready line says after the raise', async () => {
    const { REMINDERS } = await R()
    for (const name of NEW_FOUR) {
      const f = REMINDERS.find(r => r.name === name)?.followed ?? ''
      expect(f.length > 0 && f !== 'not decided yet').toBe(true)
    }
    const ready = REMINDERS.find(r => r.name === 'readyFallback')?.followed ?? ''
    expect(ready.includes('after the raise') && !ready.includes('after the line ends')).toBe(true)
  })
})

describe('MOD-530: the drive warning', () => {
  test('the warned command run again (same key) is not followed at once; another command settles nothing', async () => {
    const { settle } = await R()
    const list = one('driveWarn', { key: 'bench.sh --scene 3' })
    expect(settle(list, { on: 'bash', key: 'bench.sh --scene 3' })).toEqual({ waiting: [], outcomes: outcome('driveWarn', false) })
    expect(settle(list, { on: 'bash', key: 'ls' })).toEqual({ waiting: list, outcomes: [] })
  })
  test('the turn that counts ending with no rerun is followed; a turn already running when the raise was made does not count', async () => {
    const { settle } = await R()
    const list = one('driveWarn', { key: 'k' })
    expect(settle(list, { on: 'turnEnd' })).toEqual({ waiting: list, outcomes: [] })
    const started = settle(list, { on: 'turnStart' })
    expect(started.waiting).toEqual([{ name: 'driveWarn', rid: 'a', key: 'k', counting: true }])
    expect(settle(started.waiting, { on: 'turnEnd' })).toEqual({ waiting: [], outcomes: outcome('driveWarn', true) })
    // a rerun inside the turn that counts is not followed
    expect(settle(started.waiting, { on: 'bash', key: 'k' }).outcomes).toEqual(outcome('driveWarn', false))
  })
})

describe('MOD-530: the brain-edit warning', () => {
  test('another brain edit inside the span is not followed', async () => {
    const { settle } = await R()
    expect(settle(one('brainEdit'), { on: 'edit' })).toEqual({ waiting: [], outcomes: outcome('brainEdit', false) })
  })
  test('the turn that counts ending with no further edit is followed', async () => {
    const { settle } = await R()
    const list = one('brainEdit')
    expect(settle(list, { on: 'turnEnd' })).toEqual({ waiting: list, outcomes: [] })
    const started = settle(list, { on: 'turnStart' }).waiting
    expect(settle(started, { on: 'turnEnd' })).toEqual({ waiting: [], outcomes: outcome('brainEdit', true) })
  })
})

describe('MOD-530: the stall row', () => {
  const stalled = () => one('stall', { task: 'T-4', agentId: 'ag-4' })
  test('a message or stop for that worker is followed; one for another worker settles nothing', async () => {
    const { settle } = await R()
    expect(settle(stalled(), { on: 'reach', agentId: 'ag-4' })).toEqual({ waiting: [], outcomes: outcome('stall', true) })
    expect(settle(stalled(), { on: 'reach', agentId: 'ag-9' })).toEqual({ waiting: stalled(), outcomes: [] })
  })
  test('the turn that counts ending with the worker still stalled is not followed', async () => {
    const { settle } = await R()
    const started = settle(stalled(), { on: 'turnStart' }).waiting
    expect(settle(stalled(), { on: 'turnEnd', stalled: ['ag-4'] }).outcomes).toEqual([])
    expect(settle(started, { on: 'turnEnd', stalled: ['ag-4'] })).toEqual({ waiting: [], outcomes: outcome('stall', false) })
  })
  test('a worker that handed back is dropped with no row, and so is one no longer stalled at the turn end', async () => {
    const { settle } = await R()
    expect(settle(stalled(), { on: 'handback', agentId: 'ag-4' })).toEqual({ waiting: [], outcomes: [] })
    expect(settle(stalled(), { on: 'handback', agentId: 'ag-9' }).waiting).toHaveLength(1)
    const started = settle(stalled(), { on: 'turnStart' }).waiting
    expect(settle(started, { on: 'turnEnd', stalled: [] })).toEqual({ waiting: [], outcomes: [] })
    expect(settle(started, { on: 'turnEnd' })).toEqual({ waiting: [], outcomes: [] })
  })
})

describe('MOD-530: the notes prompt', () => {
  test('an ingest is followed', async () => {
    const { settle } = await R()
    expect(settle(one('notesPrompt'), { on: 'ingest' })).toEqual({ waiting: [], outcomes: outcome('notesPrompt', true) })
  })
  test('the prompt raised again settles the earlier raise as not followed; a turn settles nothing', async () => {
    const { settle } = await R()
    const list = one('notesPrompt')
    expect(settle(list, { on: 'raise', name: 'notesPrompt' })).toEqual({ waiting: [], outcomes: outcome('notesPrompt', false) })
    expect(settle(list, { on: 'raise', name: 'driveWarn' })).toEqual({ waiting: list, outcomes: [] })
    const started = settle(list, { on: 'turnStart' }).waiting
    expect(settle(started, { on: 'turnEnd' }).outcomes).toEqual([])
  })
  test('events of one reminder never settle another', async () => {
    const { settle } = await R()
    let list = one('driveWarn', { key: 'k' })
    list = wait(list, 'brainEdit', 'b')
    list = wait(list, 'stall', 's', { agentId: 'ag-4' })
    list = wait(list, 'notesPrompt', 'n')
    expect(settle(list, { on: 'ingest' }).outcomes).toEqual([{ name: 'notesPrompt', rid: 'n', followed: true }])
    expect(settle(list, { on: 'edit' }).outcomes).toEqual([{ name: 'brainEdit', rid: 'b', followed: false }])
    expect(settle(list, { on: 'bash', key: 'k' }).outcomes).toEqual([{ name: 'driveWarn', rid: 'a', followed: false }])
    expect(settle(list, { on: 'reach', agentId: 'ag-4' }).outcomes).toEqual([{ name: 'stall', rid: 's', followed: true }])
  })
})

describe('MOD-531: the scorecard names with no outcome rule', () => {
  test('the script list of names with no outcome rule is the names whose followed sentence is not decided yet', async () => {
    const { REMINDERS } = await R()
    const src = readFileSync(fileURLToPath(new URL('../../bin/evidence.mjs', import.meta.url)), 'utf8')
    const m = src.match(/const NO_OUTCOME_RULE = \[([^\]]*)\]/)
    expect(m !== null).toBe(true)
    const listed = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]).sort()
    const undecided = REMINDERS.filter(r => r.followed === 'not decided yet').map(r => r.name).sort()
    expect(listed).toEqual(undecided)
  })
})

describe('MOD-624: recordOutcome settles', () => {
  test('entry text, and the settle cases', async () => {
    const { REMINDERS, settle, waitFor } = await R()
    const e = REMINDERS.find(r => r.name === 'recordOutcome')
    expect(e).toMatchObject({ audience: 'brain', limited: false })
    expect(e.followed).toContain('"it is not project work"')
    for (const tool of ['card', 'land', 'entry']) expect(settle(wait([], 'recordOutcome', 'a'), { on: 'tool', tool }).outcomes).toEqual([{ name: 'recordOutcome', rid: 'a', followed: true }])
    for (const tool of ['dispatch', 'verdict', 'merge']) expect(settle(wait([], 'recordOutcome', 'a'), { on: 'tool', tool })).toEqual({ waiting: wait([], 'recordOutcome', 'a'), outcomes: [] })
    for (const name of ['landNudge', 'parentNudge']) expect(settle(wait([], name, 'b'), { on: 'tool', tool: 'entry' }).outcomes).toEqual([{ name, rid: 'b', followed: true }])
    const l = wait([], 'recordOutcome', 'a')
    expect(settle(l, { on: 'prompt' })).toEqual({ waiting: l, outcomes: [] })
    expect(settle(l, { on: 'turnEnd' })).toEqual({ waiting: l, outcomes: [] })
    const started = settle(l, { on: 'turnStart' })
    expect(started.waiting[0].counting).toBe(true)
    expect(settle(started.waiting, { on: 'turnEnd' })).toEqual({ waiting: [], outcomes: [{ name: 'recordOutcome', rid: 'a', followed: false }] })
    const two = waitFor(waitFor([], { name: 'recordOutcome', rid: 'old' }), { name: 'recordOutcome', rid: 'new' })
    expect(two.map(w => w.rid)).toEqual(['new'])
  })
})
