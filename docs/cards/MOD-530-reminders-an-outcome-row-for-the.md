---
id: MOD-530
title: Reminders: an outcome row for the drive warning, the brain-edit warning, the stall row and the notes prompt, settled at the end of the brain's next turn
domain: mod
tier: standard
status: merged
issue: 758
scope: [hooks/register.ts, hooks/lib/reminders.ts, tests/node/reminders.node.mjs, tests/reminders.test.ts, docs/internals.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, docs/guide.md, docs/cards/**, docs/spikes/**, .claude-plugin/**, hooks/templates/**, hooks/types/**, bin/**, tests/harness.ts, tests/node/regsize.node.mjs, hooks/lib/advisor.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/drive.ts, hooks/lib/brain.ts, hooks/lib/notes.ts, hooks/lib/waitstate.ts]
red_test: tests/reminders.test.ts: a drive warning whose command is run again in the same turn writes an outcome row with followed false and the raise's rid
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

Four reminders ask the brain to change what it does next, and whether it did can only be seen one turn later. This card writes that as an outcome row joined to the raise, with the same row shape and the same waiting list the card before this one added. After it, eight of the ten reminders have a followed rate.

## Decided

- The outcome row, the waiting list and the pure decision function are the ones the card before this one added. This card adds four names to them.
- As built by the card before this one, in `hooks/lib/reminders.ts`: `waitFor` adds a raise to the list only for a name in `OUTCOME_NAMES`; `settle(list, event)` takes an `OutcomeEvent` and returns the raises still waiting and the outcomes; a start of a turn of the main assistant marks a waiting ready-line raise `counting`, and only that name. This card adds its four names and the events they need, and widens `counting` to them. In `hooks/register.ts`, `raiseReminder` (which raises `stall`) already calls `waitFor`; `showReminder` (which raises `driveWarn`, `brainEdit` and `notesPrompt`) does not, and gains the call. `settleReminders` writes the rows.
- One sentence of the card before this one is corrected here: in the list, the `followed` sentence of `readyFallback` says "after the line ends"; it becomes "after the raise".
- The turn that counts, for all four: the first turn of the main assistant that starts after the raise. For a reminder raised inside a turn, the span is the rest of that turn and the turn that counts. For one raised between turns, it is the turn that counts. The start-of-turn signal is the one the one-per-turn limit already uses.
- What settles each:

  | Name | Followed (`true`) | Not followed (`false`) |
  | --- | --- | --- |
  | `driveWarn` | the span ends and the warned command was not run again | the warned command is run again inside the span (the row is written at that call) |
  | `brainEdit` | the span ends and the brain made no further edit of a source file | the brain makes another call that the delegate-only decision marks as a brain edit, inside the span (the row is written at that call) |
  | `stall` | inside the span the brain sends that worker a message, or stops it | the turn that counts ends with neither, and the worker's wait state still says stalled |
  | `notesPrompt` | `/delegation debrief ingest` writes a findings file while the raise is waiting | the notes prompt is raised again in the same session while the earlier raise is still waiting |

- `driveWarn`: "the warned command" is the command of the step that raised the row; "run again" is a later Bash call of the main assistant with the same `commandKey` (the function in `hooks/lib/drive.ts`; import it, do not change that file).
- `brainEdit`: "another edit" is a later call for which the same decision that raised the warning says `edit`. The call that raised the warning is not counted against itself.
- `stall`: a message is a `SendMessage` call that the existing hook resolves to that worker. A stop is the main assistant's stop-task call naming that worker's agent id. If the worker hands back before the turn that counts ends, the raise is dropped with no row.
- `notesPrompt` is the one case where a later raise settles an earlier one (as `false`). The later raise then waits in its turn. An ingest that is refused or writes nothing settles nothing.
- Each `false` that is known at a call is written at that call; each `true` that needs the span to end is written at the end of the turn that counts.

## Left to you

- How the stop of a worker is seen. If the engine's types do not let a hook tell which worker a stop names, count the message only, and say so in the hand-back and in the list's `followed` sentence for `stall`.
- What each waiting entry holds beyond the raise's `rid` and name (the command key, the agent id).
- The names of new functions and the exact line of each call.
- How each engine test brings its event about. Existing tests show a way for each reminder: `tests/drive.test.ts`, `tests/brain.test.ts`, `tests/waitstate.test.ts`, `tests/notes.test.ts`. Those files are read, not changed.

## Not in this card

- `freshSession` and the advisor cue get no outcome row.
- No count, no rate and nothing in the scorecard: the next card.
- No change to when a reminder is shown, to the one-per-turn limit, or to what a warning says.

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. `tests/reminders.test.ts` holds one test for each cell of the table under Decided (eight cells), each checking the outcome row's `name`, `followed` and that its `rid` is the raise's.
- A stalled worker that hands back before the turn that counts ends writes no outcome row for its `stall` raise. A test shows it.
- A raise with no later turn of the main assistant writes no outcome row and no error. One outcome row per raise at most.
- The waiting raises stay in memory only, in the list the card before this one added, under its limit of 200. No store key is added.
- `tests/node/reminders.node.mjs` checks the pure decision for each of the four names, and that the list's `followed` sentence for each is filled in. After this card only `freshSession` and `advisorCue` have none.
- No reminder's text, trigger or limit changes, and no raise is added or removed. With the `ledgerFile` option off nothing is written.
- `docs/internals.md`: the item on the reminder line says which eight reminders get an outcome and which two never do. No other line of that file changes.
- `CHANGELOG.md`: this card's id is added inside the bracket at the end of the line that starts `- **Reminders are counted`. No other line of that file changes.
- No existing test is deleted, weakened or inverted, except one: in `tests/node/reminders.node.mjs`, the test `a reminder with no outcome never joins the list` named the four reminders this card gives an outcome, so its name list is cut to `freshSession` and `advisorCue` (new tests cover the four joining the list). `tests/reminders.test.ts` changes only by additions.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 4,000 bytes; the hand-back says what the added bytes are.

## Testing

- Planned: tests/reminders.test.ts: a drive warning whose command is run again in the same turn writes an outcome row with followed false and the raise's rid
- Red test: failed before the change (.delegation/MOD-530/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2578 pass, 0 fail, 1346 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2459 pass, 0 fail, Ran 2459 tests across 132 files. [89.45s] · 90 s · verify pass reused at merge
- Test files changed: 2 (tests/node/reminders.node.mjs, tests/reminders.test.ts); tests added: 26

## Review

Brain review (Fable 5.2): read every added line of hooks/register.ts and hooks/lib/reminders.ts. The four names join the waiting list; each false known at a call is written at that call, each true at the end of the turn that counts; a stalled worker that hands back, or is no longer stalled, drops its raise with no row. The stop-task call's input carries task_id in the engine's tool types, so a stop counts. The first review refuted one line that was the card's fault: the Done-when said the node test file changes only by additions, while the earlier card's test `a reminder with no outcome never joins the list` named the four reminders this card gives an outcome. The Done-when was corrected to name that test and the same commit was judged again: 23 confirmed, 0 refuted. One misreported row stands (the hand-back says 10 new engine tests, the diff adds 14; five passed in the red run, not one); no code follows from it. hooks/register.ts 670,187 to 671,859 bytes.
