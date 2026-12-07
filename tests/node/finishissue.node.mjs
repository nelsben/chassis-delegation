// MOD-189: a card with issue: / parent: gets Refs in pr.md and a printed gh issue close line at finish. Pure.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/mergecmd.ts')

describe('MOD-542: finishLines never prints the remote branch delete', () => {
  test('a plain finish, a finish with a failed close and a release: no line holds --delete', async () => {
    const { finishLines } = await lib()
    const plain = finishLines({ branch: 'b' })
    const failed = finishLines({ branch: 'b', issue: 12, ownerRepo: 'acme/widgets', pr: 34, closed: { task: { ok: false, why: 'HTTP 403' } } })
    const release = finishLines({ branch: 'b', version: '1.2.3', loadedClone: '/c' })
    expect(plain).toEqual([])
    expect(failed).toEqual(["gh issue close 12 --repo acme/widgets --comment 'merged in #34' (close failed: HTTP 403)"])
    expect(release).toEqual(['git tag -a v1.2.3 -m v1.2.3', 'git push origin v1.2.3', 'git -C /c pull --ff-only'])
    for (const out of [plain, failed, release]) expect(out.some(l => l.includes('--delete'))).toBe(false)
  })
})

describe('MOD-189: finishLines with an issue', () => {
  test('issue and pr: the close line comes first, the comment names the PR', async () => {
    const { finishLines } = await lib()
    expect(finishLines({ branch: 'agent/mod/MOD-1', issue: 12, ownerRepo: 'acme/widgets', pr: 34, sha: 'abcdef0123456789' })).toEqual([
      'gh issue close 12 --repo acme/widgets --comment \'merged in #34\'',
    ])
  })
  test('issue and no pr: the comment names the first 7 of the sha', async () => {
    const { finishLines } = await lib()
    expect(finishLines({ branch: 'b', issue: 12, ownerRepo: 'acme/widgets', sha: 'abcdef0123456789' })[0]).toBe("gh issue close 12 --repo acme/widgets --comment 'merged at abcdef0'")
  })
  test('issue and parent: the parent pointer is the last line, after release lines', async () => {
    const { finishLines } = await lib()
    const out = finishLines({ branch: 'b', version: '1.2.3', issue: 12, parent: 7, ownerRepo: 'acme/widgets', pr: 34 })
    expect(out[0]).toBe("gh issue close 12 --repo acme/widgets --comment 'merged in #34'")
    expect(out[1]).toBe('git tag -a v1.2.3 -m v1.2.3')
    expect(out.some(l => l.includes('--delete'))).toBe(false)
    expect(out.at(-1)).toBe('# parent #7: gh issue view 7 --repo acme/widgets --json subIssuesSummary; close it by hand when every task is done')
  })
  test('neither: unchanged', async () => {
    const { finishLines } = await lib()
    expect(finishLines({ branch: 'b' })).toEqual([])
    expect(finishLines({ branch: 'b', issue: 12 })).toEqual([])
  })
  test('MOD-195: siblings all closed but the task: the parent close line follows the task close line', async () => {
    const { finishLines } = await lib()
    const out = finishLines({ branch: 'b', issue: 12, parent: 7, ownerRepo: 'acme/widgets', pr: 34, siblings: [{ number: 11, state: 'closed' }, { number: 12, state: 'OPEN' }] })
    expect(out).toEqual([
      "gh issue close 12 --repo acme/widgets --comment 'merged in #34'",
      "gh issue close 7 --repo acme/widgets --comment 'all 2 tasks done'",
    ])
  })
  test('MOD-195: a sibling still open: the comment names the open ones, no close line', async () => {
    const { finishLines } = await lib()
    const out = finishLines({ branch: 'b', issue: 12, parent: 7, ownerRepo: 'acme/widgets', pr: 34, siblings: [{ number: 10, state: 'OPEN' }, { number: 11, state: 'OPEN' }, { number: 12, state: 'OPEN' }] })
    expect(out.at(-1)).toBe('# parent #7: 2 of 3 tasks still open (#10, #11)')
    expect(out.some(l => l.startsWith('gh issue close 7 '))).toBe(false)
  })
  test('MOD-195: no siblings given: today\'s comment line', async () => {
    const { finishLines } = await lib()
    expect(finishLines({ branch: 'b', issue: 12, parent: 7, ownerRepo: 'acme/widgets', pr: 34 }).at(-1)).toBe('# parent #7: gh issue view 7 --repo acme/widgets --json subIssuesSummary; close it by hand when every task is done')
  })
})

describe('MOD-286: finish walks up the tree', () => {
  const sub = (n, state) => ({ number: n, state })
  test('chain of three all closed yields three closes', async () => {
    const { closesOf, finishLines } = await lib()
    const chain = [
      { number: 7, siblings: [sub(11, 'CLOSED'), sub(12, 'OPEN')] },
      { number: 5, siblings: [sub(7, 'OPEN'), sub(8, 'CLOSED'), sub(9, 'CLOSED')] },
      { number: 3, siblings: [sub(5, 'OPEN')] },
    ]
    const plan = closesOf({ issue: 12, ownerRepo: 'acme/widgets', pr: 34, chain })
    expect(plan.task).toEqual({ issue: 12, comment: 'merged in #34' })
    expect(plan.ancestors).toEqual([
      { issue: 7, comment: 'all 2 tasks done' },
      { issue: 5, comment: 'all 3 sub-issues done' },
      { issue: 3, comment: 'all 1 sub-issues done' },
    ])
    const out = finishLines({ branch: 'b', issue: 12, ownerRepo: 'acme/widgets', pr: 34, chain })
    expect(out.filter(l => l.startsWith('gh issue close')).length).toBe(4)
    expect(out).toContain("gh issue close 3 --repo acme/widgets --comment 'all 1 sub-issues done'")
  })
  test('the grandparent has one open sub-issue: task and parent closed, its still-open line, nothing above', async () => {
    const { closesOf, finishLines } = await lib()
    const chain = [
      { number: 7, siblings: [sub(12, 'OPEN')] },
      { number: 5, siblings: [sub(7, 'OPEN'), sub(8, 'OPEN'), sub(9, 'CLOSED')] },
    ]
    const plan = closesOf({ issue: 12, ownerRepo: 'acme/widgets', pr: 34, chain })
    expect(plan.ancestors).toEqual([{ issue: 7, comment: 'all 1 tasks done' }])
    const out = finishLines({ branch: 'b', issue: 12, parent: 7, ownerRepo: 'acme/widgets', pr: 34, chain })
    expect(out.at(-1)).toBe('# parent #5: 1 of 3 still open (#8)')
    expect(out.some(l => l.startsWith('gh issue close 5 '))).toBe(false)
  })
  test('a failed read of an ancestor: one line, nothing above it closed', async () => {
    const { finishLines } = await lib()
    const out = finishLines({ branch: 'b', issue: 12, parent: 7, ownerRepo: 'acme/widgets', pr: 34, chain: [{ number: 7, siblings: [sub(12, 'OPEN')] }], readFailed: { number: 5, why: 'HTTP 502' } })
    expect(out.at(-1)).toBe('# parent #5: read failed: HTTP 502')
  })
  test('a failed ancestor close keeps its line with the reason', async () => {
    const { finishLines } = await lib()
    const chain = [{ number: 7, siblings: [sub(12, 'OPEN')] }, { number: 5, siblings: [sub(7, 'OPEN')] }]
    const out = finishLines({ branch: 'b', issue: 12, ownerRepo: 'acme/widgets', pr: 34, chain, closed: { task: { ok: true }, ancestors: [{ ok: true }, { ok: false, why: 'HTTP 403' }] } })
    expect(out).toEqual(["gh issue close 5 --repo acme/widgets --comment 'all 1 sub-issues done' (close failed: HTTP 403)"])
  })
  test('the nudge names the first ancestor left open', async () => {
    const { parentNudge } = await import('../../hooks/lib/landnudge.ts')
    const above = [{ number: 5, siblings: [sub(7, 'OPEN'), sub(8, 'OPEN')] }]
    expect(parentNudge(7, 12, [sub(12, 'OPEN')], above)).toEqual({ number: 5, open: 1 })
    expect(parentNudge(7, 12, [sub(11, 'OPEN'), sub(12, 'OPEN')], above)).toEqual({ number: 7, open: 1 })
  })
})

describe('MOD-460: a partial card leaves its issue open', () => {
  test('closesOf with partial true gives no task and no ancestors', async () => {
    const { closesOf } = await lib()
    expect(closesOf({ issue: 12, parent: 7, ownerRepo: 'acme/widgets', pr: 34, partial: true, siblings: [{ number: 12, state: 'CLOSED' }] })).toEqual({ ancestors: [] })
  })
  test('finishLines with partial true, an issue and a parent: the left-open line alone, and no gh issue close line', async () => {
    const { finishLines } = await lib()
    expect(finishLines({ branch: 'agent/mod/MOD-1', partial: true, issue: 12, parent: 7, ownerRepo: 'acme/widgets', pr: 34 })).toEqual([
      '# issue #12 left open: the card says partial: true',
    ])
  })
})

describe('MOD-540: the walk stops at an epic and prints its close', () => {
  const sub = (n, state) => ({ number: n, state })
  test('task, story, epic: the story is closed, the epic is returned and printed as a comment', async () => {
    const { walkAncestors, closesOf, finishLines } = await lib()
    const chain = [
      { number: 7, siblings: [sub(11, 'CLOSED'), sub(12, 'OPEN')] },
      { number: 5, siblings: [sub(7, 'OPEN'), sub(8, 'CLOSED'), sub(9, 'CLOSED')], epic: true },
    ]
    expect(walkAncestors(12, chain)).toEqual({ closes: [{ issue: 7, comment: 'all 2 tasks done' }], epic: { number: 5, total: 3, comment: 'all 3 sub-issues done' } })
    expect(closesOf({ issue: 12, ownerRepo: 'acme/widgets', pr: 34, chain }).ancestors).toEqual([{ issue: 7, comment: 'all 2 tasks done' }])
    const out = finishLines({ branch: 'b', issue: 12, parent: 7, ownerRepo: 'acme/widgets', pr: 34, chain })
    expect(out.slice(-2)).toEqual(["# epic #5: all 3 children closed; it closes on the owner's yes", "# gh issue close 5 --repo acme/widgets --comment 'all 3 sub-issues done'"])
    expect(out.some(l => l.startsWith('gh issue close 5 '))).toBe(false)
    expect(out).toContain("gh issue close 7 --repo acme/widgets --comment 'all 2 tasks done'")
  })
  test('an epic that is the direct parent: only the task is closed, the comment carries tasks done', async () => {
    const { walkAncestors, closesOf, finishLines } = await lib()
    const chain = [{ number: 7, siblings: [sub(11, 'CLOSED'), sub(12, 'OPEN')], epic: true }]
    expect(walkAncestors(12, chain)).toEqual({ closes: [], epic: { number: 7, total: 2, comment: 'all 2 tasks done' } })
    expect(closesOf({ issue: 12, ownerRepo: 'acme/widgets', pr: 34, chain }).ancestors).toEqual([])
    const out = finishLines({ branch: 'b', issue: 12, parent: 7, ownerRepo: 'acme/widgets', pr: 34, chain })
    expect(out.filter(l => l.startsWith('gh issue close '))).toEqual(["gh issue close 12 --repo acme/widgets --comment 'merged in #34'"])
    expect(out.at(-1)).toBe("# gh issue close 7 --repo acme/widgets --comment 'all 2 tasks done'")
  })
  test('an epic with one sub-issue still open: today\'s stop and today\'s line, no epic line', async () => {
    const { walkAncestors, finishLines } = await lib()
    const chain = [{ number: 7, siblings: [sub(12, 'OPEN')] }, { number: 5, siblings: [sub(7, 'OPEN'), sub(8, 'OPEN'), sub(9, 'CLOSED')], epic: true }]
    expect(walkAncestors(12, chain)).toEqual({ closes: [{ issue: 7, comment: 'all 1 tasks done' }], stop: { number: 5, open: [8], total: 3 } })
    const out = finishLines({ branch: 'b', issue: 12, parent: 7, ownerRepo: 'acme/widgets', pr: 34, chain })
    expect(out.at(-1)).toBe('# parent #5: 1 of 3 still open (#8)')
    expect(out.some(l => l.includes('epic'))).toBe(false)
  })
  test('four ancestors with no epic flag and every sub-issue closed: four closes, no epic in the result', async () => {
    const { walkAncestors } = await lib()
    const chain = [
      { number: 7, siblings: [sub(12, 'OPEN')] },
      { number: 6, siblings: [sub(7, 'OPEN')] },
      { number: 5, siblings: [sub(6, 'OPEN')] },
      { number: 4, siblings: [sub(5, 'OPEN')] },
    ]
    const r = walkAncestors(12, chain)
    expect(r.closes.map(c => c.issue)).toEqual([7, 6, 5, 4])
    expect('epic' in r).toBe(false)
    expect('stop' in r).toBe(false)
  })
})
