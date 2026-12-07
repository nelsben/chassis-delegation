// MOD-382 (#515): merge's target for a baseRef naming a local branch origin lacks (MOD-546: it no longer refuses; it lands on the local branch). Pure.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/mergecmd.ts')

describe('MOD-382: mergeTarget with a local-only baseRef', () => {
  test('MOD-546: a local-only name is the target itself: the local branch to rebase onto and the name, marked local, no refuse', async () => {
    const { mergeTarget } = await lib()
    const t = mergeTarget('work', false, true)
    expect(t).toEqual({ baseRef: 'work', def: 'work', local: true })
    expect('refuse' in t).toBe(false)
  })
  test('MOD-546: localBaseLine is gone', async () => {
    expect('localBaseLine' in (await lib())).toBe(false)
  })
  test('the same name on origin is the target, with no refuse', async () => {
    const { mergeTarget } = await lib()
    const t = mergeTarget('work', true, true)
    expect(t).toEqual({ baseRef: 'origin/work', def: 'work' })
    expect('refuse' in t).toBe(false)
  })
  test('origin/<name> behaves the same as the bare name', async () => {
    const { mergeTarget } = await lib()
    expect(mergeTarget('origin/work', false, true)).toEqual({ baseRef: 'work', def: 'work', local: true })
    expect(mergeTarget('origin/work', true)).toEqual({ baseRef: 'origin/work', def: 'work' })
  })
  test('a name that is neither, and the empty value, keep today\'s result', async () => {
    const { mergeTarget } = await lib()
    expect(mergeTarget('v1.2', false, false)).toEqual({ baseRef: 'origin/main', def: 'main', note: 'baseRef v1.2 is not a branch; merging onto main' })
    expect(mergeTarget('v1.2', false)).toEqual({ baseRef: 'origin/main', def: 'main', note: 'baseRef v1.2 is not a branch; merging onto main' })
    expect(mergeTarget('', false, true)).toEqual({ baseRef: 'origin/main', def: 'main' })
  })
})
