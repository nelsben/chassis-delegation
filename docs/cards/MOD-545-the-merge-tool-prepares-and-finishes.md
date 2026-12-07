---
id: MOD-545
title: The merge tool prepares and finishes a task in the repo it was dispatched into, and records it in the session that dispatched it
domain: mod
tier: standard
status: merged
issue: 784
scope: [hooks/register.ts, hooks/lib/mergecmd.ts, hooks/lib/targets.ts, hooks/lib/regtypes.ts, tests/merge.test.ts, tests/node/mergerepo.node.mjs, tests/node/targets.node.mjs, docs/contracts.md, docs/review-and-merge.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, hooks/lib/repoconfig.ts, tests/crossrepo.test.ts, tests/allow.test.ts]
red_test: tests/merge.test.ts: a merge for a task whose worktree is in another clone prints the block with that clone's worktree path and remote
gate: validate, node, typecheck, test
budget: 3-attempts
spend: 10
---
## Why

A task can be dispatched into another local repo, and the verifier already runs there. The merge tool lists the worktrees of the session's own repo only, so for such a task it answers that there is no worktree and the card is landed by hand. This card makes the merge tool follow the task into its repo.

## Decided

Where the task's repo is read from:

- The store key that dispatch and the card tool already write for a task that names another repo (`K.taskRepo(id, <session root>)`, read today by `refOf` in `hooks/register.ts`). It outlives the worker and a reload. When it holds a path that is not the session's root, the merge runs there. When it holds nothing, the merge runs in the session's repo, as today.
- Nothing else is consulted: no ledger read, no spawn record, no scan of other folders.

What runs in the task's repo (called "the task's repo" below; its checkout is "that clone"):

- The worktree list, and every git command of `mergeCommand`, `mergePrepare`, `mergeFinish`, `mergeFinishGone` and `finishRecord` that names the session's root after `-C` today. Each names that clone. Commands that name the worktree are unchanged: the worktree is the one that clone lists.
- The checks that the main checkout is on the target branch and has no tracked change are made on that clone.
- Finish's fetch, pull, worktree removal and branch delete run in that clone. The session's own checkout is not pulled and not touched. On a release merge, the printed line that tells the person to pull the loaded plugin clone (`git -C <loaded clone> pull --ff-only`) is left out only when the loaded clone is the clone finish has just pulled, which for such a task is the task's repo; it is a line for the person, and finish runs no command from it.
- The remote owner and name in the block come from that clone's `origin`.
- The context the command allowlist checks the merge's writes against (`mergeCtx`) is built with that clone as its `root`. The allowlist file itself does not change. The other repo is made known to the allowlist the way a dispatch into it makes it known (`adoptRepo`), before the first command.

Whose config applies:

- The target branch (`baseRef`), the card folder, the gate map, the merge style, the leftover paths (`finishSkip`) and the merge-check map are the task's repo's own, read with `loadTarget`. `Target` gains the three it does not carry yet: `mergeStyle`, `finishSkip`, `mergeCheckMap`. Each is the value `mergeConfig` gives for that repo's file, so a repo with no config gets the defaults.
- Every other option the merge code reads stays the session's.

What stays with the session that dispatched the task:

- The files prepare writes under `.delegation/<ID>/` (the PR body, the gate output, the testing notes) and the path the block prints for the PR body.
- The ledger rows. The `merged` row already carries `root` and `route: 'tool'`. For such a task its `root` is the task's repo path; for a task of the session's own repo it stays the session's root, as today.
- The blocked cards. After such a merge, finish releases the blocked cards that waited on the task from the folder that holds the task's own card (the other repo's card folder when it has a config, the session's folder for that repo when it has none), and reads the list of finished tasks from the session's ledger, where the rows are. For a task of the session's own repo both are the session's, as today.
- The prepared-merge record (`K.mergePrep`) and its key.
- The attempt records are found as today (`loadAttempts` with the id already resolves through the same store key).

The card file, two cases:

- The task's repo has its own config: the card is in that repo's card folder (`targetCardsDir` gives it). It is handled exactly as a card of the session's repo is handled today, with that clone in place of the session's root: looked up there and in the worktree, checked for git-ignore there, written `status: merged` into the worktree and committed there, or marked in place when it is git-ignored there. Finish reads and cleans it in that clone.
- The task's repo has no config: the card is in the session's `.delegation/cards/<folder>/` (`targetCardsDir` gives it). Prepare marks it merged in place and commits nothing for it. The answer carries the clause `card kept in the session's folder: <path> marked merged`, built beside `cardKeptLocalClause` in `hooks/lib/mergecmd.ts`. Finish runs no `git show` and no `git clean` for it.

Issues:

- The issue view, the issue close and the parent line of `finishRecord` run for such a task only when that clone's `origin` has the same owner and name as the session's. Otherwise finish skips them, prints nothing about them and records the merge. The session's owner and name are read from the session's `.git/config` file, the way prepare reads the remote for the PR body: no git command names the session's repo.

The block and the answers:

- The block's lines are built by the functions that build them today, with that clone's worktree path, its remote owner and name, and its target branch. The finish line is unchanged.
- The `no worktree` line and the other refusal lines keep their words.

`CHANGELOG.md`, under `## Unreleased`, `### Fixed`:

~~~
- **The merge tool finds a task's worktree in another clone.** A task dispatched into another local repo is prepared and finished there, and its record is written to the session that dispatched it. Nothing needs changing. (MOD-545, #784)
~~~

## Left to you

- Whether the functions take the task's repo as a parameter, or one value that holds the root and the config view is passed down. New logic that is pure (which card case applies, the clause, whether the issue steps run) goes in `hooks/lib/mergecmd.ts` with node tests in `tests/node/mergerepo.node.mjs`; `hooks/register.ts` gets the calls.
- How the tests set the scene. `tests/merge.test.ts` has the helpers (`happy`, `files`, `mergeCmd`, `gone`, `onBranch`); `tests/crossrepo.test.ts` shows how a task in another repo is set up for dispatch and verify. Read it, do not change it.
- The names of new functions and fields other than those named above.

## Not in this card

- A target branch with no copy on the remote: the refusal stays (the next card).
- No change to the command allowlist.
- No change to dispatch, the verifier or the landing check.
- `--replay` for a task in another repo.

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes: in `tests/merge.test.ts`, with the task's repo recorded as a second clone and its worktree listed by that clone, `merge` prints the block whose push line names that clone's worktree path and whose `gh pr create` line names that clone's remote owner and name. Before this card the answer is the `no worktree` line.
- For that task every git command of prepare and of finish names the other clone or its worktree after `-C`, and none names the session's repo. A test checks the commands that ran.
- Finish for that task writes the `merged` ledger row to the session's ledger with `root` set to the other repo's path, and pulls in the other clone. A task of the session's own repo writes the row with `root` set to the session's root, as today; `tests/landsweep.test.ts` pins that row and passes unchanged.
- The card, case one: the other repo has its own config, so the card is in that repo's card folder. Prepare writes it with `status: merged` into the worktree and commits it there, as it does today for the session's repo. A test shows the commit command ran in that worktree.
- The card, case two: the other repo has no config, so the card is in the session's `.delegation/cards/<folder>/`. Prepare marks that file merged in place, commits nothing for it, and its answer holds `card kept in the session's folder: <path> marked merged`. Finish runs no `git show` and no `git clean` for it. A test shows both.
- The target branch, the merge style, the leftover paths, the gate map and the merge-check map used for that task are the other repo's own (`loadTarget`). A test with the other repo's config naming a target branch other than the session's shows the block's `--base`.
- `Target` in `hooks/lib/regtypes.ts` gains `mergeStyle`, `finishSkip` and `mergeCheckMap`, filled by `loadTarget` in `hooks/lib/targets.ts`. `tests/node/targets.node.mjs` checks the three for a folder with no config (the defaults).
- The issue close and the parent line run for that task only when the other repo's remote has the same owner and name as the session's. A test with a different remote shows no `gh` command ran and finish still records the merge.
- A task with no recorded repo behaves as before: every test that is in `tests/merge.test.ts` before this card passes unchanged, and the card adds tests only. `tests/crossrepo.test.ts` and `tests/allow.test.ts` are not changed and pass.
- `hooks/lib/allow.ts` is not changed. If a command the merge needs in the other repo cannot pass the allowlist without a change to that file, stop and send an amend that names the command.
- `docs/contracts.md`, under `Delegating into another repo`, gains one paragraph saying what the merge tool does for such a task (where it runs, whose config it reads, where the records go, the two card cases). `docs/review-and-merge.md` gains one sentence, after the paragraph that starts `The target branch is`, saying a task dispatched into another repo is prepared and finished there and pointing to that section.
- `CHANGELOG.md` gains the line given under Decided, under `## Unreleased`, `### Fixed`.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 3,400 bytes; the hand-back says what the added bytes are.
- In `tests/merge.test.ts`: a card beside the task's card in the other repo's card folder, blocked by the task and by a second task that the session's ledger shows merged, reads `status: queued` after finish, and the answer holds its `released:` line.

## Testing

- Planned: tests/merge.test.ts: a merge for a task whose worktree is in another clone prints the block with that clone's worktree path and remote
- Red test: failed before the change (.delegation/MOD-545/red-3.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2635 pass, 0 fail, 1422 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2536 pass, 0 fail, Ran 2536 tests across 138 files. [99.74s] · 1.7 min · verify pass reused at merge
- Test files changed: 3 (tests/merge.test.ts, tests/node/mergerepo.node.mjs, tests/node/targets.node.mjs); tests added: 13
- Attempts: 3

## Review

Brain review (Fable 5.2): read every added line of the source at 69360e6 across three attempts. The merge tool follows a task into the clone it was dispatched into: every git command of prepare and finish names that clone or its worktree, the config values come from that clone's own file, the records stay with the session, and the merged row's root is the task's repo. Two rulings made during review and written into the card: the printed loaded-clone pull line on a release merge is compared with the clone finish has just pulled (ruled right as built); the release of blocked cards reads the folder that holds the task's card and the session's ledger (a gap in the card, fixed in attempt 3 with one test). The session's origin is read from its .git/config, not by a git command. hooks/register.ts 682,887 to 685,880 bytes. Gates at the sha: validate pass, node 2635, typecheck clean, engine 2536.
