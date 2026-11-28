// MOD-429 (#612): a store write the host refuses because another session holds the store's lock is tried again, so a
// lock that is free a moment later saves the record. Pure: imports nothing from the engine or hooks/register.ts.

/** The waits before the second, third and fourth try of a write the lock refused. */
export const LOCK_RETRY_MS: readonly number[] = [200, 600, 1800]

/** True when a refusal's text says another writer holds the store's lock. */
export const lockHeld = (reason: string): boolean => /lock file is already being held/i.test(reason)

export type WriteOutcome = { ok: true } | { ok: false; stale: true } | { ok: false; err: unknown }

/** Whether a thrown value is a lock refusal: its text, or an Error's message, says the lock is held. */
const onLock = (err: unknown): boolean => lockHeld(String(err)) || (err instanceof Error && lockHeld(err.message))

/**
 * Writes, and on a held-lock refusal waits and writes again (at most `waits.length + 1` calls). `stale` is asked after
 * each wait: when it answers true a later write of the same key has started, so this one is dropped and not written.
 * Any other refusal is answered at once.
 */
export async function writeWithRetry(
  write: () => Promise<void>,
  wait: (ms: number) => Promise<void>,
  stale: () => boolean,
  waits: readonly number[] = LOCK_RETRY_MS,
): Promise<WriteOutcome> {
  for (let i = 0; ; i++) {
    try {
      await write()
      return { ok: true }
    } catch (err) {
      if (!onLock(err)) return { ok: false, err }
      if (i >= waits.length) return { ok: false, err }
      await wait(waits[i] as number)
      if (stale()) return { ok: false, stale: true }
    }
  }
}
