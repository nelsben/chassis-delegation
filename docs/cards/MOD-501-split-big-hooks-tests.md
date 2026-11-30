---
id: MOD-501
title: "tests/hooks2.test.ts, hooks3.test.ts and hooks4.test.ts (6,153 lines, 365 tests) are split into 13 files by subject, with their shared helpers in one kit file; no test is added, dropped or changed"
domain: mod
tier: standard
tier_reason: A move of about 6,000 lines into 14 files where one dropped block fails the whole engine suite; not a card to explore a cheaper model on
status: merged
issue: 705
scope: [tests/hooks2.test.ts, tests/hooks3.test.ts, tests/hooks4.test.ts, tests/hooks2-*.test.ts, tests/hooks3-*.test.ts, tests/hooks4-*.test.ts, tests/hookskit.ts]
forbid: [hooks/**, bin/**, docs/**, .claude-plugin/**, README.md, CHANGELOG.md, tests/harness.ts, tests/hooks.test.ts, tests/fixtures/**, tests/node/**]
red_test: none
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #705. Three engine test files hold 365 tests in 6,153 lines: `tests/hooks2.test.ts` (1,649 lines, 101 tests), `tests/hooks3.test.ts` (2,099 lines, 129 tests) and `tests/hooks4.test.ts` (2,405 lines, 135 tests). Their names say nothing about what they test. A worker told to run "one test file in the foreground" for a change to the reviewer or the debrief runs over a hundred unrelated engine tests, at about 600 ms each. A card that adds one case must put a 2,000-line file in its scope.

This card moves text only.

**Order.** Other queued cards may name one of the three files in their `scope:` or `forbid:`. Dispatch this card when none of those is in flight. After it merges, the brain re-points the scope of each card that still names an old file to the new file that holds the describe block it changes.

## Before you start

- Read lines 1 to 46 of each of the three files: the imports and the shared helpers (`FIXTURE_HEADER`, `records`, `argvs`, `delivered`, `resultText`, `fullSha`, `MB`, `isVerifyStart`, `nativeRun` and the rest). They are the same in all three, apart from one more import in `hooks4.test.ts`.
- List the top-level `describe(` lines of each file with their line numbers, and every top-level `const`, `function`, `let` or `type` that sits between describe blocks.
- Before changing anything, save for each file, in the scratch folder: the count of `test(` calls, and the sorted list of every `describe(` and `test(` title line. These are compared at the end.

## Design

1. **The kit.** A new `tests/hookskit.ts` holds the shared header once: every helper that lines 1 to 46 define, exported, with the imports they need. A helper whose text differs between the three files is not moved; it stays in each new file that uses it. `tests/harness.ts` is not changed.

2. **The split.** Each top-level describe block moves whole, with any nested describe, into the file named here. Blocks keep their order within a file.

   | new file | top-level describe blocks, by the id their title starts with |
   | --- | --- |
   | `tests/hooks2-init.test.ts` | GH-6, 5D, 5B, MOD-3, `turn.complete` |
   | `tests/hooks2-dispatch.test.ts` | `/dispatch` (with MOD-217 inside it) |
   | `tests/hooks2-queue.test.ts` | GH-16, GH-1, GH-101, MOD-1 (with MOD-147 inside it) |
   | `tests/hooks2-spend.test.ts` | GH-104 |
   | `tests/hooks3-base.test.ts` | GH-107, GH-105, MOD-2, GH-106 |
   | `tests/hooks3-card.test.ts` | GH-111, GH-113 |
   | `tests/hooks3-debrief.test.ts` | MOD-6, MOD-10, MOD-26, MOD-7 (with MOD-18, MOD-34 and MOD-33 inside it) |
   | `tests/hooks3-workers.test.ts` | MOD-12 (#22), MOD-13, MOD-16, MOD-15 |
   | `tests/hooks4-verdict.test.ts` | MOD-19, MOD-20 |
   | `tests/hooks4-review.test.ts` | MOD-21 (with its nested blocks) |
   | `tests/hooks4-research.test.ts` | MOD-22 (with its nested blocks) |
   | `tests/hooks4-lanes.test.ts` | MOD-23 (with its nested blocks), MOD-24, MOD-310, MOD-28, MOD-31 |
   | `tests/hooks4-store.test.ts` | MOD-35, MOD-44, MOD-89, MOD-92, MOD-171, MOD-248 |

   A top-level describe block this table does not name goes into the file that holds the block before it in the original.

3. **Each new file** starts with the imports it uses: from `claude-code/testing`, `./harness`, `./hookskit`, the fixtures and the libs. Import only what the file uses, so the typecheck gate passes.

4. **Helpers between describe blocks.** A top-level helper defined between blocks moves with the blocks that use it. If blocks in two new files use it, it goes into `tests/hookskit.ts`, exported, unchanged.

5. **The three old files are deleted** once their blocks have moved.

6. **Move text, do not retype it.** Cut by line range with `sed -n '<from>,<to>p' <old> >> <new>`. The only lines written by hand are the import lines, the `export` words in the kit, and nothing else. No test title, body, option or assertion changes, and no test is marked skip.

## Tests

This card is test-only, so there is no red test. The proof is the comparison:
- for each old file, the count of `test(` calls equals the sum over its new files (101, 129 and 135; 365 in all);
- the sorted list of `describe(` and `test(` title lines saved before equals the sorted list taken from the new files, with no line added or missing. Put both counts and the result of the comparison in the hand-back.

Run each new file alone in the foreground, one at a time, then `node bin/typecheck.mjs .`. Do not run the whole suite; the verifier does.

## Left to you

- The order of the work.
- Which imports each file needs.

## Not in this card

- `tests/hooks.test.ts`.
- Moving any engine test to a node test, renaming a test, or changing one to make it faster.
- `tests/harness.ts`.

## Done when

- The three old files are gone and the 13 new files and the kit exist.
- 365 tests, with the same titles, run and pass.
- No file outside `tests/` changes.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 9 s · verify pass reused at merge
- Gate node: pass · 2497 pass, 0 fail, 1317 skipped (engine tests: claude plugin test runs them) · 24 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 5 s · verify pass reused at merge
- Gate test: pass · 2447 pass, 0 fail, Ran 2447 tests across 132 files. [171.33s] · 2.9 min · verify pass reused at merge
- Test files changed: 17 (tests/hooks2-dispatch.test.ts, tests/hooks2-init.test.ts, tests/hooks2-queue.test.ts, tests/hooks2-spend.test.ts, tests/hooks2.test.ts, tests/hooks3-base.test.ts, tests/hooks3-card.test.ts, tests/hooks3-debrief.test.ts, +9 more); tests added: 365
- Worker ran:
  - whole-repo duplicate check of the title lines before and after -> identical, as above.
  - could not run `claude plugin test` on one file by name (the runner takes only a folder) -> ran each file in a scratch copy of the repo that held only that file.

## Review

Brain review (Opus 5.5): a pure move, checked by the reviewer line by line: the sorted describe and test title lines and the sorted non-import body lines of the old three files equal those of the 13 new ones, no skip or only, every top-level describe sits in the file the card's table names, and the nine shared helpers live in tests/hookskit.ts with nothing left behind. The whole engine suite still runs 2447 tests, the same count as before the split, now across 132 files. Misreport accepted as a slip: the per-file describe+test counts are 114, 146, 159, not 116, 146, 161; the comparison itself is right. The two extra runner tests in hooks2 are generated tests, not added ones (the suite total is unchanged).
