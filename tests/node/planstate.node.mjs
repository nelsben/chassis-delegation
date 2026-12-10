// MOD-628: the state of a version 2 plan file, the slug, the state-section lines and the two printed forms. Pure.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/planstate.ts')
const CHECKS = ['unit', 'person']
const none = () => []
const acc = { line: 'It runs on a save', check: 'unit' }
const clean = () => ({ version: 2, items: [{ type: 'epic', title: 'E', outcome: 'O', acceptance: [acc], children: [{ type: 'story', title: 'S', acceptance: [acc], children: [{ type: 'task', title: 'T', paths: ['a.ts'] }] }] }] })
const noOutcome = () => ({ version: 2, items: [{ type: 'epic', title: 'E', children: [{ type: 'task', title: 'T', paths: ['a.ts'] }] }] })
const st = async (v, rules = 'strict') => (await lib()).planState(typeof v === 'string' ? v : JSON.stringify(v), CHECKS, none, rules)

describe('MOD-628: planSlug', () => {
  test('the sentence gives its words joined by hyphens', async () => {
    const { planSlug } = await lib()
    expect(planSlug('a player can save and resume')).toBe('a-player-can-save-and-resume')
  })
  test('ten words give eight; punctuation only gives plan', async () => {
    const { planSlug } = await lib()
    expect(planSlug('One two THREE four five six seven eight nine ten')).toBe('one-two-three-four-five-six-seven-eight')
    expect(planSlug('?! -- ...')).toBe('plan')
  })
})

describe('MOD-628: planState, one fixture per state', () => {
  test('text that is not JSON is not checked', async () => {
    expect(await st('{not json')).toEqual({ state: 'not checked', problems: 0, text: 'not checked' })
  })
  test('a version 2 file with a misspelt field is not checked', async () => {
    const p = clean()
    p.items[0].outcom = 'x'
    expect((await st(p)).state).toBe('not checked')
  })
  test('a version 1 file, and JSON that is not an object, are not listed', async () => {
    expect(await st({ items: [{ type: 'task', title: 'T', paths: ['a'] }] })).toBeUndefined()
    expect(await st('[1]')).toBeUndefined()
  })
  test('a plan whose every item holds an issue is filed', async () => {
    const p = clean()
    p.items[0].issue = 1
    p.items[0].children[0].issue = 2
    p.items[0].children[0].children[0].issue = 3
    expect(await st(p)).toEqual({ state: 'filed', problems: 0, text: 'filed' })
  })
  test('a failing plan is check fails (n) in a strict repo and waits for approval in a loose one', async () => {
    const a = await st(noOutcome())
    expect(a.state).toBe('check fails')
    expect(a.problems).toBeGreaterThan(0)
    expect(a.text).toBe(`check fails (${a.problems})`)
    expect(await st(noOutcome(), 'loose')).toEqual({ state: 'waits for approval', problems: 0, text: 'waits for approval' })
  })
  test('a clean plan waits for approval', async () => {
    expect(await st(clean())).toEqual({ state: 'waits for approval', problems: 0, text: 'waits for approval' })
  })
})

describe('MOD-628: planLines', () => {
  const s = (state, text = state) => ({ state, problems: 0, text })
  test('four open plans and one filed give the newest three, the filed one absent', async () => {
    const { planLines } = await lib()
    const plans = [
      { file: 'a.json', mtimeMs: 1, state: s('waits for approval') },
      { file: 'b.json', mtimeMs: 5, state: s('filed') },
      { file: 'c.json', mtimeMs: 4, state: s('check fails', 'check fails (3)') },
      { file: 'd.json', mtimeMs: 3, state: s('not checked') },
      { file: 'e.json', mtimeMs: 2, state: s('waits for approval') },
    ]
    expect(planLines(plans)).toEqual(['- plan: c.json · check fails (3)', '- plan: d.json · not checked', '- plan: e.json · waits for approval'])
  })
  test('equal times sort by file name', async () => {
    const { planLines } = await lib()
    expect(planLines([{ file: 'b.json', mtimeMs: 1, state: s('not checked') }, { file: 'a.json', mtimeMs: 1, state: s('not checked') }])[0]).toBe('- plan: a.json · not checked')
  })
})

describe('MOD-628: planStart and planList', () => {
  test('planStart prints the whole text', async () => {
    const { planStart } = await lib()
    expect(planStart('a-player-can-save-and-resume')).toEqual([
      'plan file: .delegation/plans/a-player-can-save-and-resume.json',
      'load the planning skill first',
      '1. Read the repo and any open epics that touch the same paths.',
      '2. Interview the person: the outcome, who it is for, what is out of scope, how they will know it worked, what must not break.',
      '3. Slice the work: features, then stories that each deliver something a user can see, then tasks.',
      '4. Write acceptance lines for the epic and each story, each naming its check.',
      '5. Set the order: which tasks wait for which.',
      '6. Record the decisions made and the questions still open.',
      '7. Write the plan file ("version": 2) and check it.',
      'check it: /delegation tree import .delegation/plans/a-player-can-save-and-resume.json --dry-run',
    ])
  })
  test('planStart with exists ends the first line with it', async () => {
    const { planStart } = await lib()
    expect(planStart('x', 'check fails (2)')[0]).toBe('plan file: .delegation/plans/x.json (exists: check fails (2))')
  })
  test('planList: none, and two plans sorted by name', async () => {
    const { planList } = await lib()
    expect(planList([])).toEqual(['plans: none (start one: /delegation plan <a sentence>)'])
    const s = text => ({ state: 'not checked', problems: 0, text })
    expect(planList([{ file: 'b.json', state: s('filed') }, { file: 'a.json', state: s('not checked') }])).toEqual(['plans (2):', '  a.json · not checked', '  b.json · filed'])
  })
})
