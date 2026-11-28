// MOD-426: the verdict text diet. Pure.
import { test, expect, describe } from './kit.mjs'
import { SPAWN_SLOT, SPAWN_GONE, packSpawn, unpackSpawn, packVerdict, listed, capLine } from '../../hooks/lib/verdicttext.ts'
import { slimSpawns } from '../../hooks/lib/retention.ts'

const BLOCK = '[[review-of task=T-1]]\nthe worker said $& and $1 and $$'
const FULL = `row one\n${BLOCK}\ntail`

describe('MOD-426: the spawn block is kept once', () => {
  test('pack then unpack gives the text back, even with $& and $1 in the block', () => {
    const packed = packSpawn(FULL, BLOCK)
    expect(packed).toBe(`row one\n${SPAWN_SLOT}\ntail`)
    expect(unpackSpawn(packed, BLOCK)).toBe(FULL)
  })
  test('no spawn text leaves the text unchanged', () => {
    expect(packSpawn(FULL, undefined)).toBe(FULL)
    expect(packSpawn(FULL, '')).toBe(FULL)
    expect(packSpawn('plain', BLOCK)).toBe('plain')
  })
  test('held undefined leaves the slot; held empty gives SPAWN_GONE', () => {
    const packed = packSpawn(FULL, BLOCK)
    expect(unpackSpawn(packed, undefined)).toBe(packed)
    expect(unpackSpawn(packed, '')).toBe(`row one\n${SPAWN_GONE}\ntail`)
  })
  test('a text that already holds the slot is not packed; packVerdict gives no verdictSpawn', () => {
    const slotted = `a ${SPAWN_SLOT} b`
    expect(packSpawn(slotted, BLOCK)).toBe(slotted)
    const r = packVerdict(slotted, FULL, BLOCK)
    expect(r.verdictBlock).toBe(slotted)
    expect(r.verdictLine).toBe(FULL)
    expect('verdictSpawn' in r).toBe(false)
  })
  test('packVerdict shortens both texts by the spawn text minus the slot', () => {
    const line = `quiet\n${BLOCK}`
    const r = packVerdict(FULL, line, BLOCK)
    expect(r.verdictSpawn).toBe(BLOCK)
    expect(r.verdictBlock.length).toBe(FULL.length - (BLOCK.length - SPAWN_SLOT.length))
    expect(r.verdictLine.length).toBe(line.length - (BLOCK.length - SPAWN_SLOT.length))
  })
  test('packVerdict with nothing to pack has no verdictSpawn', () => {
    expect('verdictSpawn' in packVerdict('a', 'b', BLOCK)).toBe(false)
    expect('verdictSpawn' in packVerdict(FULL, FULL, undefined)).toBe(false)
  })
  test('slimSpawns drops verdictSpawn', () => {
    const NOW = 1_800_000_000_000
    const DAY = 24 * 3600 * 1000
    const entries = [['delegation.spawn.k1', { key: 'k1', at: NOW - 3 * DAY, verdictBlock: `first\n${SPAWN_SLOT}`, verdictLine: 'l', verdictSpawn: BLOCK }], ['delegation.posted.A', true]]
    const out = slimSpawns(entries, NOW, () => 'A')
    expect(out.rewrite.length).toBe(1)
    expect('verdictSpawn' in out.rewrite[0].value).toBe(false)
    expect(out.rewrite[0].value.verdictSummary).toBe('first')
  })
})

describe('MOD-426: long lines', () => {
  const items = n => Array.from({ length: n }, (_, i) => `p/${i}.ts`)
  test('listed: 20 equals join; 21 and 5000 count the rest', () => {
    expect(listed(items(20))).toBe(items(20).join(', '))
    expect(listed(items(21)).endsWith(' (+1 more)')).toBe(true)
    expect(listed(items(5000)).endsWith(' (+4980 more)')).toBe(true)
  })
  test('capLine leaves 2000 characters alone', () => {
    const s = 'x'.repeat(2000)
    expect(capLine(s)).toBe(s)
  })
  test('capLine cuts a long path list at a boundary and counts what it removed', () => {
    const s = `changed: ${items(600).join(', ')}`
    const out = capLine(s)
    const m = /^(.*) … \(\+(\d+) characters cut\)$/.exec(out)
    expect(m !== null).toBe(true)
    expect(m[1].endsWith('.ts')).toBe(true)
    expect(m[1].length <= 2000).toBe(true)
    expect(m[1].length + Number(m[2])).toBe(s.length)
  })
  test('capLine caps each line of a two-line string on its own', () => {
    const a = 'a'.repeat(3000)
    const out = capLine(`short\n${a}`).split('\n')
    expect(out[0]).toBe('short')
    expect(out[1].endsWith('(+1000 characters cut)')).toBe(true)
    const two = capLine(`${a}\n${a}`).split('\n')
    expect(two[0]).toBe(two[1])
  })
})
