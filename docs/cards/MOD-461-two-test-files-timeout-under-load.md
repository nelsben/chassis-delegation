---
id: MOD-461
title: "The engine tests in tests/ration.test.ts and tests/rebase.test.ts get a 60-second timeout and their run times are measured, so a loaded machine no longer fails the suite on them"
domain: mod
tier: economy
tier_reason: One option added to the test calls of two files, plus three timed runs of each file; no production code
status: merged
issue: 697
scope: [tests/ration.test.ts, tests/rebase.test.ts]
forbid: [hooks/**, bin/**, .claude-plugin/**, README.md, CHANGELOG.md, docs/**, tests/harness.ts, tests/node/**]
red_test: none
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 3
---
## Why

Issue #697. On a loaded machine, a worker's full engine run gave 2368 pass and 2 fail. The two failures were one test in `tests/ration.test.ts` and one in `tests/rebase.test.ts`, both stopped by the 20-second timeout that `tests/harness.ts` gives every test. Both files passed when run alone, and a second full run was clean. Which two tests timed out was not recorded.

So the tests are right and the limit is too tight for them under load. A failed gate on a correct card costs an attempt or a re-verify. The harness says a caller's own `timeoutMs` wins; this card uses that for these two files, and measures them so a real wait, if there is one, is found.

No red test: a timeout under load cannot be made to fail on demand.

## Before you start

Read the `test` wrapper and `TEST_TIMEOUT_MS` at the top of `tests/harness.ts` (read only). Read `tests/rebase.test.ts` whole and the `test(` lines of `tests/ration.test.ts`.

## Design

1. **Measure first.** Run each of the two files alone, in the foreground, three times, before any edit. Put the run times in the hand-back as `tested:` lines: each test's time when the runner prints it, else each file's wall time per run.

2. **A wait, if there is one.** A test that takes over 3 seconds alone in any of those runs has a wait in it (a polled command, a real sleep, a clock the test does not advance).
   - Name the test and the wait in the hand-back.
   - Remove the wait inside the test file when the test's own world can answer it: its `git` or run answerer, or `w.clock.advance`.
   - When only a change under `hooks/` would remove it, leave the test as it is and say so in a `choice:` line. Production code is out of scope.

3. **The timeout.** Every `test(` call in both files gets `timeoutMs: 60000`, whether or not step 2 found a wait:
   - each file declares `const SLOW = { timeoutMs: 60000 }` once, with a comment naming this card and the reason (two 20-second timeouts under load);
   - a call with an options object becomes `test(name, { options: { … }, ...SLOW }, body)`;
   - a call with none becomes `test(name, SLOW, body)`.

4. No assertion changes, and no test is added, removed, renamed or moved to another file.

## Tests

The two files are the tests. After the edit, run each file alone once more in the foreground and report pass counts: `tests/ration.test.ts` keeps its 15 tests and `tests/rebase.test.ts` its 2.

## Left to you

- How a wait found in step 2 is answered inside the test, within that step's rules.

## Not in this card

- Raising `TEST_TIMEOUT_MS` for every test.
- Moving engine tests of these files to node tests.
- A CHANGELOG line: no behaviour of the mod changes.

## Done when

- Every test in the two files runs with a 60-second timeout through one `SLOW` constant per file.
- The hand-back holds the measured times of three runs of each file, and names any test over 3 seconds with its wait.
- The test counts of both files are unchanged.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 9 s · verify pass reused at merge
- Gate node: pass · 2467 pass, 0 fail, 1311 skipped (engine tests: claude plugin test runs them) · 22 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 6 s · verify pass reused at merge
- Gate test: pass · 2441 pass, 0 fail, Ran 2441 tests across 121 files. [228.47s] · 3.8 min · verify pass reused at merge
- Test files changed: 2 (tests/ration.test.ts, tests/rebase.test.ts); tests added: 17
- Worker ran:
  - ration.test.ts run 1 -> 15 pass, wall 8 s; slowest test 881 ms
  - ration.test.ts run 2 -> 15 pass, wall 6 s; slowest test 533 ms
  - ration.test.ts run 3 -> 15 pass, wall 6 s; slowest test 643 ms
  - rebase.test.ts run 1 -> 2 pass, wall 2 s; slowest test 767 ms
  - rebase.test.ts run 2 -> 2 pass, wall 2 s; slowest test 857 ms
  - rebase.test.ts run 3 -> 2 pass, wall 1 s; slowest test 621 ms

## Review

Brain review (Opus 5.5): diff read whole. Each file has one SLOW = { timeoutMs: 60000 } with a MOD-461 comment, and every test call takes it (15 in ration, 2 in rebase). The forms are spread into an options object or passed bare, and no name, assertion or count changed. The worker measured three runs alone per file before the edit: no test took over 3 s, so no wait was found and nothing else changed, as item 2 allows. The reviewer's three unverifiable rows concern the worker's own run timings, which leave no log in the tree.
