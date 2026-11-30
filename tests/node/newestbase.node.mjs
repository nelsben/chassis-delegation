// MOD-465 (#707): newestBase, the MOD-272 rule as one helper. Pure: a made-up ancestry table, no git.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/verify-native.ts')

const h = (c) => c.repeat(40)
const X = h('a')
const Y = h('b')
const Z = h('c')
const SHA = h('f')

// `up` maps a commit to the commits it is an ancestor of (itself included); `mb` maps a ref to its merge-base answer.
function reads(up, mb) {
  const calls = { mergeBase: [], isAncestor: [] }
  return {
    calls,
    mergeBase: async (a, b) => {
      calls.mergeBase.push([a, b])
      return mb[a] ?? ''
    },
    isAncestor: async (a, b) => {
      calls.isAncestor.push([a, b])
      return a === b || (up[a] ?? []).includes(b)
    },
  }
}

describe('MOD-465: newestBase', () => {
  test('a recorded base that is an ancestor of a ref merge-base gives that merge-base', async () => {
    const { newestBase } = await lib()
    const r = reads({ [X]: [Y, SHA], [Y]: [SHA] }, { 'origin/main': Y })
    expect(await newestBase(r, X, SHA, ['origin/main', 'main'])).toBe(Y)
  })
  test('every ref merge-base equal to recorded gives recorded', async () => {
    const { newestBase } = await lib()
    const r = reads({ [X]: [SHA] }, { 'origin/main': X, main: X })
    expect(await newestBase(r, X, SHA, ['origin/main', 'main'])).toBe(X)
  })
  test('a recorded base that is not an ancestor of sha gives recorded and makes no mergeBase read', async () => {
    const { newestBase } = await lib()
    const r = reads({}, { 'origin/main': Y })
    expect(await newestBase(r, X, SHA, ['origin/main'])).toBe(X)
    expect(r.calls.mergeBase).toEqual([])
  })
  test('two candidates where neither is an ancestor of the other give recorded', async () => {
    const { newestBase } = await lib()
    const r = reads({ [X]: [SHA], [Y]: [SHA] }, { 'origin/main': Y })
    expect(await newestBase(r, X, SHA, ['origin/main'])).toBe(X)
  })
  test('a ref whose answer is empty or not hex is left out', async () => {
    const { newestBase } = await lib()
    const r = reads({ [X]: [Y, SHA], [Y]: [SHA] }, { 'origin/main': '', main: 'not-a-sha', 'origin/master': Y })
    expect(await newestBase(r, X, SHA, ['origin/main', 'main', 'origin/master'])).toBe(Y)
  })
  test('three candidates in a line give the last of the line', async () => {
    const { newestBase } = await lib()
    const r = reads({ [X]: [Y, Z, SHA], [Y]: [Z, SHA], [Z]: [SHA] }, { 'origin/main': Z, main: Y })
    expect(await newestBase(r, X, SHA, ['main', 'origin/main'])).toBe(Z)
  })
})
