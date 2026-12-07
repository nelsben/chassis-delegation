// MOD-560 (#827): `/delegation waiting --pass`: the words, the subject filter, the answer lines, the accept lines, the report. Pure.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/waitpass.ts')
const sha = c => c.repeat(40)

describe('MOD-560: the words after waiting', () => {
  test('--pass, --pass --confirm and --confirm --pass are read; --confirm alone, --nope and --pass extra are refused', async () => {
    const { passWords } = await lib()
    expect(passWords(' --pass')).toEqual({ confirm: false })
    expect(passWords(' --pass --confirm')).toEqual({ confirm: true })
    expect(passWords(' --confirm --pass')).toEqual({ confirm: true })
    expect(passWords(' --confirm')).toBeUndefined()
    expect(passWords(' --nope')).toBeUndefined()
    expect(passWords(' --pass extra')).toBeUndefined()
    expect(passWords(' --pass --pass')).toBeUndefined()
    expect(passWords('')).toBeUndefined()
  })
})

describe('MOD-560: the subject filter', () => {
  test('the subject filter keeps a subject that holds the id as a whole word and drops one where a letter or digit touches it', async () => {
    const { subjectHits } = await lib()
    const line = (c, s) => `${sha(c)}\t${s}`
    expect(subjectHits(line('a', 'T-2: the thing'), 'T-2')).toEqual([{ sha: sha('a'), subject: 'T-2: the thing' }])
    expect(subjectHits(line('a', 'fix (T-2)'), 'T-2')).toEqual([{ sha: sha('a'), subject: 'fix (T-2)' }])
    expect(subjectHits(line('a', 'T-25: other'), 'T-2')).toEqual([])
    expect(subjectHits(line('a', 'XT-2: other'), 'T-2')).toEqual([])
    expect(subjectHits(line('a', 'T-25 and then T-2 done'), 'T-2')).toHaveLength(1)
    expect(subjectHits(line('a', 'T-2b: other'), 'T-2')).toEqual([])
  })
  test('a line with no tab is dropped; with two kept lines the first is first', async () => {
    const { subjectHits } = await lib()
    expect(subjectHits(`${sha('a')} T-2: no tab`, 'T-2')).toEqual([])
    const out = `${sha('b')}\tT-2: newer\n${sha('c')}\tT-2: older\n`
    expect(subjectHits(out, 'T-2').map(h => h.sha)).toEqual([sha('b'), sha('c')])
  })
})

describe('MOD-560: the answer lines', () => {
  const counts = { found: [{ id: 'A-1', route: 'ancestor' }, { id: 'A-2', route: 'patch' }, { id: 'A-3', route: 'card' }, { id: 'A-4', route: 'ancestor' }], matched: [{ id: 'A-5', sha: sha('a'), subject: 's' }], nothing: [{ id: 'A-6' }, { id: 'A-7' }], gone: [{ id: 'A-8' }] }
  test('the dry form', async () => {
    const { passLines } = await lib()
    expect(passLines(counts, { confirm: false, n: 8, owed: 0 })).toBe([
      'waiting --pass: 8 passed with no closing record',
      'would record 4 (ancestor 2, patch 1, card 1) · subject match only 1 · nothing found 2 · repo not found 1',
      'nothing written; /delegation waiting --pass --confirm records them and writes the report',
    ].join('\n'))
  })
  test('the confirm form, and the owed ending', async () => {
    const { passLines } = await lib()
    expect(passLines(counts, { confirm: true, n: 8, owed: 0, file: '/r/.delegation/waiting-pass-x.md' })).toBe([
      'waiting --pass: 8 passed with no closing record',
      'recorded 4 (ancestor 2, patch 1, card 1) · subject match only 1 · nothing found 2 · repo not found 1',
      'report: /r/.delegation/waiting-pass-x.md',
    ].join('\n'))
    expect(passLines(counts, { confirm: true, n: 8, owed: 3, file: '/f' }).split('\n')[0]).toBe("waiting --pass: 8 passed with no closing record; 3 owed here left to this session's own check")
  })
  test('the none line, with and without the owed ending', async () => {
    const { passLines } = await lib()
    const none = { found: [], matched: [], nothing: [], gone: [] }
    expect(passLines(none, { confirm: false, n: 0, owed: 0 })).toBe('waiting --pass: none')
    expect(passLines(none, { confirm: true, n: 0, owed: 1 })).toBe("waiting --pass: none; 1 owed here left to this session's own check")
  })
})

describe('MOD-560: the accept lines', () => {
  test('45 ids give three lines of 20, 20 and 5 ids, each ending subject match', async () => {
    const { acceptLines } = await lib()
    const ids = Array.from({ length: 45 }, (_, i) => `T-${i + 1}`)
    const lines = acceptLines(ids)
    expect(lines).toHaveLength(3)
    expect(lines.map(l => l.split(' ').length - 4)).toEqual([20, 20, 5])
    expect(lines.every(l => l.startsWith('/delegation accept T-') && l.endsWith(' subject match'))).toBe(true)
    expect(lines[2]).toBe('/delegation accept T-41 T-42 T-43 T-44 T-45 subject match')
  })
})

describe('MOD-560: the file name', () => {
  test('the file name from a time in milliseconds, in UTC', async () => {
    const { reportName } = await lib()
    expect(reportName(Date.UTC(2026, 11, 7, 9, 5, 3))).toBe('waiting-pass-2026-12-07-090503.md')
    expect(reportName(Date.UTC(2026, 0, 31, 23, 59, 59, 999))).toBe('waiting-pass-2026-01-31-235959.md')
  })
})

describe('MOD-560: the report text', () => {
  const NOW = Date.UTC(2026, 11, 7, 9, 5, 3)
  const HERE = '/repo/acme'
  const full = {
    found: [{ id: 'A-1', route: 'ancestor', sha: sha('1') }],
    matched: [{ id: 'A-2', sha: sha('2'), subject: 'A-2: the thing', root: HERE }],
    nothing: [{ id: 'A-3', at: NOW - 3 * 3_600_000, root: HERE }],
    gone: [{ id: 'A-4', root: '/repo/gone/' }],
  }
  test('one full text with one entry in every part, compared whole', async () => {
    const { passReport } = await lib()
    expect(passReport(full, { now: NOW, here: HERE, n: 4 })).toBe(`# Waiting pass 2026-12-07 09:05:03 UTC

4 passed cards with no closing record in /repo/acme.

## Recorded as landed: 1

ancestor 1 · patch 0 · card 0

- A-1 · ancestor · 1111111

## Matched by a commit subject only: 1

Not recorded. Look at each commit; where it is the card's work, run the line below.

- A-2 · 2222222 · A-2: the thing

/delegation accept A-2 subject match

## Nothing found: 1

- A-3 · 3 h · here

## Repo not found: 1

- A-4 · /repo/gone
`)
  })
  test('an entry with on, a row with no sha, an entry with check failed and a row with no time', async () => {
    const { passReport } = await lib()
    const r = { found: [{ id: 'A-1', route: 'patch', on: 'feature' }], matched: [], nothing: [{ id: 'A-3', root: '/elsewhere', failed: true }], gone: [] }
    const text = passReport(r, { now: NOW, here: HERE, n: 2 })
    expect(text).toContain('- A-1 · patch · - · on feature\n')
    expect(text).toContain('- A-3 · ? · /elsewhere · check failed\n')
  })
  test('a part with count 0 keeps its heading and has no list', async () => {
    const { passReport } = await lib()
    const text = passReport({ found: [{ id: 'A-1', route: 'card', sha: sha('f') }], matched: [], nothing: [], gone: [] }, { now: NOW, here: HERE, n: 1 })
    expect(text).toContain('## Matched by a commit subject only: 0\n')
    expect(text).toContain('## Nothing found: 0\n')
    expect(text).toContain('## Repo not found: 0\n')
    expect(text).not.toContain('/delegation accept')
    expect(text.split('\n').filter(l => l.startsWith('- '))).toEqual(['- A-1 · card · fffffff'])
  })
})
