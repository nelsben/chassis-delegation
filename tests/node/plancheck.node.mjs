// MOD-626: the plan check, the pure half: the seven rules, the order and the printed block.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/plancheck.ts')
const tree = () => import('../../hooks/lib/landtree.ts')
const CHECKS = ['unit', 'person']
const none = () => []
const plan = async (items, extra = {}) => {
  const { parseTreePlan } = await tree()
  const r = parseTreePlan(JSON.stringify({ version: 2, items, ...extra }))
  if (!('plan' in r)) throw new Error(`did not parse: ${r.errors.join('; ')}`)
  return r.plan
}
const problems = async (items, extra = {}, required = none) => {
  const { planProblems } = await lib()
  return planProblems(await plan(items, extra), CHECKS, required)
}
const acc = (line = 'It runs on a save', check = 'unit') => ({ line, check })
const epic = (over = {}) => ({ type: 'epic', title: 'E', outcome: 'O', acceptance: [acc()], ...over })
const story = (over = {}) => ({ type: 'story', title: 'S', acceptance: [acc()], ...over })
const task = (over = {}) => ({ type: 'task', title: 'T', paths: ['src/a.ts'], ...over })

describe('MOD-626: planProblems, one plan per rule', () => {
  test('a plan that breaks none gives no problem', async () => {
    expect(await problems([epic({ children: [story({ children: [task()] })] })], { open_questions: [{ text: 'Later?', blocks: false }] })).toEqual([])
  })
  test('rule 1: an epic with no outcome', async () => {
    expect(await problems([epic({ outcome: undefined })])).toEqual([{ at: 'items[0]', title: 'E', text: 'an epic needs an outcome' }])
  })
  test('rule 1: an epic with no acceptance line', async () => {
    expect(await problems([epic({ acceptance: undefined })])).toEqual([{ at: 'items[0]', title: 'E', text: 'an epic needs at least one acceptance line' }])
  })
  test('rule 2: a story with no acceptance line', async () => {
    expect(await problems([epic({ children: [story({ acceptance: undefined })] })])).toEqual([{ at: 'items[0].children[0]', title: 'S', text: 'a story needs at least one acceptance line' }])
  })
  test('rule 3: a check the repo does not have', async () => {
    expect(await problems([epic({ acceptance: [acc(), acc('It loads', 'unti')] })])).toEqual([
      { at: 'items[0]', title: 'E', text: 'acceptance line 2 names the check "unti", which this repo does not have (it has: unit, person)' },
    ])
  })
  test('rule 4: a hedge word, only outside backticks', async () => {
    expect(await problems([epic({ acceptance: [acc('The save is handled appropriately')] })])).toEqual([
      { at: 'items[0]', title: 'E', text: 'acceptance line 1 says "appropriately": name the outcome' },
    ])
    expect(await problems([epic({ acceptance: [acc('The `appropriately` flag is set')] })])).toEqual([])
  })
  test('rule 4: the phrase has its white space collapsed', async () => {
    expect((await problems([epic({ acceptance: [acc('Do the room as   needed')] })])).map(p => p.text)).toEqual(['acceptance line 1 says "as needed": name the outcome'])
  })
  test('rule 5: a check the paths require', async () => {
    const required = paths => paths.includes('src/a.ts') ? [{ check: 'lint', path: 'src/a.ts' }] : []
    expect(await problems([epic({ children: [task()] })], {}, required)).toEqual([{ at: 'items[0].children[0]', title: 'T', text: 'needs the check "lint" for src/a.ts' }])
    expect(await problems([epic({ children: [task({ checks: ['lint'] })] })], {}, required)).toEqual([])
  })
  test('rule 6: an after key no item has', async () => {
    expect(await problems([epic({ children: [story({ after: ['nope'] })] })])).toEqual([{ at: 'items[0].children[0]', title: 'S', text: 'after names "nope", which is no item\'s key' }])
  })
  test('rule 6: a loop of three keys is one problem on the first of them in the file', async () => {
    const items = [epic({ children: [
      task({ key: 'a', title: 'A', after: ['b'] }),
      task({ key: 'b', title: 'B', after: ['c'] }),
      task({ key: 'c', title: 'C', after: ['a'] }),
    ] })]
    expect(await problems(items)).toEqual([{ at: 'items[0].children[0]', title: 'A', text: 'the order loops: a, b, c, a' }])
  })
  test('rule 6: a second loop elsewhere is a second problem; an item waiting on itself', async () => {
    const items = [epic({ children: [
      task({ key: 'a', title: 'A', after: ['b'] }),
      task({ key: 'b', title: 'B', after: ['a'] }),
      task({ key: 'x', title: 'X', after: ['x'] }),
      task({ key: 'y', title: 'Y', after: ['a'] }),
    ] })]
    expect((await problems(items)).map(p => [p.at, p.text])).toEqual([
      ['items[0].children[0]', 'the order loops: a, b, a'],
      ['items[0].children[2]', 'the order loops: x, x'],
    ])
  })
  test('rule 7: an open question that blocks', async () => {
    expect(await problems([epic()], { open_questions: [{ text: 'fine', blocks: false }, { text: 'Which db?', blocks: true }] })).toEqual([
      { at: 'open_questions[1]', text: 'an open question blocks filing: Which db?' },
    ])
  })
  test('a feature needs nothing, but its acceptance lines are read', async () => {
    expect(await problems([{ type: 'feature', title: 'F' }])).toEqual([])
    expect((await problems([{ type: 'feature', title: 'F', acceptance: [acc('Make it better')] }])).map(p => p.text)).toEqual(['acceptance line 1 says "better": name the outcome'])
  })
  test('the order of the list: items in file order, rows top to bottom, open questions last', async () => {
    const out = await problems([epic({ outcome: undefined, acceptance: [acc('Tidy up', 'unti')], children: [story({ acceptance: undefined })] })], { open_questions: [{ text: 'Q', blocks: true }] })
    expect(out.map(p => p.text.slice(0, 22))).toEqual(['an epic needs an outco', 'acceptance line 1 name', 'acceptance line 1 says', 'a story needs at least', 'an open question block'])
  })
})

describe('MOD-626: planOrder', () => {
  const keys = async items => (await (await lib()).planOrder(await plan(items))).map(n => n.title)
  test('a task that waits on a later task comes out second', async () => {
    expect(await keys([epic({ children: [task({ title: 'One', key: 'one', after: ['two'] }), task({ title: 'Two', key: 'two', paths: ['src/b.ts'] })] })])).toEqual(['Two', 'One'])
  })
  test('a story that waits on another story puts all its tasks after all of the other story\'s', async () => {
    const out = await keys([epic({ children: [
      story({ key: 's1', title: 'S1', after: ['s2'], children: [task({ title: 'A1' }), task({ title: 'A2' })] }),
      story({ key: 's2', title: 'S2', children: [task({ title: 'B1' }), task({ title: 'B2' })] }),
    ] })])
    expect(out).toEqual(['B1', 'B2', 'A1', 'A2'])
  })
  test('only tasks, bugs and spikes are listed', async () => {
    expect(await keys([epic({ children: [story({ children: [{ type: 'bug', title: 'B', paths: ['src/a.ts'] }, { type: 'spike', title: 'P' }, task()] })] })])).toEqual(['B', 'P', 'T'])
  })
  test('a plan with a loop still lists every task once', async () => {
    expect(await keys([epic({ children: [task({ key: 'a', title: 'A', after: ['b'] }), task({ key: 'b', title: 'B', after: ['a'] }), task({ title: 'C' })] })])).toEqual(['B', 'A', 'C'])
  })
})

describe('MOD-626: planCheckLines', () => {
  const save = () => plan([{
    type: 'epic', key: 'save-resume', title: 'A player can save a run and resume it', outcome: 'Back in the same room.',
    acceptance: [{ line: 'Quit and relaunch returns the player to the same room', check: 'person' }],
    children: [{
      type: 'story', key: 'save-on-quit', title: 'The game writes a save when the player quits',
      acceptance: [{ line: 'A save file exists after quit and loads without error', check: 'unti' }],
      children: [
        { type: 'task', key: 'save-format', title: 'A versioned save file format with a round-trip test', paths: ['game/save/format.ts'] },
        { type: 'task', key: 'write-on-quit', title: 'The quit handler writes the save', paths: ['game/save/quit.ts'], after: ['save-format'] },
      ],
    }],
  }])
  const run = async (rules, p) => {
    const { planProblems, planCheckLines } = await lib()
    const pl = p ?? await save()
    return planCheckLines(pl, planProblems(pl, CHECKS, none), rules)
  }
  test('the block, whole, for a strict repo', async () => {
    expect(await run('strict')).toEqual([
      'plan check (strict)',
      'acceptance:',
      '  save-resume: Quit and relaunch returns the player to the same room [person]',
      '  save-on-quit: A save file exists after quit and loads without error [unti]',
      'order:',
      '  1. save-format  A versioned save file format with a round-trip test',
      '  2. write-on-quit  The quit handler writes the save (after save-format)',
      'problems (1):',
      '  refused: items[0].children[0] "The game writes a save when the player quits": acceptance line 1 names the check "unti", which this repo does not have (it has: unit, person)',
      'result: fails (1 problem)',
    ])
  })
  test('the loose form of the same plan', async () => {
    const out = await run('loose')
    expect(out[0]).toBe('plan check (loose)')
    expect(out[8]).toContain('  warning: items[0].children[0] "The game')
    expect(out[9]).toBe('result: passes with 1 warning')
  })
  test('a clean plan', async () => {
    const out = await run('strict', await plan([epic({ children: [story({ children: [task()] })] })]))
    expect(out.slice(-2)).toEqual(['problems: none', 'result: passes'])
  })
  test('an item with no key is shown by its title in both lists; a plan with neither lists none', async () => {
    const out = await run('strict', await plan([epic({ children: [story({ children: [task({ title: 'Plain task' })] })] })]))
    expect(out).toContain('  E: It runs on a save [unit]')
    expect(out).toContain('  1. Plain task')
    const bare = await run('loose', await plan([{ type: 'feature', title: 'F' }]))
    expect(bare.slice(0, 5)).toEqual(['plan check (loose)', 'acceptance:', '  none', 'order:', '  none'])
  })
  test('two problems read as 2 problems / 2 warnings', async () => {
    const p = await plan([epic({ outcome: undefined, acceptance: undefined })])
    expect((await run('strict', p)).at(-1)).toBe('result: fails (2 problems)')
    expect((await run('loose', p)).at(-1)).toBe('result: passes with 2 warnings')
  })
})
