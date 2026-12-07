// MOD-554: a judged worker that hands back again at its judged commit. The pure parts: when a hand-back is late, the wake answer, the row text, the ledger row and its key.
import { test, expect, describe } from './kit.mjs'
import { lateHandback, lateText, lateRow, ledgerRowKey } from '../../hooks/lib/attempts.ts'

const REC = { task: 'T-4', subtask: 'main', attempt: 2, kind: 'resume', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', sha: '1234abcd', agentId: 'agent-4', verdictAt: 100, at: 50 }
const IN = { last: REC, attempt: 2, agentId: 'agent-4', verdictTurn: 'turn-1', turnId: 'turn-2', hasReport: true }

describe('MOD-554: lateHandback', () => {
  test('all conditions hold with a report line: late is report and the brain is not woken', () => {
    expect(lateHandback(IN)).toEqual({ late: 'report', wake: false })
  })
  test('a spawn record counts too, and a verdict other than pending of any word', () => {
    expect(lateHandback({ ...IN, last: { ...REC, kind: 'spawn' } })?.late).toBe('report')
    expect(lateHandback({ ...IN, last: { ...REC, verdict: 'refuted' } })?.late).toBe('report')
  })
  test('each condition failing alone gives no', () => {
    const no = i => expect(lateHandback(i)).toBeUndefined()
    no({ ...IN, last: undefined })
    no({ ...IN, last: { ...REC, attempt: 3 } })
    no({ ...IN, attempt: 3 })
    for (const kind of ['verify', 'review', 'work-present']) no({ ...IN, last: { ...REC, kind } })
    no({ ...IN, last: { ...REC, verdict: 'pending' } })
    no({ ...IN, last: { ...REC, sha: undefined } })
    no({ ...IN, last: { ...REC, agentId: 'agent-5' } })
    no({ ...IN, last: { ...REC, agentId: undefined } })
    no({ ...IN, last: { ...REC, retired: 'merged' } })
    no({ ...IN, last: { ...REC, blocked: 'blocked by environment: x' } })
    no({ ...IN, last: { ...REC, late: 'report' } })
    no({ ...IN, last: { ...REC, late: 'none' } })
    no({ ...IN, verdictTurn: undefined })
    no({ ...IN, turnId: undefined })
    no({ ...IN, turnId: 'turn-1' })
    no({ ...IN, hasReport: false })
    no({ ...IN, hasReport: false, messagedAt: 100 })
    no({ ...IN, hasReport: false, messagedAt: 99 })
    no({ ...IN, hasReport: false, messagedAt: 200, last: { ...REC, verdictAt: undefined } })
  })
  test('no report line and a delivery later than the verdict: late is none and the brain is woken', () => {
    expect(lateHandback({ ...IN, hasReport: false, messagedAt: 101 })).toEqual({ late: 'none', wake: true })
  })
  test('a report line and a delivery later than the verdict: late is report and the brain is woken', () => {
    expect(lateHandback({ ...IN, messagedAt: 101 })).toEqual({ late: 'report', wake: true })
  })
  test('a report line and a delivery before the verdict: late is report, no wake', () => {
    expect(lateHandback({ ...IN, messagedAt: 99 })).toEqual({ late: 'report', wake: false })
    expect(lateHandback({ ...IN, messagedAt: undefined })).toEqual({ late: 'report', wake: false })
  })
})

describe('MOD-554: the row, the ledger row and its key', () => {
  test('the row reads word for word, with a report line and with none', () => {
    expect(lateText('chassis-delegation', 'T-4', REC, true)).toBe(
      'chassis-delegation: T-4 handed back again at the judged commit 1234abcd with a report line: nothing was judged again. To judge it again: dispatch task=T-4 verify=1234abcd (or /dispatch T-4 --verify 1234abcd)',
    )
    expect(lateText('chassis-delegation', 'T-4/ui', REC, false)).toContain('T-4/ui handed back again at the judged commit 1234abcd with no report line: nothing')
    expect(lateText('chassis-delegation', 'T-4/ui', REC, false)).toContain('dispatch task=T-4 verify=1234abcd')
  })
  test('the ledger row has no verdict, carries judgedFrom when the record does, and its key is late|<task>|<subtask>|<attempt>', () => {
    const row = lateRow(REC, 'report', 300)
    expect(row).toEqual({ kind: 'late', task: 'T-4', subtask: 'main', attempt: 2, sha: '1234abcd', late: 'report', at: 300, agentId: 'agent-4' })
    expect('verdict' in row).toBe(false)
    expect(lateRow({ ...REC, judgedFrom: 'git' }, 'none', 1)).toMatchObject({ judgedFrom: 'git', late: 'none' })
    expect(ledgerRowKey(row)).toBe('late|T-4|main|2')
    expect(ledgerRowKey({ ...row, sha: 'other', late: 'none' })).toBe('late|T-4|main|2')
    expect(ledgerRowKey({ ...row, subtask: 'ui', attempt: 3 })).toBe('late|T-4|ui|3')
  })
})
