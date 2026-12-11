// MOD-617: the entry tool, the pure half: entriesOf, entriesText and ENTRY_TOOL.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/entries.ts')
const URL = (id) => `https://github.com/o/r/issues/5#issuecomment-${id}`
const c = (id, first, at, extra = {}) => ({ body: first, createdAt: at, url: URL(id), authorAssociation: 'OWNER', isMinimized: false, ...extra })
const one = (comments) => ({ number: 5, state: 'OPEN', comments })

describe('MOD-617: entriesOf', () => {
  test('seven comments, one per kind, become seven entries with the right kind, title and id', async () => {
    const { entriesOf } = await lib()
    const kinds = [['Decision', 'decision'], ['Discovery', 'discovery'], ['Design', 'design'], ['Question', 'question'], ['Scope change', 'scope-change'], ['Update', 'update'], ['Link', 'link']]
    const r = entriesOf(one(kinds.map(([label], i) => c(100 + i, `${label} · title ${i}`, `2026-12-01T00:00:0${i}Z`))))
    expect(r.entries.map(e => [e.kind, e.title, e.id])).toEqual(kinds.map(([, k], i) => [k, `title ${i}`, String(100 + i)]))
    expect(r.number).toBe(5)
    expect(r.state).toBe('OPEN')
    expect(r.notCounted).toEqual([])
  })
  test('a hyphen, lower case, a leading space and no title are not entries and not listed', async () => {
    const { entriesOf } = await lib()
    const r = entriesOf(one([c(1, 'Decision - x', 'a'), c(2, 'decision · x', 'a'), c(3, ' Decision · x', 'a'), c(4, 'Decision · ', 'a'), c(5, 'Decision ·  x', 'a')]))
    expect(r.entries).toEqual([])
    expect(r.notCounted).toEqual([])
  })
  test('association NONE is not counted with the reason NONE', async () => {
    const { entriesOf } = await lib()
    const r = entriesOf(one([c(1, 'Decision · x', 'a', { authorAssociation: 'NONE' })]))
    expect(r.entries).toEqual([])
    expect(r.notCounted).toEqual([{ kind: 'decision', title: 'x', id: '1', at: 'a', reason: 'NONE' }])
  })
  test('a hidden comment by an OWNER is not counted with the reason hidden', async () => {
    const { entriesOf } = await lib()
    const r = entriesOf(one([c(1, 'Decision · x', 'a', { isMinimized: true, authorAssociation: 'NONE' })]))
    expect(r.entries).toEqual([])
    expect(r.notCounted.map(n => n.reason)).toEqual(['hidden'])
  })
  test('a question answered by a later decision is not open; unanswered it is open', async () => {
    const { entriesOf } = await lib()
    const q = c(1, 'Question · which?', '2026-12-01')
    const d = c(2, `Decision · this\nAnswers: ${URL(1)}`, '2026-12-02')
    expect(entriesOf(one([q, d])).entries.map(e => [e.kind, e.open])).toEqual([['question', false], ['decision', false]])
    expect(entriesOf(one([q])).entries.map(e => e.open)).toEqual([true])
  })
  test('an entry that names its own url stays open; an earlier entry never answers a later one', async () => {
    const { entriesOf } = await lib()
    const self = c(1, `Question · q\nAnswers: ${URL(1)}`, '2026-12-01')
    expect(entriesOf(one([self])).entries[0].open).toBe(true)
    const early = c(2, `Decision · d\nAnswers: ${URL(3)}`, '2026-12-01')
    const late = c(3, 'Scope change · s', '2026-12-02')
    expect(entriesOf(one([early, late])).entries.map(e => e.open)).toEqual([false, true])
  })
  test('Blocks: yes is read on a question and ignored on a decision', async () => {
    const { entriesOf } = await lib()
    const r = entriesOf(one([c(1, 'Question · q\nBlocks: yes', 'a'), c(2, 'Decision · d\nBlocks: yes', 'b'), c(3, 'Question · q2\nBlocks: yes please', 'c')]))
    expect(r.entries.map(e => e.blocks)).toEqual([true, false, false])
  })
  test('the last update and the decisions after it', async () => {
    const { entriesOf } = await lib()
    const r = entriesOf(one([c(1, 'Decision · d1', '1'), c(2, 'Update · u1', '2'), c(3, 'Decision · d2', '3'), c(4, 'Update · u2', '4'), c(5, 'Decision · d3', '5'), c(6, 'Decision · d4', '6', { authorAssociation: 'NONE' })]))
    expect(r.lastUpdate.id).toBe('4')
    expect(r.decisionsSinceUpdate.map(e => e.id)).toEqual(['5'])
    const none = entriesOf(one([c(1, 'Decision · d1', '1'), c(2, 'Decision · d2', '2')]))
    expect(none.lastUpdate).toBeUndefined()
    expect(none.decisionsSinceUpdate.map(e => e.id)).toEqual(['1', '2'])
  })
  test('answers: the Answers line text', async () => {
    const { entriesOf } = await lib()
    const r = entriesOf(one([c(1, 'Decision · d\r\nAnswers: abc  \nAnswers: def', 'a')]))
    expect(r.entries[0].answers).toBe('abc')
    expect(entriesOf(one([c(1, 'Decision · d\nAnswers: a b', 'a')])).entries[0].answers).toBeUndefined()
  })
  test('order is by createdAt, ties keep gh order', async () => {
    const { entriesOf } = await lib()
    const r = entriesOf(one([c(1, 'Decision · b', '2'), c(2, 'Decision · a1', '1'), c(3, 'Decision · a2', '1')]))
    expect(r.entries.map(e => e.id)).toEqual(['2', '3', '1'])
  })
  test('a missing url id is not counted with the reason no id; a non-string association is unknown', async () => {
    const { entriesOf } = await lib()
    const r = entriesOf(one([c(1, 'Decision · x', 'a', { url: 'https://x/y' }), c(2, 'Decision · y', 'b', { authorAssociation: 7 })]))
    expect(r.notCounted.map(n => [n.id, n.reason])).toEqual([['', 'no id'], ['2', 'unknown']])
  })
  test('no comments gives no entries; a bad answer gives undefined', async () => {
    const { entriesOf } = await lib()
    expect(entriesOf({ number: 5, state: 'OPEN', comments: [] }).entries).toEqual([])
    expect(entriesOf(null)).toBeUndefined()
    expect(entriesOf('x')).toBeUndefined()
    expect(entriesOf({ number: 5 })).toBeUndefined()
    expect(entriesOf({ comments: {} })).toBeUndefined()
    expect(entriesOf(one([null, 'x', c(1, 'Decision · x', 'a')])).entries).toHaveLength(1)
  })
})

describe('MOD-617: entriesText', () => {
  test('the printed text for a fixed answer, line by line', async () => {
    const { entriesOf, entriesText } = await lib()
    const r = entriesOf(one([
      c(11, 'Question · which way?\nBlocks: yes', '2026-12-01T10:00:00Z'),
      c(12, `Decision · this way\nAnswers: ${URL(11)}`, '2026-12-02T10:00:00Z'),
      c(13, 'Scope change · more', '2026-12-03T10:00:00Z'),
      c(14, 'Link · elsewhere', '2026-12-04T10:00:00Z', { authorAssociation: 'NONE' }),
      c(15, 'Update · hidden', '2026-12-05T10:00:00Z', { isMinimized: true }),
      c(16, 'Update · t\u0007x', '2026-12-06T10:00:00Z', { url: 'u' }),
    ]))
    expect(entriesText(r).split('\n')).toEqual([
      '11 2026-12-01 Question · which way?',
      '12 2026-12-02 Decision · this way',
      '13 2026-12-03 Scope change · more (open)',
      'entries: 3, open: 1, not counted: 3',
      'not counted: 14 2026-12-04 Link · elsewhere (NONE)',
      'not counted: 15 2026-12-05 Update · hidden (hidden)',
      'not counted: - 2026-12-06 Update · t x (no id)',
    ])
  })
  test('no comments is one line; long titles are cut in print only', async () => {
    const { entriesOf, entriesText } = await lib()
    expect(entriesText(entriesOf(one([])))).toBe('entries: 0, open: 0, not counted: 0')
    const r = entriesOf(one([c(1, 'Decision · ' + 'x'.repeat(300), '2026-12-01')]))
    expect(r.entries[0].title).toHaveLength(300)
    expect(entriesText(r).split('\n')[0]).toBe('1 2026-12-01 Decision · ' + 'x'.repeat(200))
  })
})

describe('MOD-617: ENTRY_TOOL', () => {
  test('its name and schema', async () => {
    const { ENTRY_TOOL } = await lib()
    expect(ENTRY_TOOL.name).toBe('entry')
    expect(ENTRY_TOOL.inputSchema.required).toEqual(['issue'])
    expect(ENTRY_TOOL.inputSchema.additionalProperties).toBe(false)
  })
})

describe('MOD-639: entry writing', () => {
  const KINDS7 = [['decision', 'Decision'], ['discovery', 'Discovery'], ['design', 'Design'], ['question', 'Question'], ['scope-change', 'Scope change'], ['update', 'Update'], ['link', 'Link']]
  test('each kind gives its first line', async () => {
    const { entryText } = await lib()
    for (const [kind, label] of KINDS7) expect(entryText({ kind, title: 't' }).split('\n')[0]).toBe(`${label} · t`)
    expect(entryText({ kind: 'decision', title: 't' })).toBe('Decision · t')
  })
  test('every part comes in order and entriesOf reads it back', async () => {
    const { entryText, entriesOf } = await lib()
    const ans = URL(7)
    const text = entryText({ kind: 'question', title: 'which?', answersUrl: ans, blocks: true, body: 'the body  \n\n', url: undefined })
    expect(text).toBe(`Question · which?\n\nAnswers: ${ans}\nBlocks: yes\n\nthe body`)
    const r = entriesOf(one([c(9, text, '2026-12-01T00:00:00Z')]))
    expect(r.entries[0]).toMatchObject({ kind: 'question', title: 'which?', answers: ans, blocks: true })
    const link = entryText({ kind: 'link', title: 'l', url: 'https://x.org/a', body: 'b' })
    expect(link).toBe('Link · l\n\nhttps://x.org/a\n\nb')
    const upd = entryText({ kind: 'update', title: 'u', body: 'b', decisions: [{ title: 'd1', url: 'u1' }, { title: 'd2', url: 'u2' }] })
    expect(upd).toBe('Update · u\n\nb\n\nDecisions since the last update\n- d1 u1\n- d2 u2')
    expect(entriesOf(one([c(9, upd, 'a')])).entries[0]).toMatchObject({ kind: 'update', title: 'u' })
  })
  test('an update with no decisions has no decisions line', async () => {
    const { entryText } = await lib()
    expect(entryText({ kind: 'update', title: 'u', body: 'b', decisions: [] })).not.toContain('Decisions since the last update')
  })
  test('keptText without answers has two non-empty lines', async () => {
    const { keptText, KEPT_KINDS } = await lib()
    const t = keptText({ kind: 'design', title: 'd', file: '.delegation/entries/5/x.md' })
    expect(t.split('\n').filter(l => l !== '')).toEqual(['Design · d', 'Kept in a local file: .delegation/entries/5/x.md'])
    expect(keptText({ kind: 'design', title: 'd', answersUrl: 'A', file: 'f' }).split('\n')).toEqual(['Design · d', '', 'Answers: A', 'Kept in a local file: f'])
    expect(KEPT_KINDS).toEqual(['design', 'discovery'])
  })
  test('each refusal of entryWriteOf', async () => {
    const { entryWriteOf } = await lib()
    const ok = { issue: 5, kind: 'decision', title: 't' }
    const err = (o) => entryWriteOf({ ...ok, ...o }).error
    expect(entryWriteOf(ok)).toEqual({ issue: 5, kind: 'decision', title: 't', dryRun: false })
    expect(err({ kind: 'x' })).toBe('entry: kind must be one of decision, discovery, design, question, scope-change, update, link')
    expect(err({ issue: 0 })).toBe('entry: the issue must be a whole number, 1 or more')
    for (const title of [undefined, 3, '  ', 'a'.repeat(121), 'a\nb', 'a\u007fb']) expect(err({ title })).toBe('entry: the title must be one line of 1 to 120 characters')
    expect(entryWriteOf({ ...ok, title: '  pad  ' }).title).toBe('pad')
    for (const body of [3, 'a'.repeat(60001)]) expect(err({ body })).toBe('entry: the body must be text of at most 60,000 characters')
    expect(err({ blocks: 'yes' })).toBe('entry: blocks must be true or false')
    expect(err({ blocks: true })).toBe('entry: blocks is for a question only')
    expect(entryWriteOf({ ...ok, kind: 'question', blocks: true }).blocks).toBe(true)
    expect(err({ kind: 'link' })).toBe('entry: a link needs a url that starts with http:// or https://')
    expect(err({ kind: 'link', url: 'ftp://x' })).toBe('entry: a link needs a url that starts with http:// or https://')
    expect(err({ url: 'https://x' })).toBe('entry: url is for a link only')
    for (const answers of [5, '', 'ab', '1'.repeat(21)]) expect(err({ answers })).toBe('entry: answers must be a comment id from entry list')
    expect(err({ dryRun: 'no' })).toBe('entry: dryRun must be true or false')
  })
  test('the two reserved decision titles', async () => {
    const { entryWriteOf } = await lib()
    const reserved = 'entry: that first line is written only when the owner approves a plan: /delegation plan approve'
    expect(entryWriteOf({ issue: 5, kind: 'decision', title: 'Approved by the owner on 2026-12-10' }).error).toBe(reserved)
    expect(entryWriteOf({ issue: 5, kind: 'decision', title: 'scope change approved by the owner' }).error).toBe(reserved)
    expect(entryWriteOf({ issue: 5, kind: 'decision', title: 'approved by the team' }).error).toBeUndefined()
    expect(entryWriteOf({ issue: 5, kind: 'question', title: 'approved by the owner' }).error).toBeUndefined()
  })
  test('the tool kind enum is the seven', async () => {
    const { ENTRY_TOOL } = await lib()
    expect(ENTRY_TOOL.inputSchema.properties.kind.enum).toEqual(['decision', 'discovery', 'design', 'question', 'scope-change', 'update', 'link'])
    expect(Object.keys(ENTRY_TOOL.inputSchema.properties)).toEqual(['issue', 'list', 'draft', 'kind', 'title', 'body', 'answers', 'blocks', 'url', 'dryRun'])
  })
})

describe('MOD-640: approval', () => {
  test('entriesOf reads the Approval line of the body and leaves it out with none', async () => {
    const { entriesOf } = await lib()
    const r = entriesOf(one([c(1, 'Decision · approved by the owner on 2026-12-10\n\nApproval: abcdef012345\nOutcome: x', 'a'), c(2, 'Decision · d\n\nApproval: ABCDEF012345', 'b'), c(3, 'Decision · e\n\nApproval: abcdef012345 more', 'c'), c(4, 'Decision · f', 'd')]))
    expect(r.entries.map(e => e.approval)).toEqual(['abcdef012345', undefined, undefined, undefined])
    expect('approval' in r.entries[1]).toBe(false)
  })
  test('an Approval line on the first line is not read', async () => {
    const { entriesOf } = await lib()
    const r = entriesOf(one([c(1, 'Decision · Approval: abcdef012345', 'a')]))
    expect(r.entries[0].approval).toBeUndefined()
  })
})
