// MOD-539: a Bash write to an absolute path outside the root is listed in `outside` (the reviewer's guard checks the temporary folder); inTempFolder says which paths are in it. Pure.
import { test, expect, describe } from './kit.mjs'

const B = () => import('../../hooks/lib/brain.ts')
const ROOT = '/repo/root'
const HOME = '/home/u'
const TMP = '/var/folders/ab/T/'

describe('MOD-539: bashWrites outside', () => {
  test('an absolute redirect outside the root is in outside and not in paths', async () => {
    const { bashWrites } = await B()
    const got = bashWrites('echo x > /elsewhere/a.txt', ROOT, HOME)
    expect(got.outside).toEqual(['/elsewhere/a.txt'])
    expect(got.paths).toEqual([])
  })
  test('git log -3 2>/dev/null writes nothing outside', async () => {
    const { bashWrites } = await B()
    const got = bashWrites('git log -3 2>/dev/null', ROOT, HOME)
    expect(got.outside).toEqual([])
    expect(got.paths).toEqual([])
  })
  test('a redirect to /tmp/a, /private/tmp/a and $TMPDIR/a is in outside, and each listed path is in the temporary folder', async () => {
    const { bashWrites, inTempFolder } = await B()
    const tmp = bashWrites('echo x > /tmp/a', ROOT, HOME).outside
    const priv = bashWrites('echo x > /private/tmp/a', ROOT, HOME).outside
    const env = bashWrites('echo x > $TMPDIR/a', ROOT, HOME, TMP).outside
    expect(tmp).toEqual(['/tmp/a'])
    expect(priv).toEqual(['/private/tmp/a'])
    expect(env).toEqual(['/var/folders/ab/T/a'])
    for (const p of [...tmp, ...priv, ...env]) expect(inTempFolder(p, TMP)).toBe(true)
  })
  test('${TMPDIR} resolves to the fourth argument too', async () => {
    const { bashWrites } = await B()
    expect(bashWrites('echo x > ${TMPDIR}/b', ROOT, HOME, TMP).outside).toEqual(['/var/folders/ab/T/b'])
  })
  test('a target that is a variable set by a command stays unknown and is in neither list', async () => {
    const { bashWrites } = await B()
    const got = bashWrites('f=$(mktemp); git diff > "$f"', ROOT, HOME)
    expect(got.outside).toEqual([])
    expect(got.paths).toEqual([])
  })
  test('tee, cp and a home redirect to outside targets are listed', async () => {
    const { bashWrites } = await B()
    expect(bashWrites('tee /elsewhere/b', ROOT, HOME).outside).toEqual(['/elsewhere/b'])
    expect(bashWrites('cp a /elsewhere/c', ROOT, HOME).outside).toEqual(['/elsewhere/c'])
    expect(bashWrites('echo x > ~/notes.txt', ROOT, HOME).outside).toEqual(['/home/u/notes.txt'])
  })
  test('a target under the root is in paths and not in outside', async () => {
    const { bashWrites } = await B()
    const got = bashWrites('echo x > /repo/root/src/a.ts', ROOT, HOME)
    expect(got.paths).toEqual(['/repo/root/src/a.ts'])
    expect(got.outside).toEqual([])
  })
  test('an outside target written twice is listed once', async () => {
    const { bashWrites } = await B()
    expect(bashWrites('echo a > /elsewhere/a.txt; echo b > /elsewhere/a.txt', ROOT, HOME).outside).toEqual(['/elsewhere/a.txt'])
  })
})

describe('MOD-539: inTempFolder', () => {
  test('/tmp, /private/tmp and /var/tmp are the temporary folder without a second argument', async () => {
    const { inTempFolder } = await B()
    expect(inTempFolder('/tmp/a')).toBe(true)
    expect(inTempFolder('/private/tmp/a')).toBe(true)
    expect(inTempFolder('/var/tmp/a')).toBe(true)
  })
  test('a folder whose name only starts with tmp is not the temporary folder', async () => {
    const { inTempFolder } = await B()
    expect(inTempFolder('/tmpx/a')).toBe(false)
    expect(inTempFolder('/tmp-old/a')).toBe(false)
    expect(inTempFolder('/home/u/tmp/a', TMP)).toBe(false)
  })
  test('the $TMPDIR value counts with its twin across /private', async () => {
    const { inTempFolder } = await B()
    expect(inTempFolder('/private/var/folders/ab/T/x', TMP)).toBe(true)
    expect(inTempFolder('/var/folders/ab/T/x', '/private/var/folders/ab/T')).toBe(true)
  })
})
