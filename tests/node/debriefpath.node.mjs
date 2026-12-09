// MOD-613: the debrief file is found when the repo root has a space. Pure.
import { test, expect, describe } from './kit.mjs'

const C = () => import('../../hooks/lib/cleanstop.ts')
const ROOT = '/w/Acme Project'
const FILE = `${ROOT}/.delegation/debriefs/2026-12-01-x.json`

describe('MOD-613: debriefPathOf with the repo root', () => {
  test('a spaced root: plain, in backticks, in double quotes', async () => {
    const { debriefPathOf } = await C()
    expect(debriefPathOf(`Wrote ${FILE}; 2 gaps.`, ROOT)).toBe(FILE)
    expect(debriefPathOf(`Wrote \`${FILE}\`; 2 gaps.`, ROOT)).toBe(FILE)
    expect(debriefPathOf(`Wrote "${FILE}"; 2 gaps.`, ROOT)).toBe(FILE)
  })
  test('a root with a trailing slash', async () => {
    const { debriefPathOf } = await C()
    expect(debriefPathOf(`Wrote ${FILE}`, `${ROOT}//`)).toBe(FILE)
  })
  test('a root holding a pattern character', async () => {
    const { debriefPathOf } = await C()
    for (const r of ['/w/A (b)+ c', '/w/a.b*c']) {
      const f = `${r}/.delegation/debriefs/x.json`
      expect(debriefPathOf(`Wrote ${f}.`, r)).toBe(f)
    }
  })
  test('a name with a slash after debriefs/ is not read by the root form', async () => {
    const { debriefPathOf } = await C()
    expect(debriefPathOf(`Wrote ${ROOT}/.delegation/debriefs/sub/x.json`, ROOT)).toBeUndefined()
  })
  test('no root, and a root with no space, read as today', async () => {
    const { debriefPathOf } = await C()
    expect(debriefPathOf('Wrote /w/app/.delegation/debriefs/x.json and more', undefined)).toBe('/w/app/.delegation/debriefs/x.json')
    expect(debriefPathOf('Wrote /w/app/.delegation/debriefs/x.json and more', '/w/app')).toBe('/w/app/.delegation/debriefs/x.json')
    expect(debriefPathOf(`Wrote ${FILE}`)).toBeUndefined() // today's pattern stops at the space
  })
  test('a file under another spaced folder is not read under the root', async () => {
    const { debriefPathOf } = await C()
    expect(debriefPathOf('Wrote /w/Other One/.delegation/debriefs/x.json', ROOT)).toBeUndefined()
  })
  test('the harness form is read with a root given', async () => {
    const { debriefPathOf } = await C()
    expect(debriefPathOf('see ~/.claude/harness/debriefs/2026-10-03-x.json', ROOT)).toBe('~/.claude/harness/debriefs/2026-10-03-x.json')
  })
  test('the toast for the spaced answer', async () => {
    const { debriefToast } = await C()
    expect(debriefToast(`Wrote ${FILE}; 2 gaps.`, ROOT)).toBe(`debrief written: ${FILE}`)
    expect(debriefToast('done', ROOT)).toBe('debrief finished')
  })
})
