---
id: MOD-560
title: /delegation waiting --pass records the waiting cards that landed and lists the rest
domain: mod
tier: standard
tier_reason: Every decision is made in the card; a pure library with node tests plus one loop that reuses the sweep's check
status: merged
judged: a3773b2a05294f136ae30461fedc8db75d5a9828
patch: 53eff90bb9853bd0c6cc8093239f9057bffae853
issue: 827
fixes: []
scope: [hooks/lib/waitpass.ts, tests/node/waitpass.node.mjs, tests/waitpass.test.ts, hooks/register.ts, hooks/lib/waiting.ts, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/lib/landsweep.ts, hooks/lib/attempts.ts, hooks/templates/**, docs/cards/**]
red_test: tests/node/waitpass.node.mjs: the subject filter keeps a subject that holds the id as a whole word and drops one where a letter or digit touches it
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

Many passed tasks have no closing record, though most of them landed. The landing sweep reaches them twenty at a time, and it cannot see the ones whose only trace is their id in a commit subject. One pass a person types works through the whole list, records what the landing check finds, and writes a report of the rest with accept lines ready to run.

## Decided

Read first: in `hooks/register.ts`, `landingSweep`, `waitingAnswer`, `retireProbe` (its first five lines and its return type), `landingTarget`, `withLandingMemo`, `appendLedger`, and the router line `if (arg === 'waiting')`; `hooks/lib/waiting.ts` (all of it); `passedUnclosed` and `checkOf` in `hooks/lib/landsweep.ts`; `retirePatch`, `acceptRow` and `landVia` in `hooks/lib/attempts.ts`; `tests/landsweep.test.ts` (its helpers and its first three tests).

1. **The command.** `/delegation waiting --pass` and `/delegation waiting --pass --confirm`. The router gains one branch for `arg.startsWith('waiting ')`; bare `waiting` is untouched. The words after `waiting` must be `--pass`, or `--pass` and `--confirm` (either order). Anything else answers `usage: /delegation waiting [--pass [--confirm]]` and nothing runs. In the command's `argumentHint`, `|waiting|` becomes `|waiting [--pass [--confirm]]|`.
2. **Which tasks.** The same set the landing sweep works through: `waitingSet(rows, owed)` over the session repo's ledger, in the order of `waitingList` (oldest first), with no cap. `owed` is computed exactly as `waitingAnswer` computes it today: move that computation into one small function that both call. The tasks this session owes are left to the session's own retire check.
3. **The landing check is the sweep's own.** Move the body of the sweep's per-task loop (probe, `retirePatch`, the accept row, the attempt-record patch) into one function that the sweep and the pass both call. It takes a flag: with writing off it runs the probe and writes nothing. With writing on it writes what the sweep writes today, to the character: the same accept row (`acceptRow(..., 'merged', t, landVia(probe))`, no `sessionId`) and the same attempt-record patch. The sweep's behaviour does not change: its batch of twenty, `landState` and its `debug` lines stay. The pass does not read or write `landState`. The whole pass runs inside `withLandingMemo`.
4. **A repo that is not there.** For a task whose row names a `root` that (trailing slashes removed) is not the session root: ask `exists($, <that root>)` once per root in the pass. When it is false, the task is counted as `repo not found`, no command is run for it, and it stays waiting.
5. **The subject search**, for a task the landing check did not find. `root` and the target ref are the ones the probe used (`landingTarget($, root, other)`; inside `withLandingMemo` it is answered from the memo). One command, run the way `retireProbe` runs git (`run($, [...], { cwd: root, timeoutMs: 10000 })`):

   ~~~
   git -C <root> log --since=@<seconds> --format=%H%x09%s -F --grep=<task id> <target ref>
   ~~~

   `<seconds>` is the row's `at` (the dispatch time, in milliseconds) divided by 1000 and rounded down; a row with no `at` leaves the `--since` word out. `<task id>` is the task with no subtask. A pure function then keeps the output lines whose subject (the text after the tab) holds the id with no letter or digit directly before it or directly after it (so `T-2` matches `T-2: the thing` and `fix (T-2)` and does not match `T-25` or `XT-2`). The first kept line (the newest commit) is the task's match. A task with a match is `subject match only`: it is listed, never recorded. A failed command, or no kept line: `nothing found`.
6. **One task, one count.** Every task of the set ends in exactly one of: found (by route `ancestor`, `patch` or `card`, from `landVia`), subject match only, nothing found, repo not found. A check that throws counts the task as nothing found, marks it `check failed` in the report and writes one `debug` line.
7. **The answer.** Three lines. `<N>` is the size of the set.

   Without `--confirm` (nothing is written anywhere, not a row, not a record, not a file):

   ~~~
   waiting --pass: <N> passed with no closing record
   would record <f> (ancestor <a>, patch <p>, card <c>) · subject match only <s> · nothing found <n> · repo not found <r>
   nothing written; /delegation waiting --pass --confirm records them and writes the report
   ~~~

   With `--confirm`:

   ~~~
   waiting --pass: <N> passed with no closing record
   recorded <f> (ancestor <a>, patch <p>, card <c>) · subject match only <s> · nothing found <n> · repo not found <r>
   report: <absolute path of the report file>
   ~~~

   When this session owes `k` tasks (k of 1 or more), line 1 ends with `; <k> owed here left to this session's own check`. An empty set answers the one line `waiting --pass: none` (with the same ending when k is 1 or more), with or without `--confirm`, and writes no file.
8. **The report file**, written only with `--confirm` and a set that is not empty, with `$.fs.write`: `<session root>/.delegation/waiting-pass-<YYYY-MM-DD>-<HHMMSS>.md`, the time being `now($)` in UTC. Its text comes from one pure function and is, in this order (a part with a count of 0 keeps its heading and has no list):

   ~~~
   # Waiting pass <YYYY-MM-DD> <HH:MM:SS> UTC

   <N> passed cards with no closing record in <session root>.

   ## Recorded as landed: <f>

   ancestor <a> · patch <p> · card <c>

   - <id> · <route> · <the judged sha, 7 characters, or - when the row has none>[ · on <ref>]

   ## Matched by a commit subject only: <s>

   Not recorded. Look at each commit; where it is the card's work, run the line below.

   - <id> · <the commit, 7 characters> · <subject>

   /delegation accept <id> <id> ... subject match

   ## Nothing found: <n>

   - <id> · <age> · <repo>[ · check failed]

   ## Repo not found: <r>

   - <id> · <repo>
   ~~~

   ` · on <ref>` is there only when the probe's answer carries `on`. The `accept` lines hold the ids of the second part in list order, at most twenty ids to a line, each line ending with the note `subject match`. `<age>` is `ageText` of the time since the row's `verdictAt` (else its `at`); `<repo>` is `here` for the session root, else the row's root.
9. **What the pass never does.** It runs no command but `git -C <dir>` with one of `merge-base`, `log`, `rev-parse`, `ls-tree`, `show`, `patch-id`; it fetches nothing, deletes nothing, pushes nothing, closes no issue, changes no card file and calls no `gh`. A second run with `--confirm` right after the first finds the recorded tasks gone from the set and writes no row for them.
10. **Where the logic sits.** A new library file `hooks/lib/waitpass.ts` holds every pure part: reading the words after `waiting`, the subject filter, the three answer lines, the report text, the `accept` lines, the file name from a time. It takes no `$` and holds no module state. `hooks/register.ts` holds only the router branch, the shared per-task function of point 3, the shared `owed` function of point 2 and the pass's loop. `hooks/register.ts` is 707,170 bytes with a ceiling of 720,000: aim for under 2,500 added bytes there.

## Docs and changelog (word for word)

`docs/guide.md`: a new table row directly after the `/delegation waiting` row:

~~~
| `/delegation waiting --pass [--confirm]` | One pass over every passed card with no closing record that this session does not owe, with no cap. Without `--confirm` it writes nothing and prints three lines: the count, how many it would record by route (`ancestor`, `patch`, `card`), how many match only by a commit subject, how many it found nothing for and how many name a repo folder that is not there. With `--confirm` it records the ones the landing check finds, as the landing sweep would, and writes one report to `.delegation/waiting-pass-<date>-<time>.md`: the recorded cards, the cards matched only by a commit subject that holds the id (not recorded, with `accept` lines ready to run), and the rest. It uses local git only: no fetch, nothing deleted, no issue closed, no card file changed. |
~~~

`CHANGELOG.md`, under `## Unreleased`, `### Added`, after the entries that are there:

~~~
- **`/delegation waiting --pass`.** One pass over every passed card with no closing record: it records the ones the landing check finds, lists the ones matched only by a commit subject with `accept` lines ready to run, and lists the rest. It deletes nothing. Without `--confirm` it only counts. (MOD-560, #827)
~~~

## Tests

- `tests/node/waitpass.node.mjs` (new; the red test is here). The words: `--pass`; `--pass --confirm`; `--confirm --pass`; `--confirm` alone, `--nope` and `--pass extra` are refused. The subject filter: the four examples of point 5, a line with no tab, two kept lines (the first wins). The answer lines: the dry form, the confirm form, the owed ending, the `none` line. The `accept` lines: 45 ids give three lines of 20, 20 and 5 ids, each ending `subject match`. The file name from a time in milliseconds (UTC). The report text: one full expected text with one entry in every part, compared whole; an entry with `on`; an entry with `check failed`; a part with count 0.
- `tests/waitpass.test.ts` (new, engine), modelled on `tests/landsweep.test.ts`: copy the helpers it needs from that file (`judged`, `ledgerText`, `ledgerOf`, `accepts`, `gitRuns`, the `git` answerer); do not change that file. The answerer must tell the subject search from the other `log` calls by its `--grep=` word. The shared harness answers an unanswered command with exit 0 and empty output. Cases:
  1. Three waiting tasks of an ended session: one whose sha is an ancestor of the target, one found only by a commit subject, one with nothing. `waiting --pass`: the three lines of point 7 compared whole (`would record 1 (ancestor 1, patch 0, card 0) · subject match only 1 · nothing found 1 · repo not found 0`); the ledger has no accept row; no file whose name starts with `waiting-pass-` exists.
  2. The same world with `--confirm`: one accept row, equal to the row the sweep writes for the same task (kind, task, subtask, attempt, sha, how `merged`, route `ancestor`, no `sessionId`); line 3 names the report file; the file's second part names the matched commit and subject and holds the `accept` line; its third part names the third task.
  3. A second `--confirm` run right after: no new accept row, and line 1 says 2.
  4. A waiting task whose row names a root whose folder is not there: counted under `repo not found`, and no command was run with `-C <that root>`.
  5. Over the runs of cases 1 and 2: every command run is `git -C <dir>` with a subcommand from the list in point 9.
  6. `waiting --nope` answers the usage line and runs no git; bare `waiting` in the same world answers as it does today.
- `tests/landsweep.test.ts`, `tests/waiting.test.ts`, `tests/setaside.test.ts`, `tests/node/landsweep.node.mjs` and `tests/node/waiting.node.mjs` pass unchanged. If one fails, stop, commit what you have and say what failed in the report.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The names of the functions (grep `hooks/lib` and `hooks/register.ts` for each name first; `waitpass`, `passReport`, `subjectHits` and `landOne` are free).
- What the shared per-task function returns to its two callers.
- `hooks/lib/waiting.ts` is in scope only so that a helper already there can be exported or reused; nothing it prints may change.

## Not in this card

- How long a pass over many hundreds of tasks runs inside one command, and the ledger being rewritten once per recorded row: both are known and left for a later card after a live run.
- A pass over another repo's ledger, a fetch, any issue close, any card-file change.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- `/delegation waiting --pass` and `/delegation waiting --pass --confirm` behave as the Decided section says, points 1 to 9: the set, the shared landing check, the repo-not-found count, the subject search, the three answer lines word for word, and the report file in `.delegation/` written only with `--confirm`.
- The pure parts are in the new file `hooks/lib/waitpass.ts`, which takes no `$` and holds no module state; `hooks/register.ts` holds only the router branch, the shared per-task function, the shared owed function and the pass's loop.
- The landing sweep writes the same rows and records as before: `tests/landsweep.test.ts`, `tests/waiting.test.ts`, `tests/setaside.test.ts`, `tests/node/landsweep.node.mjs` and `tests/node/waiting.node.mjs` pass unchanged.
- The tests named under Tests exist in `tests/node/waitpass.node.mjs` and `tests/waitpass.test.ts` and pass.
- `docs/guide.md` and `CHANGELOG.md` carry the texts given under Docs and changelog word for word, and the command's `argumentHint` in `hooks/register.ts` reads `waiting [--pass [--confirm]]`.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/waitpass.node.mjs: the subject filter keeps a subject that holds the id as a whole word and drops one where a letter or digit touches it
- Red test: failed before the change (.delegation/MOD-560/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2812 pass, 0 fail, 1574 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2701 pass, 0 fail, Ran 2701 tests across 150 files. [111.78s] · 1.9 min · verify pass reused at merge
- Test files changed: 2 (tests/node/waitpass.node.mjs, tests/waitpass.test.ts); tests added: 18
- Worker ran:
  - a second `--confirm` run in the same fake-clock second -> it overwrites the same report file name; the card did not ask for a unique name, and I added no suffix
  - could not run a live pass over this machine's real ledger (the engine harness answers git from memory)

## Review

Brain review (Fable 5.2): one Sonnet attempt ($1.07), review 20 confirmed, 0 refuted, 3 unverifiable; gates at a3773b2: validate 0, node 2812, typecheck 0, engine 2701; hooks/register.ts 707,170 to 710,158 bytes (+2,988, over the card's aim of 2,500, under the ceiling); the sweep's per-task check is now `landOne`, shared with the pass; known limits: a second --confirm in the same second overwrites the report file, a long pass runs inside one command, the ledger is rewritten once per recorded row.
