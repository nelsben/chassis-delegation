// MOD-537: the accept row of a merge a helper agent ran carries who ran it.
import { test, expect, describe } from './kit.mjs'

describe('MOD-537: acceptRow takes by and byAgent', () => {
  const rec = { task: 'T-1', subtask: 'main', attempt: 1, sha: 'abc1234' }
  test('with by and byAgent given the row carries both', async () => {
    const { acceptRow } = await import('../../hooks/lib/attempts.ts')
    const row = acceptRow(rec, 'merged', 5, { route: 'hand', by: 'agent', byAgent: 'helper-1' })
    expect(row).toEqual({ kind: 'accept', task: 'T-1', subtask: 'main', attempt: 1, sha: 'abc1234', at: 5, how: 'merged', route: 'hand', by: 'agent', byAgent: 'helper-1' })
  })
  test('without them the row is what it was', async () => {
    const { acceptRow } = await import('../../hooks/lib/attempts.ts')
    const row = acceptRow(rec, 'merged', 5, { route: 'hand' })
    expect(row).toEqual({ kind: 'accept', task: 'T-1', subtask: 'main', attempt: 1, sha: 'abc1234', at: 5, how: 'merged', route: 'hand' })
    expect('by' in row).toBe(false)
    expect('byAgent' in row).toBe(false)
    expect(acceptRow(rec, 'accepted', 5)).toEqual({ kind: 'accept', task: 'T-1', subtask: 'main', attempt: 1, sha: 'abc1234', at: 5, how: 'accepted' })
  })
})
