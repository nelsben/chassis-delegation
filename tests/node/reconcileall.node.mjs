// MOD-299: tree reconcile all, the pure half: the epic list order, the combined report with one close block, the cap line, the args.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/reconcile.ts')
const empty = { done: [], childrenDone: [], cardsDone: [], openCards: [], partlyDone: [], reopened: [], broad: [], closedOpen: [], noMatch: [], notRead: [] }
const partA = { number: 5, title: 'Export', result: { done: [{ number: 61, title: 'Fix header', card: 'MOD-9', pr: 41 }], childrenDone: [], cardsDone: [], openCards: [], partlyDone: [], reopened: [], broad: [], closedOpen: [], noMatch: [{ number: 63, title: 'Odd', }], notRead: [] } }
const partB = { number: 9, title: 'Import', result: { done: [{ number: 71, title: 'Parse', card: 'MOD-3' }], childrenDone: [], cardsDone: [], openCards: [], partlyDone: [], reopened: [], broad: [], closedOpen: [], noMatch: [{ number: 73, title: 'Stray' }], notRead: [74] } }

describe('epicsOf', () => {
  test('orders descending (newest first) and keeps number and title', async () => {
    const { epicsOf } = await lib()
    expect(epicsOf([{ number: 2, title: 'a' }, { number: 9, title: 'b' }, { number: 'x' }, null])).toEqual([{ number: 9, title: 'b' }, { number: 2, title: 'a' }])
  })
  test('not a list is empty', async () => {
    const { epicsOf } = await lib()
    expect(epicsOf({})).toEqual([])
    expect(epicsOf([])).toEqual([])
  })
})

describe('reconcileAllText', () => {
  test('headings, lists unchanged, one close block with done first, then the confirm line', async () => {
    const { reconcileAllText } = await lib()
    const t = reconcileAllText([partA, partB], 'o/r', 50)
    const lines = t.split('\n')
    expect(lines).toContain('## #5 Export')
    expect(lines).toContain('## #9 Import')
    expect(lines).toContain('#61 Fix header — done in MOD-9 (#41)')
    expect(lines).toContain('#74 — not read: run /delegation tree reconcile 9')
    const first = lines.indexOf("gh issue close 61 --repo o/r --comment 'done in MOD-9 (#41)'")
    const second = lines.indexOf("gh issue close 71 --repo o/r --comment 'done in MOD-3'")
    const third = lines.indexOf('--confirm runs these 2 closes in one call')
    expect(first).toBeGreaterThan(lines.indexOf('## #9 Import'))
    expect(first < second && second < third).toBe(true)
    expect(lines.filter(l => l === '').length).toBe(1)
  })
  test('an empty epic prints nothing to reconcile and no close block', async () => {
    const { reconcileAllText } = await lib()
    const t = reconcileAllText([{ number: 5, title: 'Export', result: empty }], 'o/r', 50)
    expect(t).toBe('## #5 Export\nnothing to reconcile')
  })
  test('a not-read child prints the per-epic row and no run-level not-read line', async () => {
    const { reconcileAllText } = await lib()
    const t = reconcileAllText([partB], 'o/r', 50)
    expect(t).toContain('#74 — not read: run /delegation tree reconcile 9')
    expect(t).not.toContain('epics (')
    expect(t.split('\n').some(l => l.startsWith('not read:'))).toBe(false)
  })
})

describe('MOD-362: reconcileAllText with open parents', () => {
  test('a part with only childrenDone, or only a root, is not nothing to reconcile', async () => {
    const { reconcileAllText } = await lib()
    const a = reconcileAllText([{ number: 5, title: 'E', result: { ...empty, childrenDone: [{ number: 7, title: 'S', total: 2 }] } }], 'o/r', 50)
    expect(a).toContain('#7 S — open, all 2 sub-issues closed')
    expect(a).not.toContain('nothing to reconcile')
    const b = reconcileAllText([{ number: 5, title: 'E', result: { ...empty, root: { number: 5, title: 'E', total: 1, after: [] } } }], 'o/r', 50)
    expect(b).toContain('#5 E — open, all 1 sub-issues closed')
    expect(b).not.toContain('nothing to reconcile')
  })
  test('the close block keeps a part root line after that parts sub-issue lines, live before commented', async () => {
    const { reconcileAllText } = await lib()
    const part = { number: 5, title: 'E', result: { ...empty, noMatch: [{ number: 9, title: 'N' }], childrenDone: [{ number: 7, title: 'S', total: 2 }], root: { number: 5, title: 'E', total: 3, after: [7] } } }
    const lines = reconcileAllText([part], 'o/r', 50).split('\n')
    const i7 = lines.indexOf("gh issue close 7 --repo o/r --comment 'all 2 sub-issues done'")
    const i5 = lines.indexOf("gh issue close 5 --repo o/r --comment 'all 3 sub-issues done'")
    const i9 = lines.indexOf('--confirm runs these 2 closes in one call')
    expect(i7 > 0 && i7 < i5 && i5 < i9).toBe(true)
  })
})

describe('MOD-541: reconcileAllText with an epic root', () => {
  test('the two epic lines stay together and in order, after the live lines and with the other comment lines', async () => {
    const { reconcileAllText } = await lib()
    const epicPart = { number: 5, title: 'E', result: { ...empty, childrenDone: [{ number: 7, title: 'S', total: 2 }], cardsDone: [], root: { number: 5, title: 'E', total: 3, after: [7], epic: true } } }
    const cardsPart = { number: 9, title: 'F', result: { ...empty, cardsDone: [{ number: 11, title: 'C', cards: [{ id: 'MOD-1' }] }] } }
    const livePart = { number: 12, title: 'G', result: { ...empty, done: [{ number: 13, title: 'D', card: 'MOD-3' }] } }
    const lines = reconcileAllText([epicPart, cardsPart, livePart], 'o/r', 50).split('\n')
    const iEpic = lines.indexOf("# epic #5: all 3 children closed; it closes on the owner's yes")
    const iClose = lines.indexOf("# gh issue close 5 --repo o/r --comment 'all 3 sub-issues done'")
    const iLive7 = lines.indexOf("gh issue close 7 --repo o/r --comment 'all 2 sub-issues done'")
    const iLive13 = lines.indexOf("gh issue close 13 --repo o/r --comment 'done in MOD-3'")
    expect(iEpic).toBeGreaterThan(-1)
    expect(iClose).toBe(iEpic + 1)
    expect(Math.max(iLive7, iLive13)).toBeLessThan(iEpic)
    expect(lines.some(l => l.startsWith('gh issue close 5 '))).toBe(false)
    expect(lines.at(-1)).toBe('--confirm runs these 2 closes in one call')
  })
  test('a report whose only proposal is an epic root has no --confirm line', async () => {
    const { reconcileAllText } = await lib()
    const t = reconcileAllText([{ number: 5, title: 'E', result: { ...empty, root: { number: 5, title: 'E', total: 1, after: [], epic: true } } }], 'o/r', 50)
    expect(t).toContain("# epic #5: all 1 children closed; it closes on the owner's yes")
    expect(t).not.toContain('--confirm')
  })
})

describe('parseReconcileArgs all', () => {
  test('the word all in place of the number', async () => {
    const { parseReconcileArgs, RECONCILE_USAGE } = await lib()
    expect(parseReconcileArgs('all')).toEqual({ all: true, confirm: false })
    expect(parseReconcileArgs(' all --confirm')).toEqual({ all: true, confirm: true })
    expect(parseReconcileArgs('all 5')).toEqual({ error: `usage: ${RECONCILE_USAGE}` })
    expect(RECONCILE_USAGE).toBe('/delegation tree reconcile <n>|all [--confirm [--only <n,n,…>]]')
  })
})
