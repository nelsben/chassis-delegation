// MOD-427 (#610): the store is measured as the host writes it (two-space indented JSON), re-checked while large,
// and under pressure posted verdict text an hour old is cut to its summary line. Pure.
import { test, expect, describe } from './kit.mjs'
import {
  storeBytes, entryBytes, utf8Bytes, retentionPlan, SizeEstimate, scanDue, slimSpawns,
  WATCH_BYTES, WATCH_SCAN_MS, PRESSURE_TEXT_MS, PRESSURE_BYTES, MIB, VERDICT_TEXT_MS,
} from '../../hooks/lib/retention.ts'

const hostText = o => utf8Bytes(JSON.stringify(o, null, 2))
const MIN = 60 * 1000
const NOW = 100 * 24 * 60 * 60 * 1000

describe('MOD-427: storeBytes is the length of the indented text', () => {
  const fixtures = {
    'non-ASCII string': { 'delegation.note': 'héllo € 😀' },
    'nested object': { a: { b: { c: [1, 2, { d: 'x' }] }, e: 'y' } },
    'array of strings': { list: ['one', 'two', 'three'] },
    'empty array': { list: [] },
    'empty object': { o: {} },
    'number': { n: 42 },
    'null': { z: null },
    'a non-ASCII key': { 'k€y': 1 },
    'many kinds': { s: 'é', o: { a: [1, 'b', null] }, l: [], e: {}, n: 3.5, z: null, t: true },
    'multi-line string value': { text: 'a\nb\nc' },
  }
  for (const [name, o] of Object.entries(fixtures)) {
    test(`${name}: storeBytes equals the UTF-8 length of JSON.stringify(o, null, 2)`, () => {
      expect(storeBytes(Object.entries(o))).toBe(hostText(o))
    })
  }
  test('an empty store is 2 bytes', () => {
    expect(storeBytes([])).toBe(2)
    expect(hostText({})).toBe(2)
  })
  test('entryBytes sums to the same', () => {
    const o = fixtures['many kinds']
    const entries = Object.entries(o)
    expect(4 + entries.reduce((n, [k, v]) => n + entryBytes(k, v), 0) + 2 * (entries.length - 1)).toBe(hostText(o))
  })
  test('a value JSON.stringify drops counts as null', () => {
    expect(entryBytes('u', undefined)).toBe(utf8Bytes('  "u": null'))
  })
})

describe('MOD-427: the plan and the estimate use the same measure', () => {
  const spawn = (key, task, at, extra = {}) => [`delegation.spawn.${key}`, { key, task, subtask: 'main', agentId: `ag-${key}`, at, ...extra }]
  test('after equals storeBytes of the entries the plan keeps', () => {
    const pad = 'x'.repeat(100 * 1024)
    const entries = []
    for (let i = 0; i < 40; i++) entries.push(spawn(`k${String(i).padStart(2, '0')}`, `T-${i}`, NOW - 24 * 60 * MIN + i * MIN, { pad, nested: { a: [1, 2], b: 'é' } }))
    entries.push(['delegation.spawn.old', { key: 'old', task: 'T-old', at: NOW - 30 * 24 * 60 * MIN }])
    const p = retentionPlan({ entries, open: [], now: NOW })
    expect(p.before).toBe(hostText(Object.fromEntries(entries)))
    expect(p.before).toBeGreaterThan(PRESSURE_BYTES)
    expect(p.delete.length).toBeGreaterThan(1)
    const kept = entries.filter(([k]) => !p.delete.includes(k))
    expect(p.after).toBe(storeBytes(kept))
    expect(p.after).toBe(hostText(Object.fromEntries(kept)))
  })
  test('SizeEstimate after a set of a new key and a delete of it is back at its base', () => {
    const e = new SizeEstimate()
    e.reset(1000)
    e.set('k', { a: [1, 2], b: 'é' })
    expect(e.bytes).toBe(1000 + entryBytes('k', { a: [1, 2], b: 'é' }) + 2)
    e.delete('k')
    expect(e.bytes).toBe(1000)
  })
  test('SizeEstimate: a rewrite of a known key adds the difference only', () => {
    const e = new SizeEstimate()
    e.reset(1000)
    e.set('k', 'aa')
    e.set('k', 'aaaa')
    expect(e.bytes).toBe(1000 + entryBytes('k', 'aaaa') + 2)
  })
})

describe('MOD-427: the scan is due every 10 minutes while the last scan found the store large', () => {
  const at = 1_000_000
  const base = { estimate: 1000, refused: false }
  test('constants', () => {
    expect(WATCH_BYTES).toBe(2.5 * MIB)
    expect(WATCH_SCAN_MS).toBe(10 * MIN)
    expect(PRESSURE_TEXT_MS).toBe(60 * MIN)
  })
  test('true at WATCH_SCAN_MS when last.bytes is over WATCH_BYTES, false one millisecond earlier', () => {
    const last = { at, bytes: WATCH_BYTES + 1 }
    expect(scanDue({ ...base, last, now: at + WATCH_SCAN_MS })).toBe(true)
    expect(scanDue({ ...base, last, now: at + WATCH_SCAN_MS - 1 })).toBe(false)
  })
  test('false at WATCH_SCAN_MS when last.bytes is under WATCH_BYTES (or at it)', () => {
    expect(scanDue({ ...base, last: { at, bytes: WATCH_BYTES - 1 }, now: at + WATCH_SCAN_MS })).toBe(false)
    expect(scanDue({ ...base, last: { at, bytes: WATCH_BYTES }, now: at + WATCH_SCAN_MS })).toBe(false)
  })
})

describe('MOD-427: slimSpawns under pressure', () => {
  const ak = s => `T-9:1:${s.attempt}`
  const rec = at => [
    ['delegation.spawn.k-9', { key: 'k-9', task: 'T-9', subtask: 'main', attempt: 1, agentId: 'ag-k-9', at, verdictBlock: 'first line\nsecond', verdictLine: 'first line' }],
    ['delegation.posted.T-9:1:1', true],
    ['delegation.postedRow.T-9:1:1', 'row'],
  ]
  test('PRESSURE_TEXT_MS slims a posted verdict 61 minutes old and leaves one 59 minutes old', () => {
    const old = slimSpawns(rec(NOW - 61 * MIN), NOW, ak, PRESSURE_TEXT_MS)
    expect(old.rewrite).toHaveLength(1)
    expect(old.rewrite[0].value.verdictSummary).toBe('first line')
    expect(old.drop).toEqual(['delegation.postedRow.T-9:1:1'])
    const young = slimSpawns(rec(NOW - 59 * MIN), NOW, ak, PRESSURE_TEXT_MS)
    expect(young.rewrite).toEqual([])
    expect(young.drop).toEqual([])
  })
  test('with no window both are left; the day window still slims a day-old one', () => {
    expect(slimSpawns(rec(NOW - 61 * MIN), NOW, ak).rewrite).toEqual([])
    expect(slimSpawns(rec(NOW - 59 * MIN), NOW, ak).rewrite).toEqual([])
    expect(slimSpawns(rec(NOW - VERDICT_TEXT_MS - MIN), NOW, ak).rewrite).toHaveLength(1)
  })
  test('an open task\'s posted verdict is still slimmed (the state of its task is not read)', () => {
    const entries = [...rec(NOW - 2 * 60 * MIN), ['delegation.tasks.T-9', [{ task: 'T-9', attempt: 1, verdict: 'pending', at: NOW - 2 * 60 * MIN, agentId: 'ag-k-9' }]]]
    expect(slimSpawns(entries, NOW, ak, PRESSURE_TEXT_MS).rewrite).toHaveLength(1)
  })
})
