---
id: MOD-529
title: Reminders: an outcome row for the two lead lines, the ready line and the spend warning, where the mod already sees whether one was acted on
domain: mod
tier: standard
status: merged
issue: 757
scope: [hooks/register.ts, hooks/lib/reminders.ts, tests/node/reminders.node.mjs, tests/reminders.test.ts, docs/internals.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, docs/guide.md, docs/cards/**, docs/spikes/**, .claude-plugin/**, hooks/templates/**, hooks/types/**, bin/**, tests/harness.ts, tests/node/regsize.node.mjs, hooks/lib/advisor.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/landnudge.ts, hooks/lib/scheduler.ts, hooks/lib/cost.ts]
red_test: tests/reminders.test.ts: a land nudge cleared by a card call writes an outcome row with followed true and the raise's rid
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

A raised row says a reminder was shown. For four reminders the mod already holds the event that says whether it was acted on and does not write it down. This card writes that as an outcome row joined to the raise, so a later card can show a followed rate.

## Decided

- The outcome row is `{kind: 'reminder', event: 'outcome', name, rid, followed, at, sessionId}`. `rid` is the raised row's. `followed` is `true` or `false`. It goes through the same function that writes every other ledger row.
- The four reminders and what settles each:

  | Name | Followed (`true`) | Not followed (`false`) |
  | --- | --- | --- |
  | `landNudge` | the lead line is cleared by a land, land-plan or card tool call | the person's next prompt arrives while the line is set (that prompt clears the line, as today) |
  | `parentNudge` | the parent line is cleared by a land, land-plan or card tool call | the person's next prompt arrives while the line is still set |
  | `spendWarn` | a turn of that worker ends with a report line for the warned attempt | the over-spend verdict is written for the warned attempt |
  | `readyFallback` | a spawn row for that task is written before the turn that counts ends | the turn that counts ends with no spawn row for that task |

- A lead line cleared by a dispatch, verdict or merge tool call is neither: the raise is dropped and no outcome row is written. Those calls are other work, not an answer to the line.
- The parent line is not cleared by the person's prompt today, and this card does not change that. The `false` row is written once, at that prompt, and the line stays on screen. A land call after that writes nothing more: one outcome per raise.
- A prompt the mod sends itself is not the person's prompt and settles nothing.
- For the ready line, the turn that counts is the first turn of the main assistant that starts after the raise. A spawn row written at any time between the raise and that turn's end is `true`. "A turn of the main assistant starts" is the same signal the one-per-turn limit already uses to clear its mark.
- When one task has more than one raise waiting, the event settles each of them with its own row.
- For the two lead lines, a line set again while its earlier raise is still waiting (the parent line set by a second merge finish) drops the older raise with no row.
- The raises waiting for an outcome are a module-level list in `hooks/register.ts`, in memory only. It holds at most 200; past that the oldest is dropped with no row. A reload or the session's end loses the list, and that is accepted: those raises stay "raised" with no outcome.
- The decision (which waiting raises an event settles, and how) is a pure function in `hooks/lib/reminders.ts`, tested in the node suite. `hooks/register.ts` holds the list and makes the calls.
- In the reminder list, the `followed` sentence of each of the four names is filled in from the table.
- As built by the two cards before this one: the raise of each of these four goes through `raiseReminder` in `hooks/register.ts`, which builds the `rid` and returns nothing. It may return the `rid`, or take one. The four names already hold a `followed` sentence in the list; each is reworded to say what the table says.

## Left to you

- The shape of the waiting list's entries and the names of the new functions.
- The exact line of each call, within the table.
- How each engine test brings its event about. The tests the cards before this one added to `tests/reminders.test.ts` show how each reminder is raised.

## Not in this card

- The four reminders whose outcome needs the brain's next turn (`driveWarn`, `brainEdit`, `stall`, `notesPrompt`): the next card.
- `freshSession` and the advisor cue get no outcome row, now or later.
- No count, no rate and nothing in the scorecard: a later card.
- No change to when a line is shown or cleared.

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. `tests/reminders.test.ts` holds one test for each cell of the table under Decided (eight cells), each checking the outcome row's `name`, `followed` and that its `rid` is the raise's.
- A lead line cleared by a dispatch, verdict or merge call writes no outcome row. A test shows it for the land nudge.
- One outcome row per raise at most: a second event for a raise that already has its outcome writes nothing. A node test shows it for the pure function.
- A raise whose outcome was not seen writes no outcome row and no error when the session ends or the mod reloads. The raises waiting for an outcome are held in memory only: no store key is added, and a test reads the store's keys before and after to show it.
- `tests/node/reminders.node.mjs` checks the outcome row's fields (`kind: 'reminder'`, `event: 'outcome'`, `name`, `rid`, `followed`, `at`, `sessionId`) and that the list's `followed` sentence for each of the four names is no longer empty or "not decided yet".
- No reminder's text, trigger or limit changes, and no raise is added or removed. With the `ledgerFile` option off nothing is written.
- `docs/internals.md`: the item on the reminder line gains the outcome line's fields and one sentence saying an outcome is written once per raise at most and only where the mod sees it. No other line of that file changes.
- `CHANGELOG.md`: this card's id is added inside the bracket at the end of the line that starts `- **Reminders are counted`. No other line of that file changes.
- No existing test is deleted, weakened or inverted; the two reminder test files change only by additions.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 3,500 bytes; the hand-back says what the added bytes are.

## Testing

- Planned: tests/reminders.test.ts: a land nudge cleared by a card call writes an outcome row with followed true and the raise's rid
- Red test: failed before the change (.delegation/MOD-529/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2566 pass, 0 fail, 1332 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2445 pass, 0 fail, Ran 2445 tests across 132 files. [91.68s] · 1.5 min · verify pass reused at merge
- Test files changed: 2 (tests/node/reminders.node.mjs, tests/reminders.test.ts); tests added: 28
- Worker ran:
  - single-file iteration in a scratch copy of the worktree under the scratchpad (the engine run takes about 7 seconds that way) -> showed the red run and a green r
  - the full engine suite (90.9 s, one run) and the node suite -> both green; no timeouts, so no re-run was needed.

## Review

Brain review (Fable 5.2): read the diff at a323498. Six files. The pure part is in hooks/lib/reminders.ts (`waitFor`, `settle`, `outcomeRow`, a list capped at 200); hooks/register.ts gains the in-memory list, `settleReminders` and eight one-line calls, and `landSeen` is awaited so a tool call settles a lead line before the tool's own work. Each raise settles at most once; no store key is added; the rows go through the ledger writer, so `ledgerFile` off writes none. Size 668,473 to 670,187 bytes (+1,714, limit 3,500). The reviewer's one `misreported` row is a wording slip in the ready line's `followed` sentence ("after the line ends" where the code and the card count from the raise); no test pins it and the next card, which rewords the same list, corrects it. Gates green: validate, node 2566, typecheck, engine 2445.
