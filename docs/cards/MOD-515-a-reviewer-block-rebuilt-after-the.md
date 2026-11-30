---
id: MOD-515
title: A reviewer block rebuilt after the held one was lost carries the gate results from the ledger verdict row, not "no gate record"
domain: mod
tier: standard
status: merged
issue: 735
scope: [hooks/lib/storeloss.ts, hooks/register.ts, tests/node/gateclaims.node.mjs, tests/reviewgone.test.ts, CHANGELOG.md]
forbid: [hooks/lib/review.ts, hooks/lib/retention.ts, hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, .claude-plugin/types/**, hooks/templates/**, hooks/types/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: tests/node/gateclaims.node.mjs: gateClaimsOfRow for one passed gate with a line gives one claim gate held line that ends with the ledger line
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #735, a follow-up to #662 and #734. When the reviewer block held on the spawn record is gone, `unstartedReview` in `hooks/register.ts` rebuilds one (MOD-435, MOD-456). It calls `prepareReview` with no `lines`, so `gateRecord` writes "(no gate record: the verifier did not run a gate for this hand-back …)".

The gates did run. The ledger's verdict row for the attempt carries `gates`: a list of `{ id, ok, ms, line }`. A reviewer told that no gate ran runs the suite again, or marks the rows that depend on it unverifiable.

## Before you start

Read these:
- In `hooks/lib/storeloss.ts`: `LedgerRow`, `SpawnRow`, `latestSpawnRow`, `fallbackTail`.
- In `hooks/register.ts`: `judgedFromLedger`, `unstartedReview`, `prepareReview` (its `lines` input and the `gaterecord` line).
- In `hooks/lib/review.ts`: `gateRecord`. It is forbidden to you and needs no change: it keeps every line that starts with `claim gate:`.
- In `hooks/lib/gaterun.ts`: the `GateNote` type.
- In `tests/reviewgone.test.ts`: the three `MOD-456` tests and the helpers they use.

## Design

1. **One pure helper** in `hooks/lib/storeloss.ts`, exported:

~~~
/** MOD-515: the `claim gate:` lines a ledger verdict row's `gates` give, for a review brief built with no verdict lines. */
export function gateClaimsOfRow(gates: unknown): string[]
~~~

   - A value that is not an array gives `[]`.
   - An item gives one line when it is an object with a non-empty string `id` and a boolean `ok`. Any other item is left out. The order is the list's.
   - The line for `ok: true` is `claim gate: held — <id> passed (from the ledger: <line>)`.
   - The line for `ok: false` is `claim gate: failed — <id> failed (from the ledger: <line>)`.
   - `<line>` is the first line of the item's `line`, trimmed. When `line` is not a string or that first line is empty, the bracket reads `(from the ledger)`.
   - The dash is the em dash the other `claim gate:` lines use.

2. **`judgedFromLedger`** already finds the verdict row for the attempt (its `v`). Its answer gains `gateLines: string[]`, set to `gateClaimsOfRow(v.gates)`.

3. **`unstartedReview`** passes the lines to `prepareReview`.
   - The ledger side is `fromLedger` when it is set. Otherwise read `judgedFromLedger($, task, subtask)` once more; a throw there counts as no answer.
   - The lines are that answer's `gateLines` when its `latest.attempt` equals `latest.attempt`, else none.
   - With one line or more, `prepareReview` gets `lines`. With none, the call is as today.
   - Nothing else in `unstartedReview` changes: the conditions before it, the answers, the debug line.

4. **`prepareReview` and `gateRecord` are unchanged.** The kept gate output tail (`gateTails`) is used as today when this process ran the gates, and reads "(no gate output was kept)" otherwise.

5. **CHANGELOG.md**, under `## Unreleased`, last under the existing `### Fixed` heading (the heading is there: do not add a second one), word for word:

~~~
- **A reviewer block rebuilt after the held one was lost carries the gate results.** The lines come from the ledger's verdict row for the attempt, so the reviewer is no longer told that no gate ran. (MOD-515, #735)
~~~

## Tests

`tests/node/gateclaims.node.mjs` (new, pure):
- the red test: `[{ id: 'node', ok: true, ms: 5, line: '10 pass, 0 fail' }]` gives `['claim gate: held — node passed (from the ledger: 10 pass, 0 fail)']`;
- `ok: false` gives the failed line;
- no `line`, an empty `line` and a `line` that is not a string each give `(from the ledger)`;
- a `line` of two lines gives its first, trimmed;
- a value that is not an array gives `[]`;
- an item with no `id`, an empty `id`, or an `ok` that is not a boolean is left out, and the items around it stay in order.

`tests/reviewgone.test.ts`, one engine test beside `MOD-456 the attempt records and the held block gone`: the same setup, and the ledger's verdict row for the attempt carries `gates` with one passed gate.
- The rebuilt spawn block in the answer holds `claim gate: held — ` with that gate's id.
- It does not hold `(no gate record`.

Run each changed test file alone, `node tests/node/run.mjs`, and `node bin/typecheck.mjs .`, all in the foreground. The verifier runs the engine suite.

## Left to you

- How the engine test's ledger verdict row gets its `gates`: a wider helper or a row written in the test.
- The names of local variables.

## Not in this card

- Starting the reviewer from the mod when the block had to be rebuilt.
- Any change to `gateRecord`, the review template or the retention rules.
- The gate output tail of a verify another process ran.

## Done when

- `gateClaimsOfRow` in `hooks/lib/storeloss.ts` turns a ledger verdict row's `gates` value into `claim gate:` lines.
- A reviewer block rebuilt by `unstartedReview` carries those lines when the ledger's verdict row for the same attempt has gates.
- With no ledger verdict row, no gates, or a row of another attempt, the rebuilt block is as today.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/gateclaims.node.mjs: gateClaimsOfRow for one passed gate with a line gives one claim gate held line that ends with the ledger line
- Red test: failed before the change (.delegation/MOD-515/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2534 pass, 0 fail, 1323 skipped (engine tests: claude plugin test runs them) · 9 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2453 pass, 0 fail, Ran 2453 tests across 133 files. [89.29s] · 89 s · verify pass reused at merge
- Test files changed: 2 (tests/node/gateclaims.node.mjs, tests/reviewgone.test.ts); tests added: 7
- Worker ran:
  - ran `claude plugin test` with the `register.ts` change reverted -> the new engine test failed on the missing claim line, then passed with the fix restored.
  - the engine suite takes no file arguments (it ran all 133 files each time), so I read the MOD-456 and MOD-515 lines in the full output -> all pass.

## Review

Brain review (Opus 5.5): read the full diff. gateClaimsOfRow in storeloss.ts turns a ledger verdict row's gates into claim lines and skips malformed items; judgedFromLedger returns gateLines; unstartedReview passes them to prepareReview only when the ledger row is for the same attempt, and a throw in the extra ledger read counts as no lines. prepareReview and gateRecord are unchanged. Six node tests plus one engine test in reviewgone.test.ts. CHANGELOG line last under Fixed, headings intact. 5 files, all in scope. Review 13 confirmed, 0 refuted. Accept.
