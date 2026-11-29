// MOD-454: a plugin reload's snapshot of the mod's held state (hooks/lib/reloadstate.ts): written, read back, capped, validated.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/reloadstate.ts')

describe('MOD-454: a reload keeps the held state', () => {
  test('restoreReload(snapshotReload(vars)) gives back the held wakes (with seq and spawn key), rateHeld, nudgedUp, nudgeOpen, the commented keys, announced and the wait states', async () => {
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
      nudgedUp: new Set(['MOD-1/-/1']),
      nudgeOpen: true,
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
    expect(back.nudgedUp).toEqual(['MOD-1/-/1'])
    expect(back.nudgeOpen).toBe(true)
    expect(back.commented).toEqual(['MOD-1//1'])
    expect(back.announced).toEqual(['MOD-2'])
    expect(back.waits).toEqual([['agent-a', { since: 90 }]])
  })
})

describe('MOD-454: the caps keep the newest entries', () => {
  test('wakes 50, messaged 100, nudgedUp 100, commented 200, announced 200, waits 50', async () => {
    const { snapshotReload, restoreReload } = await lib()
    const many = n => Array.from({ length: n }, (_, i) => i)
    const back = restoreReload(snapshotReload({
      loads: 2,
      heldWakes: many(60).map(i => ({ text: `w${i}`, ready: '', seq: i + 1 })),
      wakeSeq: 60,
      messaged: new Map(many(120).map(i => [`a${i}`, { seq: i + 1, at: i }])),
      nudgedUp: new Set(many(120).map(i => `n${i}`)),
      nudgeOpen: false,
      commentedVerdicts: new Set(many(250).map(i => `c${i}`)),
      announced: new Set(many(250).map(i => `r${i}`)),
      waitStates: new Map(many(60).map(i => [`g${i}`, { since: i }])),
    }))
    expect(back.wakes).toHaveLength(50)
    expect(back.wakes[0].seq).toBe(11)
    expect(back.wakes[49].seq).toBe(60)
    expect(back.messaged).toHaveLength(100)
    expect(back.messaged[0]).toEqual(['a20', { seq: 21, at: 20 }])
    expect(back.nudgedUp).toHaveLength(100)
    expect(back.nudgedUp[0]).toBe('n20')
    expect(back.commented).toHaveLength(200)
    expect(back.commented[0]).toBe('c50')
    expect(back.announced).toHaveLength(200)
    expect(back.announced[0]).toBe('r50')
    expect(back.waits).toHaveLength(50)
    expect(back.waits[0][0]).toBe('g10')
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
      nudgedUp: [],
      nudgeOpen: false,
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
