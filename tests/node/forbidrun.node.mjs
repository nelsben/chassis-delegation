// MOD-450: a forbid path the done-when only runs, passes, exits or reads gets no forbid warning, as a negated one. Pure.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/card.ts')

describe('MOD-450: a run-only mention gets no forbid warning', () => {
  test('a done-when that only runs a forbidden script warns nothing', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['tests/**'], ['tests/gate_any.sh runs and passes'])).toEqual([])
    expect(forbidCollisions([], ['tests/**'], ['tests/gate_any.sh exits 0'])).toEqual([])
    expect(forbidCollisions([], ['tests/**'], ['Read `tests/gate_any.sh`.'])).toEqual([])
  })
  test('a write mention keeps its own line, write wins over a run verb', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['tests/**'], ['tests/gate_any.sh is updated and runs'])).toEqual(['warning: forbid tests/** matches tests/gate_any.sh named in done-when'])
  })
  test('a bare mention with no verb keeps the shared covers line', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['tests/**'], ['tests/gate_any.sh'])).toEqual(['warning: forbid covers paths done-when names: tests/gate_any.sh (tests/**)'])
  })
  test('forbidFix treats a run-only path as it treats a negated one', async () => {
    const { forbidFix } = await lib()
    expect(forbidFix(['tests/**'], ['tests/gate_any.sh runs and passes'])).toBe(forbidFix(['tests/**'], ['tests/gate_any.sh is not changed']))
    expect(forbidFix(['tests/**'], ['tests/gate_any.sh runs and passes'])).toBe('fix: forbid= (none left)')
  })
})

// MOD-532: a done-when line that says a forbidden path stays as it is is a mention of a path not written, so no forbid warning. Pure.
describe('MOD-532: a done-when that says a forbidden path stays as it is gets no forbid warning', () => {
  test('the past steps stay as they are', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/upgrading.md'], ['Past upgrade steps in `docs/upgrading.md` are history and stay as they are.'])).toEqual([])
  })
  test('stay (singular) says the path is not written', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/upgrading.md'], ['`docs/upgrading.md` stay as it is.'])).toEqual([])
  })
  test('stayed says the path is not written', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/upgrading.md'], ['`docs/upgrading.md` stayed frozen as the first release wrote it.'])).toEqual([])
  })
  test('kept says the path is not written', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/upgrading.md'], ['`docs/upgrading.md` is kept as history.'])).toEqual([])
  })
  test('keeps says the path is not written', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/upgrading.md'], ['The guide `docs/upgrading.md` keeps its old steps.'])).toEqual([])
  })
  test('as it is says the path is not written', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/upgrading.md'], ['`docs/upgrading.md` remains as it is.'])).toEqual([])
  })
  test('not edited says the path is not written', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/upgrading.md'], ['`docs/upgrading.md` is not edited.'])).toEqual([])
  })
  test('never edited says the path is not written', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/upgrading.md'], ['`docs/upgrading.md` is never edited.'])).toEqual([])
  })
  test('not modified says the path is not written', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/upgrading.md'], ['`docs/upgrading.md` is not modified.'])).toEqual([])
  })
  test('as they are says the path is not written', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/upgrading.md'], ['Past steps in `docs/upgrading.md` hold as they are.'])).toEqual([])
  })
  test('a write mention with none of these words keeps its own line (existing test: a write mention keeps its own line)', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/**'], ['docs/notes.md is written.'])).toEqual(['warning: forbid docs/** matches docs/notes.md named in done-when'])
  })
  test('a bare mention with neither word keeps the shared line (existing test: a bare mention with no verb keeps the shared covers line)', async () => {
    const { forbidCollisions } = await lib()
    expect(forbidCollisions([], ['docs/**'], ['docs/notes.md'])).toEqual(['warning: forbid covers paths done-when names: docs/notes.md (docs/**)'])
  })
})
