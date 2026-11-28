// MOD-429 (#612): a store write refused because another session holds the store's lock is tried again (200, 600 and
// 1,800 ms), a retry is abandoned when a newer write of the same key has started, and a row for a write lost to a
// held lock names the lock. Pure: hooks/lib/storewrite.ts and hooks/lib/retention.ts import nothing from the engine.
import { test, expect, describe } from './kit.mjs'

const W = () => import('../../hooks/lib/storewrite.ts')
const R = () => import('../../hooks/lib/retention.ts')

const LOCK = 'Lock file is already being held'

/** A write that throws the given errors in order, then resolves; `calls` counts the calls. */
const script = errs => {
  const s = { calls: 0 }
  s.write = async () => {
    const e = errs[s.calls]
    s.calls += 1
    if (e !== undefined) throw e
  }
  return s
}

/** A `wait` that records the milliseconds it was asked for and resolves at once. */
const recorder = () => {
  const waits = []
  const wait = async ms => {
    waits.push(ms)
  }
  return { waits, wait }
}

describe('MOD-429: lockHeld names a refusal that says another session holds the store lock', () => {
  test('true for the host refusal text, in any letter case', async () => {
    const { lockHeld } = await W()
    expect(lockHeld(`$.store.set failed: ${LOCK}`)).toBe(true)
    expect(lockHeld(LOCK)).toBe(true)
    expect(lockHeld('lock file is already being HELD')).toBe(true)
  })

  test('false for the 4 MiB cap and for the empty string', async () => {
    const { lockHeld } = await W()
    expect(lockHeld('store over 4 MiB')).toBe(false)
    expect(lockHeld('')).toBe(false)
  })
})

describe('MOD-429: LOCK_RETRY_MS holds the waits before the second, third and fourth try', () => {
  test('three numbers, each larger than the one before', async () => {
    const { LOCK_RETRY_MS } = await W()
    expect(LOCK_RETRY_MS).toEqual([200, 600, 1800])
    expect(LOCK_RETRY_MS).toHaveLength(3)
    expect(LOCK_RETRY_MS[1]).toBeGreaterThan(LOCK_RETRY_MS[0])
    expect(LOCK_RETRY_MS[2]).toBeGreaterThan(LOCK_RETRY_MS[1])
  })
})

describe('MOD-429: writeWithRetry', () => {
  test('a write that succeeds first time waits for nothing and answers ok', async () => {
    const { writeWithRetry } = await W()
    const s = script([])
    const r = recorder()
    const out = await writeWithRetry(s.write, r.wait, () => false)
    expect(out).toEqual({ ok: true })
    expect(s.calls).toBe(1)
    expect(r.waits).toEqual([])
  })

  test('a write refused on the lock once and then accepted waits 200 ms and answers ok', async () => {
    const { writeWithRetry } = await W()
    const s = script([new Error(LOCK)])
    const r = recorder()
    const out = await writeWithRetry(s.write, r.wait, () => false)
    expect(out).toEqual({ ok: true })
    expect(s.calls).toBe(2)
    expect(r.waits).toEqual([200])
  })

  test('a write refused on the lock every time is called 4 times, waits 200, 600 and 1800 ms, and answers the last error', async () => {
    const { writeWithRetry } = await W()
    const last = new Error(`$.store.set failed: ${LOCK}`)
    const s = script([new Error(LOCK), new Error(LOCK), new Error(LOCK), last])
    const r = recorder()
    const out = await writeWithRetry(s.write, r.wait, () => false)
    expect(s.calls).toBe(4)
    expect(r.waits).toEqual([200, 600, 1800])
    expect(out.ok).toBe(false)
    expect(out.err).toBe(last)
  })

  test('a write refused for another reason is called once, waits for nothing and answers the error', async () => {
    const { writeWithRetry } = await W()
    const other = new Error('store over 4 MiB')
    const s = script([other])
    const r = recorder()
    const out = await writeWithRetry(s.write, r.wait, () => false)
    expect(s.calls).toBe(1)
    expect(r.waits).toEqual([])
    expect(out.ok).toBe(false)
    expect(out.err).toBe(other)
  })

  test('a write refused on the lock whose stale check is true after the first wait is called once and answers stale', async () => {
    const { writeWithRetry } = await W()
    const s = script([new Error(LOCK), new Error(LOCK)])
    const r = recorder()
    let checks = 0
    const out = await writeWithRetry(s.write, r.wait, () => {
      checks += 1
      return true
    })
    expect(s.calls).toBe(1)
    expect(r.waits).toEqual([200])
    expect(checks).toBe(1)
    expect(out).toEqual({ ok: false, stale: true })
  })

  test('a lock refusal given as a bare string (not an Error) counts as the lock', async () => {
    const { writeWithRetry } = await W()
    const s = script([LOCK])
    const r = recorder()
    const out = await writeWithRetry(s.write, r.wait, () => false)
    expect(out).toEqual({ ok: true })
    expect(s.calls).toBe(2)
  })
})

describe('MOD-429: refusedRow says the cause when the lock was held', () => {
  test('a lock reason holds the key, the reason and "through 4 tries", and not "until the store is pruned"', async () => {
    const { refusedRow } = await R()
    const row = refusedRow('delegation.spawn.k1', LOCK)
    expect(row).toContain('delegation.spawn.k1')
    expect(row).toContain(LOCK)
    expect(row).toContain('through 4 tries')
    expect(row).not.toContain('until the store is pruned')
    expect(row).toBe(`store write failed: delegation.spawn.k1 (${LOCK}); another session held the store's lock through 4 tries, so this record was not saved`)
  })

  test('any other reason keeps today\'s row text exactly', async () => {
    const { refusedRow } = await R()
    expect(refusedRow('delegation.spawn.k1', 'store over 4 MiB')).toBe('store write failed: delegation.spawn.k1 (store over 4 MiB); new workers may have no verdict until the store is pruned')
  })
})
