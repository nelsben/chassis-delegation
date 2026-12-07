---
id: MOD-521
title: The dead autoEval option leaves the options of tests about something else
domain: mod
tier: economy
tier_reason: mechanical deletion of one option key from named test files
status: merged
issue: 745
scope: [tests/compose.test.ts, tests/debriefdir.test.ts, tests/hooks3-workers.test.ts, tests/hooks3-debrief.test.ts, tests/hooks4-lanes.test.ts, tests/notes.test.ts, tests/background.test.ts, tests/compaction.test.ts]
forbid: [hooks/**, .claude-plugin/**, docs/**, bin/**, README.md, CHANGELOG.md, tests/harness.ts]
red_test: none (test-only)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 3
---
## Why

Issue #745. Several test files pass `autoEval: false` in their options so that the eval runner would not start during tests about something else. After MOD-518 the option does nothing, and after MOD-519 it names nothing. Nothing a person can see changes.

## Decided

- Remove `autoEval: false` from the options of every test in the eight files in scope. An options object left empty is removed with it. A constant that held only that option (for example one named for "no eval") is removed, and each test that passed it passes no options, or the options that are left.
- Nothing else in those files changes: no test is added, deleted, renamed or reordered.
- No changelog line: nothing a person can see changes.

## Left to you

Nothing.

`claude plugin test` takes a folder, not one file: run the whole engine suite in the foreground (about 90 seconds), once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- `autoEval: false` is removed from the options of every test in the eight files in scope. An options object left empty is removed with it, and a constant that held only that option is removed with its uses.
- No file under `tests/` names `autoEval`, except the tests added by MOD-518 and MOD-519 that assert the option is ignored or gone.
- Each touched file has the same number of tests as before, and each passes. The hand-back gives the count for each file, before and after.
- Nothing else in those files changes.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: none (test-only)
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2495 pass, 0 fail, 1290 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2403 pass, 0 fail, Ran 2403 tests across 131 files. [93.84s] · 1.6 min · verify pass reused at merge
- Test files changed: 8 (tests/background.test.ts, tests/compaction.test.ts, tests/compose.test.ts, tests/debriefdir.test.ts, tests/hooks3-debrief.test.ts, tests/hooks3-workers.test.ts, tests/hooks4-lanes.test.ts, tests/notes.test.ts); tests added: 63

## Review

Brain review (Fable 5.2): read the whole diff at b94cab6. Eight test files, 68 lines in and 70 out; every change is the removal of the dead option from a test's options, or of an options argument or constant left empty by it. No test added, removed, renamed or reordered (counts equal per file). The MOD-518 and MOD-519 tests that name the option on purpose are untouched. Gates green: validate, node 2495, typecheck, engine 2403. Reviewer: 10 confirmed, 0 refuted.
