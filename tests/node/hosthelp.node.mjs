// MOD-524: the thirteen fail-open helpers in hooks/lib/hosthelp.ts take the engine interface as a parameter. Each test
// builds a stand-in with only the nouns the helper calls and checks the fall-back when that call throws.
import { test, expect, describe } from './kit.mjs'

const H = () => import('../../hooks/lib/hosthelp.ts')
const boom = async () => {
  throw new Error('x')
}

describe('hosthelp: fail-open helpers', () => {
  test('storeGet returns undefined when the stand-in\'s store.get throws', async () => {
    const { storeGet } = await H()
    expect(await storeGet({ store: { get: boom } }, 'k')).toBeUndefined()
  })

  test('storeGet returns the stored value when store.get resolves', async () => {
    const { storeGet } = await H()
    expect(await storeGet({ store: { get: async () => ({ n: 1 }) } }, 'k')).toEqual({ n: 1 })
  })

  test('readText returns undefined when fs.read throws', async () => {
    const { readText } = await H()
    expect(await readText({ fs: { read: boom } }, '/x')).toBeUndefined()
  })

  test('exists returns false when fs.exists throws', async () => {
    const { exists } = await H()
    expect(await exists({ fs: { exists: boom } }, '/x')).toBe(false)
  })

  test('exists returns true when fs.exists resolves true', async () => {
    const { exists } = await H()
    expect(await exists({ fs: { exists: async () => true } }, '/x')).toBe(true)
  })

  test('now returns a number when clock.now throws', async () => {
    const { now } = await H()
    expect(typeof (await now({ clock: { now: boom } }))).toBe('number')
  })

  test('homeDir returns \'\' when env.get throws', async () => {
    const { homeDir } = await H()
    expect(await homeDir({ env: { get: boom } })).toBe('')
  })

  test('homeOf returns \'\' when env.get throws', async () => {
    const { homeOf } = await H()
    expect(await homeOf({ env: { get: boom } })).toBe('')
  })

  test('okOut returns the output only for a run that is ok with exit code 0', async () => {
    const { okOut } = await H()
    expect(okOut({ ok: true, exitCode: 0, stdout: 'out', stderr: '' })).toBe('out')
    expect(okOut({ ok: true, exitCode: 1, stdout: 'out', stderr: '' })).toBeUndefined()
    expect(okOut({ ok: false, why: 'no' })).toBeUndefined()
  })

  test('isEnoent is true for an error whose text holds ENOENT, false otherwise', async () => {
    const { isEnoent } = await H()
    expect(isEnoent(new Error('ENOENT: no such file or directory'))).toBe(true)
    expect(isEnoent(new Error('EACCES: permission denied'))).toBe(false)
  })

  test('hhmm of a time gives two digits, a colon and two digits', async () => {
    const { hhmm } = await H()
    expect(hhmm(Date.UTC(2026, 11, 6, 3, 7))).toMatch(/^\d{2}:\d{2}$/)
  })

  test('sha256Hex gives 64 hex characters for bytes', async () => {
    const { sha256Hex } = await H()
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})
