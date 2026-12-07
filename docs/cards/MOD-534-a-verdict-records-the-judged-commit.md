---
id: MOD-534
title: A verdict records the judged commit's patch id, and the landing check uses it once the commit is gone
domain: mod
tier: standard
status: merged
issue: 765
scope: [hooks/register.ts, hooks/lib/allow.ts, hooks/lib/attempts.ts, tests/patchid.test.ts, tests/node/patchid.node.mjs, docs/configuration.md, docs/internals.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, hooks/lib/gates.ts, hooks/lib/mergecmd.ts, hooks/types/**, README.md, docs/upgrading.md, docs/guide.md, docs/cards/**, docs/spikes/**, .claude-plugin/**, hooks/templates/**, bin/**, tests/harness.ts, tests/allow.test.ts, tests/node/regsize.node.mjs]
red_test: tests/patchid.test.ts: a consistent verdict on a real commit writes a ledger row with a 40-character patchId
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

The landing check can find a card that landed as a rebased copy, by comparing patches, only while the judged commit is still on disk. Once that commit is pruned nothing can be compared and the card looks as if it never landed. Recording the commit's patch id at the verdict lets the check still find it.

## Decided

- **What is recorded.** At a verdict, when the verdict is `consistent` and the report's sha names a commit that exists, the mod records `patchId`: the stable patch id of that one commit, 40 hex characters. It goes on the verdict's ledger row and on the attempt record.
- **How it is worked out.** Two git commands, the second fed from the first through the command runner's `stdin`: one that prints the commit's patch, then `git patch-id --stable`, which reads that patch and prints `<patch id> <commit>`. Both are run as every other git command of a verify is run, with `-C <the task's worktree>`. The first comes from the read-only git commands the allowlist already passes (`diff-tree`, `log`). When the first prints nothing, the second is not run.
- **The allowlist gains one shape.** `hooks/lib/allow.ts` passes `git -C <folder> patch-id --stable`: after the folder flag, which the allowlist reads as it does for every git command, exactly the two words `patch-id --stable` and nothing else. It reads its input and writes nothing. This file is forbidden to every other card; this card changes it for this one shape only.
- **It never changes or delays a verdict.** Each of the two commands has a timeout of 10 seconds. A refusal, a failure, a timeout, an empty patch or output that is not a 40-hex id leaves the field off and writes one debug line. The verdict word, `next` and every other field are what they would be without this card. A verdict that is not `consistent` runs neither command.
- **The landing check uses it only when the commit is gone.** In `retireProbe`, and only for a row whose record holds a `patchId` and which the ancestry route and the patch route did not find landed: the check asks whether the judged sha still names a commit in the task's repo (`git rev-parse --verify --quiet <sha>^{commit}`). A row whose record has no `patchId` runs exactly the commands it runs today, in the same order; so does a row one of the two routes already found. When the commit is gone, the check lists the patch ids of the commits on the target from one hour before the verdict to thirty days after it and looks for an equal id. A match is a landing by the patch route (`picked: true`), and the matching commit is the sha it landed as. When the commit is on disk the window commands are not run. "The target" is the ref `landingTarget` gives for the task's repo (the card before this one built it), and the window is read in that repo, so a task for another local repo is looked for on that repo's target.
- **The window read is bounded.** No merge commits, at most 300 commits, a timeout of 20 seconds for each of its two commands (the log of patches on the target in the window, then `git patch-id --stable` fed from it, which prints one line per commit). A refusal, failure or timeout means the route gives no answer this time; it is never an answer of "not landed". The command runner does not say when the host cut an output short; a patch cut at its end gives a patch id that equals nothing, so the worst case is a match that is missed, never a false one.
- **The matching sha is returned, not yet written.** `retireProbe`'s result gains an optional `landedSha` for this route. Writing it to the `accept` row is the next card.
- **Pure parts live in `hooks/lib/attempts.ts`:** the parse of one output line of `git patch-id` and the match of a recorded id against the lines of the window. `AttemptRecord` gains an optional `patchId`.
- **Old rows have no `patchId` and get none.**

## Left to you

- The exact git commands, within "stable patch id of the one commit" and "commits on the target in the window, newest first, no merges, at most 300". Run them by hand on a real commit in the worktree before writing the stand-ins, and quote them in the hand-back.
- A size above which the commit's patch is not read, within "a failure leaves the field off".
- Where in the verify path the two commands run, within "after the sha is known to name a commit and before the row is written".
- How the record's `patchId` and the time of the verdict reach `retireProbe`.
- If an existing engine test fails only because it lists every command a verify ran, do not weaken it: end your turn with `[[amend v=1 scope+=<that test file> reason=lists the commands a verify ran]]` and wait for the grant.

## Not in this card

- No `route`, `landedSha` or `root` on the `accept` row (the next card).
- The set of rows the check looks at does not change (the next card).
- The card file gains nothing (two cards on).
- No other allowlist shape, and no change to how the allowlist reads `-C`.

## Changelog

Under `### Added`:

~~~
- **A verdict records the judged commit's patch id.** The landing check uses it to find a card that landed as a rebased copy after the judged commit itself was pruned. The command allowlist gains one read-only shape for this, `git patch-id --stable`. Nothing needs changing. (MOD-534, #765)
~~~

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. In `tests/patchid.test.ts`, a hand-back whose sha names an existing commit and whose verdict is `consistent` leaves a verdict row in the ledger with `patchId`, 40 hex characters, equal to what the stand-in for `git patch-id --stable` printed; the attempt record in the store has the same `patchId`.
- `tests/patchid.test.ts` also holds: (a) when either of the two commands fails, is refused, times out or prints nothing usable, the verdict row is written as today with no `patchId` key, and the verdict word and its `next` are unchanged; (b) a verdict that is not `consistent` runs neither command; (c) in the landing check, with the judged commit absent from the repo and a `patchId` on the record, a commit on the target inside the window whose patch id is equal retires the row; (d) with the judged commit present, the window commands are not run; (e) a row whose record has no `patchId` runs no `rev-parse` of `<sha>^{commit}` and no window command; (f) when the commit's patch comes back empty, `patch-id` is not run.
- `tests/node/patchid.node.mjs` covers the pure functions added to `hooks/lib/attempts.ts` (the parse of one `git patch-id` output line, and the match of a recorded id against a list of such lines, returning the matching commit's sha) and the allowlist: `checkArgv(['git', '-C', '<a folder>', 'patch-id', '--stable'])` is ok; `patch-id` with any other argument, with no argument or with a further argument is refused.
- `hooks/lib/allow.ts` gains exactly one shape: `patch-id --stable` after the folder flag, nothing else. No other line of that file's behaviour changes, and `tests/allow.test.ts` passes unchanged.
- `AttemptRecord` in `hooks/lib/attempts.ts` gains an optional `patchId` string. Old records and old ledger rows have none and get none.
- `docs/configuration.md`: the allowlist table gains one row for `git patch-id --stable` saying it reads its input only and is used to record and compare a commit's patch id. No other line of that file changes.
- `docs/internals.md`: the sentence block that lists the fields of a judged ledger line gains `patchId` (the stable patch id of the judged commit, on a `consistent` verdict whose sha names a commit; left off when it could not be worked out). No other line of that file changes.
- `CHANGELOG.md` gains the one line given under Changelog below, under `### Added` in `## Unreleased` (add the heading if it is not there, in the order Added, Changed, Fixed, Removed). No other line of that file changes.
- `tests/landtarget.test.ts`, `tests/owed.test.ts` and `tests/hooks4-store.test.ts` pass unchanged. They compare whole lists of the git commands the landing check and a verify run (among them: no `rev-parse` in the landing check when `baseRef` is unset, the exact `log` commands of the patch route, and the git commands run outside the worktree at a verify). The rules above are written so that none of those lists changes: the new verify commands carry `-C <worktree>`, and the landing check adds a command only for a record with a `patchId`.
- No file under `tests/` changes except the two new test files, and, only if an existing engine test fails because it lists every command a verify ran, that test, where the two new commands are added to its list and nothing else changes; the hand-back names each such test, and each needs an amend line first (see Left to you).
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 3,500 bytes; the added bytes are the record at the verdict and the window search in the landing check.
- The hand-back quotes the two commands as run by hand on a real commit of the worktree, with the line `git patch-id --stable` printed.

## Testing

- Planned: tests/patchid.test.ts: a consistent verdict on a real commit writes a ledger row with a 40-character patchId
- Red test: failed before the change (.delegation/MOD-534/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2598 pass, 0 fail, 1373 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2486 pass, 0 fail, Ran 2486 tests across 134 files. [93.77s] · 1.6 min · verify pass reused at merge
- Test files changed: 3 (tests/node/patchid.node.mjs, tests/patchid.test.ts, tests/verify.test.ts); tests added: 18
- Worker ran:
  - `claude plugin test` on the whole worktree before the change (red) and after (green) -> 3 fail, then 0 fail
  - the git commands by hand in the worktree, single commit and window form -> the ids matched, as quoted above
  - could not run the window search against a real pruned commit (no pruned commit available; covered by the stand-in tests only)

## Review

Brain review (Fable 5.2): read every changed line of hooks/register.ts, hooks/lib/allow.ts, hooks/lib/attempts.ts and tests/verify.test.ts at 59b97e5. A consistent verdict on a hex sha records the commit's stable patch id from two commands run with the worktree's folder flag; any failure, an empty patch or a patch over 2,000,000 characters leaves the field off with one debug line and changes nothing else. The allowlist gains exactly one shape (one folder flag, then `patch-id --stable`). In the landing check the commit-gone read runs only for a record that holds a patch id and that the ancestry and patch routes did not find landed, and only an exit of 1 starts the window search on the repo's own target; a window that gives no answer is never "not landed". One existing test changed, under an amend the mod granted: the ceiling on git processes in a clean verify went from 8 to 10 for the two new commands. The card had not named that test; a count ceiling is one more shape of pinned test to grep for. Known edge, accepted: a judged commit that is itself a merge commit would record the patch id of its nearest non-merge ancestor. Gates at the sha: validate, typecheck, node 2598, engine 2486. hooks/register.ts 674,647 to 678,062 bytes. Review: 15 confirmed, 0 refuted.
