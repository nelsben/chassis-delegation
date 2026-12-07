// MOD-556 (#825): the waiting list: the closing state of a task, the set of passed cards with no closing record, its list, line and text. Pure.
import { test, expect, describe } from './kit.mjs'

const j = (task, verdict, extra = {}) => ({ task, verdict, sha: 'a'.repeat(40), ...extra })
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const lib = () => import('../../hooks/lib/waiting.ts')
const sweep = () => import('../../hooks/lib/landsweep.ts')

describe('MOD-556: closingOf', () => {
  test('closingOf gives waiting for a passed task with no closing row, landed once a merged row is added, and accepted for an accept row whose how is accepted', async () => {
    const { closingOf } = await lib()
    const passed = [j('A', 'consistent')]
    expect(closingOf(passed, 'A')).toBe('waiting')
    expect(closingOf([...passed, { task: 'A', kind: 'merged' }], 'A')).toBe('landed')
    expect(closingOf([...passed, { task: 'A', kind: 'accept', how: 'accepted' }], 'A')).toBe('accepted')
  })
  test('an accept row whose how is merged gives landed', async () => {
    const { closingOf } = await lib()
    expect(closingOf([j('A', 'consistent'), { task: 'A', kind: 'accept', how: 'merged' }], 'A')).toBe('landed')
  })
  test('a task with both an accept row (how accepted) and a merged row gives landed', async () => {
    const { closingOf } = await lib()
    expect(closingOf([j('A', 'consistent'), { task: 'A', kind: 'accept', how: 'accepted' }, { task: 'A', kind: 'merged' }], 'A')).toBe('landed')
  })
  test('a task whose last verdict is not consistent gives undefined, and so does a task the ledger does not know', async () => {
    const { closingOf } = await lib()
    expect(closingOf([j('A', 'refuted')], 'A')).toBe(undefined)
    expect(closingOf([j('A', 'consistent')], 'Z')).toBe(undefined)
  })
  test('a replay row closes nothing', async () => {
    const { closingOf } = await lib()
    expect(closingOf([j('A', 'consistent'), { task: 'A', kind: 'merged', replay: true }], 'A')).toBe('waiting')
  })
})

describe('MOD-557: set aside, the words, the ledger decision', () => {
  test('closingOf gives set aside for a passed task with an accept row whose how is set-aside', async () => {
    const { closingOf } = await lib()
    expect(closingOf([j('A', 'consistent'), { task: 'A', kind: 'accept', how: 'set-aside' }], 'A')).toBe('set aside')
  })
  test('landed still wins over a set-aside row', async () => {
    const { closingOf } = await lib()
    expect(closingOf([j('A', 'consistent'), { task: 'A', kind: 'accept', how: 'set-aside' }, { task: 'A', kind: 'merged' }], 'A')).toBe('landed')
  })
  test('the last accept row in ledger order decides between accepted and set aside', async () => {
    const { closingOf } = await lib()
    const acc = { task: 'A', kind: 'accept', how: 'accepted' }
    const aside = { task: 'A', kind: 'accept', how: 'set-aside' }
    expect(closingOf([j('A', 'consistent'), acc, aside], 'A')).toBe('set aside')
    expect(closingOf([j('A', 'consistent'), aside, acc], 'A')).toBe('accepted')
  })
  test('splitIdsReason: ids then the reason; no reason; a first word that is not an id', async () => {
    const { splitIdsReason } = await lib()
    expect(splitIdsReason('T-1 T-2/x not   wanted at all')).toEqual({ ids: ['T-1', 'T-2/x'], reason: 'not wanted at all' })
    expect(splitIdsReason('T-1 T-2')).toEqual({ ids: ['T-1', 'T-2'], reason: '' })
    expect(splitIdsReason('superseded T-1')).toEqual({ ids: [], reason: 'superseded T-1' })
    expect(splitIdsReason('  ')).toEqual({ ids: [], reason: '' })
  })
  test('closeFromLedger: a waiting task gives the record, a closed task its state, an unknown task nothing', async () => {
    const { closeFromLedger } = await lib()
    const rows = [j('A', 'consistent', { subtask: 'main', attempt: 2 }), j('B', 'consistent'), { task: 'B', kind: 'accept', how: 'accepted' }, j('C', 'consistent'), { task: 'C', kind: 'accept', how: 'set-aside' }, { task: 'D', kind: 'merged' }, j('D', 'consistent')]
    expect(closeFromLedger(rows, 'A')).toEqual({ rec: { task: 'A', subtask: 'main', attempt: 2, sha: 'a'.repeat(40) } })
    expect(closeFromLedger(rows, 'B')).toEqual({ state: 'accepted' })
    expect(closeFromLedger(rows, 'C')).toEqual({ state: 'set aside' })
    expect(closeFromLedger(rows, 'D')).toEqual({ state: 'landed' })
    expect(closeFromLedger(rows, 'Z')).toBe(undefined)
  })
})

describe('MOD-556: waitingSet and waitingList', () => {
  test('waitingSet with an empty owed holds the same tasks as passedUnclosed, and the same tasks as waitingList of it', async () => {
    const { waitingSet, waitingList } = await lib()
    const { passedUnclosed } = await sweep()
    const rows = [j('A', 'consistent', { at: 5 }), j('B', 'refuted'), j('C', 'consistent', { at: 3 }), { task: 'C', kind: 'accept', how: 'accepted' }, j('D', 'consistent', { at: 1 })]
    const set = waitingSet(rows, new Set())
    expect(set.map(p => p.task)).toEqual(passedUnclosed(rows).map(p => p.task))
    expect(set.map(p => p.task)).toEqual(['A', 'D'])
    expect(waitingList(set).map(r => r.task).sort()).toEqual(['A', 'D'])
  })
  test('waitingSet leaves out an owed task', async () => {
    const { waitingSet } = await lib()
    const rows = [j('A', 'consistent'), j('B', 'consistent')]
    expect(waitingSet(rows, new Set(['A'])).map(p => p.task)).toEqual(['B'])
  })
  test('waitingList sorts oldest first, uses verdictAt before at, and puts a row with neither first', async () => {
    const { waitingSet, waitingList } = await lib()
    const rows = [j('A', 'consistent', { at: 100, verdictAt: 500 }), j('B', 'consistent', { at: 300 }), j('C', 'consistent'), j('D', 'consistent', { at: 900, verdictAt: 200 })]
    const list = waitingList(waitingSet(rows, new Set()))
    expect(list.map(r => r.task)).toEqual(['C', 'D', 'B', 'A'])
    expect(list.map(r => r.at)).toEqual([undefined, 200, 300, 500])
  })
  test('waitingList keeps the set order on a tie and carries the subtask, root and sha', async () => {
    const { waitingSet, waitingList } = await lib()
    const rows = [j('A', 'consistent', { at: 5, subtask: 'api', root: '/r/x', sha: 'f'.repeat(40) }), j('B', 'consistent', { at: 5 })]
    const list = waitingList(waitingSet(rows, new Set()))
    expect(list.map(r => r.task)).toEqual(['A', 'B'])
    expect(list[0]).toEqual({ task: 'A', subtask: 'api', at: 5, root: '/r/x', sha: 'f'.repeat(40) })
  })
})

describe('MOD-556: ageText and waitingLine', () => {
  test('ageText at 59 minutes, 23 hours and 3 days', async () => {
    const { ageText } = await lib()
    expect(ageText(59 * MIN)).toBe('59 min')
    expect(ageText(23 * HOUR)).toBe('23 h')
    expect(ageText(3 * DAY)).toBe('3 d')
  })
  test('ageText rounds down and a negative value reads 0 min', async () => {
    const { ageText } = await lib()
    expect(ageText(59 * MIN + 59_000)).toBe('59 min')
    expect(ageText(HOUR)).toBe('1 h')
    expect(ageText(DAY + 5 * HOUR)).toBe('1 d')
    expect(ageText(-5000)).toBe('0 min')
  })
  test('waitingLine for an empty list is undefined', async () => {
    const { waitingLine } = await lib()
    expect(waitingLine([], 1000)).toBe(undefined)
  })
  test('waitingLine for two rows names the count and the oldest age', async () => {
    const { waitingLine } = await lib()
    const now = 10 * DAY
    const list = [{ task: 'A', subtask: 'main', at: now - 3 * DAY }, { task: 'B', subtask: 'main', at: now - 10 * MIN }]
    expect(waitingLine(list, now)).toBe('waiting: 2 passed with no closing record, oldest 3 d')
  })
  test('waitingLine for rows with no time reads oldest ?', async () => {
    const { waitingLine } = await lib()
    expect(waitingLine([{ task: 'A', subtask: 'main' }], 1000)).toBe('waiting: 1 passed with no closing record, oldest ?')
  })
})

describe('MOD-556: waitingText', () => {
  const NOW = 50 * DAY
  const sha7 = 'abcdef0123456789'
  const o = (extra = {}) => ({ now: NOW, here: '/r/here', looked: {}, owed: new Set(), ...extra })
  test('an empty list is the one line waiting: none', async () => {
    const { waitingText } = await lib()
    expect(waitingText([], o())).toBe('waiting: none')
  })
  test('a row of another repo with a sha', async () => {
    const { waitingText } = await lib()
    const text = waitingText([{ task: 'T-1', subtask: 'main', at: NOW - 2 * HOUR, root: '/r/other/', sha: sha7 }], o())
    expect(text.split('\n')).toEqual(['waiting: 1 passed with no closing record', 'T-1 · 2 h · other · abcdef0 · not this session'])
  })
  test('a row of this repo, with a subtask other than main and no sha', async () => {
    const { waitingText } = await lib()
    const text = waitingText([{ task: 'T-1', subtask: 'api', at: NOW - 5 * MIN, root: '/r/here/' }, { task: 'T-2', subtask: 'main' }], o())
    expect(text.split('\n')).toEqual(['waiting: 2 passed with no closing record', 'T-1/api · 5 min · here · no sha · not this session', 'T-2 · ? · here · no sha · not this session'])
  })
  test('a task this session owes is marked owed here', async () => {
    const { waitingText } = await lib()
    const text = waitingText([{ task: 'T-1', subtask: 'main', at: NOW - MIN, sha: sha7 }], o({ owed: new Set(['T-1']) }))
    expect(text.split('\n')[1]).toBe('T-1 · 1 min · here · abcdef0 · owed here')
  })
  test('a looked time reads looked <ago>', async () => {
    const { waitingText } = await lib()
    const text = waitingText([{ task: 'T-1', subtask: 'main', at: NOW - DAY, sha: sha7 }], o({ looked: { 'T-1': NOW - 20 * MIN } }))
    expect(text.split('\n')[1]).toBe('T-1 · 1 d · here · abcdef0 · looked 20 min ago')
  })
  test('51 rows give 50 lines and … 1 more', async () => {
    const { waitingText } = await lib()
    const list = Array.from({ length: 51 }, (_, i) => ({ task: `T-${i}`, subtask: 'main', at: NOW - (100 - i) * MIN }))
    const lines = waitingText(list, o()).split('\n')
    expect(lines[0]).toBe('waiting: 51 passed with no closing record')
    expect(lines.length).toBe(52)
    expect(lines[50]).toContain('T-49')
    expect(lines[51]).toBe('… 1 more')
  })
})

describe('MOD-558: cardEnded and commitLine', () => {
  const card = (status, extra = '') => `---\nid: T-4\ntitle: The thing\nstatus: ${status}\nscope: [a/**]\n---\n## Why\nstatus: queued in the body\n${extra}`
  test('a queued card reads status accepted, and differs from the input in that one line only', async () => {
    const { cardEnded } = await lib()
    const text = card('queued')
    const out = cardEnded(text, 'accepted')
    expect(out).toBe(text.replace('status: queued\nscope', 'status: accepted\nscope'))
    expect(out.split('\n').filter((l, i) => l !== text.split('\n')[i])).toEqual(['status: accepted'])
  })
  test('claimed and blocked read status set-aside', async () => {
    const { cardEnded } = await lib()
    for (const s of ['claimed', 'blocked']) expect(cardEnded(card(s), 'set-aside')).toBe(card('set-aside'))
  })
  test('a status with a trailing note is rewritten whole: Queued (waiting)', async () => {
    const { cardEnded } = await lib()
    expect(cardEnded(card('Queued (waiting)'), 'accepted')).toBe(card('accepted'))
  })
  test('undefined for merged, parked, accepted, set-aside, template, landed, a word of the repo, no status line and no front matter', async () => {
    const { cardEnded } = await lib()
    for (const s of ['merged', 'parked', 'accepted', 'set-aside', 'template', 'landed', 'done']) expect(cardEnded(card(s), 'accepted')).toBe(undefined)
    expect(cardEnded('---\nid: T-4\n---\nbody\n', 'accepted')).toBe(undefined)
    expect(cardEnded('id: T-4\nstatus: queued\n', 'accepted')).toBe(undefined)
    expect(cardEnded('---\nid: T-4\nstatus: queued\nbody never closed\n', 'accepted')).toBe(undefined)
    expect(cardEnded('# T\n\n---\nstatus: queued\n---\n', 'accepted')).toBe(undefined)
  })
  test('a status line in the body is left alone when the front matter has none', async () => {
    const { cardEnded } = await lib()
    expect(cardEnded('---\nid: T-4\n---\nstatus: queued\n', 'accepted')).toBe(undefined)
  })
  test('commitLine: one card', async () => {
    const { commitLine } = await lib()
    expect(commitLine('/r', [{ id: 'T-4', rel: 'docs/cards/T-4-x.md' }], 'accepted')).toBe("commit: git -C /r add -- docs/cards/T-4-x.md && git -C /r commit -m 'cards: T-4 accepted' -- docs/cards/T-4-x.md")
  })
  test('commitLine: two cards, both rels and both ids in order', async () => {
    const { commitLine } = await lib()
    expect(commitLine('/r', [{ id: 'T-4', rel: 'a/T-4.md' }, { id: 'T-5', rel: 'a/T-5.md' }], 'set-aside')).toBe("commit: git -C /r add -- a/T-4.md a/T-5.md && git -C /r commit -m 'cards: T-4 T-5 set-aside' -- a/T-4.md a/T-5.md")
  })
  test('commitLine quotes a root and a card path that hold a space', async () => {
    const { commitLine } = await lib()
    expect(commitLine('/my repo', [{ id: 'T-4', rel: 'docs/my cards/T-4-x.md' }], 'accepted')).toBe("commit: git -C '/my repo' add -- 'docs/my cards/T-4-x.md' && git -C '/my repo' commit -m 'cards: T-4 accepted' -- 'docs/my cards/T-4-x.md'")
  })
})
