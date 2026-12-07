---
id: MOD-536
title: A merged card names the commit that was judged: the merge tool writes judged and patch into its frontmatter
domain: mod
tier: standard
status: merged
issue: 767
scope: [hooks/register.ts, hooks/lib/mergecmd.ts, tests/judgedcard.test.ts, tests/node/judgedcard.node.mjs, tests/merge.test.ts, docs/contracts.md, docs/review-and-merge.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/card.ts, hooks/lib/dispatch.ts, hooks/lib/attempts.ts, hooks/lib/landsweep.ts, hooks/types/**, README.md, docs/upgrading.md, docs/guide.md, docs/internals.md, docs/cards/**, docs/spikes/**, .claude-plugin/**, hooks/templates/**, bin/**, tests/harness.ts, tests/node/testingsection.node.mjs, tests/node/regsize.node.mjs]
red_test: tests/judgedcard.test.ts: after merge prepare the worktree card has status merged and a judged line with the 40-character sha the verdict judged
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

What decides a close must be readable from git. Today the card file the merge commits says only `status: merged`; which commit was judged is in the local ledger alone, which a second machine cannot see. Writing the judged sha and its patch id into the merged card makes the record of what was verified travel with the repo.

## Decided

- **Two frontmatter lines, written with `status: merged`.** `judged: <sha>` is the full 40-character sha of the commit the last `consistent` verdict judged. `patch: <id>` is that attempt's `patchId` (the card before this one records it); when the attempt record holds none there is no `patch` line. Both sit directly after the `status:` line.
- **The landed sha is not written.** A commit cannot name itself, and the rebase gives the work a new sha anyway. What landed is found from git by the landing check; the card says only what was judged.
- **Where it is written.** `markMerged` in `hooks/lib/mergecmd.ts` gains an optional fourth parameter, `judged?: { sha: string; patch?: string }`. With it, the two lines are written; lines of those names already in the frontmatter are replaced, never doubled. Without it the function returns exactly what it returns today, and existing `judged` and `patch` lines are left as they are.
- **Who passes it.** In `hooks/register.ts`, the two calls in the merge tool's prepare step that mark the card (the git-ignored root card, and the card written into the worktree and committed) pass it. The third call, which adds the Testing section to an already-merged card, passes none.
- **The full sha.** The verdict row holds the short sha the hand-back reported. The prepare step resolves it in the task's worktree with `git -C <worktree> rev-parse --verify --quiet <sha>^{commit}`, with a 15 second timeout. The command runs directly before the prepare step's `git -C <worktree> fetch origin`, and only when the task's last attempt is `consistent` and holds a sha. If that gives no 40-character sha, the card is marked merged with neither line and the merge goes on as today: this never refuses or delays a merge.
- **One assertion in `tests/merge.test.ts` changes, and nothing else in that file.** The test `happy path: the exact argv sequence, the merged card, the gate log, pr.md and the printed block` pins the whole list of commands of the prepare step. It gains the one `rev-parse` line, directly before the `fetch origin` line. Its stand-in does not answer that command, so the card it compares whole is unchanged. A second assertion in that file changes too: the test `unset baseRef: unchanged, no branch probe, no note` asserts that no command carries `--verify`, and the new read carries it. Its line becomes `expect(w.runs.some(r => r.argv.includes('--verify') && r.argv.some(a => a.startsWith('refs/')))).toBe(false)`, which still says no branch ref is probed.
- **The finish's card comparison.** `cardDiff` in `hooks/lib/mergecmd.ts` drops `status:` lines before it compares. It also drops a `judged:` line and a `patch:` line, but only inside the frontmatter (between the first two `---` lines); the same text in the body still counts as a difference.
- **Nothing reads the two lines when a brief is built.** The card reader skips keys it does not know, and that stays so: `hooks/lib/card.ts` and `hooks/lib/dispatch.ts` are not changed.
- **Docs.** `docs/contracts.md` gains two rows in the table under `### Card frontmatter`; `docs/review-and-merge.md` names the two fields in the step that starts `2. It copies`.

## Left to you

- The name of the fourth parameter's type and whether it is exported.
- How the frontmatter range is found in `cardDiff` (the file already finds it in `markMerged`).
- The wording of the two table rows and of the changed sentence.
- The stand-ins the engine test uses for the git commands.

## Not in this card

- No landed sha in the card, in any form.
- No change to the ledger rows, to the landing check, or to what the finish records.
- No reader of `judged` or `patch`: a later card reads them.
- No change to a card that is already merged.

## Changelog

Under `### Added` in `## Unreleased` (add the heading if it is not there):

`- **A merged card names the commit that was judged.** The merge tool writes `judged` (the full sha the verdict judged) and `patch` (its patch id, when recorded) into the card's frontmatter with `status: merged`, so the record of what was verified travels with the repo. Nothing needs changing. (MOD-536, #767)`

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. In `tests/judgedcard.test.ts`, after the merge tool's prepare step on a task with a consistent verdict, the card file written into the worktree has `status: merged`, a line `judged: <40 hex characters>` equal to the full sha of the judged commit, and, when the attempt record holds a `patchId`, a line `patch: <that id>`; with no `patchId` on the record there is no `patch` line.
- `tests/judgedcard.test.ts` also holds: (a) when the card file is git-ignored, the root card that the merge marks in place carries the same two lines; (b) when the judged sha cannot be resolved to a full sha, the card is marked merged with neither line, and the merge's answer is what it is today.
- `tests/node/judgedcard.node.mjs` covers the pure code in `hooks/lib/mergecmd.ts`: `markMerged` with the new fourth parameter writes `judged` and `patch` directly after the `status:` line; called again on its own output with other values it replaces the two lines and does not double them; called without the fourth parameter it returns exactly what it returns today and leaves existing `judged` and `patch` lines alone; `cardDiff` of a card and the same card with `judged` and `patch` lines in its frontmatter is empty, while a line `patch: x` in the card's body still counts as a difference.
- A card whose frontmatter holds `judged` and `patch` is read as before: `tests/node/judgedcard.node.mjs` checks that `parseCard` (`hooks/lib/dispatch.ts`, not changed) reads it without an error and that every field it returns for the card without the two lines has the same value with them. `hooks/lib/card.ts` and `hooks/lib/dispatch.ts` are not changed.
- The sha a card landed as is not written anywhere in the card file.
- `docs/contracts.md`: the table under `### Card frontmatter` gains two rows, `judged` and `patch`, each saying the merge tool writes it with `status: merged`, a person does not, and nothing reads it when a brief is built. No other line of that file changes.
- `docs/review-and-merge.md`: the numbered step that starts `2. It copies` says the copy carries `status: merged`, `judged` and (when recorded) `patch`. No other line of that file changes.
- `CHANGELOG.md` gains the one line given under Changelog below, under `### Added` in `## Unreleased`. No other line of that file changes.
- No file under `tests/` changes except the two new test files and the two assertions in `tests/merge.test.ts` named under Decided (the command list gains one line; the `--verify` assertion is narrowed to branch refs); every other assertion of that file, and `tests/node/testingsection.node.mjs`, `tests/mergecheck.test.ts` and `tests/mergedverdict.test.ts`, pass unchanged. If another existing test fails only because the prepare step now runs that one command, stop and send an amend that names the test and its file. No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 1,200 bytes; the added bytes are the read of the full sha and the two values passed to `markMerged`.

## Testing

- Planned: tests/judgedcard.test.ts: after merge prepare the worktree card has status merged and a judged line with the 40-character sha the verdict judged
- Red test: failed before the change (.delegation/MOD-536/red-2.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2624 pass, 0 fail, 1397 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2511 pass, 0 fail, Ran 2511 tests across 136 files. [107.18s] · 1.8 min · verify pass reused at merge
- Test files changed: 3 (tests/judgedcard.test.ts, tests/merge.test.ts, tests/node/judgedcard.node.mjs); tests added: 16
- Attempts: 2

## Review

Brain review (Fable 5.2): read every changed line of hooks/register.ts, hooks/lib/mergecmd.ts and the three docs files at bb01f28. markMerged writes judged and patch directly after status only when given its fourth parameter and replaces lines already there; cardDiff sets the two lines aside only inside the front matter; the prepare step resolves the full sha directly before the fetch, only for a consistent last attempt, and keeps only a 40-character answer, so a failed read never stops a merge. Two attempts: attempt 1 stopped, as the card told it to, on an existing test that asserts no command carries --verify; that was a miss in the card (the brain had checked for whole command lists only), ruled in attempt 2 by narrowing that assertion to branch refs. Gates: validate, node 2624, typecheck, engine 2511. hooks/register.ts 681,569 to 682,211 bytes.
