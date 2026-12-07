---
id: MOD-546
title: A target branch with no copy on the remote no longer stops a merge: the card lands on the local branch and the merge is recorded as local
domain: mod
tier: standard
status: merged
issue: 785
scope: [hooks/lib/mergecmd.ts, hooks/register.ts, tests/node/localbase.node.mjs, tests/node/landingref.node.mjs, tests/merge.test.ts, docs/configuration.md, docs/review-and-merge.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, hooks/lib/brain.ts, hooks/lib/setup.ts, hooks/lib/compaction.ts, tests/allow.test.ts]
red_test: tests/merge.test.ts: a merge onto a target branch with no copy on the remote prints a local block with a fast-forward line and no push line
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

When `baseRef` names a branch that exists only locally, the merge tool refuses and says to push the branch first. Verified work then cannot be recorded as merged and the task stays owed. This card lets the merge finish on the local branch, records that it was local, and prints the line that publishes the branch.

## Decided

The target:

- `mergeTarget` in `hooks/lib/mergecmd.ts` stops refusing a branch that exists only locally. For it the function returns the local branch name as both the ref to rebase onto and the target's name, and `local: true`. `localBaseLine` leaves with the refusal. Its other answers (unset, on the remote, a sha or tag with its note) are unchanged.
- `landingRef`, added to the same file by an earlier card for the landing check, keeps its answers. It may now be built on the new value.
- This applies to whichever repo the merge runs in: the session's, or the other repo of a task dispatched into one.

Prepare, for a local target:

- No `fetch`. The worktree is rebased onto the local branch. The changed-file listing and the test diff use the local branch where they use `origin/<name>` today. The card commit, the merge check and the gates are as for any target.
- The checks that the main checkout is on the target branch and has no tracked change stay.
- A failed read of the remote's address does not stop a local merge: nothing in the local block needs it.
- The merge style is not read: a fast-forward is the only way a local target is landed.
- The block has one git line and the finish line, in the form the remote block has as built:

  ~~~
  git -C <root> merge --ff-only agent/<domain>/<ID>
  ~~~

  Its lead line says that the target `<name>` has no copy on the remote, that nothing is pushed and nothing is forced, and that if the line refuses the target has moved: run merge again.
- The PR body file is still written (it is the record of what was merged); the block does not name it.
- `<root>` in that line is the repo the merge runs in: the session's root, or the task's repo for a task dispatched into another one (the value the merge code calls `repo` since the card before this one).
- When the main assistant runs that line, the existing hook that records a merge command run by hand writes its accept row for the task, as it does today for the block's `gh pr merge` line. That is not changed; finish still writes the `merged` row.
- The card in the main checkout. A fast-forward refuses when the branch brings a file that lies untracked in the checkout, and the task's card is such a file: untracked in the main checkout, committed as merged on the branch. So for a local target, when the merged card is committed in the worktree (not git-ignored, and not kept in the session's folder), prepare removes the untracked copy as its last step, after the gates and the merge checks have passed: it reads `git -C <repo> show <head>:<card path>` and, when that succeeds, runs `git -C <repo> clean -q -f -- <card path>`, the command finish runs for a remote target. Prepare has just committed that card's text, so nothing is lost. The answer's card clause gains `; its untracked copy in the main checkout is removed so the fast-forward can land it`. If the read or the clean fails, the block is still printed and one line is added: `note: <card path> is still untracked in the main checkout (<why>); remove it before the merge line`. A prepare that stops earlier (a gate fails) removes nothing.
- Finish for a local target says what happened: its first line has no `root card removed, ` clause (the card arrived with the fast-forward), and where finish stops on untracked files in the worktree, the line names the local branch where `origin/<name>` stands and does not say that a pull was done.

Finish, for a local target:

- No `fetch` and no `pull`.
- The landing is checked against the local branch: the ancestry check, and the search for a rebased twin, read `<name>` where they read `origin/<name>` today. The squash check is skipped.
- Not landed: today's not-landed answer, with the local branch name where `origin/<name>` stands. Nothing is removed.
- Landed: the card read and clean, the worktree removal and the branch delete run as today. The `merged` ledger row gains `local: true`. The issue close and the parent line run as today.
- The answer has no line that deletes a remote branch (none was pushed) and ends with:

  ~~~
  publish: git push -u origin <name>
  ~~~

- The path where the worktree is already gone (`mergeFinishGone`) follows the same substitutions.

The mod runs no fast-forward, no push and no forced command itself.

`docs/configuration.md`, the `baseRef` row, in place of the sentence that starts `A branch must be on origin`:

~~~
A branch with no copy on origin is merged locally: the merge tool prints a fast-forward line in place of the push and PR lines, records the merge as local, and prints the line that publishes the branch.
~~~

`docs/review-and-merge.md`, a new paragraph after the one that starts `The target branch is`:

~~~
When the target branch has no copy on origin, merge works on the local branch. It fetches nothing, rebases onto the local branch, and its block is one line, `git -C <root> merge --ff-only agent/<domain>/<ID>`, then the finish line. `--finish` checks the landing against the local branch, pulls nothing, writes the `merged` row with `local: true`, and ends with `publish: git push -u origin <name>`. Nothing is pushed or forced. If the fast-forward refuses, the target has moved: run merge again.
~~~

`CHANGELOG.md`, under `## Unreleased`, `### Changed`:

~~~
- **A target branch with no copy on the remote no longer stops a merge.** The merge tool lands the card on the local branch, records it, and prints the line that publishes the branch. (MOD-546, #785)
~~~

## Left to you

- The exact words of the block's lead line, within what Decided says it must say.
- Whether the local case is a flag passed down from `mergeCommand` or read from the target value at each use. Pure pieces (the local block's lines, the publish line) go in `hooks/lib/mergecmd.ts` beside the functions that build the remote block; `hooks/register.ts` gets the calls.
- How the tests answer the two probes: `onBranch` and `repoWith` in `tests/merge.test.ts` already do it for the refusal test this card replaces.

## Not in this card

- No line in setup's report or in the state section about the fault (the next card).
- No change to the command allowlist, and no command that forces or pushes.
- No change to the landing check or to dispatch.
- `docs/upgrading.md` (the release card carries the sentence).

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes: in `tests/merge.test.ts`, with `baseRef` naming a branch that only the local probe finds, `merge` prints a block whose one git line is `git -C <root> merge --ff-only agent/<domain>/<ID>`, followed by the finish line; the answer holds no `push`, no `gh pr create` and no `gh pr merge`.
- Prepare for that target runs no `fetch`, rebases the worktree onto the local branch name, commits the card and runs the gates as for any target. A test checks the commands that ran.
- Finish for that target runs no `fetch` and no `pull`, checks the landing against the local branch, removes the worktree and the branch, writes the `merged` ledger row with `local: true`, and its answer ends with the line `publish: git push -u origin <name>`. A test shows the row and the line. A merge onto a target that is on the remote writes the row with no `local`.
- Finish before the fast-forward was run answers with today's not-landed line, with the local branch name where `origin/<name>` stands today, and removes nothing. A test shows it.
- Prepare for a local target, with the card committed in the worktree: after the last gate, `git -C <repo> show <head>:<card path>` and then `git -C <repo> clean -q -f -- <card path>` run, and the answer holds the clause given under Decided. With a failing gate neither runs. With a git-ignored card neither runs. With the clean failing, the block is printed and the `note:` line is in the answer. A test for each.
- Finish for a local target: its first line holds no `root card removed`; with untracked files in the worktree its line names the local branch, holds no `origin/` and no `pull`. A test for each.
- `mergeTarget` in `hooks/lib/mergecmd.ts` returns `{ baseRef: <name>, def: <name>, local: true }` for a branch with no copy on the remote, and no `refuse`. `localBaseLine` is removed. `tests/node/localbase.node.mjs` is changed only where it pins the refusal (the tests that read `refuse` or `localBaseLine`): they now pin the new value. Its other tests pass unchanged.
- `tests/node/landingref.node.mjs`: the one test named `mergeTarget is unchanged: it still refuses a local-only branch` is replaced by one that pins the new value. Its other tests pass unchanged: `landingRef` gives the same answers as before.
- In `tests/merge.test.ts` the one test that pins the refusal for prepare and for `--finish` (it builds the `is a local branch with no copy on origin` line) is replaced by the tests above. Every other test in the file passes unchanged.
- No file under `hooks/` or `tests/` holds the words `is a local branch with no copy on origin` after this card. `CHANGELOG.md` keeps its older entry that describes the refusal: it is history. Cards under `docs/cards/` are not touched.
- The main assistant's own guards let the printed fast-forward line run: a test sends it as a Bash call of the main assistant and it is not refused. If a guard refuses it and the fix is in a forbidden file, stop and send an amend.
- `hooks/lib/allow.ts` is not changed. If a command finish or prepare needs for a local target cannot pass the allowlist without a change to that file, stop and send an amend that names the command.
- `docs/configuration.md`, in the `baseRef` row: the sentence that starts `A branch must be on origin` is replaced by the sentence given under Decided. `docs/review-and-merge.md` gains the paragraph given under Decided, after the paragraph that starts `The target branch is`.
- `CHANGELOG.md` gains the line given under Decided, under `## Unreleased`, `### Changed`.
- No existing test is deleted, weakened or inverted except the ones this card names.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 2,000 bytes; the hand-back says what the added bytes are.

## Testing

- Planned: tests/merge.test.ts: a merge onto a target branch with no copy on the remote prints a local block with a fast-forward line and no push line
- Red test: failed before the change (.delegation/MOD-546/red-2.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2636 pass, 0 fail, 1439 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2553 pass, 0 fail, Ran 2553 tests across 138 files. [105.75s] · 1.8 min · verify pass reused at merge
- Test files changed: 3 (tests/merge.test.ts, tests/node/landingref.node.mjs, tests/node/localbase.node.mjs); tests added: 20
- Worker ran:
  - the gate and the tests above, nothing live.
- Attempts: 2

## Review

Brain review (Fable 5.2): two attempts on Sonnet. Attempt 1 built the local-target route as carded; its review refuted one finish line that still named origin and a pull. The worker also raised that the printed fast-forward line refuses in real use, because the task's card lies untracked in the main checkout and is committed on the branch; checked against real git and confirmed, a gap in the card. Decided: for a local target, prepare removes the untracked copy as its last step (a read of the committed card, then the clean finish already runs), with a note line when either fails. Attempt 2 built that and fixed the finish wording; review 17 confirmed, 0 refuted. Source diff read in full; allow.ts unchanged; register.ts +1,757 bytes (limit 2,000). No live run of a local-target merge yet: owed after the next release.
