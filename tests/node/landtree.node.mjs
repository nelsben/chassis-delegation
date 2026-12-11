// MOD-215: tree import, the pure half: the plan file validator, the folder rule, the counts and the batch option.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/landtree.ts')
const file = o => JSON.stringify(o)
const task = (title, paths = ['src/a.ts']) => ({ type: 'task', title, paths })

describe('MOD-215: parseTreePlan', () => {
  test('a three-level file is normalised, with defaults and item paths', async () => {
    const { parseTreePlan } = await lib()
    const r = parseTreePlan(file({ version: 1, parent: 9, items: [{ type: 'epic', title: ' Big  one ', children: [{ type: 'feature', title: 'E', paths: ['src/**'], children: [task('T')] }] }] }))
    expect('errors' in r).toBe(false)
    expect(r.plan.parent).toBe(9)
    const f = r.plan.items[0]
    expect(f.title).toBe('Big one')
    expect(f.paths).toEqual([])
    expect(f.children[0].at).toBe('items[0].children[0]')
    expect(f.children[0].children[0].at).toBe('items[0].children[0].children[0]')
    expect(f.children[0].children[0].idx).toEqual([0, 0, 0])
  })
  test('every error names its item path and all are returned together', async () => {
    const { parseTreePlan } = await lib()
    const r = parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'A' }, { type: 'epic', title: 'B', children: [{ type: 'task', title: 'no paths' }, { type: 'story', title: '' }, { type: 'chore', title: 'x' }] }] }))
    expect(r.errors).toEqual([
      'items[1].children[0]: a task needs at least one path',
      'items[1].children[1]: needs a title',
      'items[1].children[2]: type must be one of feature, epic, story, task, bug, spike',
    ])
  })
  test('a child path outside a parent that has paths is refused; under a parent without paths it is free', async () => {
    const { parseTreePlan } = await lib()
    const bad = parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'A', paths: ['src/x/**'], children: [task('T', ['docs/a.md'])] }] }))
    expect(bad.errors[0]).toContain('items[0].children[0]: path docs/a.md is outside the parent paths')
    const ok = parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'A', children: [task('T', ['docs/a.md'])] }] }))
    expect('errors' in ok).toBe(false)
  })
  test('nesting stops at 4 levels', async () => {
    const { parseTreePlan } = await lib()
    const deep = { type: 'task', title: 'd5', paths: ['a'] }
    const ok = parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'l1', children: [{ type: 'feature', title: 'l2', children: [{ type: 'story', title: 'l3', children: [{ type: 'task', title: 'l4', paths: ['a'] }] }] }] }] }))
    expect('errors' in ok).toBe(false)
    const bad = parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'l1', children: [{ type: 'feature', title: 'l2', children: [{ type: 'story', title: 'l3', children: [{ type: 'task', title: 'l4', paths: ['a'], children: [deep] }] }] }] }] }))
    expect(bad.errors).toEqual(['items[0].children[0].children[0].children[0].children[0]: nested deeper than 4 levels'])
  })
  test('the sub-issue cap of 100 is checked per parent, and for the top items only under a parent issue', async () => {
    const { parseTreePlan } = await lib()
    const many = n => Array.from({ length: n }, (_, i) => task(`t${i}`))
    const bad = parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'A', children: many(101) }] }))
    expect(bad.errors).toEqual(['items[0]: 101 children; GitHub allows 100 sub-issues per parent'])
    expect('errors' in parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'A', children: many(100) }] }))).toBe(false)
    const tops = Array.from({ length: 101 }, (_, i) => ({ type: 'epic', title: `e${i}` }))
    expect('errors' in parseTreePlan(file({ version: 1, items: tops }))).toBe(false)
    expect(parseTreePlan(file({ version: 1, parent: 3, items: tops })).errors).toEqual(['items: 101 items under #3; GitHub allows 100 sub-issues per parent'])
  })
  test('version, parent, items, close, issue and bad JSON are checked', async () => {
    const { parseTreePlan } = await lib()
    expect(parseTreePlan('{nope').errors[0]).toContain('not valid JSON')
    expect(parseTreePlan(file({ version: 3, items: [] })).errors).toContain('version must be 1 or 2')
    expect(parseTreePlan(file({ version: 1, items: [] })).errors).toContain('items must be a list of 1 or more')
    expect(parseTreePlan(file({ version: 1, parent: 0, items: [{ type: 'epic', title: 'A' }] })).errors).toEqual(['parent must be a whole number, 1 or more'])
    const r = parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'A', close: '  ', issue: 1.5 }] }))
    expect(r.errors).toEqual(['items[0]: close must be evidence text', 'items[0]: issue must be a whole number, 1 or more'])
  })
})

describe('MOD-215: counts, lines and the folder rule', () => {
  test('counts per type, new, may reuse and filed closed', async () => {
    const { parseTreePlan, treeCounts } = await lib()
    const r = parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'F', issue: 5, children: [{ type: 'feature', title: 'E', close: 'shipped', children: [task('T1'), { ...task('T2'), issue: 8 }] }] }] }))
    expect(treeCounts(r.plan)).toEqual({ byType: { feature: 1, epic: 1, story: 0, task: 2, bug: 0, spike: 0 }, total: 4, fresh: 2, reuse: 2, closed: 1 })
  })
  test('the preview indents two spaces a level', async () => {
    const { parseTreePlan, treeLines } = await lib()
    const r = parseTreePlan(file({ version: 1, parent: 4, items: [{ type: 'epic', title: 'F', issue: 5, children: [{ type: 'feature', title: 'E', close: 'shipped', children: [task('T1')] }] }] }))
    expect(treeLines(r.plan)).toEqual(['epic: F [scope: none] may reuse #5 (checked on confirm)', '  feature: E [scope: none] (filed closed: shipped)', '    task: T1 [src/a.ts]'])
  })
  test('only a .json file under .delegation/plans/ is accepted', async () => {
    const { planFileOf } = await lib()
    expect(planFileOf('/r', '.delegation/plans/a.json')).toBe('/r/.delegation/plans/a.json')
    expect(planFileOf('/r', '/r/.delegation/plans/sub/a.json')).toBe('/r/.delegation/plans/sub/a.json')
    for (const bad of ['plans/a.json', '.delegation/plans/../a.json', '/etc/a.json', '.delegation/plans/a.txt', '.delegation/landed/a.json', '/r/.delegation/plans-x/a.json', '']) expect(planFileOf('/r', bad)).toBe(undefined)
  })
  test('the issue number is written into the raw file at the item', async () => {
    const { setIssueAt } = await lib()
    const raw = { version: 1, items: [{ type: 'epic', title: 'A', children: [{ type: 'task', title: 'T', paths: ['a'] }] }] }
    setIssueAt(raw, [0, 0], 12)
    expect(raw.items[0].children[0].issue).toBe(12)
  })
  test('the arguments: file, --dry-run, --confirm', async () => {
    const { parseTreeImportArgs } = await lib()
    expect(parseTreeImportArgs('.delegation/plans/a.json --dry-run')).toEqual({ file: '.delegation/plans/a.json', confirm: false, dryRun: true })
    expect(parseTreeImportArgs('.delegation/plans/a.json --confirm')).toEqual({ file: '.delegation/plans/a.json', confirm: true, dryRun: false })
    expect('error' in parseTreeImportArgs('')).toBe(true)
  })
})

describe('MOD-284: a child ranks below its parent (epic, feature, story, then task, bug or spike)', () => {
  test('a feature under a story is refused', async () => {
    const { parseTreePlan } = await lib()
    const r = parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'E', children: [{ type: 'story', title: 'S', children: [{ type: 'feature', title: 'F', children: [task('T')] }] }] }] }))
    expect(r.errors).toEqual(['items[0].children[0].children[0]: a feature cannot hang under a story (order: epic, feature, story, then task, bug or spike)'])
  })
  test('a story under a story is refused', async () => {
    const { parseTreePlan } = await lib()
    const r = parseTreePlan(file({ version: 1, items: [{ type: 'feature', title: 'F', children: [{ type: 'story', title: 'S1', children: [{ type: 'story', title: 'S2', children: [task('T')] }] }] }] }))
    expect(r.errors).toEqual(['items[0].children[0].children[0]: a story cannot hang under a story (order: epic, feature, story, then task, bug or spike)'])
  })
  test('an epic under a feature is refused, and each out-of-order child is its own error', async () => {
    const { parseTreePlan } = await lib()
    const r = parseTreePlan(file({ version: 1, items: [{ type: 'feature', title: 'F', children: [{ type: 'epic', title: 'E1' }, { type: 'epic', title: 'E2' }] }] }))
    expect(r.errors).toEqual(['items[0].children[0]: an epic cannot hang under a feature (order: epic, feature, story, then task, bug or spike)', 'items[0].children[1]: an epic cannot hang under a feature (order: epic, feature, story, then task, bug or spike)'])
  })
  test('epic > feature > story > task, and epic > task, are accepted', async () => {
    const { parseTreePlan } = await lib()
    const full = parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'E', children: [{ type: 'feature', title: 'F', children: [{ type: 'story', title: 'S', children: [task('T')] }] }, task('T2')] }] }))
    expect('errors' in full).toBe(false)
    const epicTask = parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'E', children: [task('T')] }] }))
    expect('errors' in epicTask).toBe(false)
  })
})

describe('MOD-314: rateLimited reads gh error text', () => {
  test('primary limit strings', async () => {
    const { rateLimited } = await lib()
    expect(rateLimited('GraphQL: API rate limit exceeded for user ID 1234.')).toEqual({ kind: 'primary' })
    expect(rateLimited('API rate limit already exceeded for user ID 1234')).toEqual({ kind: 'primary' })
    expect(rateLimited('HTTP 429: slow down, rate limited')).toEqual({ kind: 'primary' })
  })
  test('secondary limit strings', async () => {
    const { rateLimited } = await lib()
    expect(rateLimited('GraphQL: was submitted too quickly (createIssue)')).toEqual({ kind: 'secondary' })
    expect(rateLimited('HTTP 403: You have exceeded a secondary rate limit')).toEqual({ kind: 'secondary' })
  })
  test('anything else is undefined', async () => {
    const { rateLimited } = await lib()
    expect(rateLimited('boom')).toBe(undefined)
    expect(rateLimited('')).toBe(undefined)
    expect(rateLimited('HTTP 403: forbidden')).toBe(undefined)
  })
})

describe('MOD-625: version 2 plan files', () => {
  const example = () => ({
    version: 2,
    items: [{
      type: 'epic', key: 'save-resume', title: 'A player can save a run and resume it',
      outcome: 'A player who quits mid-level returns to the same room with the same inventory.',
      out_of_scope: ['Cloud sync', 'Multiple save slots'],
      paths: ['game/save/**', 'game/ui/menu/**'],
      acceptance: [{ line: 'Quit and relaunch returns the player to the same room', check: 'person' }],
      children: [{
        type: 'story', key: 'save-on-quit', title: 'The game writes a save when the player quits',
        acceptance: [{ line: 'A save file exists after quit and loads without error', check: 'unit' }],
        children: [
          { type: 'task', key: 'save-format', title: 'A versioned save file format with a round-trip test', paths: ['game/save/format.*', 'game/save/tests/**'], checks: ['unit'] },
          { type: 'task', key: 'write-on-quit', title: 'The quit handler writes the save', paths: ['game/save/quit.*'], checks: ['unit'], after: ['save-format'] },
        ],
      }],
    }],
    decisions: [{ text: 'Save files carry a version number from the start', why: 'An update must be able to read old saves' }],
    open_questions: [{ text: 'Do we keep old saves after a game update?', blocks: false }],
  })
  const one = (item, extra = {}) => ({ version: 2, items: [{ type: 'epic', title: 'E', ...item }], ...extra })
  const lib2 = async () => (await lib()).parseTreePlan

  test('the example parses, every new field is on its node or the plan', async () => {
    const parseTreePlan = await lib2()
    const r = parseTreePlan(file(example()))
    expect('errors' in r).toBe(false)
    const e = r.plan.items[0]
    expect(e.key).toBe('save-resume')
    expect(e.outcome).toBe('A player who quits mid-level returns to the same room with the same inventory.')
    expect(e.outOfScope).toEqual(['Cloud sync', 'Multiple save slots'])
    expect(e.acceptance).toEqual([{ line: 'Quit and relaunch returns the player to the same room', check: 'person' }])
    const s = e.children[0]
    expect(s.key).toBe('save-on-quit')
    expect(s.acceptance).toEqual([{ line: 'A save file exists after quit and loads without error', check: 'unit' }])
    const [t1, t2] = s.children
    expect([t1.key, t1.checks, t2.key, t2.checks, t2.after]).toEqual(['save-format', ['unit'], 'write-on-quit', ['unit'], ['save-format']])
    expect(t1.after).toBe(undefined)
    expect(r.plan.version).toBe(2)
    expect(r.plan.decisions).toEqual([{ text: 'Save files carry a version number from the start', why: 'An update must be able to read old saves' }])
    expect(r.plan.openQuestions).toEqual([{ text: 'Do we keep old saves after a game update?', blocks: false }])
  })
  test('a version 1 file with a new field gets the needs-version-2 error; a plain version 1 plan is unchanged', async () => {
    const parseTreePlan = await lib2()
    expect(parseTreePlan(file({ version: 1, items: [{ type: 'epic', title: 'E', outcome: 'x' }] })).errors).toEqual(['items[0]: "outcome" needs "version": 2'])
    expect(parseTreePlan(file({ version: 1, items: [task('T')], decisions: [] })).errors).toEqual(['"decisions" needs "version": 2'])
    expect(parseTreePlan(file({ version: 1, items: [task('T')], open_questions: [] })).errors).toEqual(['"open_questions" needs "version": 2'])
    const r = parseTreePlan(file({ version: 1, colour: 'red', items: [{ type: 'epic', title: 'E', colour: 'red', children: [task('T')] }] }))
    expect(r).toEqual({ plan: { items: [{ type: 'epic', title: 'E', paths: [], children: [{ type: 'task', title: 'T', paths: ['src/a.ts'], children: [], at: 'items[0].children[0]', idx: [0, 0] }], at: 'items[0]', idx: [0] }] } })
  })
  test('unknown fields in a version 2 file are errors', async () => {
    const parseTreePlan = await lib2()
    expect(parseTreePlan(file(one({ outcom: 'x' }))).errors).toEqual(['items[0]: unknown field "outcom"'])
    expect(parseTreePlan(file(one({}, { decision: [] }))).errors).toEqual(['unknown field "decision"'])
    for (const f of ['constructor', 'toString']) expect(parseTreePlan(`{"version":2,"items":[{"type":"epic","title":"E","${f}":1}]}`).errors).toEqual([`items[0]: unknown field "${f}"`])
    expect(parseTreePlan(file(one({ budget: 3 }))).errors).toEqual(['items[0]: unknown field "budget"'])
    expect(parseTreePlan(file(one({ acceptance: [{ line: 'a', check: 'unit', x: 1 }] }))).errors).toEqual(['items[0]: acceptance[0]: unknown field "x"'])
    expect(parseTreePlan(file(one({}, { decisions: [{ text: 'a', why: 'b', x: 1 }] }))).errors).toEqual(['decisions[0]: unknown field "x"'])
    expect(parseTreePlan(file(one({}, { open_questions: [{ text: 'a', blocks: true, x: 1 }] }))).errors).toEqual(['open_questions[0]: unknown field "x"'])
  })
  test('a key used twice names both places', async () => {
    const parseTreePlan = await lib2()
    const r = parseTreePlan(file({ version: 2, items: [{ type: 'epic', title: 'A', key: 'one' }, { type: 'epic', title: 'B', key: 'one' }] }))
    expect(r.errors).toEqual(['items[1]: key "one" is also the key of items[0]'])
  })
  test('a new field on a type it does not go on', async () => {
    const parseTreePlan = await lib2()
    const t = extra => parseTreePlan(file({ version: 2, items: [{ type: 'epic', title: 'E', children: [{ type: 'story', title: 'S', ...extra }] }] })).errors
    const tk = extra => parseTreePlan(file({ version: 2, items: [{ type: 'epic', title: 'E', children: [{ ...task('T'), ...extra }] }] })).errors
    expect(tk({ acceptance: [{ line: 'a', check: 'b' }] })).toEqual(['items[0].children[0]: "acceptance" does not go on a task (it goes on: epic, feature, story)'])
    expect(t({ checks: ['unit'] })).toEqual(['items[0].children[0]: "checks" does not go on a story (it goes on: task, bug)'])
    expect(parseTreePlan(file(one({ after: ['x'] }))).errors).toEqual(['items[0]: "after" does not go on an epic (it goes on: story, task, bug, spike)'])
    expect(t({ outcome: 'x' })).toEqual(['items[0].children[0]: "outcome" does not go on a story (it goes on: epic, feature)'])
    expect(tk({ out_of_scope: ['x'] })).toEqual(['items[0].children[0]: "out_of_scope" does not go on a task (it goes on: epic, feature)'])
  })
  test('each malformed form is one error', async () => {
    const parseTreePlan = await lib2()
    const e = (item, extra) => parseTreePlan(file(one(item, extra))).errors
    const keyMsg = 'key must be 1 to 40 lower-case letters, digits or hyphens, starting with a letter or digit'
    expect(e({ key: 'Bad' })).toEqual([`items[0]: ${keyMsg}`])
    expect(e({ key: 'a'.repeat(41) })).toEqual([`items[0]: ${keyMsg}`])
    expect(e({ key: 'a'.repeat(40) })).toBe(undefined)
    expect(e({ outcome: '  ' })).toEqual(['items[0]: outcome must be text, not empty'])
    const accMsg = 'items[0]: acceptance must be a list of { "line", "check" }, both text and not empty'
    expect(e({ acceptance: [{ line: 'a' }] })).toEqual([accMsg])
    expect(e({ acceptance: 'x' })).toEqual([accMsg])
    expect(e({ out_of_scope: [' '] })).toEqual(['items[0]: out_of_scope must be a list of text'])
    expect(parseTreePlan(file({ version: 2, items: [{ ...task('T'), checks: [1] }] })).errors).toEqual(['items[0]: checks must be a list of text'])
    expect(parseTreePlan(file({ version: 2, items: [{ ...task('T'), after: ['Bad Key'] }] })).errors).toEqual(['items[0]: after must be a list of keys'])
    expect(e({}, { decisions: [{ text: 'a' }] })).toEqual(['decisions must be a list of { "text", "why" }, both text and not empty'])
    expect(e({}, { open_questions: [{ text: 'a', blocks: 'yes' }] })).toEqual(['open_questions must be a list of { "text", "blocks" }, text not empty and blocks true or false'])
  })
  test('[] and null leave the field off the node; text is trimmed', async () => {
    const parseTreePlan = await lib2()
    const r = parseTreePlan(file(one({ key: null, outcome: null, acceptance: [], out_of_scope: [], }, { decisions: [], open_questions: null })))
    expect(r).toEqual({ plan: { version: 2, items: [{ type: 'epic', title: 'E', paths: [], children: [], at: 'items[0]', idx: [0] }] } })
    const t = parseTreePlan(file(one({ outcome: '  why  ', out_of_scope: [' a '] })))
    expect([t.plan.items[0].outcome, t.plan.items[0].outOfScope]).toEqual(['why', ['a']])
  })
  test('the issue number written back keeps the new fields', async () => {
    const { setIssueAt } = await lib()
    const raw = example()
    expect(setIssueAt(raw, [0], 7)).toBe(true)
    const e = raw.items[0]
    expect([e.issue, e.key, e.outcome, e.acceptance.length]).toEqual([7, 'save-resume', 'A player who quits mid-level returns to the same room with the same inventory.', 1])
  })
})

describe('MOD-630: approved', () => {
  const v2 = approved => ({ version: 2, items: [{ type: 'epic', key: 'e', title: 'E', approved, children: [{ type: 'task', title: 'T', paths: ['a'] }] }] })
  test('a good approved on an epic parses', async () => {
    const { parseTreePlan } = await lib()
    const r = parseTreePlan(file(v2({ on: '2026-12-10', sum: 'abcdef012345' })))
    expect('errors' in r).toBe(false)
    expect(r.plan.items[0].approved).toEqual({ on: '2026-12-10', sum: 'abcdef012345' })
  })
  test('a bad sum, or a bad shape, gives the error', async () => {
    const { parseTreePlan } = await lib()
    const msg = 'items[0]: "approved" must be { "on": "YYYY-MM-DD", "sum": "<12 hex>" }'
    expect(parseTreePlan(file(v2({ on: '2026-12-10', sum: 'ABCDEF012345' }))).errors).toEqual([msg])
    expect(parseTreePlan(file(v2({ on: '10 Dec', sum: 'abcdef012345' }))).errors).toEqual([msg])
    expect(parseTreePlan(file(v2('yes'))).errors).toEqual([msg])
  })
  test('approved on a task gives the does-not-go-on error', async () => {
    const { parseTreePlan } = await lib()
    const r = parseTreePlan(file({ version: 2, items: [{ type: 'task', title: 'T', paths: ['a'], approved: { on: '2026-12-10', sum: 'abcdef012345' } }] }))
    expect(r.errors.join('\n')).toContain('"approved" does not go on a task')
  })
  test('setApprovedAt puts the field on a nested item', async () => {
    const { setApprovedAt } = await lib()
    const raw = { version: 2, items: [{ type: 'epic', title: 'A', children: [{ type: 'feature', title: 'F', children: [] }] }] }
    expect(setApprovedAt(raw, [0, 0], { on: '2026-12-10', sum: 'abcdef012345' })).toBe(true)
    expect(raw.items[0].children[0].approved).toEqual({ on: '2026-12-10', sum: 'abcdef012345' })
  })
})

describe('MOD-640: entry urls in the plan file', () => {
  const URL = 'https://github.com/o/r/issues/5#issuecomment-901'
  const epic = approved => ({ version: 2, items: [{ type: 'epic', key: 'e', title: 'E', approved, children: [{ type: 'task', title: 'T', paths: ['a'] }] }] })
  test('approved with an entry parses and keeps it', async () => {
    const { parseTreePlan } = await lib()
    const r = parseTreePlan(file(epic({ on: '2026-12-10', sum: 'abcdef012345', entry: URL })))
    expect(r.plan.items[0].approved).toEqual({ on: '2026-12-10', sum: 'abcdef012345', entry: URL })
  })
  test('a bad entry gives the approved error', async () => {
    const { parseTreePlan } = await lib()
    const msg = 'items[0]: "approved" must be { "on": "YYYY-MM-DD", "sum": "<12 hex>" }'
    expect(parseTreePlan(file(epic({ on: '2026-12-10', sum: 'abcdef012345', entry: 'http://x' }))).errors).toEqual([msg])
    expect(parseTreePlan(file(epic({ on: '2026-12-10', sum: 'abcdef012345', entry: 4 }))).errors).toEqual([msg])
  })
  test('decisions and open_questions with an entry parse and keep it', async () => {
    const { parseTreePlan } = await lib()
    const r = parseTreePlan(file({ version: 2, items: [task('T')], decisions: [{ text: 'a', why: 'b', entry: URL }, { text: 'c', why: 'd' }], open_questions: [{ text: 'q', blocks: true, entry: URL }] }))
    expect(r.plan.decisions).toEqual([{ text: 'a', why: 'b', entry: URL }, { text: 'c', why: 'd' }])
    expect(r.plan.openQuestions).toEqual([{ text: 'q', blocks: true, entry: URL }])
  })
  test('a bad entry on a decision or a question gives the existing list errors', async () => {
    const { parseTreePlan } = await lib()
    expect(parseTreePlan(file({ version: 2, items: [task('T')], decisions: [{ text: 'a', why: 'b', entry: 'nope' }] })).errors).toEqual(['decisions must be a list of { "text", "why" }, both text and not empty'])
    expect(parseTreePlan(file({ version: 2, items: [task('T')], open_questions: [{ text: 'a', blocks: true, entry: 3 }] })).errors).toEqual(['open_questions must be a list of { "text", "blocks" }, text not empty and blocks true or false'])
  })
  test('setApprovedEntryAt puts entry on the approved of a nested item', async () => {
    const { setApprovedEntryAt } = await lib()
    const raw = epic({ on: '2026-12-10', sum: 'abcdef012345' })
    expect(setApprovedEntryAt(raw, [0], URL)).toBe(true)
    expect(raw.items[0].approved).toEqual({ on: '2026-12-10', sum: 'abcdef012345', entry: URL })
    expect(setApprovedEntryAt(raw, [0, 0], URL)).toBe(false)
    expect(setApprovedEntryAt({ items: [{ type: 'epic' }] }, [0], URL)).toBe(false)
  })
  test('setListEntryAt puts entry on decisions[i] or open_questions[i]', async () => {
    const { setListEntryAt } = await lib()
    const raw = { decisions: [{ text: 'a', why: 'b' }], open_questions: [{ text: 'q', blocks: false }] }
    expect(setListEntryAt(raw, 'decisions', 0, URL)).toBe(true)
    expect(setListEntryAt(raw, 'open_questions', 0, URL)).toBe(true)
    expect(setListEntryAt(raw, 'decisions', 1, URL)).toBe(false)
    expect(raw.decisions[0].entry).toBe(URL)
    expect(raw.open_questions[0].entry).toBe(URL)
  })
})
