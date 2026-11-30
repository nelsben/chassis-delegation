// MOD-462 (#698): foldPaths keeps a stored path list under a cap by folding to folders. Pure.
import { test, expect, describe } from './kit.mjs'
import { foldPaths, foldRows } from '../../hooks/lib/pathlog.ts'

const covered = (inp, out) => inp.every(p => out.some(o => p === o || p.startsWith(o + '/')))

describe('MOD-462: foldPaths', () => {
  test('300 paths in three folders with cap 200 give the three folders', () => {
    const paths = []
    for (const d of ['/w/a/x', '/w/b/y', '/w/c/z']) for (let i = 0; i < 100; i++) paths.push(`${d}/f${i}.txt`)
    expect(foldPaths(paths, 200)).toEqual(['/w/a/x', '/w/b/y', '/w/c/z'])
  })
  test('a list at the cap comes back unchanged and in order', () => {
    const paths = ['/w/b/1', '/w/a/2', '/w/a/2/x', '/w/c/3']
    expect(foldPaths(paths, 4)).toEqual(paths)
    expect(foldPaths([], 4)).toEqual([])
  })
  test('an entry under another entry is removed before any cut', () => {
    const paths = ['/w/a/b/c', '/w/a/b', '/w/q/r/s', '/w/a/b/d/e']
    expect(foldPaths(paths, 3)).toEqual(['/w/a/b', '/w/q/r/s'])
  })
  test('absolute paths are never cut below 3 segments', () => {
    const paths = ['/a/b/c/d', '/a/b/e/f', '/a/b/g/h', '/x/y/z/1']
    // depth 3 gives /a/b/c, /a/b/e, /a/b/g, /x/y/z (4): over 3; floor stays at 3, so cut to first 3
    expect(foldPaths(paths, 3)).toEqual(['/a/b/c', '/a/b/e', '/a/b/g'])
  })
  test('relative paths fold down to 1 segment, never below', () => {
    const paths = ['a/b/1', 'a/b/2', 'a/c/3', 'b/d/4', 'b/e/5']
    expect(foldPaths(paths, 2)).toEqual(['a', 'b'])
    expect(foldPaths(['a/1', 'b/2', 'c/3'], 2)).toEqual(['a', 'b'])
  })
  test('depth is the largest that fits; a short entry stays as it is', () => {
    const paths = ['/w/a/b/1', '/w/a/b/2', '/w/a/c/3', '/w/a/c/4', '/w/d']
    expect(foldPaths(paths, 3)).toEqual(['/w/a/b', '/w/a/c', '/w/d'])
  })
  test('every input path is covered by an output entry when the floor suffices', () => {
    const paths = []
    for (let i = 0; i < 5; i++) for (let j = 0; j < 10; j++) for (let k = 0; k < 3; k++) paths.push(`/r/x/p${i}/q${j}/f${k}.txt`)
    const out = foldPaths(paths, 50)
    expect(out.length).toBe(50)
    expect(covered(paths, out)).toBe(true)
    expect(out[0]).toBe('/r/x/p0/q0')
  })
  test('no output entry ends in a slash and none is empty or /', () => {
    const paths = ['/w/a/b/', '/w/a/b/c/', '/w/x/y/z/', '/', '', '/w/x/y/w']
    const out = foldPaths(paths, 2)
    expect(out.every(p => p !== '' && p !== '/' && !p.endsWith('/'))).toBe(true)
  })
})

describe('MOD-462: foldRows', () => {
  test('rows under the pair cap keep their order, cut only at the row cap', () => {
    const rows = [{ who: 'A and B', path: 'x/1' }, { who: 'A and C', path: 'y/1' }, { who: 'A and B', path: 'x/2' }]
    expect(foldRows(rows, 5, 10)).toEqual(rows)
    expect(foldRows(rows, 5, 2)).toEqual(rows.slice(0, 2))
  })
  test('a who above the pair cap is folded; who keep their first-seen order', () => {
    const rows = []
    for (let i = 0; i < 6; i++) rows.push({ who: 'A and B', path: `d/e/f${i}` })
    rows.push({ who: 'A and C', path: 'z/1' })
    expect(foldRows(rows, 5, 10)).toEqual([{ who: 'A and B', path: 'd/e' }, { who: 'A and C', path: 'z/1' }])
  })
})
