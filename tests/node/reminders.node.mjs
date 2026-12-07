// MOD-527: the reminder list, the raised row and the one-per-turn limit. Pure.
import { test, expect, describe } from './kit.mjs'

const R = () => import('../../hooks/lib/reminders.ts')
const LIMITED = ['driveWarn', 'freshSession', 'brainEdit', 'notesPrompt']

describe('MOD-527: the list', () => {
  test('holds exactly the ten names', async () => {
    const { REMINDERS } = await R()
    expect(REMINDERS.map(r => r.name)).toEqual(['driveWarn', 'freshSession', 'brainEdit', 'notesPrompt', 'readyFallback', 'stall', 'landNudge', 'parentNudge', 'advisorCue', 'spendWarn'])
  })
  test('exactly four are limited, and only spendWarn has the audience worker', async () => {
    const { REMINDERS } = await R()
    expect(REMINDERS.filter(r => r.limited).map(r => r.name)).toEqual(LIMITED)
    expect(REMINDERS.filter(r => r.audience === 'worker').map(r => r.name)).toEqual(['spendWarn'])
    expect(REMINDERS.filter(r => r.audience === 'brain')).toHaveLength(9)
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
    for (const name of ['readyFallback', 'stall', 'landNudge', 'parentNudge', 'advisorCue', 'spendWarn']) {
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
