---
id: MOD-429
title: "A store write refused because another session holds the store's lock is tried again three times before it is given up, a retry never overwrites a newer write of the same key, and the row for a write lost that way names the lock, not the store's size"
domain: mod
tier: standard
status: merged
issue: 612
scope: [hooks/lib/storewrite.ts, hooks/lib/retention.ts, hooks/register.ts, CHANGELOG.md, tests/node/*.mjs, tests/*.test.ts]
forbid: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, docs/upgrading.md, hooks/templates/**, hooks/lib/verdicttext.ts, hooks/lib/review.ts, bin/**, docs/cards/**]
red_test: "node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs tests/node/storewrite.node.mjs"
gate: validate, node, test
budget: 2-attempts
spend: 8
---
## Why

Issue #612. Every session on a machine shares one store file, and the host takes a lock on it for each write. When two sessions write at the same moment, one of them is refused with the reason `Lock file is already being held`. The mod treats that like a write over the 4 MiB cap: `storeSet` drops the record at once, asks for a full scan, and the row says `new workers may have no verdict until the store is pruned`. The cause is wrong and the record is lost, though the lock is free again a moment later. It was seen twice in two days, once on a dispatch record and once on a task record during a verdict.

## Before you start

- hooks/register.ts: `storeSet`, `storeSetOk` (the function that holds the write and its `try`; it answers whether the host took the write) and `storeRefused`, and how the file waits on the clock elsewhere (`$.clock.after(ms, callback)`).
- hooks/lib/retention.ts: `refusedRow`.
- tests/hooks4.test.ts: the test named `a refused $.store.set: the first makes a toast and one row, later ones count`. It shows how a test makes the host refuse a write (`world(on, { skip: ['store.set'] })` and its own `store.set` hook). The test clock is mocked: a `$.clock.after` timer fires only when the test calls `w.clock.advance(ms)` (tests/adoptwait.test.ts shows a call left running while the clock is advanced).

## Design

### 1. A pure helper: hooks/lib/storewrite.ts (new)

~~~
/** The waits before the second, third and fourth try of a write the lock refused. */
export const LOCK_RETRY_MS: readonly number[] = [200, 600, 1800]

/** True when a refusal's text says another writer holds the store's lock. */
export const lockHeld = (reason: string): boolean => /lock file is already being held/i.test(reason)

export type WriteOutcome = { ok: true } | { ok: false; stale: true } | { ok: false; err: unknown }

export async function writeWithRetry(
  write: () => Promise<void>,
  wait: (ms: number) => Promise<void>,
  stale: () => boolean,
  waits: readonly number[] = LOCK_RETRY_MS,
): Promise<WriteOutcome>
~~~

`writeWithRetry` rules, in order:

- It calls `write()`. When that resolves, the answer is `{ ok: true }`.
- When `write()` throws and `lockHeld(String(err))` is false, the answer is `{ ok: false, err }` at once: no wait, no second try. (For an `Error`, test its `message` as well as `String(err)`; either matching counts.)
- When it throws on a held lock and a wait is left, it awaits `wait(waits[i])`, then asks `stale()`. If `stale()` is true the answer is `{ ok: false, stale: true }` and `write` is not called again. Otherwise it tries again.
- When it throws on a held lock and no wait is left (the try after the last wait), the answer is `{ ok: false, err }` with the last error.
- So with the default waits `write` is called at most 4 times.

The file imports nothing from the engine and nothing from hooks/register.ts.

### 2. `storeSetOk` in hooks/register.ts

`storeSet` only calls `storeSetOk`; the change is in `storeSetOk`, and in this section "a call" means a `storeSetOk` call.

- Everything `storeSetOk` does before the write (the caches, `rememberWrite`, `agentKeyChanged`, `snapKeyChanged`) stays where it is and runs once.
- The `try` around `$.store.set` becomes one `writeWithRetry` call, and the function still answers true only when the host took the write (false on stale and on err):
  - `write` is `() => $.store.set(key, value)`.
  - `wait` resolves from a `$.clock.after(ms, …)` timer.
  - `stale` answers whether a later call for the same key has started. Keep that with one module-level counter and one map: each call takes the next number of the counter and writes it as the key's latest; `stale` is true when the key's latest is no longer this call's number. When a call ends and the key's latest is still its own number, it removes the key from the map, so the map holds only keys with a write in flight.
- On `{ ok: true }`: `sizeEst.set(key, value)`, as today.
- On `stale`: one debug line (`store.set <key>: a held lock outlasted by a newer write of the key`), and nothing else. No row, no toast, no count: the newer write carries the newer value.
- On `err`: the debug line and `storeRefused($, key, err)`, as today.
- The one other direct `$.store.set` of a plan's keys (in `applyMigration`) and the engine-gate lock's own set stay as they are.

### 3. The row says the cause

- `refusedRow(key, reason)` in hooks/lib/retention.ts: when `lockHeld(reason)` the row is

~~~
store write failed: <key> (<reason>); another session held the store's lock through 4 tries, so this record was not saved
~~~

  Build the `4` from `LOCK_RETRY_MS.length + 1`. For any other reason the row is word for word what it is today.
- `storeRefused`: a lock refusal does not set `scanWanted` (a scan frees no lock). The count, the toast and the row stay as they are for every refusal.

## Tests

- tests/node/storewrite.node.mjs (new), at least:
  - `lockHeld` is true for `$.store.set failed: Lock file is already being held` and for the bare sentence in other letter case; false for `store over 4 MiB` and for the empty string.
  - `LOCK_RETRY_MS` holds three numbers, each larger than the one before.
  - `writeWithRetry`, with a `wait` that records the milliseconds it was asked for and resolves at once: a write that succeeds first time waits for nothing; a write refused on the lock once and then accepted waits `[200]` and answers ok; a write refused on the lock every time is called 4 times, waits `[200, 600, 1800]` and answers with the error; a write refused for another reason is called once, waits for nothing and answers with the error; a write refused on the lock with `stale` answering true after the first wait is called once and answers stale.
  - `refusedRow` with a lock reason holds the key, the reason and `through 4 tries`, and does not hold `until the store is pruned`; with `store over 4 MiB` it equals today's text exactly.
- One engine test in tests/hooks4.test.ts, next to the refused-write test: the host refuses the first set of a spawn record with `Lock file is already being held` and accepts the second; after the clock is advanced past 200 ms the record is in the store, and no row and no toast starts with `store write failed: `.
- Run your one new node file in the foreground while you work, and the one engine file with `claude plugin test --file tests/hooks4.test.ts .` if you want it before hand-back. Leave the full engine suite to the verifier.

## Left to you

- The names of the counter and the map, and where in hooks/register.ts they sit.
- The exact debug wording beyond the line given above.
- Test names and fixtures.

## Done when

- A store write refused on a held lock is tried again after 200, 600 and 1,800 ms and saved by the first try that goes in.
- A retry is abandoned without a row when a later write of the same key has started.
- A write refused on the lock through all 4 tries makes the row that names the lock, and asks for no scan.
- A write refused for any other reason behaves exactly as before, with the same row text.
- CHANGELOG.md has one bullet under `## Unreleased` / `### Fixed` (add the `### Fixed` heading under `## Unreleased` if it is not there), ending `(MOD-429, #612)`.
- The validate, node and test gates are green.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs tests/node/storewrite.node.mjs
- Red test: failed before the change (.delegation/MOD-429/red-1.txt)
- Gate validate: pass · ✔ Validation passed with warnings · 4 s · verify pass reused at merge
- Gate node: pass · 2282 pass, 0 fail, 1241 skipped (engine tests: claude plugin test runs them) · 25 s · verify pass reused at merge
- Gate test: pass · 2365 pass, 0 fail, Ran 2365 tests across 111 files. [263.36s] · 4.4 min · verify pass reused at merge
- Test files changed: 2 (tests/hooks4.test.ts, tests/node/storewrite.node.mjs); tests added: 12
- Worker ran:
  - node full suite -> 2282 pass, 0 fail.
  - claude plugin test (full engine suite) -> 2365 pass, 0 fail.

## Review

Brain review (Fable 5.2): read the diff at c9616cf. hooks/lib/storewrite.ts holds LOCK_RETRY_MS (200, 600, 1800), lockHeld and writeWithRetry as designed: a refusal that is not the lock is answered at once, a lock refusal waits and asks stale before the next write, at most four writes. storeSetOk runs its write through it with waits from $.clock.after; a counter and a per-key map mark the latest call, and a newer write that finishes clears the key's entry, which the waiting call reads as stale, so an older value never overwrites a newer one. A stale retry leaves one debug line and no row; the lock row names the lock and four tries; storeRefused asks for no scan on a lock refusal. Eleven node tests and one engine test (first set refused with the lock text, second accepted after 200 ms, record saved, no row, no toast). Verifier gates green (validate, node 2282, engine 2365). Reviewer: 17 confirmed, 0 refuted, 1 unverifiable (how the worker waited on its run, a process fact).
