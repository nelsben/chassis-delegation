---
id: MOD-621
title: A verify that opens a new attempt gets its review from one verdict call
domain: mod
tier: standard
tier_reason: A narrow fix with the lookup rule and the three call sites decided in the card and the test setup left open
status: merged
judged: 77092c7fd64d4bb3a8e26d8829cd715db8e7a924
patch: d268846922b23543ddea8b6ea0da513d7cf5394b
issue: 951
fixes: []
scope: [hooks/register.ts, hooks/lib/verifydispatch.ts, tests/latereview.test.ts]
forbid: [tests/harness.ts, tests/storeloss.test.ts, tests/reviewgone.test.ts, tests/lostrecord.test.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/mergecmd.ts, hooks/lib/finalizereview.ts, hooks/types/**, hooks/lib/version.ts, hooks/templates/**, CHANGELOG.md, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, docs/cards/**]
red_test: claude plugin test . (tests/latereview.test.ts: after a dispatch verify that opens a new attempt, one verdict call starts no reviewer and answers with the bare line)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

With reviewSpawn mod, a dispatch verify that opens a new attempt (kind verify) ends by telling the brain to call the verdict tool, and the verdict tool then answers with one bare line and never starts the reviewer, so the card cannot be merged. The verdict tool reads the worker's record, which is still on the worker's own attempt, and the copy step for a verify only covers a re-judge of the worker's attempt. This was hit live after a reload during a verify.

## Before you start

Read `hooks/lib/verifydispatch.ts` whole (it is short): `mirrorVerifyReview` and the end of `runVerifyDispatch`, where the verify's own record gets the key `verify-<id>-<subtask>-<attempt>` and a re-judge gets `verify-<id>-<subtask>-<attempt>-rejudge-<time>`. In `hooks/register.ts` read `verdictNow`, `reviewViaMod`, `unstartedReview`, `heldSpawn`, `postedOf` and `attemptKeyIn`. In `tests/latereview.test.ts` read the test `MOD-435 a dispatch verify of a judged attempt: one verdict call starts the reviewer` and the one above it about a held block that is gone: the new tests follow their setup.

## Decided

1. **The fault.** `verdictNow`, `reviewViaMod` and `unstartedReview` each find the attempt's record with `spawnByAgent(latest.agentId)` (else the record under `latest.toolUseId`) and give up when that record's attempt is not the latest attempt's. A verify attempt carries the worker's agent id, and the worker's record stays on the worker's own attempt, so for a latest attempt of kind `verify` that is not a re-judge of the worker's attempt the three functions never see the record that holds the verdict and the reviewer's block.

2. **The lookup rule**, in one new helper placed directly above `verdictNow` and used by all three functions in place of their own lookup:
   1. The record found as today (by agent id, else by `toolUseId`), when its task, subtask and attempt are the latest attempt's. Nothing changes for this case.
   2. Otherwise, only when the latest attempt's `kind` is `verify`: the record stored under `K.spawn('verify-<task>-<subtask>-<attempt>')`, when it exists and its task, subtask and attempt are the latest attempt's.
   3. Otherwise none, and each function answers as it does today (the bare line in `verdictNow`, `undefined` in `reviewViaMod`, the gone answer in `unstartedReview`).

   The text of the bare line and of every other answer stays as it is.

3. **A re-judge of a verify attempt.** `mirrorVerifyReview` today copies the held block, the verdict fields and the posted row onto the worker's record when the worker's record is on the same attempt. Add the other case: when the worker's record is missing or on another attempt, and the record being judged is a re-judge (its key is not `verify-<task>-<subtask>-<attempt>`), copy the same fields onto the record stored under that plain key, when that record exists with the same task, subtask and attempt. The same-attempt case keeps its code path. A verify that is not a re-judge needs no copy: its own record is the plain key.

4. **No other change.** No new option, no new text, no change to what `dispatch` prints, no CHANGELOG entry (the release card carries it), no docs change. Add no import line to `hooks/register.ts` and move no code there: another unmerged card edits the import block and other parts of that file.

## Tests

Engine tests in `tests/latereview.test.ts`, with `reviewSpawn` mod unless said:

- A verify that opens a new attempt of kind `verify` and is judged consistent: the dispatch output carries `(reviewSpawn=mod)`; one verdict call starts exactly one reviewer and its answer is the one the existing verify test expects (`review still running after 0s; call verdict again`). This is the red test: before the change the answer is the bare line and no reviewer starts.
- The same, with a second verify at the same sha before the verdict call: still exactly one reviewer from one verdict call.
- The same, with the held block removed from the verify attempt's record the way the existing gone-block test removes it: the answer carries the rebuilt spawn block and the note, not the stand-in line alone.
- `reviewSpawn` brain: after a verify that opens a new attempt, the verdict tool's answer contains `next=review`.
- `tests/storeloss.test.ts` line 178 expects the bare line `T-4 attempt 1 consistent` for a worker's attempt whose record is lost. That case is not of kind `verify` and must stay as it is; the file is forbidden.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

The red test here is an engine test, so the red run is the engine suite with the new test in place and the fix not yet made; save its failing lines as the red file.

## Left to you

- choice: the helper's name and signature.
- choice: how each test makes the verify open a new attempt (a sha the worker's attempt was not judged at, or a worker attempt left pending whose agent is no longer running).
- choice: whether the copy in point 3 shares code with the same-attempt case or stands beside it.

## Not in this card

- The verdict tool saying `pending, no verifier running` after a reload while the earlier verifier still runs.
- Any change to when a message to a worker opens an attempt.

## Done when

- With reviewSpawn mod, after a dispatch verify that opens a new attempt of kind verify and is judged consistent with next=review, one verdict tool call starts exactly one reviewer for that attempt and answers as it does after a worker's hand-back (the consistent row and the reviewer's row or its still-running line)
- A second dispatch verify at the same sha (a re-judge of that verify attempt) before the verdict call leaves the same result: one verdict call starts exactly one reviewer, with the block the re-judge built
- With the held block missing from the verify attempt's record, the verdict tool answers with the rebuilt spawn block and the note, as it does for a worker's attempt
- With reviewSpawn brain, the verdict tool's answer for a judged verify attempt carries next=review (the full row), not the bare line
- A latest attempt that is not of kind verify behaves exactly as before, including the bare line when the worker's record is lost (tests/storeloss.test.ts is unchanged and passes)
- The diff in hooks/register.ts stays inside verdictNow, reviewViaMod, unstartedReview and one new helper placed directly above verdictNow, with no new import line
- The hand-back lists each choice made as a choice: line and ends with the report line; validate, the node suite, the type check and the whole engine suite pass

## Testing

- Planned: claude plugin test . (tests/latereview.test.ts: after a dispatch verify that opens a new attempt, one verdict call starts no reviewer and answers with the bare line)
- Red test: failed before the change (.delegation/MOD-621/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2986 pass, 0 fail, 1593 skipped (engine tests: claude plugin test runs them) · 11 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2709 pass, 0 fail, Ran 2709 tests across 153 files. [159.37s] · 2.7 min · verify pass reused at merge
- Test files changed: 1 (tests/latereview.test.ts); tests added: 4
- Worker ran:
  - the node suite and the typecheck ran after the engine suite was already green, and the engine suite ran once more after the last edit -> all passed.
  - could not directly exercise the re-judge copy in `mirrorVerifyReview` (point 3) on its own. The second-verify test is the only coverage, and it passes.

## Review

Brain review (Fable 5.2): read the whole source diff. One helper, spawnOfAttempt, sits above verdictNow and is the only lookup in verdictNow, reviewViaMod and unstartedReview's store branch; for an attempt not of kind verify it returns what the old lines returned. mirrorVerifyReview keeps the same-attempt writes and adds the plain-key copy for a re-judge. No import line, no text change, no CHANGELOG entry (the release card carries it). The reviewer's one misreported line is about the red file's wording, not the work: all four new tests failed before the fix. The worker's finding that the fault needs a lost in-memory record (a reload) matches how the bug was hit live. Not covered by a test of its own: the plain-key copy branch, reached only through the second-verify test.
