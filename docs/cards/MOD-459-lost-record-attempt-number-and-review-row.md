---
id: MOD-459
title: "After a lost store record the next attempt is numbered from the ledger, and a reviewer whose record is gone is answered from its ledger row instead of 'the reviewer stopped'"
domain: mod
tier: standard
status: merged
issue: 695
scope: [hooks/lib/storeloss.ts, hooks/register.ts, CHANGELOG.md, tests/node/lostrecord.node.mjs, tests/lostrecord.test.ts]
forbid: [hooks/lib/version.ts, hooks/lib/attempts.ts, hooks/lib/retention.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, .claude-plugin/types/**, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/lostrecord.node.mjs: ledgerAttemptFloor over a ledger holding spawn rows for T-1 main at attempts 1 and 2, with no merged row after them, gives 2"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #695. Two wrong lines were seen after a store prune dropped a task's records while the ledger still held its rows:

1. **The count starts over.** The re-dispatch printed `attempt 1/2` again. `nextAttempt` in `hooks/lib/attempts.ts` is the highest stored attempt plus one, so with no stored record it is 1. The ledger then holds two rows numbered 1 for one task, and every reader of "the latest spawn row" can pick the wrong one.
2. **"The reviewer stopped".** With `reviewSpawn` mod, `reviewViaMod` in `hooks/register.ts` waits for the reviewer's own store record. When that record is pruned, the reviewer is not running and has no record, so after three polls the answer is `the reviewer stopped without handing back`, although the ledger holds the reviewer's `kind: 'review'` row with its counts and `next`.

MOD-456 keeps such records through a prune and gives the verdict tool a ledger fallback for the worker's attempt (`judgedFromLedger`). This card builds on it for the two lines above. The third line of the issue, an attempt printed as `4/2`, is MOD-464.

## Before you start

Read these:
- `hooks/lib/storeloss.ts`, whole.
- In `hooks/lib/attempts.ts` (read only): `attemptsFor`, `budgetCount`, `nextAttempt`.
- In `hooks/lib/quiet.ts` (read only): `reviewLine`, `reviewClause`.
- In `hooks/register.ts`: every caller of `nextAttempt` (`recordWorkPresent`, `briefForReport`, `finalizeOnce`, `recordResume`, `dispatchBody`, `decideSpawn`, `prepareSpawn`); `reviewViaMod`, `reviewAgentOf`, `judgedFromLedger`, `verdictFromLedger`, `ledgerOf`.
- In `.delegation/ledger.jsonl`: one row with `"event":"spawn"`, one with `"kind":"review"`, one with `"kind":"merged"`.

## Design

### 1. The next attempt number has a ledger floor

- `ledgerAttemptFloor(rows, task, subtask)` goes in `hooks/lib/storeloss.ts`. It is pure. It gives the highest `attempt` among the rows that meet all of these, or 0:
  - `task` and `subtask` match, and `replay` is not true;
  - the row is a spawn start (`event` is `spawn`) or a judged attempt (`kind` is `spawn`, `resume` or `verify`). A `kind: 'review'` row is not counted;
  - its `at` is later than the `at` of the task's newest `kind: 'merged'` row, when there is one.
- In `hooks/register.ts`, one helper `nextAttemptFloored($, records, task, subtask, lane)`:
  - when `attemptsFor(records, subtask, lane)` holds a record, or the lane is a replay, it is `nextAttempt(records, subtask, lane)` and the ledger is not read;
  - otherwise it is `Math.max(1, ledgerAttemptFloor(rows, task, subtask) + 1)` with the rows from `ledgerOf($)`. A failed ledger read gives 1 and one debug line.
- Every `nextAttempt(` call in `hooks/register.ts` goes through it (the seven callers listed above). An ad hoc spawn stays 1.
- The budget count is not floored. A re-dispatch after a loss is the lead's own act, and it gets a fresh budget. So the first attempt after a loss can carry a number above its budget; how that prints is MOD-464's.

### 2. A reviewer whose record is gone is answered from the ledger

- `reviewRowOf(rows, q)` goes in `hooks/lib/storeloss.ts`, with `q = { task, subtask, attempt, after }`. It is pure. It gives the newest row that meets all of these, or undefined:
  - `kind` is `review`, and `task`, `subtask` and `attempt` match;
  - it has a `review` object with numeric `confirmed`, `refuted` and `unverifiable`;
  - its `verdictAt` (else its `at`) is later than `after`.
- `after` is the time the reviewed attempt was judged: the attempt record's `verdictAt`, else the `at` of the ledger's verdict row for that attempt. `judgedFromLedger` gains `verdictAt` on what it returns. A review row older than the attempt's latest verdict is a review of an earlier judging and does not count.
- `reviewViaMod` reads it in two places:
  - step c, when this call started no reviewer and `reviewAgentOf` gives none: before returning undefined;
  - in the wait loop, when `reviewWaitStep` answers `stopped`: before `reviewerStopped`.
- When a row is found, the answer's review row is built with `reviewLine` from the ledger row (`attempt`, the spawn's `budget`, `alias`, `usd`, the counts, `next`), with `fallbackTail('ledger')` added through `withTail`. When the row has refuted lines (`refutedLines`), they follow on their own lines as a stored review row prints them.
- With no row found, both places answer as today.

### 3. CHANGELOG.md

Under `## Unreleased`, `### Fixed` (add a heading that is not there), word for word:

~~~
- **After a lost store record, the next attempt is numbered from the ledger instead of starting at 1, and a reviewer whose record is gone is answered from its ledger row instead of "the reviewer stopped".** (MOD-459, #695)
~~~

## Tests

`tests/node/lostrecord.node.mjs` (new):
- the red test;
- `ledgerAttemptFloor`: rows before a merged row are not counted; another subtask's and a replay's rows are not counted; a review row is not counted; no rows gives 0;
- `reviewRowOf`: the newest matching row; a row at or before `after` is not taken; a row without counts is not taken.

`tests/lostrecord.test.ts` (new, engine):
- with a task's store records deleted and its ledger holding attempts 1 and 2, the next spawn's start row says attempt 3;
- with `reviewSpawn` mod, a consistent verdict, the reviewer's store record deleted and its review row in the ledger, the verdict tool's answer carries the review counts and the `from the ledger` tail, and not `the reviewer stopped`.

Run each changed test file alone and `node bin/typecheck.mjs .` in the foreground.

## Left to you

- Helper names beyond `ledgerAttemptFloor`, `nextAttemptFloored` and `reviewRowOf`.
- Whether `nextAttemptFloored` caches the ledger rows within one call chain.

## Not in this card

- Flooring the budget count from the ledger.
- How an attempt above its budget prints (MOD-464).
- Writing lost records back into the store from the ledger.
- The prune itself (MOD-456).

## Done when

- A spawn of a task whose records are gone, and whose ledger holds attempts 1 and 2 since its last merge, is attempt 3.
- A reviewer with no store record and a ledger review row newer than the attempt's verdict is answered from that row.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/lostrecord.node.mjs: ledgerAttemptFloor over a ledger holding spawn rows for T-1 main at attempts 1 and 2, with no merged row after them, gives 2
- Red test: failed before the change (.delegation/MOD-459/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 6 s · verify pass reused at merge
- Gate node: pass · 2455 pass, 0 fail, 1310 skipped (engine tests: claude plugin test runs them) · 37 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 6 s · verify pass reused at merge
- Gate test: pass · 2440 pass, 0 fail, Ran 2440 tests across 121 files. [601.61s] · 10 min · verify pass reused at merge
- Test files changed: 3 (tests/hooks4.test.ts, tests/lostrecord.test.ts, tests/node/lostrecord.node.mjs); tests added: 11
- Worker ran:
  - node suite (full) -> 2455 pass, 0 fail
  - claude plugin test, two runs -> first run 19 timeouts only (load), rerun 2440 pass, 0 fail
  - claude plugin validate and node bin/typecheck.mjs on the worktree -> both pass

## Review

Brain review (Opus 5.5): diff read whole. ledgerAttemptFloor counts the lane's spawn, resume and verify rows since the newest merged row; review, replay and other-subtask rows are left out. nextAttemptFloored reads the ledger only when the store holds no attempt of the lane and the lane is not a replay, and a failed read gives 1. All 7 nextAttempt call sites use it. The budget is not floored. ledgerReviewRow is read in reviewViaMod's three paths: the reviewed-from-ledger early return, step c with no reviewer agent, and the stopped step before "the reviewer stopped". judgedFromLedger now also returns verdictAt. The tests/hooks4.test.ts amend is justified: under the floor, the MOD-35 respawn is attempt 2. The reviewer's misreport is a prose count nit ("seven plus dispatchBody"; the true count is 7), not a defect.
