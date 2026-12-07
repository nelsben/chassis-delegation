// MOD-525: the outside-folder listing code in hooks/lib/outside.ts takes the engine interface as a parameter. Each test builds
// a small stand-in with only the nouns the function calls.
import { test, expect, describe } from './kit.mjs'

const O = () => import('../../hooks/lib/outside.ts')
const stand = (fs, extra = {}) => ({ fs, clock: { now: async () => 1000 }, ...extra })

describe('outside: listing code', () => {
  test('listRoot gives { root, entries: [] } for a root whose stat throws ENOENT', async () => {
    const { listRoot } = await O()
    const $ = stand({ stat: async () => { throw new Error('ENOENT: no such file') } })
    expect(await listRoot($, '/out')).toEqual({ root: '/out', entries: [] })
  })

  test('listRoot of a root that is a file gives one entry with path empty', async () => {
    const { listRoot } = await O()
    const $ = stand({ stat: async () => ({ kind: 'file', size: 5, mtimeMs: 7 }) })
    expect(await listRoot($, '/out/a.txt')).toEqual({ root: '/out/a.txt', entries: [{ path: '', size: 5, mtimeMs: 7 }] })
  })

  test('listRoot of a folder with a file and a sub-folder holding a file gives two entries relative to the root', async () => {
    const { listRoot } = await O()
    const tree = {
      '/out': [
        { name: 'a.txt', kind: 'file', size: 1, mtimeMs: 2, isLink: false },
        { name: 'sub', kind: 'dir', size: 0, mtimeMs: 3, isLink: false },
      ],
      '/out/sub': [{ name: 'b.txt', kind: 'file', size: 4, mtimeMs: 5, isLink: false }],
    }
    const $ = stand({ stat: async () => ({ kind: 'dir', size: 0, mtimeMs: 9 }), list: async (d) => tree[d] })
    const got = await listRoot($, '/out')
    expect(got).toEqual({
      root: '/out',
      entries: [
        { path: 'a.txt', size: 1, mtimeMs: 2 },
        { path: 'sub/b.txt', size: 4, mtimeMs: 5 },
      ],
    })
  })

  test('listRoot of a root whose stat throws another error gives { root, error }', async () => {
    const { listRoot } = await O()
    const $ = stand({ stat: async () => { throw new Error('EACCES: denied') } })
    const got = await listRoot($, '/out')
    expect(got.root).toBe('/out')
    expect(String(got.error)).toContain('EACCES')
    expect('entries' in got).toBe(false)
  })

  test('capListing cuts a listing of 201 entries to 200 and marks it truncated', async () => {
    const { capListing } = await O()
    const entries = Array.from({ length: 201 }, (_, i) => ({ path: `f${i}`, size: 1, mtimeMs: 1 }))
    const got = capListing({ root: '/out', entries })
    expect(got.entries.length).toBe(200)
    expect(got.truncated).toBe(true)
  })

  test('capListing leaves a listing of 200 entries as it is', async () => {
    const { capListing } = await O()
    const l = { root: '/out', entries: Array.from({ length: 200 }, (_, i) => ({ path: `f${i}`, size: 1, mtimeMs: 1 })) }
    expect(capListing(l)).toBe(l)
  })

  test('outsideFor with no task gives undefined', async () => {
    const { outsideFor } = await O()
    expect(await outsideFor({}, {}, undefined)).toBeUndefined()
  })

  test('tmpDirOf gives empty when env.get throws', async () => {
    const { tmpDirOf } = await O()
    expect(await tmpDirOf({ env: { get: async () => { throw new Error('x') } } })).toBe('')
  })
})
