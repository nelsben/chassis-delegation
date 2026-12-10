// MOD-619 (#948): the session focus record. Pure helpers.
import { test, expect, describe } from './kit.mjs'

const F = () => import('../../hooks/lib/focus.ts')

describe('MOD-619: focus helpers', () => {
  test('setFocus records this session\'s epic and drops an entry older than 24 hours', async () => {
    const { setFocus, FOCUS_KEEP_MS } = await F()
    const all = { old: { issue: 1, title: 'a', at: 0 }, edge: { issue: 2, title: 'b', at: 1 } }
    const at = FOCUS_KEEP_MS + 1
    const out = setFocus(all, 'me', 12, 'Epic', at)
    expect(out.me).toEqual({ issue: 12, title: 'Epic', at })
    expect(out.edge).toEqual({ issue: 2, title: 'b', at: 1 })
    expect(out.old).toBeUndefined()
  })
  test('an entry one millisecond older than the keep window is not kept', async () => {
    const { setFocus, FOCUS_KEEP_MS } = await F()
    const out = setFocus({ x: { issue: 2, title: 'b', at: 0 } }, 'me', 12, 'E', FOCUS_KEEP_MS + 1)
    expect(out.x).toBeUndefined()
  })
  test('setFocus replaces this session\'s entry; clearFocus removes it and drops old ones', async () => {
    const { setFocus, clearFocus, FOCUS_KEEP_MS } = await F()
    const a = setFocus({ me: { issue: 1, title: 'x', at: 5 } }, 'me', 2, 'y', 10)
    expect(a).toEqual({ me: { issue: 2, title: 'y', at: 10 } })
    const b = clearFocus({ me: { issue: 1, title: 'x', at: 5 }, o: { issue: 3, title: 'z', at: 0 }, k: { issue: 4, title: 'w', at: 6 } }, 'me', FOCUS_KEEP_MS + 1)
    expect(b).toEqual({ k: { issue: 4, title: 'w', at: 6 } })
  })
  test('touchFocus moves this session\'s at, and gives undefined with no entry or an old one', async () => {
    const { touchFocus, FOCUS_KEEP_MS } = await F()
    expect(touchFocus({}, 'me', 5)).toBeUndefined()
    expect(touchFocus({ me: { issue: 1, title: 'x', at: 0 } }, 'me', FOCUS_KEEP_MS + 1)).toBeUndefined()
    const got = touchFocus({ me: { issue: 1, title: 'x', at: 0 }, o: { issue: 2, title: 'y', at: 1 } }, 'me', FOCUS_KEEP_MS)
    expect(got).toEqual({ me: { issue: 1, title: 'x', at: FOCUS_KEEP_MS }, o: { issue: 2, title: 'y', at: 1 } })
  })
  test('ownFocus and otherFocuses hide old entries; two sessions on one issue give one, newest', async () => {
    const { ownFocus, otherFocuses, FOCUS_KEEP_MS } = await F()
    const t = FOCUS_KEEP_MS + 10
    const all = {
      me: { issue: 9, title: 'm', at: t },
      a: { issue: 20, title: 'a', at: t - 5 },
      b: { issue: 20, title: 'b', at: t - 1 },
      c: { issue: 15, title: 'c', at: t - 100 },
      old: { issue: 1, title: 'o', at: 0 },
    }
    expect(ownFocus(all, 'me', t)).toEqual({ issue: 9, title: 'm', at: t })
    expect(ownFocus(all, 'old', t)).toBeUndefined()
    expect(otherFocuses(all, 'me', t)).toEqual([{ issue: 15, title: 'c', at: t - 100 }, { issue: 20, title: 'b', at: t - 1 }])
  })
  test('an entry exactly FOCUS_KEEP_MS old is kept', async () => {
    const { ownFocus, FOCUS_KEEP_MS } = await F()
    expect(ownFocus({ me: { issue: 1, title: 'x', at: 0 } }, 'me', FOCUS_KEEP_MS)).toBeDefined()
    expect(ownFocus({ me: { issue: 1, title: 'x', at: 0 } }, 'me', FOCUS_KEEP_MS + 1)).toBeUndefined()
  })
  test('parseFocuses gives {} for bad text and keeps only well-formed entries', async () => {
    const { parseFocuses } = await F()
    expect(parseFocuses('nope')).toEqual({})
    expect(parseFocuses('[1]')).toEqual({})
    expect(parseFocuses('null')).toEqual({})
    const text = JSON.stringify({ ok: { issue: 3, title: 't', at: 1 }, a: { issue: 0, title: 't', at: 1 }, b: { issue: 1.5, title: 't', at: 1 }, c: { issue: 2, title: 5, at: 1 }, d: { issue: 2, title: 't', at: 'x' }, e: null })
    expect(parseFocuses(text)).toEqual({ ok: { issue: 3, title: 't', at: 1 } })
  })
  test('focusTitle cleans control characters and white space, and cuts at 120', async () => {
    const { focusTitle } = await F()
    expect(focusTitle(5)).toBe('')
    expect(focusTitle('  a\nb\t\tc \u0007d ')).toBe('a b c d')
    expect(focusTitle('x'.repeat(130))).toBe('x'.repeat(120))
  })
})

describe('MOD-620: focus line', () => {
  const iss = (number, type, parent, closed = false) => ({ number, title: 't' + number, closed, type, ...(parent !== undefined ? { parent } : {}) })
  test('focusCounts: stories two levels under the epic; a story under another epic is not counted', async () => {
    const { focusCounts } = await F()
    const issues = [iss(12, 'epic'), iss(13, 'feature', 12), iss(14, 'story', 13, true), iss(15, 'story', 13), iss(16, 'story', 99), iss(99, 'epic'), iss(17, 'task', 15)]
    expect(focusCounts(issues, 12)).toEqual({ done: 1, total: 2, word: 'stories', under: [13, 14, 15, 17] })
  })
  test('focusCounts: the items form, 0 of 0 items, and a parent loop ends', async () => {
    const { focusCounts } = await F()
    const issues = [iss(12, 'epic'), iss(13, 'task', 12, true), iss(14, 'task', 12), iss(15, 'task', 14)]
    expect(focusCounts(issues, 12)).toEqual({ done: 1, total: 2, word: 'items', under: [13, 14, 15] })
    expect(focusCounts([iss(12, 'epic')], 12)).toEqual({ done: 0, total: 0, word: 'items', under: [] })
    const loop = [iss(12, 'epic'), iss(20, 'task', 21), iss(21, 'task', 20)]
    expect(focusCounts(loop, 12)).toEqual({ done: 0, total: 0, word: 'items', under: [] })
  })
  test('focusAge: four forms and edges', async () => {
    const { focusAge } = await F()
    const D = 24 * 3600_000
    expect(focusAge(undefined, 5)).toBe('no update yet')
    expect(focusAge(0, D - 1)).toBe('last update today')
    expect(focusAge(0, D)).toBe('last update 1 day ago')
    expect(focusAge(0, 2 * D - 1)).toBe('last update 1 day ago')
    expect(focusAge(0, 2 * D)).toBe('last update 2 days ago')
    expect(focusAge(0, 3 * D + 5)).toBe('last update 3 days ago')
  })
  test('focusLine: the worked example, items, no update, others, no facts, long title', async () => {
    const { focusLine, noFocusLine } = await F()
    const D = 24 * 3600_000
    const f = { issue: 12, title: 'Checkout rework', at: 0 }
    const facts = { issue: 12, done: 4, total: 9, word: 'stories', under: [], openQuestions: 1, lastUpdateAt: 0, readAt: 3 * D }
    expect(focusLine(f, facts, 2, [], 3 * D)).toBe('- focus: #12 Checkout rework \u00b7 4 of 9 stories done \u00b7 in flight: 2 \u00b7 open questions: 1 \u00b7 last update 3 days ago')
    expect(focusLine(f, { ...facts, word: 'items', lastUpdateAt: undefined }, 0, [], 3 * D)).toBe('- focus: #12 Checkout rework \u00b7 4 of 9 items done \u00b7 in flight: 0 \u00b7 open questions: 1 \u00b7 no update yet')
    expect(focusLine(f, undefined, 0, [], 0)).toBe('- focus: #12 Checkout rework')
    expect(focusLine(f, undefined, 0, [15, 20], 0)).toBe('- focus: #12 Checkout rework \u00b7 other sessions: #15, #20')
    expect(focusLine({ ...f, title: 'x'.repeat(80) }, undefined, 0, [], 0)).toBe('- focus: #12 ' + 'x'.repeat(59) + '\u2026')
    expect(noFocusLine([])).toBe('- focus: none. At the first project message, pick one: the tree tool with focus: true')
    expect(noFocusLine([15])).toBe('- focus: none. At the first project message, pick one: the tree tool with focus: true \u00b7 other sessions: #15')
  })
  test('MOD-634: updateDue counts landed cards and days under the epic since the last update', async () => {
    const { updateDue, UPDATE_DUE_LANDED, UPDATE_DUE_DAYS } = await F()
    expect(UPDATE_DUE_LANDED).toBe(5)
    expect(UPDATE_DUE_DAYS).toBe(3)
    const D = 24 * 3600_000
    const issues = new Map([['A', 12], ['B', 13], ['C', 14], ['D', 15], ['E', 16], ['X', 99]])
    const mine = new Set([12, 13, 14, 15, 16])
    const merged = (task, at) => ({ task, kind: 'merged', at })
    const four = [merged('A', 1), merged('B', 2), merged('C', D + 1), merged('D', D + 2)]
    expect(updateDue(four, issues, mine, 0)).toEqual({ landed: ['A', 'B', 'C', 'D'], days: 2, due: false })
    const five = [...four, { task: 'E', kind: 'accept', how: 'accepted', at: D + 3 }]
    expect(updateDue(five, issues, mine, 0)).toEqual({ landed: ['A', 'B', 'C', 'D', 'E'], days: 2, due: true })
    const days = [{ task: 'A', kind: 'spawn', at: 1 }, { task: 'A', kind: 'spawn', at: D + 1 }, { task: 'B', verdict: 'x', at: 2 * D + 1 }]
    expect(updateDue(days, issues, mine, 0)).toEqual({ landed: [], days: 3, due: true })
    const skipped = [merged('A', 5), merged('A', 4), merged('X', 100), { task: 'B', kind: 'accept', how: 'set-aside', at: 100 }, { task: 7, kind: 'merged', at: 100 }, { task: 'C', kind: 'merged', at: Number.NaN }, { task: 'C', kind: 'merged' }]
    // the set-aside row counts as work on a day, not as landed
    expect(updateDue(skipped, issues, mine, 5)).toEqual({ landed: [], days: 1, due: false })
    expect(updateDue([merged('A', 1), { task: 'A', kind: 'accept', how: 'merged', at: 2 }], issues, mine, 0).landed).toEqual(['A'])
  })
  test('MOD-634: focusLine ends update due in place of the age', async () => {
    const { focusLine } = await F()
    const D = 24 * 3600_000
    const f = { issue: 12, title: 'Checkout rework', at: 0 }
    const facts = { issue: 12, done: 4, total: 9, word: 'stories', under: [], openQuestions: 1, lastUpdateAt: 0, readAt: 3 * D, due: true }
    expect(focusLine(f, facts, 2, [], 3 * D)).toBe('- focus: #12 Checkout rework \u00b7 4 of 9 stories done \u00b7 in flight: 2 \u00b7 open questions: 1 \u00b7 update due')
    expect(focusLine(f, facts, 2, [15], 3 * D)).toBe('- focus: #12 Checkout rework \u00b7 4 of 9 stories done \u00b7 in flight: 2 \u00b7 open questions: 1 \u00b7 update due \u00b7 other sessions: #15')
  })
  test('composeSection: the focus line follows the posture lines and is never dropped', async () => {
    const { composeSection, emptySnapshot } = await import('../../hooks/lib/compaction.ts')
    expect(composeSection(emptySnapshot())).toBeUndefined()
    const s = { ...emptySnapshot(), focus: '- focus: #1 x' }
    const a = composeSection(s, ['- p1', '- p2'])
    expect(a.text.split('\n').slice(0, 4)).toEqual([a.text.split('\n')[0], '- p1', '- p2', '- focus: #1 x'])
    expect(composeSection(s)).toBeDefined()
    const many = { ...s, running: Array.from({ length: 60 }, (_, i) => ({ task: 'T-' + i, tier: 'standard', agentId: 'a' + i })) }
    const b = composeSection(many, ['- p1']).text.split('\n')
    expect(b.length <= 40).toBe(true)
    expect(b).toContain('- focus: #1 x')
  })
  test('MOD-624: composeSection puts lead directly after the focus line, or after the posture lines, and keeps it', async () => {
    const { composeSection, emptySnapshot } = await import('../../hooks/lib/compaction.ts')
    const s = { ...emptySnapshot(), focus: '- focus: #1 x', lead: '- lead: record' }
    const a = composeSection(s, ['- p1']).text.split('\n')
    expect(a.slice(1, 4)).toEqual(['- p1', '- focus: #1 x', '- lead: record'])
    const b = composeSection({ ...s, focus: undefined }, ['- p1', '- p2']).text.split('\n')
    expect(b.slice(1, 4)).toEqual(['- p1', '- p2', '- lead: record'])
    const many = { ...s, running: Array.from({ length: 60 }, (_, i) => ({ task: 'T-' + i, tier: 'standard', agentId: 'a' + i })) }
    const c = composeSection(many, ['- p1']).text.split('\n')
    expect(c.length <= 40).toBe(true)
    expect(c).toContain('- lead: record')
  })
  test('MOD-628: composeSection puts plans after the lead, else after the focus line, else last among the posture lines, and keeps them', async () => {
    const { composeSection, emptySnapshot } = await import('../../hooks/lib/compaction.ts')
    const plans = ['- plan: a.json \u00b7 not checked', '- plan: b.json \u00b7 filed']
    const s = { ...emptySnapshot(), focus: '- focus: #1 x', lead: '- lead: record', plans }
    const a = composeSection(s, ['- p1']).text.split('\n')
    expect(a.slice(1, 6)).toEqual(['- p1', '- focus: #1 x', '- lead: record', ...plans])
    const b = composeSection({ ...s, lead: undefined }, ['- p1']).text.split('\n')
    expect(b.slice(1, 5)).toEqual(['- p1', '- focus: #1 x', ...plans])
    const c = composeSection({ ...s, lead: undefined, focus: undefined }, ['- p1', '- p2']).text.split('\n')
    expect(c.slice(1, 5)).toEqual(['- p1', '- p2', ...plans])
    const many = { ...s, running: Array.from({ length: 60 }, (_, i) => ({ task: 'T-' + i, tier: 'standard', agentId: 'a' + i })) }
    const d = composeSection(many, ['- p1']).text.split('\n')
    expect(d.length <= 40).toBe(true)
    for (const p of plans) expect(d).toContain(p)
  })
})
