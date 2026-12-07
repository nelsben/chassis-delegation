---
id: MOD-548
title: A worker asked for its report that gives none again is verified from its branch on the same attempt, where the repo file's early list names gitVerify
domain: mod
tier: standard
status: merged
issue: 788
scope: [hooks/register.ts, hooks/lib/verify.ts, hooks/lib/quiet.ts, hooks/lib/early.ts, hooks/lib/attempts.ts, hooks/lib/review.ts, hooks/lib/regtypes.ts, tests/gitverify.test.ts, tests/node/gitverify.node.mjs, tests/verify.test.ts, tests/node/early.node.mjs, docs/internals.md, docs/configuration.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, hooks/lib/reportask.ts, hooks/lib/verdicttool.ts, hooks/lib/verify-native.ts, hooks/lib/repoconfig.ts, tests/reportask.test.ts]
red_test: tests/gitverify.test.ts: a worker asked once for its report that ends again with none, on a clean worktree one commit past the base, gets a verdict row whose first line holds judged from git, no report
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

After the mod has asked a silent worker once for its report line and the worker gives none again, the attempt is written as a no-report and the brain runs the by-hand verify on the commit that sits in the worktree. The mod already probes the worktree and knows the commit is there. This card has the mod verify that commit itself, on the same attempt, behind the `early` name `gitVerify`.

## Decided

Where it runs:

- Inside `finalizeOnce` in `hooks/register.ts`, at the point where a hand-back with no report line is about to be given the verdict `no-report` (after the closed check and the pause check). The hand-back being judged is the end of the worker's turn, so nothing has to ask whether the worker is still running.
- It does not call `runVerifyDispatch`. That function's refusal while the attempt's agent is still running stays as it is, for the main assistant's own call.

When the attempt is judged from git. All of these hold:

- the session's repo file names `gitVerify` in `early` (`earlyOn` in `hooks/lib/early.ts`);
- the spawn is briefed, not ad hoc, not a reviewer and not a replay, and its purpose is build (a spike is never judged from git: a report line written by the mod has no artefacts);
- the brief's repo is a worktree, not `here` and not `none`;
- this attempt was asked for its report: the spawn record's `reportAsked` equals the attempt's number (the field the card before this one added);
- the text has no report line, no pause (a pause line or waiting words) and no usage-limit words;
- the work probe says work is present. The probe is `probeWork` in `hooks/lib/verify.ts`, called the way `workInWorktree` calls it today: the head is not a commit already judged, `git status --porcelain` is empty, and there is at least one commit past the base. "Clean" is the probe's meaning, unchanged: an untracked path counts as uncommitted.

What it does:

- It builds the report line the way `dispatch <id> --verify <sha>` does for a fresh verify: the files from `branchDelta`, the newest `red-<n>.txt` in the worktree's `.delegation/<ID>/` folder when the brief asks for a red test, and `syntheticReport` in `hooks/lib/verify.ts`. The lines of `runVerifyDispatch` that do this move into one function that both callers use; `runVerifyDispatch` prints what it prints today.
- The attempt is then judged as though the worker had handed that line back: the same spawn record, the same attempt number, `runVerify` as for any report. No `verify` record and no `work-present` record is written.
- If `branchDelta` cannot give the files, the no-report path runs as today, with one debug line.
- The attempt's record gains `judgedFrom: 'git'` (`AttemptRecord` in `hooks/lib/attempts.ts`), and the ledger row that carries the verdict carries it too.

The row:

- `verdictLine` in `hooks/lib/verify.ts` takes an optional `fromGit`. With it, the attempt part reads `attempt=1/2 (judged from git, no report)`, in the manner of the existing `2 (verify, counted 1/2)`.
- `quietLine` in `hooks/lib/quiet.ts` takes an optional `fromGit`. With it, the line holds one more clause, `judged from git, no report`, directly before the `next=` clause.
- Without `fromGit` both functions give exactly what they give today.
- The note line the card before this one added (`note: the worker was asked once …`) does not ride on a row judged from git. `reportAsked: true` still rides on the ledger row.

Review:

- A consistent verdict judged from git is reviewed wherever the review option is not `off`, whatever the worker's tier. The two existing exceptions stay: a task with no repo, and a replay. In the `advise` call of `finalizeOnce`, the `review` input becomes "judged from git and the mode is not `off`, or `reviewDue(mode, tier)`", and the two exceptions.
- The reviewer's prompt for such a verdict holds this note directly above the worker's text, word for word (a new constant in `hooks/lib/review.ts`):

~~~
(The worker gave no report line. The mod wrote the report line from the branch and judged this sha from git. What follows is the worker's last message, which may say little. Take each Done-when statement of the card as one claim and check it against the diff. Write no row about the missing report line.)
~~~

- `handbackSection` in `hooks/lib/review.ts` ignores its `note` argument when the hand-back's source is `given`, and `tests/node/recheck.node.mjs` pins that. It is not changed. The code that builds the reviewer's prompt places the note above the text `handbackSection` returns, so the note reaches the prompt whatever the source.

A dirty worktree:

- `probeWork`'s answer for uncommitted paths gains `dirty: true`. Its other answers are unchanged.
- When every condition above holds except that the probe's answer is `dirty`, the no-report path runs as today and the verdict row gains this line among its lines (in both forms of the row, as the other `note:` lines ride), word for word:

~~~
note: uncommitted changes in the worktree; not judged from git
~~~

- For any other not-present answer (no commit past the base, a head already judged, a git error) the no-report path runs as today with no new line.
- `workInWorktree` in `hooks/register.ts` has one more rule after the probe: a head that is the last consistent attempt's commit moved onto the same tree (a rebase, `headMoveIn`) is not work. That rule holds here too: such a head is not judged from git, and the no-report path runs as today with no new line.
- The probe's git commands run once for one judged hand-back. Today's no-report path probes at the advice step; where this card has already probed, that answer is used again.

After the verdict:

- A failed verdict judged from git goes down today's path for a failed attempt, with nothing special: the advice, the attempt count and the budget are those of any attempt refuted on the same claim.
- A report line handed back later by the same worker. Nothing is built for it in this card; a test pins what the code does today. At the judged commit: the verdict stands and nothing is written. At a newer commit: a resume attempt, as for any judged attempt. No `replaces` field.

The switch and the texts:

- The known names in `hooks/lib/early.ts` gain `gitVerify`. Nothing else in that file changes.
- `docs/configuration.md`, the `early` row: after the `reportAsk` text, add, word for word: `` `gitVerify` (a worker that was asked for its report and gives none again is verified from its branch, when the worktree is clean and holds a commit past the base; needs `reportAsk` in the same list) ``.
- `docs/internals.md` gets a short paragraph beside the paragraph on the report ask: when an attempt is judged from git, that no attempt is added, that such a pass is reviewed wherever review is on, what the dirty case writes, and that `judgedFrom` on a ledger row marks it.
- `CHANGELOG.md`, under `## Unreleased`, `### Added`, word for word:

~~~
- **Silent work is judged from git.** Where the repo file's `early` list names `gitVerify`, a worker that was asked for its report and still gave none, and left a clean worktree with a commit past the base, is verified at that commit by the mod. The verdict says "judged from git, no report" and uses no attempt. Where review is on, such a pass is always reviewed. (MOD-548, #788)
~~~

## Left to you

- The name and place of the function that builds the report line for both callers, and the names of new helpers.
- How `fromGit` reaches `prepareReview` and the reviewer's prompt.
- How the probe's answer is carried from the first probe to the advice step.
- Where in `docs/internals.md` the paragraph goes.
- If the tests need a field on the spawn record, `hooks/lib/regtypes.ts` is in scope for it; say in the hand-back what was added.
- Show by a test or by a grep named in the hand-back that every reader of the verdict row's first line (the verdict tool, the state section) still reads the attempt and the budget from a line that holds the new words. If a reader in a forbidden file breaks, stop and send an amend.

## Not in this card

- Replacing a git verdict when the worker's report arrives later (it would re-open an attempt whose review may be running; its own card if wanted).
- Judging a worker that was not asked for its report, a spike, a replay, or a task with no worktree.
- Any change to `dispatch <id> --verify <sha>`, to the no-report advice, or to the ask itself.
- Counting tracked files only: the probe's meaning of clean is kept.
- Making `gitVerify` unconditional: that is decided after ten such verdicts are on record.

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. `tests/gitverify.test.ts` (new, engine), with `early` naming `reportAsk` and `gitVerify`: a briefed background worker is asked once, ends again with plain text, its worktree is clean with one commit past the base; the verdict row's first line holds `judged from git, no report` in both forms of the row, the verifier ran at that commit, and no call of the main assistant was needed for it.
- In that test the attempt's number and the task's attempt count are the same before and after, the attempt's record carries `judgedFrom: 'git'` and no `verify` or `work-present` record is written, and the ledger row that carries the verdict has `judgedFrom: 'git'` and `reportAsked: true`.
- The same worker with an uncommitted path in its worktree: the no-report row is written as today and holds the line `note: uncommitted changes in the worktree; not judged from git`; no `judgedFrom` on the ledger row. A test shows it.
- Without `gitVerify` in `early` (with `reportAsk` named): the no-report row is written as it is after the card before this one, with no new line. With `gitVerify` named and `reportAsk` not: nothing is judged from git. A test for each.
- No commit past the base, a head already judged, or a head that is only a rebase of the last consistent attempt: today's path, with no new line. A task whose brief says `repo=here` or `repo=none`, a spike, a replay and an ad hoc spawn are never judged from git. A test shows the no-commit case and the `repo=here` case.
- With the review option `on-frontier` and a standard-tier worker, a consistent verdict judged from git asks for a review, and the same worker's consistent verdict from a report line does not. With review `off` neither does. A test shows the three.
- The reviewer's prompt for a verdict judged from git holds the note given under Decided directly above the worker's text. A test shows it. `tests/node/recheck.node.mjs` and `tests/node/reviewhandback.node.mjs` are not in scope and pass unchanged.
- A verdict judged from git that is refuted on the gate gives today's advice for a refuted attempt (resume the same worker), and the attempt is counted as any failed attempt is. A test shows it.
- A report line handed back later by the same worker at the judged commit changes nothing (the verdict stands, no row is added); one at a newer commit is a resume attempt as it is today for any judged attempt. A test shows both. No `replaces` field is written.
- `tests/node/gitverify.node.mjs` (new, node) checks: `verdictLine` with `fromGit` holds `attempt=1/2 (judged from git, no report)` and without it is unchanged; `quietLine` with `fromGit` holds the clause ` · judged from git, no report` directly before ` · next=`, and without it is unchanged; `probeWork` on a tree with uncommitted paths answers with `dirty: true` and on a clean tree with no commit ahead has no `dirty` key; the parsing function of `hooks/lib/early.ts` keeps `gitVerify` with no error.
- The probe's git commands run once per judged hand-back: a hand-back judged from git, and one that falls back to the no-report path, each run `git status --porcelain` in the worktree once. A test counts the calls.
- `dispatch <id> --verify <sha>` as the main assistant runs it behaves as before: its tests in `tests/` pass unchanged, and its refusal while the attempt's agent is still running is unchanged.
- No existing test is deleted, weakened or inverted except one: in `tests/verify.test.ts`, the test that compares the whole answer of `probeWork` for a dirty tree gains `dirty: true` in its expected value. If `tests/node/early.node.mjs` pins the list of known names, it gains `gitVerify` and the hand-back says so.
- `docs/configuration.md`: the `early` row's list of known names gains the `gitVerify` text given under Decided. No other line of that file changes.
- `docs/internals.md` gets the paragraph described under Decided, and `CHANGELOG.md` holds the entry given under Decided under `## Unreleased`, `### Added`. No other line of `CHANGELOG.md` changes.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 2,500 bytes; the hand-back says what the added bytes are.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/gitverify.test.ts: a worker asked once for its report that ends again with none, on a clean worktree one commit past the base, gets a verdict row whose first line holds judged from git, no report
- Red test: failed before the change (.delegation/MOD-548/red-2.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2656 pass, 0 fail, 1484 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2602 pass, 0 fail, Ran 2602 tests across 141 files. [104.50s] · 1.7 min · verify pass reused at merge
- Test files changed: 3 (tests/gitverify.test.ts, tests/node/gitverify.node.mjs, tests/verify.test.ts); tests added: 29
- Worker ran:
  - the full gate listed above, plus the red run on the pre-change tree.
- Attempts: 2

## Review

Brain review (Fable 5.2): read every changed line of hooks/lib and hooks/register.ts at 5689943 and the test-only diff at 5cd77c2. The git-judge block in finalizeOnce runs only for a briefed build worker that was asked for its report on this attempt and stayed silent; a dirty tree, a head already judged and a head that is only a rebase of the last consistent attempt all keep today's no-report path. A verdict judged from git is always reviewed unless review is off, and the reviewer is told there is no report text. Attempt 1 was refuted by the review on one missing test (review off with a report line); attempt 2 added it and dropped an option the next card removes. Gates at 5cd77c2: validate 0, node 2656, typecheck 0, engine 2602. hooks/register.ts 690,715 to 693,092 bytes.
