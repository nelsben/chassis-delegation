---
id: MOD-517
title: A reviewer started for a card of another repo carries that repo on its spawn record, so its judged review marks the attempt record reviewed
domain: mod
tier: standard
status: merged
issue: 739
scope: [hooks/register.ts, tests/reviewrepo.test.ts, CHANGELOG.md]
forbid: [hooks/lib/**, hooks/templates/**, hooks/types/**, README.md, docs/**, .claude-plugin/**, tests/harness.ts]
red_test: tests/reviewrepo.test.ts: MOD-517 a review of a card for another repo, once judged, leaves the review record under that repo's key reading reviewed
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #739. When the reviewer starts, the hook in `hooks/register.ts` that writes the `kind: 'review'` attempt record saves it with `saveAttempts($, reviewRef, …)`, where `reviewRef = worker ?? marker.task`. For a card dispatched into another repo, `refOf` keys that under the other repo. The reviewer's `SpawnRecord`, written just after it, has no `repo`.

When the review is judged, the judging code calls `loadAttempts($, spawn)` and `saveAttempts($, spawn, records)` with that review spawn record. With no `repo`, `refOf` keys it under the session root. So `patchReview` finds no record to patch, an empty list is saved under the root's key, and the real review record stays `pending` for good.

The shared store holds 155 such records today. Each one holds its task open for 24 hours, and the review's verdict, spend and counts never reach the task's records.

## Before you start

Read these:
- In `hooks/register.ts`:
  - `refOf`, `loadAttempts` and `saveAttempts`.
  - The reviewer start: search `source: 'review',` near `purpose: 'review'`. Read the `rec: AttemptRecord`, `reviewRef` and `spawn: SpawnRecord` lines.
  - The review judging: search `patchReview(before, spawn.key`.
  - The `SpawnRecord` type's `repo` field (MOD-44).
- In `tests/reviewrepo.test.ts`: the `handBack` helper and the two `MOD-449` verdict-path tests. They dispatch `T-4` into `/other` with review on.
- In `tests/review.test.ts`: how a test completes a reviewer's turn with a `[[review v=1 …]]` line and has it judged.
- In `tests/harness.ts` (forbidden to you, read only): `w.store`, a `Map` of the store, and the `store` and `agentId` options of `world`.

## Design

1. **The reviewer spawn record gets the card's repo.** Where the reviewer's `SpawnRecord` is built, after `reviewRef` is set:
   - Compute `const reviewRepo = (await refOf($, reviewRef)).repo`. It is `''` when the card is the session root's.
   - Add `...(reviewRepo ? { repo: reviewRepo } : {})` to the spawn record.
   - This makes `loadAttempts($, spawn)` and `saveAttempts($, spawn, …)` at judging time read and write the same key the review record was saved under. Do not change the judging code.
   - `refOf(…).repo` is the trimmed path (no trailing slash). That is the form the key uses, so keep it as `refOf` gives it.

2. **Nothing else changes.**
   - Ledger rows go to the session root's ledger, as today.
   - The verdict text, the review brief and the worker's own records are unchanged.
   - No repair pass for records already stuck as `pending`: they stop holding their task after 24 hours and are pruned at 7 days.
   - If you find another reader of a review spawn's `repo` whose behaviour this changes, do not change that reader. Name it in your report as a choice you saw.

3. **CHANGELOG.md.** The file has no `## Unreleased` section since 0.9.80 shipped. Add one above `## 0.9.80 — 2026-11-30`: the heading `## Unreleased`, a blank line, `### Fixed`, a blank line, then this line word for word:

~~~
- **A review of a card dispatched into another repo marks its attempt record reviewed.** The reviewer's record carries the card's repo, so the judged review no longer leaves its attempt record `pending`, which held the task open for 24 hours, nor an empty task list under the session's own repo. (MOD-517, #739)
~~~

## Tests

`tests/reviewrepo.test.ts`. Add these after the `MOD-449` tests and reuse `handBack`, `OTHER`, `ROOT` and `T-4`:

1. **The red test:** `MOD-517 a review of a card for another repo, once judged, leaves the review record under that repo's key reading reviewed`.
   - Dispatch into `/other` with review on and `reviewSpawn: 'mod'` (as the first `MOD-449` verdict-path test does).
   - Hand back a consistent report and let the mod start the reviewer.
   - Complete the reviewer's turn with a `[[review v=1 task=T-4 attempt=1 sha=<the sha> confirmed=2 refuted=0 unverifiable=0 misreported=0]]` line, then call the verdict tool so the review is judged.
   - Assert that `w.store.get('delegation.tasks.T-4@/other')` holds a record with `kind: 'review'` and `verdict: 'reviewed'`, and no `kind: 'review'` record with `verdict: 'pending'`.
   - Assert that `w.store` has no key `delegation.tasks.T-4@` + `ROOT`.
   - If the harness gives the reviewer the same agent id as the worker, give them different ids the way `tests/review.test.ts` does. Do not change the harness.
2. **The spawn record:** in the same setup, the store's `delegation.spawn.<key>` record with `purpose: 'review'` has `repo: '/other'`.
3. **Own repo:** a card of the session's own repo (no `--repo`, no `taskRepo` entry) with review on. The reviewer's spawn record has no `repo` field, and the judged review record under `delegation.tasks.T-4@` + `ROOT` reads `reviewed`.

Run only `tests/reviewrepo.test.ts` yourself, in the foreground. The verifier runs the full suite.

## Done when

- The reviewer spawn record written where the reviewer starts (the SpawnRecord with purpose review in hooks/register.ts) carries repo when the card is for another repo: the repo that refOf gives for the same TaskRef the review attempt record is saved under, and no repo field when that is the session root.
- For a card dispatched into another repo with review on, after the reviewer hands back its review line and the verdict tool judges it, the task's attempt list under that repo's key holds the review record with verdict reviewed and the review counts, and no attempt list for the task is written under the session root's key.
- For a card of the session's own repo the reviewer spawn record has no repo field, as today.
- No other change in behaviour: the ledger rows, the verdict text and the review brief are as today, and no pass repairs records already stuck as pending (they age out).
- CHANGELOG.md has a new `## Unreleased` section above `## 0.9.80 — 2026-11-30` with a `### Fixed` heading holding the line given under Design item 3, word for word.

## Testing

- Planned: tests/reviewrepo.test.ts: MOD-517 a review of a card for another repo, once judged, leaves the review record under that repo's key reading reviewed
- Red test: failed before the change (.delegation/MOD-517/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 2534 pass, 0 fail, 1326 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2456 pass, 0 fail, Ran 2456 tests across 133 files. [105.27s] · 1.8 min · verify pass reused at merge
- Test files changed: 1 (tests/reviewrepo.test.ts); tests added: 3
- Worker ran:
  - scratch copy of the worktree holding only tests/reviewrepo.test.ts, run before the fix -> 2 fail, 6 pass (the red evidence above).
  - same scratch copy after the fix -> 8 pass, 0 fail.
  - grep for other readers of a review spawn's repo -> spawn.review returns early in the judging-time card repo lookup and in alreadyMerged, so judging is unchanged

## Review

Brain review (Opus 5.5): read the full diff. decideReview computes reviewRepo = refOf(reviewRef).repo, the key the review attempt record was saved under, and sets it on the reviewer SpawnRecord only when non-empty; judging code untouched. Three tests in reviewrepo.test.ts: other-repo review judged to reviewed under /other with no root key, the spawn record carries /other, own-repo has no repo and is judged under the root. CHANGELOG adds Unreleased/Fixed above 0.9.80. 3 files, in scope. Review 11 confirmed, 0 refuted; the two misreported rows are report wording (an orphan path the worker named that returns early for reviewers, and readers listed under tested instead of choice), not code. Accept.
