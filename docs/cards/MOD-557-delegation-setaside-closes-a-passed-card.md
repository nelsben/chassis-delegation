---
id: MOD-557
title: /delegation setaside closes a passed card whose work will not be merged, and accept and setaside reach a passed task whose record is only in the ledger
domain: mod
tier: standard
tier_reason: Adds a command and a ledger fallback to accept across two libraries and the main file; not a mechanical card
status: merged
judged: 9b321289e59a3efb06cecc79c6aea1dead84f528
patch: ec7c78a20d42dce9aec7fda6c30e3b07c1a2e156
issue: 826
fixes: []
scope: [hooks/lib/waiting.ts, tests/node/waiting.node.mjs, hooks/lib/attempts.ts, hooks/lib/land.ts, tests/node/land.node.mjs, hooks/register.ts, tests/setaside.test.ts, docs/guide.md, docs/internals.md, docs/review-and-merge.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/lib/landsweep.ts, hooks/lib/statusmap.ts, hooks/lib/dispatch.ts, hooks/lib/work.ts, hooks/templates/**, docs/cards/**]
red_test: tests/node/waiting.node.mjs: closingOf gives set aside for a passed task with an accept row whose how is set-aside
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

A passed card whose work will not be merged can only be closed with accept, which says the opposite of what happened. And neither command can close an old task on the waiting list: its attempt record is gone from the store, so accept answers that no attempts are recorded.

## Decided

Read first: `acceptOne` and `acceptTask` in `hooks/register.ts`, `acceptRow` in `hooks/lib/attempts.ts`, `hooks/lib/waiting.ts` (all of it), `passedUnclosed` and `checkOf` in `hooks/lib/landsweep.ts`, `doneTasks` in `hooks/lib/land.ts`.

1. **The row.** `acceptRow`'s `how` parameter takes a third value, `'set-aside'`. Nothing else in `acceptRow` changes. A set-aside row is `{ ...acceptRow(rec, 'set-aside', at), note: <reason>, sessionId }`: the note is added by the caller. An `accepted` row stays as it is today (no note key, no route key).
2. **The attempt record.** `AttemptRecord.retired` takes a third value, `'set-aside'`. A set-aside attempt is patched with `{ retired: 'set-aside', accepted: { note: <reason>, at } }`: the existing `accepted` object holds the reason and the time, and no field is added.
3. **The closing state.** `Closing` in `hooks/lib/waiting.ts` becomes `'landed' | 'accepted' | 'set aside' | 'waiting'`. `closingOf` gives `landed` as today; else, when the task has an accept row, the last accept row in ledger order decides: `set aside` when its `how` is `set-aside`, else `accepted`; else `waiting` or undefined as today.
4. **Closed cards.** `doneTasks` in `hooks/lib/land.ts` also counts a row whose `how` is `set-aside`.
5. **The command.** `/delegation setaside <id> [<id>…] <reason>`. The leading words shaped like a task id (`ACCEPT_ID`) are the ids; the rest is the reason. There is no `--owed` form.
   - No words, or a first word that is not shaped like an id: the answer is `usage: /delegation setaside <id> [<id>…] <reason>` and nothing is written.
   - Ids and no reason: the answer is `/delegation setaside: a reason is required; nothing changed` and nothing is written.
   - Otherwise one line per distinct id, in the order given.
6. **One id, with an attempt record in the store** (what `accept` reaches today):
   - last attempt already retired: `/delegation setaside: <id> already retired (<retired word>); nothing changed`;
   - else the record is patched as in point 2, the row of point 1 is appended, the path logs are dropped as `accept` drops them, and the line is `set aside <id> (attempt <n>): <reason>; its owed row is retired`.
   `accept`'s own lines for this case do not change by one character.
7. **One id, with no attempt record in the store** (both `accept` and `setaside`). Today `accept` answers `no attempts recorded`. Old tasks on the waiting list have a verdict in the ledger and no record in the store, so neither command can close them. New: read the session repo's ledger (`ledgerAt`, as `waitingAnswer` does) and ask `closingOf(rows, task)`:
   - `waiting`: take the task's entry from `passedUnclosed(rows)` and `checkOf` its row. Append the row built from that (`task`, `subtask`, `attempt`, and `sha` when it has one), with `how` `accepted` or `set-aside`, the note for a set-aside, and `sessionId`. No store write. The line is `accepted <id> by hand (attempt <n>, from the ledger)` followed by `: <note>` when there is a note, or `set aside <id> (attempt <n>, from the ledger): <reason>`.
   - `landed`, `accepted` or `set aside`: `/delegation <accept|setaside>: <id> already closed in the ledger (<state>); nothing changed`.
   - undefined: today's line, with the command's own name: `/delegation <accept|setaside>: no attempts recorded for <id>; nothing changed`.
   A row written this way has no `route` key. With no ledger file (the ledger option off, or no file yet) the rows are empty and the last case applies.
8. **Where the logic sits.** The pure parts go in `hooks/lib/waiting.ts`: the split of the words into ids and reason, and the decision of point 7 (from the rows and the task: the record to write, the closed state, or nothing). `hooks/register.ts` gains the command's function, the router line `if (arg === 'setaside' || arg.startsWith('setaside ')) …` beside the `accept` line, and `|setaside <id> <reason>` in the command's `argumentHint` directly after `|accept <id> [note]`. Keep the added bytes in `hooks/register.ts` small: share one function between the two commands where that is shorter.
9. **Nothing else changes:** the landing sweep, `passedUnclosed` (an accept row of any `how` already closes a task), the waiting list's texts, `accept --owed`, the retire check.

## Docs and changelog (word for word)

`docs/guide.md`: a new table row directly after the `/delegation accept --owed [note]` row:

~~~
| `/delegation setaside <id> [<id> ...] <reason>` | Closes each passed `PREFIX-N` id whose work will not be merged: records it as `set-aside` with the reason and retires its row. The reason is required. |
~~~

In the same file, in the `/delegation accept <id> [<id> ...] [note]` row, after `Non-ids are the note.` add the sentence: `Both commands also reach a passed task whose attempt record is gone from the store but whose verdict is in this machine's ledger.` In the `/delegation waiting` row, `(not merged, not accepted)` becomes `(not merged, not accepted, not set aside)`.

`docs/internals.md`, the bullet that starts `- An accept line,`: `or `how: accepted` (`/delegation accept <id>`).` becomes ``or `how: accepted` (`/delegation accept <id>`), or `how: set-aside` with `note`, the reason (`/delegation setaside <id> <reason>`).``

`docs/review-and-merge.md`, the paragraph that starts `Once a task's last judged attempt is retired`: `or accepted by hand)` becomes `or accepted or set aside by hand)`.

`CHANGELOG.md`, under `## Unreleased`, `### Added`, after the entry that is there:

~~~
- **`/delegation setaside <id> <reason>`.** Closes a passed card whose work will not be merged, with the reason on record; the waiting list no longer shows it. `accept` and `setaside` also reach a passed task whose attempt record is gone from the store but whose verdict is in the ledger. (MOD-557, #826)
~~~

## Tests

- `tests/node/waiting.node.mjs` (the red test is here): `closingOf` gives `set aside` for a passed task with an accept row whose `how` is `set-aside`; `landed` still wins over it; with an `accepted` row then a `set-aside` row the answer is `set aside`, and the other order gives `accepted`. The words split: ids then reason; no reason; a first word that is not an id. The point 7 decision: a waiting task gives the record (task, subtask, attempt, sha); a closed task gives its state; an unknown task gives nothing.
- `tests/node/land.node.mjs`: `doneTasks` counts `{ task, kind: 'accept', how: 'set-aside' }` (a new test or one more row in the existing one; the existing expectation stays).
- A new engine file `tests/setaside.test.ts`. The store path is shown in `tests/hooks2-spend.test.ts` (the `MOD-4: /delegation accept <id> [note]` test and its `owedWorkPresent`, `records` helpers); the ledger path is shown in `tests/waiting.test.ts` (`judged`, `ledgerText`, `ledgerOf`, `notLanded`). Cases:
  1. `setaside T-4` with no reason: the refusal line, the attempt record unchanged, no accept row.
  2. `setaside T-4 superseded by another card`: the record reads `retired: 'set-aside'` with the note; the ledger has one accept row with `how: 'set-aside'` and `note`; the line is the one in point 6; a second run answers `already retired (set-aside)`.
  3. A ledger with one passed task of an ended session and no store record: `accept T-1 fine` appends one row with `how: 'accepted'`, the judged row's attempt and sha, and no `route` key; the line is the one in point 7; `/delegation waiting` then answers `waiting: none`.
  4. The same ledger: `setaside T-1 not wanted` appends a row with `how: 'set-aside'` and the note.
  5. A ledger where the task already has an accept row and the store has no record: `accept T-1` answers `already closed in the ledger (accepted)` and appends nothing.
  6. `setaside NOPE-9 x`: `/delegation setaside: no attempts recorded for NOPE-9; nothing changed`.
- Every existing test of `accept` passes unchanged (`tests/hooks2-spend.test.ts`, `tests/hooks4-store.test.ts`, `tests/landsweep.test.ts` test (f), `tests/pathlog.test.ts`, `tests/hooks2-queue.test.ts`).

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The names of the two pure functions in `hooks/lib/waiting.ts` (grep `hooks/lib` and `hooks/register.ts` for the name first).
- How `accept` and `setaside` share code in `hooks/register.ts`.

## Not in this card

- The card file's status line (`accepted`, `set-aside`) and the commit line: the next card (#829).
- The Work pane's timeline label for an accept row.
- A `--owed` form of `setaside`.
- Any change to `hooks/lib/landsweep.ts` or the retire check.

## Done when

- `/delegation setaside` with ids and no reason answers `/delegation setaside: a reason is required; nothing changed` and writes nothing (tests/setaside.test.ts).
- With a reason, the last attempt's record in the store reads `retired: 'set-aside'` with the reason as `accepted.note`, the ledger gains one accept row with `how: 'set-aside'` and `note`, and the answer is `set aside <id> (attempt <n>): <reason>; its owed row is retired` (hooks/register.ts, hooks/lib/attempts.ts, tests/setaside.test.ts).
- `closingOf` in hooks/lib/waiting.ts gives `set aside` for a task whose last accept row has `how: 'set-aside'`, and `doneTasks` in hooks/lib/land.ts counts such a row (tests/node/waiting.node.mjs, tests/node/land.node.mjs).
- `accept` and `setaside` on a task with no attempt record in the store but a passed verdict with no closing row in the session repo's ledger append the accept row built from that ledger row, with no `route` key and no store write, and answer with the `from the ledger` line given under Decided point 7; a task the ledger shows as closed answers `already closed in the ledger (<state>)`; an unknown task answers the `no attempts recorded` line (tests/setaside.test.ts).
- The answers of `accept` for a task with an attempt record are unchanged, and every existing test of `accept` passes unchanged.
- docs/guide.md, docs/internals.md, docs/review-and-merge.md and CHANGELOG.md carry the texts given under Docs and changelog, word for word.
- The pure parts (the split of the words, the ledger decision) are in hooks/lib/waiting.ts with node tests; hooks/register.ts gains only the command's function, the router line and the argument hint.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/waiting.node.mjs: closingOf gives set aside for a passed task with an accept row whose how is set-aside
- Red test: failed before the change (.delegation/MOD-557/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2781 pass, 0 fail, 1562 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2688 pass, 0 fail, Ran 2688 tests across 149 files. [110.94s] · 1.9 min · verify pass reused at merge
- Test files changed: 3 (tests/node/land.node.mjs, tests/node/waiting.node.mjs, tests/setaside.test.ts); tests added: 13
- Attempts: 2

## Review

Brain review (Fable 5.2): `/delegation setaside <id> [<id>…] <reason>` is in with the usage and reason-required lines; the set-aside row carries `how: set-aside`, the note and the session id, and the record is patched `retired: set-aside`. `closingOf` lets the last accept row decide between accepted and set aside, landed still wins; `doneTasks` counts a set-aside row. With no attempt record in the store, `accept <id>` and `setaside <id>` close a waiting task from the ledger's judged row (no store write, no route key) or say it is already closed. Attempt 1 was refuted on one point: `accept --owed` had gained the ledger path through the shared function; attempt 2 passes `fromLedger = false` from the `--owed` loop, so `--owed` is as before. Docs and changelog texts are the card's, word for word. Eleven files, all in scope; no existing test edited. Two Sonnet attempts; second review 11 confirmed, 2 unverifiable, 1 misreported (the `--owed` loop prints its count line, not the per-id line), none refuted. Not shown: that test (7) fails with the guard removed. Gates at 9b32128: validate 0, node 2781, typecheck 0, engine 2688. `hooks/register.ts` 704,372 to 705,879 bytes.
