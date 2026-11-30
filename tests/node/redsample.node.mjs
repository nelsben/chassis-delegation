// MOD-460 (item 2): quoted sample text in a red_test names no path; a bare or backticked path outside scope still warns.
import { test, expect, describe } from './kit.mjs'

const C = () => import('../../hooks/lib/card.ts')

describe('MOD-460: redTestWarnings skips quoted sample text', () => {
  test('a path outside scope only inside single quotes gives no warning', async () => {
    const { redTestWarnings } = await C()
    expect(redTestWarnings("tests/node/x.node.mjs: f('docs/a.md runs') gives no warning", ['tests/**'], [])).toEqual([])
  })
  test('a path in double quotes gives no warning, and a placeholder path in quotes gives no placeholder warning', async () => {
    const { redTestWarnings } = await C()
    expect(redTestWarnings('tests/node/x.node.mjs: f("docs/a.md runs") gives no warning', ['tests/**'], [])).toEqual([])
    expect(redTestWarnings('tests/node/x.node.mjs: f("test/core/<module>_test.cjs") gives no warning', ['tests/**'], [])).toEqual([])
  })
  test('a bare path outside scope still warns', async () => {
    const { redTestWarnings } = await C()
    expect(redTestWarnings('run docs/a.md now', ['tests/**'], [])).toEqual(['warning: red_test names docs/a.md, which is outside scope'])
  })
  test('a backticked path outside scope still warns', async () => {
    const { redTestWarnings } = await C()
    expect(redTestWarnings('run `docs/a.md` now', ['tests/**'], [])).toEqual(['warning: red_test names docs/a.md, which is outside scope'])
  })
  test("an apostrophe inside a word opens no quote: the card's test tests/a/b.ts still warns for tests/a/b.ts", async () => {
    const { redTestWarnings } = await C()
    expect(redTestWarnings("the card's test tests/a/b.ts", ['tests/x/**'], [])).toEqual(['warning: red_test names tests/a/b.ts, which is outside scope'])
  })
})
