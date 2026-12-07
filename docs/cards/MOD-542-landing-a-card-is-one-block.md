---
id: MOD-542
title: Landing a card is one block: push, pull request, merge and branch delete in one line
domain: mod
tier: standard
tier_reason: many pinned block assertions in the engine tests and four docs pages, so no cheaper draw on the first attempt
status: merged
issue: 778
scope: [hooks/lib/mergecmd.ts, hooks/lib/gitguard.ts, hooks/register.ts, tests/merge.test.ts, tests/node/finishissue.node.mjs, tests/node/mergestyle.node.mjs, tests/finishissue.test.ts, tests/hooks4-store.test.ts, tests/gitguard.test.ts, docs/review-and-merge.md, docs/contracts.md, docs/configuration.md, docs/internals.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/lib/ghguard.ts, hooks/lib/repoconfig.ts, hooks/templates/**, docs/guide.md]
red_test: tests/node/mergestyle.node.mjs: landLine returns one line that holds the push, the pull-request create, the pull-request merge and the remote branch delete, in that order, joined with &&
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

Landing a card costs the brain five or six calls where three would do: prepare prints four lines that are run one by one, and finish prints a further line that deletes the remote branch. That last call is often skipped, and each skip leaves an agent branch on the remote. One joined line and a finish with nothing left to run fix both.

## Decided

Prepare's block (`hooks/lib/mergecmd.ts`, `hooks/register.ts`):

- `pushLines` is replaced by two functions in `hooks/lib/mergecmd.ts`:
  - `landLine(o)`, same input as `pushLines` today, returns one string: today's push line, today's `gh pr create` line, today's `gh pr merge` line (with the merge-style flag, as today) and `git -C <worktree> push origin --delete <branch>`, joined with ` && `, in that order.
  - `finishCommandLine(id)` returns `/delegation merge <id> --finish`.
- Prepare prints, in this order: the lead line, the fence with the one joined line inside it, and directly under the fence the plain line `then: /delegation merge <ID> --finish`.
- The name `publishLine` is taken: it is the `publish: git push -u origin <branch>` line of a target with no copy on the remote, and it stays as it is.
- A target with no copy on the remote is not changed by this card: `localLines`, `localLead` and the `publish:` line print as today, with the fast-forward merge line and the finish line inside the fence. Its tests in `tests/merge.test.ts` pass unchanged.
- The lead line is exactly: `remote: run this block as one call (the mod never pushes nor calls gh). If only its last step, the delete of the remote branch, fails, the merge is done: go on to finish.`

Finish's block:

- `finishLines` no longer returns the `git push origin --delete <branch>` line, for any target. Everything else it returns is unchanged and in today's order. Whether its `local` input stays is left to you.
- When `finishLines` returns no line, finish prints no fence and no lead line for it (the code already does this for a local target). When it returns at least one line, the block prints as today.
- Finish itself is not changed in what it reads: it never reads the remote branch, so a branch already deleted by the joined line changes nothing.

The record of a merge run by hand (the hook in `hooks/register.ts` marked MOD-35, which reads a Bash command with the merge reader in `hooks/lib/gitguard.ts`):

- It must find the task's branch in the joined line and record the merge once, as it does for the lone `gh pr merge` line today. If the reader already does, only the test is added.
- The brain's git guard must let the joined line through as it lets the four lines through one by one today. If it already does, only the test is added. A joined line whose delete names the default branch is still refused.

The texts:

- `docs/review-and-merge.md`, `docs/contracts.md`, `docs/configuration.md` and `docs/internals.md`: each place that shows prepare's four-line block, or says finish prints the line that deletes the remote branch, is rewritten to the new form. Nothing else in those files changes. The hand-back lists each place changed.
- The description of the `merge` tool in `hooks/lib/mergecmd.ts`: `returns the push/PR block to run verbatim` becomes `returns one line that pushes, opens the PR, merges it and deletes the remote branch, to run as one call`, and `returns the remote cleanup (and release) lines` becomes `returns any lines left to run (a failed issue close, the release lines)`.
- `docs/review-and-merge.md`, the numbered checklist: the push, PR create, PR merge and delete-the-branch steps become one step that shows the joined line; the finish step follows it; the later steps are renumbered. The sentence `The answer ends `<ID> merged at <sha>`` moves to the finish step.
- `docs/contracts.md`, the table row that starts `| Merge finish, close of the parent`: `closes nothing An epic` becomes `closes nothing. An epic` (a full stop the card before this one left out).
- `CHANGELOG.md`, under `## Unreleased`, `### Changed`:

```
- **Landing a card is one block.** `merge` prints a single line that pushes the branch, opens the pull request, merges it and deletes the remote branch; run it as one call, then finish. The separate delete line after finish is gone. (MOD-542, #778)
```

Existing tests that pin the old lines (they change to the new form; nothing else in those files does):

- `tests/node/finishissue.node.mjs` and `tests/merge.test.ts`: every expected `finishLines` result or finish block that holds `git push origin --delete <branch>` loses that line; one that held only that line now expects no block.
- `tests/node/mergestyle.node.mjs` and `tests/merge.test.ts`: every expected prepare block of four lines becomes the one joined line plus the `then:` line under the fence. In `tests/merge.test.ts` about seven tests assert that the first line of the block is the push line (`blockOf(out)[0]`), and one compares the whole four-line block: each asserts the same thing of the joined line. The `MOD-319` describe in `tests/node/mergestyle.node.mjs` reads the merge line out of `pushLines`: it reads the merge term of `landLine`.
- Any other existing test that pins one of these lines: change it the same way if its file is in scope; if not, stop and send an amend for that file.

## Left to you

- Whether `remoteBlock` gains a parameter for the line under the fence or prepare adds that line itself.
- In which existing test files the two reader tests (the merge reader, the git guard) go: the files that already test them.
- `docs/upgrading.md` is forbidden on purpose: it still shows the old block in its notes for past releases, and the note for this change is written by the release card.

## Not in this card

- No check of the pull-request text for private names (a later card).
- No offer of GitHub's delete-on-merge setting.
- No change to the merge style option, to what finish reads, or to the issue closes.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms).

## Done when

- The red test passes. In `tests/node/mergestyle.node.mjs`, `landLine` from `hooks/lib/mergecmd.ts` returns one string with no newline: the push, the `gh pr create`, the `gh pr merge` and `git -C <worktree> push origin --delete <branch>`, in that order, joined with ` && `; the merge-style flag (`--rebase`, `--merge`, `--squash`) is on the merge term.
- An engine test in `tests/merge.test.ts` shows prepare's output: exactly one line inside the fence, the lead line the card gives word for word, and the line `then: /delegation merge <ID> --finish` directly under the fence, outside it.
- `finishLines` in `hooks/lib/mergecmd.ts` never returns a `git push origin --delete` line; `tests/node/finishissue.node.mjs` shows it for a plain finish, a finish with a failed close and a release.
- An engine test in `tests/merge.test.ts` shows a finish with nothing failed and no release: no fence and no `remote:` lead line in its output, and the landing is recorded as today.
- An engine test in `tests/merge.test.ts` shows a finish with a failed close or a release: the block prints with the remaining lines in today's order.
- A test in the file that already tests the merge reader of `hooks/lib/gitguard.ts` shows it finds the branch in the joined line, and an engine test in `tests/hooks4-store.test.ts` shows the joined line run by hand records the merge once.
- A test in `tests/gitguard.test.ts` shows the brain's git guard passes the joined line for an agent branch and refuses a joined line whose delete names `main`.
- `docs/review-and-merge.md`, `docs/contracts.md`, `docs/configuration.md` and `docs/internals.md` show the one joined line and the `then:` line wherever they showed the four-line block, and no longer say finish prints a delete line. `CHANGELOG.md` carries the `### Changed` entry the card gives.
- No file outside `docs/upgrading.md`, `CHANGELOG.md` entries of past releases, `docs/cards/**` and `docs/spikes/**` still shows the four-line prepare block or a delete line printed by finish.
- No existing test is deleted, weakened or inverted except the ones this card names: tests that pin the four-line prepare block or the delete line in finish's block. The hand-back lists each by file and name.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It may grow by up to 500 bytes: the longer lead line and the `then:` line.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/mergestyle.node.mjs: landLine returns one line that holds the push, the pull-request create, the pull-request merge and the remote branch delete, in that order, joined with &&
- Red test: failed before the change (.delegation/MOD-542/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2728 pass, 0 fail, 1537 skipped (engine tests: claude plugin test runs them) · 11 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2657 pass, 0 fail, Ran 2657 tests across 145 files. [110.65s] · 1.8 min · verify pass reused at merge
- Test files changed: 5 (tests/gitguard.test.ts, tests/hooks4-store.test.ts, tests/merge.test.ts, tests/node/finishissue.node.mjs, tests/node/mergestyle.node.mjs); tests added: 11
- Worker ran:
  - ran `landLine` through the real `mergeTargets` and `gitWrites` code in the unit tests, with the default rebase style and with squash -> branch found once, no PR
  - the engine suite was run once in the foreground, no re-run needed -> 2657 pass, 0 fail

## Review

Brain review (Fable 5.2): read every changed line of hooks/, docs/ and CHANGELOG.md at fe634c1. landLine joins the push, the pull-request create, the merge and the delete of the remote branch with && into one line; prepare prints it in one fence under the new lead (REMOTE_LEAD), with the finish command as a plain then: line under the fence. finishLines no longer returns the remote delete line for any target and no longer takes local. The local-target block is unchanged. The reader and the guard in hooks/lib/gitguard.ts needed no change and three new tests show the joined line read and guarded. The merge tool's description, the review-and-merge checklist (5 Land, 6 Finish, 7 Release extras), the mergeStyle row, the contracts full stop and the changelog entry are as the card gives them. register.ts imports the function as landedLine because it already holds a landLine of its own. The hand-back named the wrong MOD-236 test as changed (the review's one misreported row); the changed one is the test of a rebase that changes nothing but the card file. One Sonnet attempt; review 31 confirmed, none refuted. Gates: validate 0, node 2728, typecheck 0, engine 2657. hooks/register.ts 699,610 to 699,696 bytes.
