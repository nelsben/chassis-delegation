// MOD-454: a plugin reload's snapshot of the mod's held state (hooks/lib/reloadstate.ts): written, read back, capped, validated.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/reloadstate.ts')

describe('MOD-454: a reload keeps the held state', () => {
  test('restoreReload(snapshotReload(vars)) gives back the held wakes (with seq and spawn key), rateHeld, the commented keys, announced and the wait states', async () => {
    const { snapshotReload, restoreReload } = await lib()
    const vars = {
      loads: 1,
      heldWakes: [
        { text: 'verdict one', ready: '', seq: 3, spawn: { key: 'MOD-1-spawn' } },
        { text: '', ready: 'ready: MOD-2', seq: 4, read: true },
      ],
      wakeSeq: 4,
      messaged: new Map([['agent-a', { seq: 2, at: 100 }]]),
      rateHeld: { at: 500, resetsAt: '5pm' },
      commentedVerdicts: new Set(['MOD-1//1']),
      announced: new Set(['MOD-2']),
      waitStates: new Map([['agent-a', { since: 90 }]]),
    }
    const back = restoreReload(snapshotReload(vars))
    expect(back).toBeTruthy()
    expect(back.loads).toBe(1)
    expect(back.wakes).toEqual([
      { text: 'verdict one', ready: '', seq: 3, spawnKey: 'MOD-1-spawn' },
      { text: '', ready: 'ready: MOD-2', seq: 4, read: true },
    ])
    expect(back.wakeSeq).toBe(4)
    expect(back.messaged).toEqual([['agent-a', { seq: 2, at: 100 }]])
    expect(back.rateHeld).toEqual({ at: 500, resetsAt: '5pm' })
    expect(back.commented).toEqual(['MOD-1//1'])
    expect(back.announced).toEqual(['MOD-2'])
    expect(back.waits).toEqual([['agent-a', { since: 90 }]])
  })
})

describe('MOD-454: the caps keep the newest entries', () => {
  test('wakes 50, messaged 100, commented 200, announced 200, waits 50', async () => {
    const { snapshotReload, restoreReload } = await lib()
    const many = n => Array.from({ length: n }, (_, i) => i)
    const back = restoreReload(snapshotReload({
      loads: 2,
      heldWakes: many(60).map(i => ({ text: `w${i}`, ready: '', seq: i + 1 })),
      wakeSeq: 60,
      messaged: new Map(many(120).map(i => [`a${i}`, { seq: i + 1, at: i }])),
      commentedVerdicts: new Set(many(250).map(i => `c${i}`)),
      announced: new Set(many(250).map(i => `r${i}`)),
      waitStates: new Map(many(60).map(i => [`g${i}`, { since: i }])),
    }))
    expect(back.wakes).toHaveLength(50)
    expect(back.wakes[0].seq).toBe(11)
    expect(back.wakes[49].seq).toBe(60)
    expect(back.messaged).toHaveLength(100)
    expect(back.messaged[0]).toEqual(['a20', { seq: 21, at: 20 }])
    expect(back.commented).toHaveLength(200)
    expect(back.commented[0]).toBe('c50')
    expect(back.announced).toHaveLength(200)
    expect(back.announced[0]).toBe('r50')
    expect(back.waits).toHaveLength(50)
    expect(back.waits[0][0]).toBe('g10')
  })
})

describe('MOD-563: a value stored before the nudge was removed', () => {
  test('one that still carries nudgedUp and nudgeOpen restores to what the same value without them restores to, and has neither key', async () => {
    const { restoreReload } = await lib()
    const stored = {
      loads: 3,
      wakes: [{ text: 'verdict one', ready: '', seq: 3, spawnKey: 'MOD-1-spawn' }],
      wakeSeq: 3,
      messaged: [['agent-a', { seq: 2, at: 100 }]],
      rateHeld: { at: 500, resetsAt: '5pm' },
      commented: ['MOD-1//1'],
      announced: ['MOD-2'],
      waits: [['agent-a', { since: 90 }]],
    }
    const without = restoreReload(stored)
    const withOld = restoreReload({ ...stored, nudgedUp: ['a/-/1'], nudgeOpen: true })
    expect(without).toBeTruthy()
    expect(withOld).toEqual(without)
    expect('nudgedUp' in withOld).toBe(false)
    expect('nudgeOpen' in withOld).toBe(false)
  })
})

describe('MOD-454: restore validates what it reads', () => {
  test('a malformed wake is dropped and the rest are kept', async () => {
    const { restoreReload } = await lib()
    const back = restoreReload({
      loads: 1,
      wakes: [
        { text: 'good', ready: '', seq: 1 },
        { text: 5, ready: '', seq: 2 },
        null,
        { text: 'also good', ready: 'ready: X', seq: 3, spawnKey: 'k' },
        { text: 'bad seq', ready: '', seq: '9' },
      ],
      wakeSeq: 3,
      messaged: [],
      commented: [],
      announced: [],
      waits: [],
    })
    expect(back.wakes).toEqual([
      { text: 'good', ready: '', seq: 1 },
      { text: 'also good', ready: 'ready: X', seq: 3, spawnKey: 'k' },
    ])
  })
  test('a non-object, null and a missing loads each restore to undefined', async () => {
    const { restoreReload } = await lib()
    expect(restoreReload(null)).toBeUndefined()
    expect(restoreReload(undefined)).toBeUndefined()
    expect(restoreReload('reload')).toBeUndefined()
    expect(restoreReload(42)).toBeUndefined()
    expect(restoreReload({ wakes: [], nudgedUp: [] })).toBeUndefined()
    expect(restoreReload({ loads: 'two' })).toBeUndefined()
  })
})

describe('MOD-569: the said set rides in the snapshot', () => {
  const base = { loads: 1, heldWakes: [], wakeSeq: 0, messaged: new Map(), commentedVerdicts: new Set(), announced: new Set(), waitStates: new Map() }
  const stored = { loads: 1, wakes: [], wakeSeq: 0, messaged: [], commented: [], announced: [], waits: [] }
  test('a set of one id snapshots and restores to a list of it', async () => {
    const { snapshotReload, restoreReload } = await lib()
    const snap = snapshotReload({ ...base, waitSaid: new Set(['agent-b']) })
    expect(snap.waitSaid).toEqual(['agent-b'])
    expect(restoreReload(snap).waitSaid).toEqual(['agent-b'])
  })
  test('an empty set and no set give a snapshot with no waitSaid key', async () => {
    const { snapshotReload } = await lib()
    expect('waitSaid' in snapshotReload({ ...base, waitSaid: new Set() })).toBe(false)
    expect('waitSaid' in snapshotReload(base)).toBe(false)
  })
  test('a stored list drops what is not a string; an empty or missing list restores with no key', async () => {
    const { restoreReload } = await lib()
    expect(restoreReload({ ...stored, waitSaid: [3, 'agent-c'] }).waitSaid).toEqual(['agent-c'])
    expect('waitSaid' in restoreReload({ ...stored, waitSaid: [] })).toBe(false)
    expect('waitSaid' in restoreReload(stored)).toBe(false)
  })
  test('a set of 51 ids keeps the newest 50', async () => {
    const { snapshotReload, restoreReload } = await lib()
    const ids = Array.from({ length: 51 }, (_, i) => `a${i}`)
    const back = restoreReload(snapshotReload({ ...base, waitSaid: new Set(ids) }))
    expect(back.waitSaid).toHaveLength(50)
    expect(back.waitSaid[0]).toBe('a1')
    expect(back.waitSaid[49]).toBe('a50')
  })
})
