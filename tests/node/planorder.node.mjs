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
