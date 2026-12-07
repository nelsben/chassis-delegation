---
id: MOD-535
title: The landing check covers every passed card with no closing record, and the accept row says how the landing was found
domain: mod
tier: standard
status: merged
issue: 766
scope: [hooks/register.ts, hooks/lib/landsweep.ts, hooks/lib/attempts.ts, tests/landsweep.test.ts, tests/node/landsweep.node.mjs, tests/landtarget.test.ts, docs/internals.md, docs/guide.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/mergecmd.ts, hooks/lib/compaction.ts, hooks/types/**, README.md, docs/upgrading.md, docs/configuration.md, docs/cards/**, docs/spikes/**, .claude-plugin/**, hooks/templates/**, bin/**, tests/harness.ts, tests/node/regsize.node.mjs]
red_test: tests/landsweep.test.ts: a passing verdict from an ended session whose commit is on the target gains an accept row with route ancestor after one sweep
gate: validate, node, typecheck, test
budget: 4-attempts
spend: 10
---
## Why

The landing check runs only for rows the live session still owes. A card that passed in a session that has ended is never looked at again and stays without a closing record for good. The accept row also does not say how a landing was found, which the first success measure of the design needs (landings by route, per repo).

## Decided

- **A closing record,** for this card, is an `accept` row or a `merged` row in the ledger for the task. A later card adds the other endings.
- **The set.** Every task (a task and its subtask count as one entry) in the ledger of the session's repo whose last judged row is `consistent` and which has no closing record. A judged row is a ledger row that carries `verdict` and is neither a spawn-event row (`event: 'spawn'`) nor a `review` row. Taken out of the set: a task whose later review row for that attempt has a `next` other than `accept`; a task with a spawn row newer than its last judged row (it is running again); rows of a replay. A `consistent` row whose review never ran stays in: whether its commit landed is a fact read from git.
- **Two parts of one sweep.** The rows the live session owes are checked first, exactly as today, at their fifteen-minute pace. Then up to twenty of the other tasks in the set are checked, in turn, from a cursor held in memory, so each task is reached before any is looked at twice. A reload starts the cursor again. Once the cursor has gone round the whole set and no landing was found on that round, the second part runs once an hour, not at every sweep; a landing found, or a task new to the set, returns it to every sweep. The round's state is held in memory with the cursor.
- **What the check reads for a task of the second part.** The values come from the task's last judged ledger row, not from the store: `sha`, `baseSha`, `root` (the repo the task works in), the verdict's time and `patchId`. They go to `retireProbe` as a live row's values do. Rows written by older versions lack some of them: a row with no `root` is checked in the session's repo, and a missing `baseSha`, `patchId` or verdict time is passed as undefined, as an old store record's is. The store is not read to decide anything; when the task's attempt record is still in the store it is marked retired as today, and when it is gone nothing is written to the store.
- **Nothing is stored for a task that is not found.** The sweep keeps, in memory only, the time it last looked at each task of the set (a later card prints it); entries for tasks no longer in the set are dropped.
- **A landing found writes the `accept` row as today (`how: 'merged'`), with three new fields:** `route` (`ancestor`, `patch` or `card`), `landedSha` and `root` (the repo it was found in). This holds for both parts of the sweep.
- **`route` and `landedSha` come from `retireProbe`.** It already returns `landedSha` for a pruned commit's match (the card before this one). It now returns it for the other routes too. The caller reads the route from the answer in the order `retirePatch` reads it: `ancestor` true gives `ancestor`; else `picked` true gives `patch`; else the card gives `card`.
  - Ancestor route: the judged sha.
  - Patch route, commit still on disk: the cherry-mark log that runs today prints the judged side's commits (`--right-only`), so it cannot name the commit on the target. After it has found the landing, and only then, the same command runs once more with `--left-only` in place of `--right-only`; `landedSha` is the sha of the first line marked `=`.
  - Patch route, commit pruned: as the card before this one left it.
  - Card route: `git -C <repo> log -1 --format=%H <ref> -- <card path>`, in the repo and on the ref the card was read from, run only when that card reads merged. When the card that reads merged is the working tree's and not the target's, the row has no `landedSha`.
  - Whenever the sha cannot be read the row is written without `landedSha`.
- **Two assertions in `tests/landtarget.test.ts` change, and nothing else in that file.** Both pin the list of `log` commands of a patch-route landing, which gains the second command. In the test `with baseRef set to another branch the cherry log still runs HEAD...sha, and a = mark with no > retires the row` the list of ranges holds the same range twice. In the test `(a) the patch route: not an ancestor of the target, but its patch is on it (a = mark, no >), run in that repo against origin/work` the list gains a second entry that differs from the first only by `--left-only`.
- **The other writers of a closing record say who wrote it.** The `accept` row written when the guard sees a merge command run by hand gains `route: 'hand'`. The `accept` row the verdict tool writes when it finds the sha on the target gains `route: 'ancestor'`, `landedSha` and `root`. The merge tool's finish writes a `merged` row, not an `accept` row: that row gains `route: 'tool'` and `root`; its `sha` is already the sha the card landed as, so it gains no `landedSha`. `/delegation accept` writes its row as today, with no `route`.
- **The sweep deletes nothing and closes no issue.** It writes ledger rows and, for a record still in the store, the retired mark.
- **Pure parts live in a new file, `hooks/lib/landsweep.ts`:** the set (from the ledger's rows) and the batch (from the set and the cursor). The ledger is read through the cached reader the sweep's file already uses, so the file is not read again on every sweep when it has not changed.

## Left to you

- How the cursor is kept, within "each task is reached before any is looked at twice".
- The names of the two pure functions and of the fourth parameter's type.
- How the engine test makes a sweep run: read `tests/owed.test.ts` and `tests/hooks4-store.test.ts` first.
- Whether `cardOnRef` returns the card's path with its text, or the path reaches the log command another way.
- If an existing engine test fails only because a sweep in it now also looks at a ledger row it wrote for another purpose, do not weaken it: end your turn with `[[amend v=1 scope+=<that test file> reason=a sweep now reads its ledger rows]]` and wait for the grant.

## Not in this card

- No new status word, no waiting list and no command (later cards).
- The card file gains nothing (the next card).
- `retirePatch`'s rule for what counts as merged does not change.
- The owed list, its texts and its fifteen-minute pace do not change.

## Changelog

Under `### Changed`:

~~~
- **The landing check covers every passed card, not only the live session's.** A card that passed in an earlier session and has no closing record is checked against its target, twenty cards at a sweep. An `accept` row now says how the landing was found (`route`), the sha it landed as and the repo; a `merged` row says `route: tool`. Nothing needs changing. (MOD-535, #766)
~~~

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. In `tests/landsweep.test.ts`, a ledger that holds a `consistent` verdict row written under another session id, with no `accept` and no `merged` row for the task, and a stand-in that answers the ancestry command with exit 0, gains after one sweep an `accept` row with `how: 'merged'`, `route: 'ancestor'`, `landedSha` equal to the judged sha and `root` equal to the repo root.
- `tests/landsweep.test.ts` also holds: (a) with thirty such tasks, one sweep runs the check for twenty of them and the next sweep for the other ten; (b) a task that has an `accept` row or a `merged` row is not looked at (no git command names its sha); (c) a landing found by the patch route writes `route: 'patch'` and, as `landedSha`, the sha the `--left-only` log marks `=`, and one found by the card read writes `route: 'card'` and, as `landedSha`, the sha printed by the log command for the card file on the target; (d) the `merged` row the merge tool's finish writes carries `route: 'tool'` and `root`; (e) the `accept` row written when the guard sees a merge command run by hand carries `route: 'hand'`; (f) an `accept` row written by `/delegation accept` has no `route` key.
- `tests/node/landsweep.node.mjs` covers the two pure functions in the new `hooks/lib/landsweep.ts`: the set (last judged row `consistent` and no closing record is in; a later review row for that attempt whose `next` is not `accept` takes it out; a spawn row newer than the last judged row takes it out; a replay's rows are skipped; an `accept` or `merged` row takes it out) and the batch (twenty at a time from a cursor, every task reached before any is looked at twice, a set of fewer than twenty is taken whole once per sweep).
- `acceptRow` in `hooks/lib/attempts.ts` takes an optional fourth parameter with `route`, `landedSha` and `root`, and adds only the ones given. Called with three parameters it returns exactly what it returns today.
- `hooks/lib/landsweep.ts` is pure: it takes no engine interface, imports nothing from `hooks/register.ts` and holds no module state.
- `docs/internals.md`: the bullet that starts `- An accept line,` lists the three new fields and their values (`route`: `ancestor`, `patch`, `card` or `hand`; `landedSha`; `root`), and says that a `merged` line carries `route: tool` and `root`, and that a task can have both lines, so a reader counts a task once. No other line of that file changes.
- `docs/guide.md`: the table row that starts `| Owed row retires itself |` gains one sentence: every other task in the repo's ledger whose last verdict passed and which has no `accept` or `merged` row is checked too, twenty tasks at a sweep. No other line of that file changes.
- `CHANGELOG.md` gains the one line given under Changelog below, under `### Changed` in `## Unreleased` (add the heading if it is not there, in the order Added, Changed, Fixed, Removed). No other line of that file changes.
- No file under `tests/` changes except the two new test files and the two assertions of `tests/landtarget.test.ts` named under Decided (see Left to you for the one other exception and its amend line). `tests/owed.test.ts`, `tests/hooks4-store.test.ts`, `tests/patchid.test.ts` and `tests/verify.test.ts` pass unchanged. No existing test is deleted, weakened or inverted except those two assertions, which gain an entry.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 4,000 bytes; the added bytes are the second part of the sweep, the route and sha on each row written, and the in-memory cursor and last-looked times.

## Testing

- Planned: tests/landsweep.test.ts: a passing verdict from an ended session whose commit is on the target gains an accept row with route ancestor after one sweep
- Red test: failed before the change (.delegation/MOD-535/red-4.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2613 pass, 0 fail, 1390 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2504 pass, 0 fail, Ran 2504 tests across 135 files. [99.24s] · 1.7 min · verify pass reused at merge
- Test files changed: 3 (tests/landsweep.test.ts, tests/landtarget.test.ts, tests/node/landsweep.node.mjs); tests added: 26
- Worker ran:
  - validate, the node suite, typecheck and the full engine suite on the committed tree; red-4 on the exported tree before the source change.
- Attempts: 4

## Review

Brain review (Fable 5.2): read every added line of hooks/register.ts, hooks/lib/attempts.ts, hooks/lib/landsweep.ts and the three docs changes at a570c68. The build matches the card: the set and the batch are pure in landsweep.ts; retireProbe returns landedSha and root on each route (ancestor: the judged sha; patch: the first = line of the --left-only log, run only after a landing is found; card: the log of the card file, only when that card reads merged); acceptRow adds route, landedSha and root only when given; the merge tool's merged row carries route tool and root. Four attempts: attempts 2 and 3 fixed one docs sentence each (worker misses against Done-when lines), attempt 4 fixed a real defect the reviewer found (the fallback card read reported the other repo as root) and added a test for it. One thing let stand: the set is keyed by task alone; every brief writes subtask main, so the result is the same today. The new test names a made-up home path for the other repo, as other tests in the repo do. Gates: validate, node 2613, typecheck, engine 2504. hooks/register.ts 678,086 to 681,569 bytes.
