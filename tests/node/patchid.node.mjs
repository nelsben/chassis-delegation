// MOD-534 (#765): the pure parts of the patch id record: one `git patch-id --stable` line, the match of a recorded id against a window, and the allowlist shape. Pure.
import { test, expect, describe } from './kit.mjs'

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const C = 'c'.repeat(40)
const D = 'd'.repeat(40)

describe('MOD-534: one line of git patch-id --stable', () => {
  test('a line is `<patch id> <commit>`, 40 hex each', async () => {
    const { parsePatchIdLine } = await import('../../hooks/lib/attempts.ts')
    expect(parsePatchIdLine(`${A} ${B}`)).toEqual({ patchId: A, sha: B })
    expect(parsePatchIdLine(`${A} ${B}\n`)).toEqual({ patchId: A, sha: B })
  })
  test('anything else is undefined', async () => {
    const { parsePatchIdLine } = await import('../../hooks/lib/attempts.ts')
    for (const bad of ['', 'not an id', A, `${A} `, `${A.slice(1)} ${B}`, `${A} ${B.slice(1)}`, `${A.toUpperCase()} ${B}`, `${A}  ${B}`, `${A} ${B} extra`, `x${A} ${B}`]) expect(parsePatchIdLine(bad)).toBeUndefined()
  })
})

describe('MOD-534: the match of a recorded patch id against a window', () => {
  test('the commit of the line whose patch id is equal is returned, the first when several are', async () => {
    const { matchPatchId } = await import('../../hooks/lib/attempts.ts')
    expect(matchPatchId(A, [`${C} ${B}`, `${A} ${D}`, `${A} ${C}`])).toBe(D)
  })
  test('no equal id, an empty window, junk lines or a recorded id that is not 40 hex give undefined', async () => {
    const { matchPatchId } = await import('../../hooks/lib/attempts.ts')
    expect(matchPatchId(A, [`${C} ${B}`])).toBeUndefined()
    expect(matchPatchId(A, [])).toBeUndefined()
    expect(matchPatchId(A, ['', 'junk', `${A}`])).toBeUndefined()
    expect(matchPatchId('abc', ['abc abc'])).toBeUndefined()
    expect(matchPatchId('', [''])).toBeUndefined()
  })
})

describe('MOD-534: the allowlist passes `git -C <dir> patch-id --stable` and no other patch-id', () => {
  test('the exact shape is ok', async () => {
    const { checkArgv } = await import('../../hooks/lib/allow.ts')
    expect(checkArgv(['git', '-C', '/w/repo-T-1', 'patch-id', '--stable']).ok).toBe(true)
  })
  test('any other argument, none, or a further one is refused', async () => {
    const { checkArgv } = await import('../../hooks/lib/allow.ts')
    for (const tail of [[], ['--verbatim'], ['--unstable'], ['--stable', '--verbatim'], ['--stable', 'x'], ['--verbatim', '--stable'], ['-p'], ['--stable=1']]) {
      expect(checkArgv(['git', '-C', '/w/repo-T-1', 'patch-id', ...tail]).ok).toBe(false)
    }
  })
  test('without a folder flag, with two, or with a global option before it, it is refused', async () => {
    const { checkArgv } = await import('../../hooks/lib/allow.ts')
    expect(checkArgv(['git', 'patch-id', '--stable']).ok).toBe(false)
    expect(checkArgv(['git', '-C', '/a', '-C', '/b', 'patch-id', '--stable']).ok).toBe(false)
    expect(checkArgv(['git', '-c', 'x=y', 'patch-id', '--stable']).ok).toBe(false)
  })
})
