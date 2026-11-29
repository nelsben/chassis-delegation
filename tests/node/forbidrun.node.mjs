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
