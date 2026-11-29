---
id: MOD-435
title: "A worker whose turn ends while its own background run goes on is held, not judged no-report; and a next=review row whose stand-in line the mod cannot act on answers with the reviewer's spawn block"
domain: mod
tier: standard
status: merged
issue: 626
scope: [hooks/register.ts, hooks/lib/reviewspawn.ts, hooks/lib/waitstate.ts, CHANGELOG.md, tests/node/*.mjs, tests/*.test.ts]
forbid: [hooks/lib/workpane.tsx, hooks/templates/**, .claude-plugin/**, .chassis-delegation.json, docs/**, tests/harness.ts]
red_test: "an engine test: with reviewSpawn mod, a next=review verdict whose held block is gone and with no reviewer in flight answers the verdict tool with the reviewer's spawn block, not the stand-in line"
gate: validate, node, test, typecheck
budget: 2-attempts
spend: 10
---
## Why

On MOD-434 (reviewSpawn mod), the worker ran the engine suite in the background and its turn ended while the suite still ran. The engine's notification said it was waiting on its own background work and would hand back when that finished. The mod judged that turn no-report. Minutes later the worker's SubagentHandback arrived and the mod judged the attempt consistent, next=review, and the row carried the stand-in line `review: call the verdict tool with task=MOD-434: the mod starts the reviewer…`. Every verdict call then returned the same row and started nothing, and so did `dispatch verify=<sha>`; merge refused on next=review. The brain had to switch reviewSpawn to brain, re-verify and make the reviewer's Agent call by hand (#626).

## Before you start

Read, in hooks/register.ts: `reviewViaMod` and `runVerdict` (the verdict tool), `heldSpawn`, the part of `finalizeOnce` that builds `reviewBlock` and `byMod` and stores `verdictSpawn`, the turn.complete branch commented `MOD-99 (#161)` (`saysWaiting`, `noteWait`), and the tool.call branch for `SubagentHandback`. Read hooks/lib/reviewspawn.ts whole and tests/review.test.ts for how a review is driven in an engine test. Find out, with a test, why `reviewViaMod` returned undefined on the late hand-back and on the verify path (most likely: the held block was stored on one spawn record and looked for on another, or the no-report judge cleared it); say what you found in a `choice:` line.

## Design

1. **Never a dead end.** When the verdict tool reads a judged row with next=review under reviewSpawn mod, and `reviewViaMod` can neither start a reviewer (no held block) nor find one for the attempt, the tool answers with the row followed by the reviewer's spawn block, built as `finalizeOnce` builds it for reviewSpawn brain, plus one line `note: the mod could not start the reviewer (<reason>); make this Agent call` — the same shape `spawnFailedAnswer` gives today. The `dispatch verify=<sha>` path gets the same: a verify whose row would carry the stand-in line, where the mod then cannot start the reviewer, shows the block.
2. **Fix the cause** you found in Before you start, so that on a late hand-back (a no-report judge followed by a consistent one for the same attempt) and on a verify re-judge, one verdict call starts the reviewer and returns both rows, as it does for an ordinary hand-back.
3. **A turn that ends on its own background work is held.** When a briefed background worker's turn completes with no report line while the engine still lists background work of its own running (read it from what the engine gives the turn.complete event or `$.agent` for that agent; do not match words in the worker's text beyond what `saysWaiting` already does), the mod treats it as the MOD-99 waiting case (`noteWait`), not a no-report hand-back. When the engine gives no such signal, behaviour is unchanged.
4. **CHANGELOG.md:** under `## Unreleased`, add a `### Fixed` line (the section exists; append to it): `- **A worker whose turn ends while its own background run goes on is held, not judged no-report; with \`reviewSpawn\` set to \`mod\`, a late hand-back starts the reviewer, and a verdict the mod cannot start a reviewer for carries the reviewer's spawn block.** (MOD-435, #626)`

## Tests

Red first. Each test name starts `MOD-435 `.
- Engine (in tests/review.test.ts or a new tests/*.test.ts): reviewSpawn mod, a consistent next=review attempt whose stored record holds no block and no reviewer in flight: the verdict tool's answer carries the reviewer's Agent spawn block and the note line, not the stand-in line.
- Engine: reviewSpawn mod, a no-report hand-back then a consistent SubagentHandback for the same attempt: one verdict call starts the reviewer (the test's agent spawn sees a review-of prompt).
- Engine or node: a background worker's turn that completes with no report while its own background work runs is noted as waiting, and no no-report row is written; with no such signal, the no-report row is written as today.
- Pure parts (any new helper in reviewspawn.ts or waitstate.ts) get a node test.

## Left to you

Where the engine's "still has background work" signal is read (event field or agent list), and the cause fix in Design 2. If the engine gives no signal at all for Design 3, say so in a `choice:` line, leave Design 3 out, and keep Designs 1, 2 and 4.

## Done when

- The tests above exist, failed before the change and pass.
- `node bin/typecheck.mjs .` in your worktree exits 0.
- validate, node, test and typecheck gates are green.

## Testing

- Planned: an engine test: with reviewSpawn mod, a next=review verdict whose held block is gone and with no reviewer in flight answers the verdict tool with the reviewer's spawn block, not the stand-in line
- Red test: failed before the change (.delegation/MOD-435/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 19 s · verify pass reused at merge
- Gate node: pass · 2350 pass, 0 fail, 1253 skipped (engine tests: claude plugin test runs them) · 29 s · verify pass reused at merge
- Gate test: pass · 2377 pass, 0 fail, Ran 2377 tests across 112 files. [334.24s] · 5.6 min · verify pass reused at merge
- Gate typecheck: pass · 23 s · verify pass reused at merge
- Test files changed: 3 (tests/latereview.test.ts, tests/node/reviewspawn.node.mjs, tests/node/waitwords.node.mjs); tests added: 12
- Worker ran:
  - engine test, a no-report turn with a non-matching parent or a finished child -> still judged no-report, no wait row
  - verbosity line and silent, a no-report hand-back then a consistent one -> one reviewer started at each
  - could not run the live Design 3 signal on a real engine (the harness lists agents with `parentId` set by hand), so whether a real engine fills `parentId` for th

## Review

Brain review (Opus 5.5): read the whole source diff. The verdict tool no longer dead-ends: when the mod can neither start nor find the reviewer, unstartedReview rebuilds the reviewer's block through prepareReview and answers with row, block and note, or with a dispatch-verify note when the record is gone. The cause found is the verify path: the verify wrote its held block on its own record while the verdict tool read the worker's; mirrorVerifyReview copies it across for a mod-started review only. The late hand-back case passed on the old code, so the MOD-434 dead end most likely came from the verify re-judge or another path the fallback now covers. Design 3 reads $.agent.list parentId (the engine types carry parentId), so it catches a worker's own background agents but probably not a background shell such as an engine suite run with run_in_background, which was the MOD-434 case; that stays on saysWaiting. Reviewer: 17 confirmed, 0 refuted, 4 unverifiable, 1 misreported (who sets parentId in the tests). This card's own review was started by the mod and returned both rows in one verdict call.
