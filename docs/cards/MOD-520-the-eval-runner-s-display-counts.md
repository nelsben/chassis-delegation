---
id: MOD-520
title: The eval runner's display, counts and store keys are removed: the failed-eval owed item, the dashboard count, the Last eval line, the compaction field and the eval metrics
domain: mod
tier: standard
status: merged
issue: 744
scope: [hooks/register.ts, hooks/lib/dashboard.ts, hooks/lib/compaction.ts, hooks/lib/metrics.ts, hooks/types/index.d.ts, docs/internals.md, docs/spend.md, CHANGELOG.md, tests/dashboard.test.ts, tests/compaction.test.ts, tests/metrics.test.ts]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/**, hooks/lib/retention.ts, tests/retention.test.ts, tests/node/retentionundated.node.mjs, hooks/templates/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: tests/dashboard.test.ts: the status tool's text has no "Last eval" line
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #744. After MOD-519 nothing can produce an eval result, and the mod still has places to show one: an owed item for a failed eval, a count on the dashboard, a "Last eval" line in the status tool, a field in the state it keeps across a compaction, two metric kinds and three store keys.

## Decided

- Dashboard (`hooks/lib/dashboard.ts`): the owed-item kind `eval-failed` leaves, in both places it is rendered. The tile that reads "n debriefs · n evals" shows debriefs only, and its alt text says so.
- The status tool's "Last eval" line and the sentence of the tool's description that names it leave.
- The owed-item kind also leaves the mod's own type file, `hooks/types/index.d.ts`. That is the only change to that file.
- Compaction (`hooks/lib/compaction.ts`): the `eval` field of the kept state leaves, with its two rendered lines and its part in the "nothing running" test.
- Metrics (`hooks/lib/metrics.ts`): the `evals` counter and the kinds `eval` and `eval-failed` leave. The "owed" figure that added debriefs and eval runs is debriefs alone.
- In `hooks/register.ts`: the store keys `lastSha`, `evalInflight` and `evals`, the constants `EVAL_STALE_MS` and `EVALS_CAP`, the types `EvalInflight` and `EvalEntry`, the state fill that read them, their entries in the list of keys that invalidate the state snapshot, and the comments that describe the eval.
- No code deletes the three stored values. They are small, most stores hold none because the runner never ran, and nothing reads them after this card.
- A metrics record saved by an older version that still holds `evals` is read with no error, and the field is dropped. An owed item of kind `eval-failed` saved by an older version is passed over on read.
- `docs/internals.md` loses the eval's half of the row that names the two "decide" files, the `delegation.evals` key in both places it is listed, and the eval runner where background runners and engine-only features are described. `docs/spend.md` loses "and eval" from its list of runners.
- `CHANGELOG.md`: in the existing line that begins "**The eval runner is gone.**", this card's id `MOD-520` and issue `#744` are added inside the bracket, after the ids and issues already there. Nothing else in the file changes.

## Left to you

- Whether the reader of owed items needs a change to pass over a kind it no longer knows, or already does.
- Wording of the dashboard tile and its alt text, within "debriefs only".
- The order of the deletions.

## Not in this card

- The retention code and its tests. They name `delegation.evals` only as sample data and in one comment.
- `autoEval: false` in the options of tests about something else (the last card), except in a test this card deletes.

`claude plugin test` takes a folder, not one file: run the whole engine suite in the foreground (about 90 seconds), once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes.
- A store that holds an owed item of kind `eval-failed`, and a metrics record that holds `evals`, each load with no error and show nothing for them. One test for each.
- No file under `hooks/` names `evalInflight`, `EvalInflight`, `EvalEntry`, `EVALS_CAP`, `EVAL_STALE_MS` or `eval-failed`, and none holds the strings `delegation.eval.lastSha`, `delegation.eval.inflight` or `delegation.evals`.
- The dashboard tile that read "n debriefs · n evals" shows debriefs only, and its alt text says so.
- The compaction state for a session with nothing running is the existing "nothing running, nothing owed" line.
- `docs/internals.md` no longer names the eval library file, the `delegation.evals` key or the eval runner, and `docs/spend.md` no longer lists the eval among the runners. Past upgrade steps in `docs/upgrading.md` are history and stay as they are.
- No existing test is deleted, weakened or inverted except the tests of the removed display and counts, which are deleted and named in the hand-back. The retention tests that use `delegation.evals` as sample data are out of scope and stay.
- The CHANGELOG's eval runner line has this card's id and issue added inside its bracket, and no other change.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/dashboard.test.ts: the status tool's text has no "Last eval" line
- Red test: failed before the change (.delegation/MOD-520/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2495 pass, 0 fail, 1290 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2403 pass, 0 fail, Ran 2403 tests across 131 files. [91.92s] · 1.5 min · verify pass reused at merge
- Test files changed: 3 (tests/compaction.test.ts, tests/dashboard.test.ts, tests/metrics.test.ts); tests added: 3
- Worker ran:
  - the engine suite before any source change -> 7 failures, all of them this card's tests.
  - the engine suite once at the end -> 2403 pass, 0 fail.

## Review

Brain review (Fable 5.2): read the whole diff of hooks/register.ts (three store keys, two types, the eval state fill and the two entries in the snapshot list are gone; three comments reworded) and the dashboard, compaction and metrics changes. The readers of owed items now pass over a kind they do not know, which is the right way to meet a record an older version saved. Verifier consistent; reviewer 20 confirmed, 0 refuted, 2 misreported (a comment count, and the removing commit of two constants was MOD-518, not MOD-519): neither is a defect in the work. hooks/register.ts 706,195 to 704,872 bytes.
