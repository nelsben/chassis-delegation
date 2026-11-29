---
id: MOD-456
title: "The store prune keeps a task that waits on review or merge, and with reviewSpawn mod the verdict tool rebuilds a pruned attempt from the ledger so it never answers the stand-in alone"
domain: mod
tier: standard
status: merged
issue: 662
scope: [hooks/lib/retention.ts, hooks/lib/reviewspawn.ts, hooks/register.ts, CHANGELOG.md, tests/node/retentionawait.node.mjs, tests/node/reviewspawn.node.mjs, tests/reviewgone.test.ts]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, .claude-plugin/types/**, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/retentionawait.node.mjs: awaitingTasks over a ledger whose latest row for T-1 is a consistent verdict with next review, and no merged row after it, gives T-1"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #662. On a release card under reviewSpawn mod, the worker handed back and the verifier wrote consistent next=review. Three verdict calls then answered only the row and the stand-in line ("the mod starts the reviewer"). No reviewer started, and no spawn block came back.

A store self-prune ("pruned 2 records") had run just before. A `dispatch verify=<sha>` wrote a new verdict but no store record. Only a second worker attempt, which made a fresh record, let the reviewer start.

A second sighting, in another repo on its first card under reviewSpawn mod: every store record for the task was gone, so the verdict tool answered from the ledger (`… consistent · next=review (from the ledger: the store had no record)`), twice, with no reviewer and no spawn block. The ledger held the spawn row with its verdict.

Two holes, both read in the code:
1. `pruneOnce` in `hooks/register.ts` counts only running workers, pending verdicts, queued spawns and finalizing tasks as open. A task with a verdict that waits on its review or on the merge counts as closed. Under pressure, `retentionPlan` can drop its attempt records, and the prune runs right after each verdict.
2. With the attempt records gone, `loadAttempts` gives `[]`. So `latest` is undefined in both `reviewViaMod` and `unstartedReview`, both return undefined, and the stand-in goes out alone. MOD-435 said that never happens.

## Before you start

Read these:
- `hooks/lib/retention.ts`, whole.
- In `hooks/register.ts`:
  - `pruneOnce` and `ledgerMergedSince`;
  - `reviewViaMod`, `unstartedReview` and the verdict tool's call to them in `runVerdict`;
  - `ledgerSpawn`, `prepareReview` and `refOf`.
- In `hooks/lib/storeloss.ts`: `latestSpawnRow`, `fieldsOfRow` and `verdictAfter`.
- In `hooks/register.ts`, `verdictFromLedger` and `runVerdict`'s `judged` branch: a row answered from the ledger takes the same two reviewer functions.
- In `hooks/lib/reviewspawn.ts`: `unstartedAnswer` and `withoutStandIn`.
- `tests/node/reviewspawn.node.mjs` and `tests/node/retentionundated.node.mjs`, for the import shapes.
- One ledger row each of `"next":"review"` and `"kind":"merged"` in `.delegation/ledger.jsonl`.

## Design

1. **`awaitingTasks(rows, now)`** goes in `hooks/lib/retention.ts`. It is pure. It gives the tasks whose latest ledger row carrying `next` meets all of these:
   - its `at` is within `RETAIN_MS` of `now`;
   - the first word of its `next` is one of review, accept, approve, resume, verify or check;
   - no `kind: 'merged'` row for the same task has an `at` at or after it.

   "Latest" is by `at`, and by file order when two rows tie. `stop` and every other word are not awaiting. The doc comment says why: a task that waits on its review or merge needs its attempt records for both.

2. **`pruneOnce`** adds `awaitingTasks((await ledgerOf($)).rows, t)` to `open`. A failed ledger read adds nothing and writes one debug line. The prune is never refused for it.

3. **Ledger fallback for a judged attempt.** Add one helper beside `ledgerSpawn`, `judgedFromLedger($, task, subtask)`.
   - It builds `{ latest, spawn }` from the ledger's latest spawn row for that task and subtask, the way `ledgerSpawn` builds a record, but without the `verdictAfter` refusal: an attempt that has been judged is exactly what a review needs.
   - `latest` takes `{ attempt, sha, agentId, toolUseId, verdict }` from that spawn row and the latest verdict row for its attempt.
   - It gives undefined when no spawn row exists.

   `reviewViaMod` and `unstartedReview` each use it when `loadAttempts` gives no attempt for the subtask. In `reviewViaMod`, the fallback is used only for `latest`: with no held block it then looks for a running reviewer as today.

4. **`unstartedReview` with the record gone.**
   - When the fallback gives a consistent `latest` and a `spawn`, build the review block with `prepareReview` as today's no-held-block path does, and answer with `unstartedAnswer`, so the brain makes the call.
   - When neither the store nor the ledger gives one, answer the row without the stand-in plus this line (sha from the row, or `none`), replacing today's "dispatch verify=… runs a fresh review" line, which did not recover:

~~~
note: the mod could not start the reviewer (its attempt record is gone and the ledger names none); dispatch <TASK> again to give it a fresh record
~~~

   - If `prepareReview` fails, the line is unchanged except for the same replacement of the verify= advice.
   - Put both lines as functions in `hooks/lib/reviewspawn.ts`.

5. **CHANGELOG.md**, under `## Unreleased`, `### Fixed`, word for word:

~~~
- **A task waiting on its review or merge keeps its records through a store prune, and with `reviewSpawn` mod the verdict tool rebuilds a pruned attempt from the ledger.** (MOD-456, #662)
~~~

## Tests

`tests/node/retentionawait.node.mjs` (new):
- the red test;
- a merged row after the verdict, or at the same `at`, takes the task out;
- a row older than `RETAIN_MS` is not awaiting;
- `next` stop is not awaiting, and `resume agent=x` is;
- two tasks are judged independently.

`tests/node/reviewspawn.node.mjs`: the two new note lines.

`tests/reviewgone.test.ts` (new, engine): with reviewSpawn mod and the review held, delete the task's attempt records from the store after a consistent next=review verdict. Then:
- the verdict tool's answer carries a reviewer spawn block and no bare stand-in;
- with every store record for the task gone as well (the row then comes from `verdictFromLedger`, with its `the store had no record` tail), the answer still carries a reviewer spawn block built from the ledger's spawn row;
- with the ledger's spawn row also absent, it carries the `dispatch <TASK> again` note.

Run each changed test file alone and `node bin/typecheck.mjs .` in the foreground.

## Left to you

- Where in `runVerdict`'s order the fallback is read, within item 3.
- Helper names beyond `awaitingTasks` and `judgedFromLedger`.

## Not in this card

- Changing the prune's byte thresholds.
- `dispatch verify=` writing a store record.

## Done when

- A task whose latest ledger row waits on review or merge, and is not merged, is never pruned.
- With its records gone anyway, the verdict tool answers with a reviewer spawn block built from the ledger, or with the `dispatch <TASK> again` note, and never with the stand-in alone.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/retentionawait.node.mjs: awaitingTasks over a ledger whose latest row for T-1 is a consistent verdict with next review, and no merged row after it, gives T-1
- Red test: failed before the change (.delegation/MOD-456/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 11 s · verify pass reused at merge
- Gate node: pass · 2436 pass, 0 fail, 1305 skipped (engine tests: claude plugin test runs them) · 23 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 6 s · verify pass reused at merge
- Gate test: pass · 2431 pass, 0 fail, Ran 2431 tests across 119 files. [311.47s] · 5.2 min · verify pass reused at merge
- Test files changed: 3 (tests/node/retentionawait.node.mjs, tests/node/reviewspawn.node.mjs, tests/reviewgone.test.ts); tests added: 22
- Worker ran:
  - `claude plugin test` on a scratch copy of the plugin holding only `tests/reviewgone.test.ts` (the runner takes a folder, not a file) -> 4 pass; the same four fa
  - could not run an engine test of `pruneOnce` keeping an awaiting task under store pressure (the card's test list has none; `awaitingTasks` is covered by the pure

## Review

Brain review (Opus 5.5): diff read whole. awaitingTasks is pure and matches the card (latest next row by at, file order on ties, merged at or after takes it out); pruneOnce adds it to open with a debug line on a failed ledger read. judgedFromLedger rebuilds the attempt from the newest spawn row and its verdict row without the verdictAfter refusal, skips an attempt the ledger already reviewed, and is read only when loadAttempts gives nothing, so runVerdict's order is unchanged. unstartedReview now also acts on a ledger-answered row (fallbackTail), and both the gone and failed notes advise dispatching again instead of verify=. Reviewer caveat accepted as a known gap, not a defect: with every record gone, a reviewer started earlier whose review row is not yet written is not seen, so a second block can be offered; narrow window, card it if seen. No engine test of the prune keeping an awaiting task (the card listed none).
