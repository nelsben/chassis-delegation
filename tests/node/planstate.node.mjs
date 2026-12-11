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

// MOD-629: the plan hold and the issue numbers a plan file carries
const held = () => ({ version: 2, items: [{ type: 'epic', title: 'E', children: [{ type: 'feature', title: 'F', children: [{ type: 'task', title: 'Save format', paths: ['src/save/**'] }] }] }] })
const hold = async (plans, scope, approved = () => false) => (await lib()).planHold(plans.map(p => ({ file: p.file, source: typeof p.source === 'string' ? p.source : JSON.stringify(p.source) })), scope, approved)

describe('MOD-629: planHold', () => {
  test('a scope inside the task paths holds and gives the title and the file', async () => {
    expect(await hold([{ file: '.delegation/plans/save.json', source: held() }], ['src/save/format.ts'])).toEqual({ file: '.delegation/plans/save.json', title: 'Save format' })
  })
  test('a scope elsewhere does not hold', async () => {
    expect(await hold([{ file: 'a', source: held() }], ['src/menu/**'])).toBeUndefined()
  })
  test('approved true for the feature does not hold, and the owner is the feature', async () => {
    const seen = []
    expect(await hold([{ file: 'a', source: held() }], ['src/save/format.ts'], n => (seen.push(n.type), n.type === 'feature'))).toBeUndefined()
    expect(seen).toEqual(['feature'])
  })
  test('a task straight under the epic holds when the epic is not approved, and not when it is', async () => {
    const p = { version: 2, items: [{ type: 'epic', title: 'E', children: [{ type: 'task', title: 'Direct', paths: ['src/save/**'] }] }] }
    expect(await hold([{ file: 'a', source: p }], ['src/save/x.ts'])).toEqual({ file: 'a', title: 'Direct' })
    expect(await hold([{ file: 'a', source: p }], ['src/save/x.ts'], n => n.type === 'epic')).toBeUndefined()
  })
  test('a task with an issue does not hold', async () => {
    const p = held()
    p.items[0].children[0].children[0].issue = 12
    expect(await hold([{ file: 'a', source: p }], ['src/save/x.ts'])).toBeUndefined()
  })
  test('a task with no epic or feature above it does not hold', async () => {
    const p = { version: 2, items: [{ type: 'task', title: 'Loose', paths: ['src/save/**'] }] }
    expect(await hold([{ file: 'a', source: p }], ['src/save/x.ts'])).toBeUndefined()
  })
  test('a version 1 file and text that is not JSON do not hold', async () => {
    const v1 = { items: [{ type: 'epic', title: 'E', children: [{ type: 'task', title: 'T', paths: ['src/save/**'] }] }] }
    expect(await hold([{ file: 'a', source: v1 }], ['src/save/x.ts'])).toBeUndefined()
    expect(await hold([{ file: 'a', source: '{not json' }], ['src/save/x.ts'])).toBeUndefined()
  })
  test('two files where only the second holds give the second', async () => {
    expect(await hold([{ file: 'one.json', source: held() }, { file: 'two.json', source: held() }], ['src/save/x.ts'], () => false)).toEqual({ file: 'one.json', title: 'Save format' })
    const other = { version: 2, items: [{ type: 'epic', title: 'E', children: [{ type: 'task', title: 'Menu', paths: ['src/menu/**'] }] }] }
    expect(await hold([{ file: 'one.json', source: other }, { file: 'two.json', source: held() }], ['src/save/x.ts'])).toEqual({ file: 'two.json', title: 'Save format' })
  })
})

describe('MOD-629: filedIn', () => {
  test('nested issues in file order, a closed item kept', async () => {
    const { filedIn } = await lib()
    const p = { version: 2, items: [{ type: 'epic', title: 'E', issue: 3, children: [{ type: 'task', title: 'A', issue: 12, close: 'done' }, { type: 'task', title: 'B' }, { type: 'task', title: 'C', issue: 14 }] }, { type: 'task', title: 'D', issue: 1.5 }, { type: 'task', title: 'E', issue: 0 }] }
    expect(filedIn(JSON.stringify(p))).toEqual([3, 12, 14])
  })
  test('text that is not JSON, or has no items array, gives []', async () => {
    const { filedIn } = await lib()
    expect(filedIn('{nope')).toEqual([])
    expect(filedIn('{"version":2}')).toEqual([])
  })
})

// MOD-630: approval of a version 2 plan's epics and features.
describe('MOD-630: approvalSum, approvalKey, approvalOf', () => {
  const parse = async p => (await import('../../hooks/lib/landtree.ts')).parseTreePlan(JSON.stringify(p)).plan.items[0]
  const epic = (extra = {}) => ({ version: 2, items: [{ type: 'epic', key: 'e', title: 'E', outcome: 'O', acceptance: [acc], out_of_scope: ['x'], paths: ['a/**'], ...extra }] })
  test('the sum is 12 lower-case hex digits, stable, and moves with a summed field but not with a child', async () => {
    const { approvalSum } = await lib()
    const a = approvalSum(await parse(epic()))
    expect(a).toMatch(/^[0-9a-f]{12}$/)
    expect(approvalSum(await parse(epic()))).toBe(a)
    expect(approvalSum(await parse(epic({ outcome: 'P' })))).not.toBe(a)
    expect(approvalSum(await parse(epic({ acceptance: [{ line: 'Other', check: 'unit' }] })))).not.toBe(a)
    expect(approvalSum(await parse(epic({ paths: ['b'] })))).not.toBe(a)
    expect(approvalSum(await parse(epic({ children: [{ type: 'feature', title: 'F', paths: ['a/x.ts'] }] })))).toBe(a)
  })
  test('approvalKey', async () => {
    const { approvalKey } = await lib()
    expect(approvalKey('/r/.delegation/plans/s.json', 'e')).toBe('delegation.planApproval./r/.delegation/plans/s.json#e')
  })
  test('approvalOf gives each of the four answers', async () => {
    const { approvalOf, approvalSum } = await lib()
    const plain = await parse(epic())
    const sum = approvalSum(plain)
    const at = async (field, extra = {}) => parse(epic({ approved: field, ...extra }))
    expect(approvalOf(plain, undefined)).toBe('not approved')
    const good = await at({ on: '2026-12-10', sum })
    expect(approvalOf(good, { sum, on: '2026-12-10' })).toBe('approved')
    const stale = await at({ on: '2026-12-10', sum: '000000000000' })
    expect(approvalOf(stale, { sum: '000000000000', on: '2026-12-10' })).toBe('changed since approval')
    expect(approvalOf(good, undefined)).toBe('approval not recorded here')
    expect(approvalOf(good, { sum: '111111111111', on: '2026-12-10' })).toBe('approval not recorded here')
  })
})

describe('MOD-630: ownerRefusal', () => {
  test('composer approves; bridge, sdk, plugin and none each give their line', async () => {
    const { ownerRefusal } = await lib()
    expect(ownerRefusal({ kind: 'composer' })).toBeUndefined()
    expect(ownerRefusal({ kind: 'bridge' })).toBe("approval is the person's: type this command in the session's own window, not over Remote Control")
    for (const o of [{ kind: 'sdk' }, { kind: 'plugin' }, undefined]) expect(ownerRefusal(o)).toBe("approval is the person's: type the command")
  })
})

describe('MOD-630: planState with approvals, planList lines', () => {
  const E = (extra = {}) => ({ version: 2, items: [{ type: 'epic', key: 'e', title: 'E', outcome: 'O', acceptance: [acc], ...extra, children: [{ type: 'feature', key: 'f', title: 'F', paths: ['a.ts'], children: [{ type: 'task', title: 'T', paths: ['a.ts'] }] }] }] })
  const withApproval = async () => {
    const { approvalSum } = await lib()
    const { parseTreePlan } = await import('../../hooks/lib/landtree.ts')
    const p = E()
    const items = parseTreePlan(JSON.stringify(p)).plan.items
    const sums = { e: approvalSum(items[0]), f: approvalSum(items[0].children[0]) }
    p.items[0].approved = { on: '2026-12-10', sum: sums.e }
    p.items[0].children[0].approved = { on: '2026-12-10', sum: sums.f }
    return { p, sums }
  }
  const stx = async (p, records) => (await lib()).planState(JSON.stringify(p), CHECKS, none, 'loose', records)
  test('all approved with records: approved, not filed', async () => {
    const { p, sums } = await withApproval()
    const rec = n => ({ sum: sums[n.key], on: '2026-12-10' })
    expect((await stx(p, rec)).text).toBe('approved, not filed')
  })
  test('one changed, or a field with no record: waits for approval', async () => {
    const { p, sums } = await withApproval()
    const rec = n => ({ sum: sums[n.key], on: '2026-12-10' })
    p.items[0].outcome = 'Changed'
    expect((await stx(p, rec)).text).toBe('waits for approval')
    const q = (await withApproval()).p
    expect((await stx(q, () => undefined)).text).toBe('waits for approval')
  })
  test('planList prints a line for each changed or unrecorded item', async () => {
    const { planList } = await lib()
    const s = { state: 'waits for approval', problems: 0, text: 'waits for approval' }
    expect(planList([{ file: 'a.json', state: s, approvals: [{ key: 'e', approval: 'approved' }, { key: 'f', approval: 'changed since approval' }, { key: 'g', approval: 'approval not recorded here' }, { key: 'h', approval: 'not approved' }] }])).toEqual([
      'plans (1):',
      '  a.json · waits for approval',
      '  f: changed since approval',
      '  g: approval not recorded here · type /delegation plan approve .delegation/plans/a.json g',
    ])
  })
})

describe('MOD-640: approvalGates', () => {
  const tree = items => {
    return import('../../hooks/lib/landtree.ts').then(m => {
      const r = m.parseTreePlan(JSON.stringify({ version: 2, items }))
      if (!('plan' in r)) throw new Error(r.errors.join(';'))
      return r.plan.items
    })
  }
  const reading = (table) => n => table[n.key] ?? 'not approved'
  const gates = async (items, table) => {
    const { approvalGates } = await lib()
    const g = approvalGates(await tree(items), reading(table))
    return { map: Object.fromEntries(g.gates), waiting: g.waiting }
  }
  const task = (title, extra = {}) => ({ type: 'task', title, paths: ['a.ts'], ...extra })

  test('an approved epic with a task under it files both', async () => {
    const g = await gates([{ type: 'epic', key: 'e', title: 'E', children: [task('T')] }], { e: 'approved' })
    expect(g.map).toEqual({ 'items[0]': 'file', 'items[0].children[0]': 'file' })
    expect(g.waiting).toBe(0)
  })
  test('an epic that is not approved waits and its children are not listed', async () => {
    const g = await gates([{ type: 'epic', key: 'e', title: 'E', children: [task('T'), task('U')] }], {})
    expect(g.map).toEqual({ 'items[0]': 'wait' })
    expect(g.waiting).toBe(3)
  })
  test('approval not recorded here waits', async () => {
    const g = await gates([{ type: 'epic', key: 'e', title: 'E', children: [task('T')] }], { e: 'approval not recorded here' })
    expect(g.map).toEqual({ 'items[0]': 'wait' })
  })
  test('an approved epic with an unapproved feature files the epic and a story directly under it, and holds the feature', async () => {
    const g = await gates([{ type: 'epic', key: 'e', title: 'E', children: [
      { type: 'story', title: 'S', children: [task('T1')] },
      { type: 'feature', key: 'f', title: 'F', children: [task('T2')] },
    ] }], { e: 'approved' })
    expect(g.map).toEqual({ 'items[0]': 'file', 'items[0].children[0]': 'file', 'items[0].children[0].children[0]': 'file', 'items[0].children[1]': 'wait' })
    expect(g.waiting).toBe(2)
  })
  test('a filed epic that changed since approval reads changed, and nothing under it is listed', async () => {
    const g = await gates([{ type: 'epic', key: 'e', title: 'E', issue: 5, children: [task('T', { issue: 6 }), task('U')] }], { e: 'changed since approval' })
    expect(g.map).toEqual({ 'items[0]': 'changed' })
    expect(g.waiting).toBe(2)
  })
  test('an epic that is not filed and changed since approval waits', async () => {
    const g = await gates([{ type: 'epic', key: 'e', title: 'E', children: [task('T')] }], { e: 'changed since approval' })
    expect(g.map).toEqual({ 'items[0]': 'wait' })
  })
  test('a task with no epic or feature above it is filed', async () => {
    const g = await gates([task('T')], {})
    expect(g.map).toEqual({ 'items[0]': 'file' })
  })
  test('an already filed epic that is not approved is reused and its unfiled children wait', async () => {
    const g = await gates([{ type: 'epic', key: 'e', title: 'E', issue: 5, children: [task('T')] }], {})
    expect(g.map).toEqual({ 'items[0]': 'file', 'items[0].children[0]': 'wait' })
  })
})
