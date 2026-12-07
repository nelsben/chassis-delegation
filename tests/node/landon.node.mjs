// MOD-552: the accept row's `on`: the branch a patch landing was found on, when it is not the target's.
import { test, expect, describe } from './kit.mjs'

describe('MOD-552: onBranch', () => {
  test('a branch of another name than the target\'s gives its name; the target\'s name, with or without origin/, gives nothing', async () => {
    const { onBranch } = await import('../../hooks/lib/attempts.ts')
    expect(onBranch('release/1.2\n', 'origin/main')).toBe('release/1.2')
    expect(onBranch('main\n', 'origin/main')).toBeUndefined()
    expect(onBranch('  main  ', 'main')).toBeUndefined()
    expect(onBranch('develop', 'origin/develop')).toBeUndefined()
    expect(onBranch('HEAD\n', 'origin/main')).toBe('HEAD')
  })
  test('nothing printed, or no answer, gives nothing', async () => {
    const { onBranch } = await import('../../hooks/lib/attempts.ts')
    expect(onBranch('', 'origin/main')).toBeUndefined()
    expect(onBranch('\n', 'origin/main')).toBeUndefined()
    expect(onBranch(undefined, 'origin/main')).toBeUndefined()
  })
  test('only the first line is read', async () => {
    const { onBranch } = await import('../../hooks/lib/attempts.ts')
    expect(onBranch('feature/x\nmain\n', 'origin/main')).toBe('feature/x')
  })
})

describe('MOD-552: landVia and acceptRow carry on', () => {
  test('landVia passes on through when the probe holds it and adds no key when it does not', async () => {
    const { landVia } = await import('../../hooks/lib/attempts.ts')
    expect(landVia({ picked: true, landedSha: 'a'.repeat(40), root: '/r', on: 'feature/x' })).toEqual({ route: 'patch', landedSha: 'a'.repeat(40), root: '/r', on: 'feature/x' })
    expect(Object.keys(landVia({ picked: true, root: '/r' }))).not.toContain('on')
    expect(Object.keys(landVia({ picked: true, root: '/r', on: '' }))).not.toContain('on')
  })
  test('acceptRow adds on only when given, and without it returns what it returned before', async () => {
    const { acceptRow } = await import('../../hooks/lib/attempts.ts')
    const rec = { task: 'T-1', subtask: 'main', attempt: 1, sha: 'abc1234' }
    const without = acceptRow(rec, 'merged', 5, { route: 'patch', landedSha: 'a'.repeat(40), root: '/r' })
    expect(without).toEqual({ kind: 'accept', task: 'T-1', subtask: 'main', attempt: 1, sha: 'abc1234', at: 5, how: 'merged', route: 'patch', landedSha: 'a'.repeat(40), root: '/r' })
    expect(Object.keys(without)).not.toContain('on')
    expect(Object.keys(acceptRow(rec, 'accepted', 5))).not.toContain('on')
    expect(acceptRow(rec, 'merged', 5, { route: 'patch', on: 'feature/x' })).toMatchObject({ route: 'patch', on: 'feature/x' })
  })
})
