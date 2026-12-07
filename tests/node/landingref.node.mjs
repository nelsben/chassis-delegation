// MOD-533 (#764): landingRef, the ref the landing check reads. Pure.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/mergecmd.ts')

describe('MOD-533: landingRef', () => {
  test('unset gives origin/main', async () => {
    const { landingRef } = await lib()
    expect(landingRef('', false)).toBe('origin/main')
    expect(landingRef('  ', false, true)).toBe('origin/main')
  })
  test('a branch on the remote gives origin/<name>, with or without an origin/ prefix', async () => {
    const { landingRef } = await lib()
    expect(landingRef('work', true)).toBe('origin/work')
    expect(landingRef('origin/work', true)).toBe('origin/work')
    expect(landingRef('work', true, true)).toBe('origin/work')
  })
  test('a branch only local gives the local name', async () => {
    const { landingRef } = await lib()
    expect(landingRef('work', false, true)).toBe('work')
    expect(landingRef('origin/work', false, true)).toBe('work')
  })
  test('a sha, a tag or an unknown name gives origin/main', async () => {
    const { landingRef } = await lib()
    expect(landingRef('abcdef1234567', false)).toBe('origin/main')
    expect(landingRef('v1.2', false)).toBe('origin/main')
    expect(landingRef('nope', false, false)).toBe('origin/main')
  })
  test('MOD-546: mergeTarget takes a local-only branch as the target, marked local', async () => {
    const { mergeTarget } = await lib()
    expect(mergeTarget('work', false, true)).toEqual({ baseRef: 'work', def: 'work', local: true })
  })
})
