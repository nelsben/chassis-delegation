---
id: MOD-448
title: "An owed row retires when the repo's ledger holds a merged row for its task newer than its last attempt (whichever session merged it), when the task's attempt records are gone and its card reads merged, and a verdict row that lands after the task merged owes nothing"
domain: mod
tier: standard
status: merged
issue: 644
scope: [hooks/register.ts, tests/owed.test.ts, tests/node/*.mjs, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, hooks/lib/compaction.ts, hooks/templates/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/owed.test.ts: an owed resume row whose task has a ledger merged row newer than its last attempt, written by another session, is gone from the next /delegation snapshot"
gate: validate, node, test, typecheck
budget: 3-attempts
spend: 10
---
## Why

Issue #644, confirmed by an adopter on 0.9.77: four `owed: resume` rows stay on `/delegation` though each card has landed. One landed after the brain overruled a refuted review row and merged anyway. The workaround is `/delegation accept --owed`.

How an owed row retires today: `snapshot` and `retireSweep` take the session's recent rows (`K.recent(<session id>)`), and `owedRowsFrom` keeps the latest row per task that carries `owed`. For each, `retireCheck` reads the task's attempt records. It retires the row when the last worker attempt has `retired`, or when a probe (at most every 15 minutes) finds the attempt's sha on origin/main or its card reading merged. `clearOwed` strips `owed` from this session's recent list only.

The gaps the brain sees in that path (check each against the code):

1. **No attempt record.** When `loadAttempts` returns nothing for the task (records pruned by the store's self-prune, or written under another key), `retireCheck` returns `{ retired: false, checked: false }` before any probe, every time. The row can never retire.
2. **Merged elsewhere.** A merge made by another session, or by hand outside the merge tool, writes a `kind: 'merged'` ledger row (or nothing). The `retired` mark lands on the attempt record of the repo the merge ran in. Nothing reads the ledger's merged rows when deciding whether an owed row retires.
3. **Late verdict rows.** A review row that lands after the brain overruled it and merged (the reviewer finishes late) is written by `noteRecent` with `owed` set. That row is now the latest for the task, so a task already retired owes again until the next probe, and if gap 1 also holds, forever.

## Before you start

Read in `hooks/register.ts`: `snapshot` (the owed rows part), `retireSweep`, `retireCheck`, `retireProbe`, `clearOwed`, `noteRecent` and every caller that passes an `owed` value, `noteMergeCommand`, the merge finish path that writes the `kind: 'merged'` ledger row (search `kind: 'merged', task: id`), `ledgerAt`, and `acceptOne`. Read `owedRowsFrom` in `hooks/lib/compaction.ts` (read only) and `retirePatch` and `attemptsFor` in `hooks/lib/attempts.ts`. Read `tests/mergedverdict.test.ts` and `tests/merge.test.ts` for how a merged task, the ledger and the recent rows are set up.

## Design

1. **Ledger merged rows retire.** `retireCheck` gains a step before the attempt-record read: it reads the repo's ledger rows (`ledgerAt` of the root the task's records name, else the session root) and looks for a row with `kind: 'merged'` and `task` equal to the task id. When one exists and its `at` is not older than the last worker attempt's `at` (or there is no attempt record), the row retires: the last attempt, when there is one and it has no `retired`, is patched `{ retired: 'merged', retireTriedAt: t, retireCheckedAt: t }`; `clearOwed` runs; the result is `{ retired: true, checked: true }`. No accept row is written for this case (the merged row is already in the ledger). A ledger that cannot be read changes nothing.
2. **No attempt record, card merged.** When there is no attempt record and no ledger merged row, `retireCheck` looks at the card file for the task in the repo's card folder (the same read `retireProbe` makes for its card check, without a sha). A card reading merged (`cardReadsMerged`) retires the row as in item 1. Otherwise the result stays `{ retired: false, checked: false }`. This check runs at most once per 15 minutes per task, held in a module map (no record exists to hold `retireTriedAt`).
3. **A late verdict owes nothing.** Where a verdict or review row is written to the recent list with `owed`, when the task's last worker attempt already has `retired` (merged or accepted), the row is written without `owed`. The verdict line itself is unchanged.
4. Nothing else changes: `owedRowsFrom`, `splitOwed`, `/delegation accept`, the probe's sha check and its 15-minute pacing.
5. **CHANGELOG.md**, under `## Unreleased`, `### Fixed` (add the heading after `### Added` when absent), word for word:

~~~
- **An owed row retires once the repo's ledger records its task as merged, whichever session merged it, or once its card reads merged when its attempt records are gone; a verdict that lands after the merge owes nothing.** (MOD-448, #644)
~~~

## Tests

`tests/owed.test.ts` (new), engine:
- the red test: a recent row `owed: resume` for `T-1` in this session; the task's last attempt has no `retired`; the ledger holds `{ kind: 'merged', task: 'T-1', at: <after the attempt>, sessionId: 'other' }`: the next snapshot has no owed row, and the attempt record now has `retired: 'merged'`;
- a ledger merged row older than the last attempt (the task was re-run after an earlier merge) does not retire it;
- no attempt record and the card reads `status: merged`: the row retires; the card reads `status: queued`: it stays, and a second snapshot within 15 minutes makes no second card read;
- a review row with `next=resume` written after the task's last attempt was retired as merged carries no `owed`, and the snapshot shows no owed row;
- an owed row with neither a merged row nor a merged card stays (today's behaviour).
Use the kit's store and file mocks as `tests/mergedverdict.test.ts` does. Do not edit `tests/harness.ts`. No home-folder path in a test.

Run in the foreground only `tests/owed.test.ts` (however the repo's lessons say to run one engine file; if a filter does not narrow the run, say so), any node file you touch, and `node bin/typecheck.mjs .` (must exit 0). The verifier runs the full suites.

## Left to you

Where in `retireCheck` the ledger read sits and how the module map for item 2 is named; how item 3 reads the last attempt (one `loadAttempts` per written row is fine). If one of the three gaps above is not real in the code, say so in the hand-back and skip that item.

## Done when

An owed row retires when the ledger records its task merged after its last attempt, from any session; when the task has no attempt records and its card reads merged; and a verdict row written after the task retired carries no owed advice. An owed row with no merge evidence stays. All gates pass.

## Testing

- Planned: tests/owed.test.ts: an owed resume row whose task has a ledger merged row newer than its last attempt, written by another session, is gone from the next /delegation snapshot
- Red test: failed before the change (.delegation/MOD-448/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 2411 pass, 0 fail, 1296 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate test: pass · 2422 pass, 0 fail, Ran 2422 tests across 117 files. [133.34s] · 2.2 min · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 4 s · verify pass reused at merge
- Test files changed: 1 (tests/owed.test.ts); tests added: 9
- Worker ran:
  - `claude plugin test --file tests/owed.test.ts <worktree>` -> the `--file` filter narrows the run to that one file; 9 of 9 pass after the change.
  - `node bin/typecheck.mjs .` -> exit 0.

## Review

Brain review (Opus 5.5): read the whole diff of register.ts. An owed row's retire check (no repo named, not card-only) now reads the repo's ledger: a merged row for the task, from any session and not older than the last attempt, patches that attempt retired merged, clears the owed row and writes no accept row. With no attempt record it reads the card instead, at most once per 15 minutes per task (noRecordCardAt). An unreadable ledger changes nothing. The check a hand-back runs is unchanged. owedUnlessRetired drops owed from a verdict, review or over-spend row written after the last worker attempt is retired; the verdict line itself stays, and ad hoc spawns keep their owed. Five of the nine new tests in tests/owed.test.ts failed first. Review: 13 confirmed, 0 refuted, 2 unverifiable. Accept.
