// MOD-194: tree, the pure half: fencedBlock, treeOf and treeText.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/tree.ts')
const view = {
  number: 50,
  title: 'Export rework',
  state: 'OPEN',
  labels: [{ name: 'area:x' }, { name: 'type:feature' }],
  body: 'Why.\n\n```scope\nhooks/**\n\n  docs/a.md  \n```\n\n```forbid\ndocs/cards/**\n```\n',
  subIssues: [
    { number: 53, title: 'Fix body', state: 'OPEN' },
    { number: 51, title: 'Fix header', state: 'closed' },
    { number: 52, title: 'Fix footer', state: 'OPEN' },
    { number: 54, title: 'Fix sides', state: 'OPEN' },
  ],
}

describe('MOD-194: fencedBlock', () => {
  test('the first block of that name, trimmed, blank lines dropped; none gives []', async () => {
    const { fencedBlock } = await lib()
    expect(fencedBlock(view.body, 'scope')).toEqual(['hooks/**', 'docs/a.md'])
    expect(fencedBlock(view.body, 'forbid')).toEqual(['docs/cards/**'])
    expect(fencedBlock('no blocks', 'scope')).toEqual([])
  })
})

describe('MOD-194: treeOf and treeText', () => {
  test('done by state or by a done card, in flight by a card, planned otherwise', async () => {
    const { treeOf } = await lib()
    const t = treeOf(view, [{ id: 'MOD-7', issue: 52, status: 'queued' }, { id: 'MOD-8', issue: 54, status: 'queued' }], new Set(['MOD-8']))
    expect(t.rows.map(r => [r.number, r.kind, r.card])).toEqual([[51, 'done', undefined], [52, 'in flight', 'MOD-7'], [53, 'planned', undefined], [54, 'done', 'MOD-8']])
    expect(t.counts).toEqual({ done: 2, inFlight: 1, planned: 1, blocked: 0 })
    expect(t.scope).toEqual(['hooks/**', 'docs/a.md'])
    expect(t.forbid).toEqual(['docs/cards/**'])
  })
  test('MOD-559: an open sub-issue whose card reads accepted or set-aside, with an empty done, is a done row', async () => {
    const { treeOf } = await lib()
    const t = treeOf(view, [{ id: 'MOD-7', issue: 52, status: 'accepted' }, { id: 'MOD-8', issue: 54, status: 'set-aside' }, { id: 'MOD-9', issue: 53, status: 'queued' }], new Set())
    expect(t.rows.map(r => [r.number, r.kind, r.card])).toEqual([[51, 'done', undefined], [52, 'done', 'MOD-7'], [53, 'in flight', 'MOD-9'], [54, 'done', 'MOD-8']])
    expect(t.counts).toEqual({ done: 3, inFlight: 1, planned: 0, blocked: 0 })
  })
  test('subIssues as { nodes } and no type label', async () => {
    const { treeOf, treeText } = await lib()
    const t = treeOf({ ...view, labels: [], body: '', subIssues: { nodes: [{ number: 9, title: 'N', state: 'OPEN', url: 'u' }] } }, [], new Set())
    expect(treeText(t).split('\n')).toEqual(['#50 issue: Export rework (open)', 'planned #9 N', '0 done · 0 in flight · 1 planned'])
  })
  test('treeText renders the header, scope, forbid, rows, counts and parentScope', async () => {
    const { treeOf, treeText } = await lib()
    const out = treeText(treeOf(view, [{ id: 'MOD-7', issue: 52 }], new Set()))
    expect(out.split('\n')).toEqual([
      '#50 feature: Export rework (open)',
      'scope: hooks/**, docs/a.md',
      'forbid: docs/cards/**',
      'done #51 Fix header',
      'in flight #52 Fix footer MOD-7',
      'planned #53 Fix body',
      'planned #54 Fix sides',
      '1 done · 1 in flight · 2 planned',
      'parentScope for a task card: ["hooks/**","docs/a.md"]',
    ])
  })
})

describe('MOD-276: the tree prints the tier mix of its in flight cards', () => {
  test('a line after the counts with two or more in flight cards; none with fewer; a card with no tier is standard', async () => {
    const { treeOf, treeText } = await lib()
    const cards = [{ id: 'MOD-7', issue: 52, status: 'queued', tier: 'frontier' }, { id: 'MOD-8', issue: 53, status: 'queued', tier: 'standard' }, { id: 'MOD-9', issue: 54, status: 'queued' }]
    const lines = treeText(treeOf(view, cards, new Set())).split('\n')
    const at = lines.indexOf('1 done · 3 in flight · 0 planned')
    expect(lines[at + 1]).toBe('plan tiers: standard 2 · frontier 1 (frontier 1/3)')
    const one = treeText(treeOf(view, [cards[0]], new Set())).split('\n')
    expect(one.some(l => l.startsWith('plan tiers'))).toBe(false)
  })
})

describe('MOD-540: hasEpicLabel and isEpicView', () => {
  const subs = [{ number: 1, title: 'a', state: 'OPEN' }]
  test('the type:epic label is true with or without a parent', async () => {
    const { hasEpicLabel, isEpicView } = await lib()
    const labels = [{ name: 'area:x' }, { name: 'type:epic' }]
    expect(hasEpicLabel({ labels })).toBe(true)
    expect(isEpicView({ labels })).toBe(true)
    expect(isEpicView({ labels, parent: { number: 3 } })).toBe(true)
    expect(hasEpicLabel({ labels: [{ name: 'type:feature' }] })).toBe(false)
  })
  test('sub-issues with parent null or no parent key are an epic; with a parent they are not', async () => {
    const { isEpicView } = await lib()
    expect(isEpicView({ subIssues: { nodes: subs }, parent: null })).toBe(true)
    expect(isEpicView({ subIssues: { nodes: subs } })).toBe(true)
    expect(isEpicView({ subIssues: { nodes: subs }, parent: { number: 3 } })).toBe(false)
  })
  test('no sub-issues, no parent and no label is not an epic; nor is a value that is not an object', async () => {
    const { isEpicView, hasEpicLabel } = await lib()
    expect(isEpicView({ parent: null, subIssues: { nodes: [] } })).toBe(false)
    expect(isEpicView({})).toBe(false)
    for (const v of [null, undefined, 'x', 7, true]) {
      expect(isEpicView(v)).toBe(false)
      expect(hasEpicLabel(v)).toBe(false)
    }
  })
})
