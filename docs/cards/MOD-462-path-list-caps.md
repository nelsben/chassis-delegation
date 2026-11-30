---
id: MOD-462
title: "The stored foreign, both and writes path lists are folded to folders past a cap and deleted when their task is merged or accepted, so they stop filling the store"
domain: mod
tier: standard
status: merged
issue: 698
scope: [hooks/lib/pathlog.ts, hooks/register.ts, CHANGELOG.md, tests/node/pathlog.node.mjs, tests/pathlog.test.ts]
forbid: [hooks/lib/version.ts, hooks/lib/norepo.ts, hooks/lib/retention.ts, hooks/lib/verify-native.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, .claude-plugin/types/**, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/pathlog.node.mjs: foldPaths over 300 paths in three folders with cap 200 gives the three folders"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #698. The shared store is capped at 4 MiB and prunes itself above 3.5 MiB. Three per-worker path lists take a large part of it. Measured on one store of 3.6 M characters holding five days of records:

| list | keys | entries | characters |
| --- | --- | --- | --- |
| `delegation.foreign.<agent>` | 37 | 8,149 | 775 K |
| `delegation.both.<agent>` | 22 | 4,727 | 491 K |
| `delegation.writes.<agent>` | 79 | 3,004 | 271 K |

Together that is 1.5 M characters, about 40% of the store. The largest `foreign` list held 2,000 paths in 25 folders.

Two causes, both read in `hooks/register.ts`:
1. Each list is capped only at `WRITE_LOG_CAP` (2,000 entries), and the cap is a plain cut: entry 2,001 is dropped without a trace.
2. Nothing deletes a list. It stays until the store's 7-day retention drops it, long after the task merged. The verifier reads the lists only to judge that worker's own hand-back.

The readers match by folder already: `attributeWrites` in `hooks/lib/norepo.ts` treats a path as covered when it equals a logged entry or lies under one. So a folder can stand for the paths under it.

## Before you start

Read these:
- In `hooks/register.ts`: `noteWrites`, `chargedDelta`, `bothLines`, `WRITE_LOG_CAP`, the `K.writes`, `K.foreign` and `K.both` keys, `finishRecord`, `acceptOne`, and the place in the verify path that reads `K.writes` and `K.foreign` (search `storeGet<string[]>($, K.writes`).
- In `hooks/lib/norepo.ts` (read only): `attributeWrites` and `under`.
- `tests/node/deltaattrib.node.mjs`, for the import shape of a node test.

## Design

1. **Pure lib** `hooks/lib/pathlog.ts` (no `$`), one function:

~~~
foldPaths(paths: readonly string[], cap: number): string[]
~~~

   - A list of `cap` entries or fewer comes back unchanged, in its order.
   - Above the cap, in this order:
     1. Remove every entry that lies under another entry (`a/b/c` when `a/b` is in the list).
     2. If still above the cap, cut every entry to its first `d` path segments and drop duplicates, keeping first-seen order. `d` is the largest depth at which the result has `cap` entries or fewer. `d` is never below the floor: 3 segments for an absolute path (`/a/b/c`), 1 for a relative one. An entry shorter than `d` stays as it is.
     3. If the floor still leaves more than `cap`, keep the first `cap`.
   - No entry ends in a slash, and the empty string and `/` are never produced.

2. **Caps**, as constants in `hooks/register.ts` beside `WRITE_LOG_CAP`:

   | list | cap | at the cap |
   | --- | --- | --- |
   | writes | `WRITE_LOG_CAP`, 2,000 (unchanged) | `foldPaths` in place of the cut |
   | foreign | `FOREIGN_LOG_CAP`, 200 | `foldPaths` |
   | both | `BOTH_PAIR_CAP`, 50 paths per `who`; `BOTH_LOG_CAP`, 200 rows | each `who`'s paths through `foldPaths`, then the first 200 rows |

   - `noteWrites` and `chargedDelta` build the new list as today, then apply the row above. They write the store only when the new list differs from the stored one (today's test is "longer than").
   - The write log keeps its 2,000 on purpose: a folded write log charges the worker for everything under the folder, so it is folded only where an entry would otherwise be lost.
   - A folded `foreign` or `both` entry is a folder. Paths under it are still classed as foreign, and the verdict line lists the folder.

3. **Delete at the task's end.** One helper `dropPathLogs($, records)` deletes `K.writes`, `K.foreign` and `K.both` for every distinct `agentId` among the given attempt records. A failed delete is one debug line.
   - `finishRecord` calls it with the task's records (every subtask) after the merged row is appended.
   - `acceptOne` calls it with the accepted task's records after its record is patched.
   - A task that is neither merged nor accepted keeps its lists until retention drops them, as today.

4. **CHANGELOG.md**, under `## Unreleased`, `### Fixed` (add a heading that is not there), word for word:

~~~
- **The store no longer fills with per-worker path lists.** The lists of paths a worker wrote, of paths changed beside it and of paths changed while two workers ran are deleted when their task is merged or accepted, and a long list is folded to folders instead of being cut. (MOD-462, #698)
~~~

## Tests

`tests/node/pathlog.node.mjs` (new):
- the red test;
- a list at the cap comes back unchanged and in order;
- an entry under another entry is removed before any cut;
- absolute paths are never cut below 3 segments and relative ones never below 1; a list that the floor cannot bring under the cap is cut to the first `cap`;
- every input path equals an output entry or lies under one, in each case where step 3 did not run;
- no output entry ends in a slash.

`tests/pathlog.test.ts` (new, engine):
- a worker whose commands leave 300 foreign paths in three folders has a stored `foreign` list of three folders, and its verdict still classes a changed path under one of them as foreign;
- after `merge --finish` of the task, the store holds none of the three keys for the worker's agent id;
- after `/delegation accept` of a task, the same.

If the harness cannot drive the foreign snapshot without changes to `tests/harness.ts`, seed the three keys in the store, cover the fold through the node tests alone, and say so in the hand-back.

Run each changed test file alone and `node bin/typecheck.mjs .` in the foreground.

## Left to you

- Helper names beyond `foldPaths` and `dropPathLogs`.
- How `both` rows are regrouped after the per-`who` fold, as long as rows keep their first-seen order.

## Not in this card

- Shrinking lists already in the store: they shrink at their next write, go at their task's merge, or age out.
- The retention plan and its thresholds.
- Moving per-card detail out of the store into repo files.
- Any change to how the verifier attributes a path.

## Done when

- A `foreign` list never holds more than 200 entries, a `both` list never more than 200 rows with at most 50 paths per pair, and a write log past 2,000 is folded, not cut.
- The three lists of a task's workers are gone from the store after its merge finish or its accept.
- A list under its cap is stored exactly as today.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/pathlog.node.mjs: foldPaths over 300 paths in three folders with cap 200 gives the three folders
- Red test: failed before the change (.delegation/MOD-462/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 8 s · verify pass reused at merge
- Gate node: pass · 2477 pass, 0 fail, 1314 skipped (engine tests: claude plugin test runs them) · 22 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 5 s · verify pass reused at merge
- Gate test: pass · 2444 pass, 0 fail, Ran 2444 tests across 122 files. [230.47s] · 3.8 min · verify pass reused at merge
- Test files changed: 2 (tests/node/pathlog.node.mjs, tests/pathlog.test.ts); tests added: 13
- Worker ran:
  - engine tests alone in a scratch plugin copy containing only `tests/pathlog.test.ts` (the CLI takes a folder, not a file) -> 3 pass
  - the same copy with the original `hooks/register.ts` -> 3 fail, so the tests do check the change

## Review

Brain review (Opus 5.5): diff read whole. foldPaths (pure, in hooks/lib/pathlog.ts) returns a list at or under its cap unchanged. Above the cap it removes entries under another entry, then cuts to the largest depth that fits, with the 3/1 floor per entry, then keeps the first cap. foldRows keeps the row order unless some who is above 50 paths. noteWrites and chargedDelta write only when the folded list differs from the stored one. WRITE_LOG_CAP stays 2,000. dropPathLogs runs after the merged row in finishRecord (in its own try/catch) and in acceptOne. Attribution, read in attributeWrites (norepo.ts): the write log still wins over the foreign list, so a worker's logged writes are charged as before. A folded foreign folder changes a verdict only for a path that is in no write log and lies under that folder: it is then classed as foreign. The card accepted that case (Design item 2). The reviewer's three unverifiable rows concern the worker's scratch-copy runs.
