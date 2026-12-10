// MOD-632: the keys a plan item waits on, read from the plan files. Pure.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/planorder.ts')
const T = (title, key, extra = {}) => ({ type: 'task', title, paths: ['src/**'], ...(key ? { key } : {}), ...extra })
const plan = (items, version = 2) => ({ version, items })
const file = (name, p) => ({ file: name, source: typeof p === 'string' ? p : JSON.stringify(p) })

describe('MOD-632: planWaits', () => {
  test('a task waits on the item its own after names', async () => {
    const { planWaits } = await lib()
    const p = plan([T('Save format', 'save-format', { issue: 20 }), T('Write on quit', 'write-on-quit', { issue: 21, after: ['save-format'] })])
    expect(planWaits([file('a.json', p)], 21)).toEqual({ file: 'a.json', title: 'Write on quit', waits: [{ key: 'save-format', title: 'Save format', issue: 20 }], notes: [] })
  })
  test('a story after reaches the tasks under it', async () => {
    const { planWaits } = await lib()
    const p = plan([T('Base', 'base', { issue: 1 }), { type: 'story', title: 'S', key: 's', after: ['base'], acceptance: [{ line: 'a', check: 'b' }], children: [T('Child', 'child', { issue: 2, after: ['own'] }), T('Own', 'own')] }])
    const r = planWaits([file('a.json', p)], 2)
    expect(r.waits.map(w => w.key)).toEqual(['own', 'base'])
  })
  test('a key naming a story stands for the tasks under it at any depth, in file order', async () => {
    const { planWaits } = await lib()
    const p = plan([
      { type: 'story', title: 'S', key: 's', children: [T('A', 'a', { issue: 5 }), { type: 'bug', title: 'B', paths: ['x/**'], issue: 6 }] },
      T('Later', 'later', { issue: 9, after: ['s'] }),
    ])
    expect(planWaits([file('a.json', p)], 9).waits).toEqual([{ key: 'a', title: 'A', issue: 5 }, { key: '', title: 'B', issue: 6 }])
  })
  test('a key naming a feature gives the note and no wait', async () => {
    const { planWaits } = await lib()
    const p = plan([{ type: 'feature', title: 'F', key: 'f', children: [] }, T('T', 't', { issue: 3, after: ['f'] })])
    const r = planWaits([file('a.json', p)], 3)
    expect(r.waits).toEqual([])
    expect(r.notes).toEqual(['note: after "f" names a feature; only stories, tasks, bugs and spikes order cards'])
  })
  test('an unknown key gives nothing', async () => {
    const { planWaits } = await lib()
    const p = plan([T('T', 't', { issue: 3, after: ['nope'] })])
    expect(planWaits([file('a.json', p)], 3)).toEqual({ file: 'a.json', title: 'T', waits: [], notes: [] })
  })
  test('a key leading back to the item itself is dropped', async () => {
    const { planWaits } = await lib()
    const p = plan([{ type: 'story', title: 'S', key: 's', children: [T('A', 'a', { issue: 5, after: ['s'] }), T('B', 'b', { issue: 6 })] }])
    expect(planWaits([file('a.json', p)], 5).waits).toEqual([{ key: 'b', title: 'B', issue: 6 }])
  })
  test('an item without an issue still stands for its title and carries no issue', async () => {
    const { planWaits } = await lib()
    const p = plan([T('Unfiled', 'unfiled'), T('T', 't', { issue: 3, after: ['unfiled'] })])
    expect(planWaits([file('a.json', p)], 3).waits).toEqual([{ key: 'unfiled', title: 'Unfiled' }])
  })
  test('a version 1 file and a file that does not parse are skipped', async () => {
    const { planWaits } = await lib()
    const v1 = plan([T('T', undefined, { issue: 3 })], 1)
    const good = plan([T('Dep', 'dep', { issue: 1 }), T('T', 't', { issue: 3, after: ['dep'] })])
    expect(planWaits([file('a.json', v1), file('b.json', 'not json'), file('c.json', good)], 3).file).toBe('c.json')
  })
  test('an issue no file holds gives undefined', async () => {
    const { planWaits } = await lib()
    expect(planWaits([file('a.json', plan([T('T', 't', { issue: 3 })]))], 4)).toBeUndefined()
    expect(planWaits([], 4)).toBeUndefined()
  })
  test('two files holding the issue: the first by order wins', async () => {
    const { planWaits } = await lib()
    const a = plan([T('First', 'f', { issue: 3 })])
    const b = plan([T('Second', 's', { issue: 3 })])
    expect(planWaits([file('a.json', a), file('b.json', b)], 3).title).toBe('First')
  })
})

describe('MOD-633: planParent and addChildAt', () => {
  const sum = async (n) => (await import('../../hooks/lib/planstate.ts')).approvalSum(n)
  const feat = (extra = {}) => ({ type: 'feature', title: 'Save', key: 'save', issue: 10, paths: ['src/save/**'], children: [{ type: 'story', title: 'Story', paths: ['src/save/**'], issue: 11, children: [] }], ...extra })
  const yes = () => true
  const no = () => false
  const IN = ['src/save/format.ts']
  test('a task under an approved feature story, inside: file', async () => {
    const { planParent } = await lib()
    const r = planParent([file('.delegation/plans/a.json', plan([{ type: 'epic', title: 'E', paths: ['src/**'], children: [feat()] }]))], 11, 'task', IN, yes)
    expect(r.kind).toBe('file')
    expect(r.file).toBe('.delegation/plans/a.json')
    expect(r.idx).toEqual([0, 0, 0])
    expect(r.owner.title).toBe('Save')
    expect(r.parent.title).toBe('Story')
  })
  test('the same, outside: refuse with the full line', async () => {
    const { planParent } = await lib()
    const r = planParent([file('.delegation/plans/a.json', plan([feat()]))], 11, 'task', ['src/load/x.ts'], yes)
    expect(r).toEqual({ kind: 'refuse', line: 'land refused: src/load/x.ts sits outside the approved feature "Save" (#10) in .delegation/plans/a.json; widen its paths and ask the owner to approve it again (/delegation plan approve .delegation/plans/a.json save)' })
  })
  test('an owner not approved: undefined', async () => {
    const { planParent } = await lib()
    expect(planParent([file('a.json', plan([feat()]))], 11, 'task', IN, no)).toBeUndefined()
  })
  test('no file holds the parent: undefined', async () => {
    const { planParent } = await lib()
    expect(planParent([file('a.json', plan([feat()]))], 99, 'task', IN, yes)).toBeUndefined()
    expect(planParent([], 11, 'task', IN, yes)).toBeUndefined()
  })
  test('an epic is the owner when there is no feature', async () => {
    const { planParent } = await lib()
    const p = plan([{ type: 'epic', title: 'Epic', key: 'ep', paths: ['src/a/**'], children: [{ type: 'story', title: 'S', paths: ['src/a/**'], issue: 5, children: [] }] }])
    expect(planParent([file('a.json', p)], 5, 'bug', ['src/a/x.ts'], (n) => n.type === 'epic').kind).toBe('file')
    expect(planParent([file('a.json', p)], 5, 'bug', ['src/a/x.ts'], (n) => n.type === 'feature')).toBeUndefined()
    expect(planParent([file('a.json', p)], 5, 'bug', ['src/b/x.ts'], yes).line).toContain('the approved epic "Epic"')
  })
  test('a feature with no paths: every path is inside', async () => {
    const { planParent } = await lib()
    const r = planParent([file('a.json', plan([feat({ paths: [] })]))], 11, 'spike', ['anywhere/x.ts'], yes)
    expect(r.kind).toBe('file')
  })
  test('type feature under a feature, story under a story: undefined', async () => {
    const { planParent } = await lib()
    const f = file('a.json', plan([feat()]))
    expect(planParent([f], 10, 'feature', IN, yes)).toBeUndefined()
    expect(planParent([f], 11, 'story', IN, yes)).toBeUndefined()
    expect(planParent([f], 11, 'chore', IN, yes)).toBeUndefined()
  })
  test('a version 1 file is skipped', async () => {
    const { planParent } = await lib()
    const v1 = file('a.json', plan([feat()], 1))
    const v2 = file('b.json', plan([feat()]))
    expect(planParent([v1, file('c.json', 'not json'), v2], 11, 'task', IN, yes).file).toBe('b.json')
  })
  test('addChildAt with and without a children list', async () => {
    const { addChildAt } = await lib()
    const raw = { items: [{ type: 'feature', children: [{ type: 'story' }] }] }
    expect(addChildAt(raw, [0, 0], { title: 'a' })).toBe(true)
    expect(raw.items[0].children[0].children).toEqual([{ title: 'a' }])
    expect(addChildAt(raw, [0, 0], { title: 'b' })).toBe(true)
    expect(raw.items[0].children[0].children.length).toBe(2)
    expect(addChildAt(raw, [3], { title: 'c' })).toBe(false)
    expect(addChildAt(null, [0], { title: 'c' })).toBe(false)
    expect(addChildAt(raw, [], { title: 'c' })).toBe(false)
  })
})
