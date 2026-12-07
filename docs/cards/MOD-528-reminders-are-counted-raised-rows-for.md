---
id: MOD-528
title: Reminders are counted: raised rows for the stall row, the band's two lead lines, the ready line and the worker's spend warning
domain: mod
tier: standard
status: merged
issue: 756
scope: [hooks/register.ts, hooks/lib/reminders.ts, tests/node/reminders.node.mjs, tests/reminders.test.ts, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/**, .claude-plugin/**, hooks/templates/**, hooks/types/**, bin/**, tests/harness.ts, tests/node/regsize.node.mjs, hooks/lib/advisor.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/waitstate.ts, hooks/lib/landnudge.ts, hooks/lib/scheduler.ts, hooks/lib/cost.ts]
red_test: tests/reminders.test.ts: a worker's spend warning writes one raised row named spendWarn with the worker's task, attempt and agent id
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

The card before this one added the reminder list, the raised row and the one-per-turn limit for four reminders. Five more reminders are shown and not counted. This card writes the same raised row for each; none of the five is under the limit, so nothing a person sees changes.

## Decided

- The raised row, the list and the function that builds the row are the ones the card before this one put in `hooks/lib/reminders.ts`. This card adds five calls.
- Where each raise is, as the code stands today:

  | Name | The moment of the raise | Fields beyond the standing ones |
  | --- | --- | --- |
  | `stall` | the wait step whose new state is stalled and whose old state was not, when its row is appended | `task`, `subtask`, `attempt`, `agentId` of the waiting worker |
  | `landNudge` | the brain's turn end at which the lead line for a prompt that described work is set | none |
  | `parentNudge` | the merge finish that sets the parent line to a value | `task` of the card that was finished |
  | `readyFallback` | each plain `ready:` line the ready-rows function returns | `task` (and `subtask` when the label has one) of the queued row |
  | `spendWarn` | the worker's turn end at which the spend warning is sent | `task`, `subtask`, `attempt`, `agentId` of that worker |

- For the ready line: only the plain line that asks the brain to run a spawn block is a raise. The line that says the mod starts the task itself is not, and neither is the line that says a task is held during a usage limit.
- None of the five is under the one-per-turn limit, for the reasons the list gives. They are counted, not held.
- `spendWarn` has the audience `worker`. The brain's copy of that warning is a result row, not a reminder, and gets no row of its own: one raise per warning.
- The rows go through the same function that writes every other ledger row. Nothing is added to the store.

## Left to you

- The exact line in each function where the call goes, within the table.
- Whether the ready line's raise is written inside the ready-rows function or by its two callers, within "one row per line returned".
- How each engine test brings its reminder about (the existing tests show a way: `tests/waitstate.test.ts`, `tests/landnudge-band.test.ts`, `tests/landnudge.test.ts`, `tests/hooks3-workers.test.ts`, `tests/cost.test.ts`, `tests/hooks3-base.test.ts`). Those files are read, not changed.

## Not in this card

- No outcome row and no count: later cards.
- No change to when or how any of the five is shown.
- The advisor cue: its own row stays, and it gets no `reminder` row.

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. `tests/reminders.test.ts` also checks, with the ledger read from the test's own repo folder: the row that says a worker is stalled writes one raised row named `stall` with that worker's task, subtask, attempt and agent id, and the earlier row that only says what the worker waits on writes none; the lead line set at the end of a turn whose prompt described work writes one raised row named `landNudge`; the lead line a merge finish sets for a parent with open tasks writes one raised row named `parentNudge`; each `ready:` line returned for a queued task the mod does not start itself writes one raised row named `readyFallback` with that task, and a line for a task the mod starts itself, or a held line during a usage limit, writes none.
- A band line that stays on screen through several redraws is one raise: the row is written when the line is set, not when it is drawn.
- None of the five is held by the one-per-turn limit, and showing one does not use up the turn for the four limited reminders. A test shows a `stall` row and a limited reminder in one turn, both shown, two raised rows.
- No reminder's text, trigger or own limit changes. With the `ledgerFile` option off each is still shown and no row is written.
- `hooks/register.ts` gains only the calls at the five raise sites. `hooks/lib/reminders.ts` changes only if a field or helper is missing for these five; the hand-back says what was added.
- `CHANGELOG.md`: this card's id is added inside the bracket at the end of the line that starts `- **Reminders are counted`, after the ids already there. No other line of that file changes.
- No existing test is deleted, weakened or inverted. The only existing test files that change are `tests/reminders.test.ts` and `tests/node/reminders.node.mjs`, and only by additions.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 2,000 bytes; the hand-back says what the added bytes are.

## Testing

- Planned: tests/reminders.test.ts: a worker's spend warning writes one raised row named spendWarn with the worker's task, attempt and agent id
- Red test: failed before the change (.delegation/MOD-528/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2552 pass, 0 fail, 1315 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2428 pass, 0 fail, Ran 2428 tests across 132 files. [91.31s] · 1.5 min · verify pass reused at merge
- Test files changed: 1 (tests/reminders.test.ts); tests added: 15
- Worker ran:
  - the limited-reminder tests from the card before this one -> still pass in the full engine suite, so the one-per-turn limit is unchanged
  - the stall row plus a driveWarn in the same turn -> both shown, two raised rows, no `reminder stall held` debug line

## Review

Brain review (Fable 5.2): read the diff at 6c07651. Three files. hooks/register.ts gains one helper, `raiseReminder`, and five calls: `readyFallback` inside `readyRows` after the held early return and only for a plain ready line, `stall` only on the turn to stalled, `spendWarn` after the warn row and before the send, `parentNudge` only when a line is returned, `landNudge` where the lead line is set. No reminder shows at a different time than before. Size 667,442 to 668,473 bytes (+1,031: the helper and the five calls). The reviewer's two `misreported` rows are statements in the hand-back (the header comment was not extended; the parentNudge test with the ledger off checks the row count and not the shown line): the code is right and nothing has to change. Gates green: validate, node 2552, typecheck, engine 2428.
