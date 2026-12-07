---
id: MOD-556
title: A waiting list: the state section counts passed cards with no closing record, and /delegation waiting lists them whichever session ran them
domain: mod
tier: standard
tier_reason: Adds a state line and a command over the ledger and touches the landing sweep; not a mechanical card
status: merged
judged: 5e126576ce72d6ef0570353f37185bd7cadee2ba
patch: 17725d07ef4f7a2470df7ae775c1d33627eaa772
issue: 825
fixes: []
scope: [hooks/lib/waiting.ts, tests/node/waiting.node.mjs, hooks/register.ts, hooks/lib/compaction.ts, tests/compaction.test.ts, tests/waiting.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/lib/landsweep.ts, hooks/lib/attempts.ts, hooks/lib/dashboard.ts, hooks/templates/**, docs/cards/**]
red_test: tests/node/waiting.node.mjs: closingOf gives waiting for a passed task with no closing row, landed once a merged row is added, and accepted for an accept row whose how is accepted
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

Issue #825. A passed card that was neither merged nor accepted is visible only as an owed row in the session that ran it; once that session ends nothing shows it. The landing sweep already works out that set every fifteen minutes, but no person or brain can see it.

## Decided

What exists (read first):

- `hooks/lib/landsweep.ts`: `passedUnclosed(rows)` gives every task whose last judged row is `consistent` and that has no `accept` or `merged` row; `checkOf(row)` reads a row's `sha`, `root`, `at` and `verdictAt`; `SweepState.looked` holds when the sweep last looked at each task. This file is forbidden and does not change: import from it.
- `hooks/register.ts`: `landingSweep` (search `MOD-535 (#766): the sweep's second part`) builds its set with `passedUnclosed(...).filter(p => !owed.has(p.task))`; `landState` is the sweep's in-memory state; `snapshot` (search `async function snapshot(`) fills the state snapshot and, after the owed rows, sets `s.owed` and `s.owedOlder` from `rows`; `ledgerAt($, root)` returns the ledger's parsed rows; the `/delegation` forms are routed in the `command.run` hook for `delegation` (search `arg === 'accept' || arg.startsWith('accept ')`); the command's `argumentHint` is in the `$.command.register({ name: 'delegation'` call.
- `hooks/lib/compaction.ts`: `StateSnapshot`, `isEmptyState`, `renderState` (its `tail` lines are never cut for room).
- `tests/landsweep.test.ts`: how an engine test seeds a ledger file of an ended session (`LEDGER`, `judged`, `ledgerText`, `delegationCmd`) and answers git. `tests/advisorcue.test.ts` line 45: how a test reads the state section from `$.prompt.compose(composeInput([...]))`.

The library file, `hooks/lib/waiting.ts` (pure: no `$`, no module state):

1. `export type Closing = 'landed' | 'accepted' | 'waiting'`.
2. `closingOf(rows, task): Closing | undefined`. Rows with `replay` set are skipped. `landed` when the task has a row of `kind: 'merged'`, or a row of `kind: 'accept'` whose `how` is `'merged'`. Else `accepted` when it has any other row of `kind: 'accept'`. Else `waiting` when `passedUnclosed(rows)` holds the task. Else undefined (its last verdict did not pass, it runs again, or the ledger does not know it). `landed` wins over `accepted` when a task has both.
3. `waitingSet(rows, owed: ReadonlySet<string>): PassedTask[]`: `passedUnclosed(rows)` without the tasks in `owed`, in the same order. `landingSweep` calls this in place of its own filter; nothing else in the sweep changes.
4. `export type WaitingRow = { task: string; subtask: string; at?: number; root?: string; sha?: string }`, and `waitingList(set: readonly PassedTask[]): WaitingRow[]`: one row per task, from `checkOf`; `at` is the row's `verdictAt`, else its `at`. Oldest first; a row with no `at` sorts before every row that has one; ties keep the set's order.
5. `ageText(ms: number): string`: under an hour `<n> min`, under a day `<n> h`, else `<n> d`; whole numbers rounded down; a negative value reads `0 min`.
6. `waitingLine(list, now): string | undefined`: undefined for an empty list, else `waiting: <n> passed with no closing record, oldest <age>`, where `<age>` is `ageText` of the oldest row that has an `at`, or `?` when none has.
7. `waitingText(list, o: { now: number; here: string; looked: Readonly<Record<string, number>>; owed: ReadonlySet<string> }): string`: the answer of `/delegation waiting`.
   - An empty list: the one line `waiting: none`.
   - Else a first line `waiting: <n> passed with no closing record`, then one line per row, oldest first, at most 50, then `… <n> more` when rows were left out.
   - A row's line is `<id> · <age> · <repo> · <sha> · <looked>`. `<id>` is the task, with `/<subtask>` after it when the subtask is not `main`. `<age>` is `ageText(now - at)`, or `?` with no `at`. `<repo>` is `here` when the row has no `root` or its `root` equals `here` (trailing slashes dropped on both), else the last folder name of `root`. `<sha>` is the first seven characters of `sha`, or `no sha`. `<looked>` is `owed here` when `owed` holds the task; else `looked <agoText(looked[task], now)>` when `looked` holds the task (`agoText` is in `hooks/lib/work.ts`); else `not this session`.

The state section:

8. `StateSnapshot` gains `waiting?: string`, with a doc comment. `renderState` adds `- ${s.waiting}` to `tail`, after the older-owed line and before the proposals line. `isEmptyState` is false when `waiting` is set.
9. `snapshot` sets `s.waiting` after it has set `s.owedOlder`: the set is `waitingSet(<the ledger's rows>, <the tasks of the owed rows it just built>)`, the task of an owed row read as the sweep reads it (`splitLabel(r.task).task`), the ledger read as the sweep reads it (`ledgerAt` at the session root with trailing slashes dropped); the line is `waitingLine(waitingList(set), now)`. So a task this session shows as owed is not counted a second time, and the count is the size of the set the sweep's second part looks at. A ledger that cannot be read gives no line and a `debug` line; it never fails the snapshot. The early return for a session with no id stays as it is (no line).

The command:

10. `/delegation waiting` (exactly that argument) answers with `waitingText`: the list is `waitingList(passedUnclosed(<the ledger's rows>))`, the whole set, so a task this session owes is listed too, marked `owed here`; `looked` is `landState.looked`; `owed` is the same task set as in point 9; `here` is the session root. The `argumentHint` gains `|waiting` directly after `|accept <id> [note]`.
11. Nothing is stored and no ledger row is written by the line or the command.

The docs and the changelog:

- `docs/guide.md`, in the table that holds the two `/delegation accept` rows, one new row directly after the `--owed` row, word for word:

~~~
| `/delegation waiting` | Lists every passed card with no closing record (not merged, not accepted), oldest first, whichever session ran it: the id, the age since its verdict, the repo, the judged sha and when the landing sweep last looked. The state section counts the ones this session does not already show as owed: `waiting: <n> passed with no closing record, oldest <age>`. The list is read from this machine's ledger. |
~~~

- `CHANGELOG.md`, under `## Unreleased`, a `### Added` heading directly above `### Fixed` (it is not there yet), word for word:

~~~
- **A waiting list.** The state section counts passed cards that have no closing record, and `/delegation waiting` lists them with their age, whichever session ran them. (MOD-556, #825)
~~~

The tests:

- `tests/node/waiting.node.mjs` (`tests/node/landsweep.node.mjs` shows how a node test imports a library file and builds rows): the red test; an `accept` row whose `how` is `merged` gives `landed`; a task with both an `accept` row (`how: 'accepted'`) and a `merged` row gives `landed`; a task whose last verdict is not `consistent` gives undefined; `waitingSet` with an empty `owed` holds the same tasks as `passedUnclosed`, and the same tasks as `waitingList` of it (one test that builds all three from one ledger); `waitingSet` leaves out an owed task; `waitingList` sorts oldest first, uses `verdictAt` before `at`, and puts a row with neither first; `ageText` at 59 minutes, 23 hours and 3 days; `waitingLine` for an empty list, for two rows, and for rows with no time (`oldest ?`); `waitingText` for an empty list, for a row of another repo with a sha, for a row with no sha, for `owed here`, for a looked time, for `not this session`, and for 51 rows (50 lines and `… 1 more`).
- `tests/compaction.test.ts`: two new tests (the line's place in `renderState`; `isEmptyState`).
- `tests/waiting.test.ts`, three engine tests: (a) a ledger that holds one passed task of an ended session: the state section holds `- waiting: 1 passed with no closing record, oldest 10 min` (set the row's time so the age is fixed), and `/delegation waiting` lists it with `not this session`; (b) a ledger whose only passed task also has an `accept` row: the state section holds no `waiting:` line and `/delegation waiting` answers `waiting: none`; (c) a ledger with two passed tasks after a sweep has run (as `tests/landsweep.test.ts` runs one, neither task on the target): `/delegation waiting` shows `looked` with a time on both lines and no accept row is written.

## Left to you

- Whether `closingOf` walks the rows itself or builds on a helper, and the names of private helpers.
- Whether the snapshot's set is worked out again on every call or kept until the ledger's size changes.

## Not in this card

- `set aside`, and any new card status word: the next card adds them, and adds the fourth state to `closingOf`.
- `/delegation waiting --pass`: the card after that.
- `hooks/lib/dashboard.ts` and the Work pane: neither shows the list.
- `docs/upgrading.md`: nothing to say; the release card owns that file.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Done when

- The red test passes, and `tests/node/waiting.node.mjs` holds the other node tests listed under Decided, each form alone in its test.
- `hooks/lib/waiting.ts` is pure (no `$`, no module state) and exports `closingOf`, `waitingSet`, `waitingList`, `waitingLine`, `waitingText` and `ageText` as Decided gives them; `landingSweep` in `hooks/register.ts` takes its set from `waitingSet`.
- `renderState` in `hooks/lib/compaction.ts` prints `- <waiting>` after the older-owed line and before the proposals line when the snapshot's `waiting` is set, and `isEmptyState` is false for such a snapshot; `tests/compaction.test.ts` gains a test of each and no existing test in it changes.
- `tests/waiting.test.ts` holds the three engine tests listed under Decided.
- `/delegation waiting` answers with the text `waitingText` gives, and the command's `argumentHint` names `waiting`.
- `docs/guide.md` and `CHANGELOG.md` hold the texts given under Decided; no other line of `CHANGELOG.md` changes.
- No existing test is deleted, weakened or inverted. If an existing test fails because a state section or a `/delegation` answer now holds the waiting line, stop and send an amend that names the test and its file.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/waiting.node.mjs: closingOf gives waiting for a passed task with no closing row, landed once a merged row is added, and accepted for an accept row whose how is accepted
- Red test: failed before the change (.delegation/MOD-556/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 2775 pass, 0 fail, 1555 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2681 pass, 0 fail, Ran 2681 tests across 148 files. [117.50s] · 2 min · verify pass reused at merge
- Test files changed: 3 (tests/compaction.test.ts, tests/node/waiting.node.mjs, tests/waiting.test.ts); tests added: 25
- Worker ran:
  - the node suite on the new file alone before writing the library -> 20 fail, then 20 pass after.
  - the three engine tests in `tests/waiting.test.ts` run inside the full engine suite -> all pass.

## Review

Brain review (Fable 5.2): read every changed line at 5e12657. hooks/lib/waiting.ts is pure and gives closingOf (landed, accepted, waiting), waitingSet, waitingList, ageText, waitingLine and waitingText as the card decided; the landing sweep takes its set from waitingSet; the snapshot sets the waiting line after the owed rows, counting only tasks the session does not already show as owed, inside a try that never fails the snapshot; /delegation waiting lists the whole set, marks owed tasks, and writes nothing; renderState prints the line between the older-owed and proposals lines and isEmptyState is false with it. The guide row and the changelog entry are word for word. One Sonnet attempt; review 24 confirmed, 1 unverifiable (the three engine tests named inside the suite total), 1 misreported (the engine run took 117.5 s, not 113 s), none refuted. Gates: validate 0, node 2775, typecheck 0, engine 2681. hooks/register.ts 702,763 to 704,372 bytes.
