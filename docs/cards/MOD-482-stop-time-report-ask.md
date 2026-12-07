---
id: MOD-482
title: "A briefed worker whose turn ends with no report line is asked for it once, where the repo file's early list names reportAsk, and the next turn end is judged"
domain: mod
tier: standard
status: merged
issue: 699
scope: [hooks/lib/reportask.ts, hooks/lib/reminders.ts, hooks/lib/regtypes.ts, hooks/register.ts, docs/internals.md, docs/configuration.md, CHANGELOG.md, tests/node/reportask.node.mjs, tests/reportask.test.ts, tests/node/reminders.node.mjs]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/**, hooks/templates/**, hooks/types/**, hooks/lib/brief.ts, hooks/lib/waitstate.ts, hooks/lib/verify.ts, hooks/lib/early.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts, tests/node/regsize.node.mjs]
red_test: "tests/node/reportask.node.mjs: shouldAskReport for a briefed, unjudged attempt whose text has no report line, no pause line, no waiting words and no usage-limit words gives true, and the same text with a report line gives false"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

About one worker run in twenty ends with no report line. The mod then writes a no-report verdict, charges the attempt and wakes the brain, when the work is often done and only the last line is missing. In the cases traced, the resumed worker gave its report and the same attempt passed. This card has the mod ask for the line once, itself, before anything is judged. It is the first behaviour behind the repo file's `early` list.

## Decided

The route:

- The ask is sent from the worker branch of the turn-end handler (`on('turn.complete'` in `hooks/register.ts`), the way the spend wrap-up is sent: one `$.session.send` to the agent. When it is delivered, that turn end is not judged; the worker's next turn end is the hand-back. No stop hook is used.
- It sits after the spend check and the wait check and before the judge: where today's code is about to post the hand-back and call `finalize` for a background worker.

The switch:

- The ask is sent only where the session's repo file names `reportAsk` in `early` (`earlyOn` in `hooks/lib/early.ts`, read and not changed). Without the name nothing in this card runs and every row is as today.

When it is sent. All of these hold at a worker's turn end:

- the worker is briefed, not a reviewer and not ad hoc;
- the attempt has no verdict;
- it was not started in the foreground;
- no spend wrap-up was delivered at this turn end (the spend wrap-up wins when both are due: a worker gets one message at one turn end);
- the turn is not being held as a wait;
- the text (the answer plus the hand-back, as the judge reads it) is not empty and has no report line, no pause line that parses, no waiting words and no usage-limit words;
- the hand-back would not be closed as already merged or branch gone: `closedReason($, spawn, undefined)`, the function `finalize` calls for that, gives no reason;
- this attempt has not been asked.

The deciding function and the text (new pure file `hooks/lib/reportask.ts`, no `$`):

- `shouldAskReport(i)` with `i = { briefed, judged, asked, holdsOwnRun, text, task }` gives true only when `briefed` is true, `judged`, `asked` and `holdsOwnRun` are false, `text` is a non-empty string, `extractReport(text)` and `extractPause(text, task)` are undefined, `saysWaiting(text)` is false and `detectRateLimit(text)` finds none. The conditions it does not take (foreground, wrap-up delivered, the closed reason, the switch) are tested by the caller, the cheap ones first; `closedReason` is called last.
- `reportAskText(task)` gives this text, word for word, with the task id in place of `<ID>`:

~~~
chassis-delegation: your reply has no report line, so your work cannot be checked yet. Do not redo any work. If the work is done, end your next reply with the report line exactly as the brief's last section gives it (it starts [[report v=1 task=<ID>). If you are waiting on a command or a job you started, end with the pause line the brief gives instead. Write nothing after that line.
~~~

One ask per attempt:

- "Asked" is kept on the stored spawn record as the attempt's number (`SpawnRecord` in `hooks/lib/regtypes.ts` gains `reportAsked?: number`), written when the ask is delivered, so a reload does not ask twice.
- An ask that is not delivered, or a send that throws, changes nothing: a debug line, and the turn end is judged as it is today.
- It is not a resume and is not charged: no attempt is added and no verdict is written for the asked turn end. The brain is not woken for the ask and no row is added to the conversation for it.

The next judged turn end of that attempt:

- A report line or a pause line is handled as today.
- With neither, the no-report path runs as today, and the verdict row gains this line among its lines (in both forms of the row, as the other `note:` lines ride), word for word:

~~~
note: the worker was asked once for its report line and gave none
~~~

- Whatever the verdict, the ledger row that carries it gains `reportAsked: true` when the attempt was asked.

It is a reminder:

- The list in `hooks/lib/reminders.ts` gains an entry at its end: name `reportAsk`, audience `worker`, not limited, `followed`: `the worker's next judged turn end for that attempt carries a report line or a pause line`.
- The raised row is written when the ask is delivered, through `raiseReminder`, with the worker's task, subtask, attempt and agent id.
- The outcome row, through the waiting list and `settle` as the cards before this one left them, with whatever event this needs added: `true` when the next judged turn end of that attempt carries a report line or a pause line that parses; `false` when it carries neither (an amend line alone is neither). A turn end held as a wait settles nothing. No further turn end (stopped, aborted, gone stale) gives no outcome row.

The texts:

- `docs/internals.md` gets a short paragraph beside the hand-back description: what the ask is, that it is made once per attempt and only under `early`, that it is not an attempt, and that `reportAsked` on a ledger row marks it.
- `docs/configuration.md`, the `early` row: `(no behaviour reads it yet)` becomes `(a worker whose turn ends with no report line is asked for it once before it is judged)`.
- `CHANGELOG.md`, under `## Unreleased`, `### Added`, word for word:

~~~
- **A worker that ends without its report line is asked for it once.** Where the repo file's `early` list names `reportAsk`, the mod sends the worker one message at its turn end and judges the next one. The ask is not a resume and uses no attempt. (MOD-482, #699)
~~~

## Left to you

- The exact line in the worker branch, within "after the spend check and the wait check, before the judge".
- Helper names beyond the two named, and the shape of any event added to `settle`.
- Where in `docs/internals.md` the paragraph goes.
- `tests/node/reminders.node.mjs` pins the list of names and the list of names whose audience is `worker` (`['spendWarn']`): both gain `reportAsk` at the end. The count of entries for the brain (9) and the limited list do not change. If another assertion in that file fails, say which in the hand-back. `tests/reminders.test.ts` is not in scope: if a test there fails, stop and send an amend.

## Not in this card

- Judging silent work from git (the next step's card).
- Checking the report line's fields at the ask (the verifier does that).
- Changing the brief template, the waiting rules or the no-report advice.
- A reviewer's missing end line.
- Making the ask unconditional: that is decided after ten asks are on record.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 90 seconds).

## Done when

- The red test passes. `tests/node/reportask.node.mjs` also checks false for each single condition that fails (not briefed, judged, already asked, `holdsOwnRun`, empty text, a pause line, waiting words, usage-limit words), and that `reportAskText('T-1')` holds `[[report v=1 task=T-1` and no `<ID>`.
- `tests/reportask.test.ts` (new, engine), with `early` naming `reportAsk`: a briefed background worker whose turn ends with plain text gets one message that holds the ask text and no verdict row is written; its next turn ends with a report line and is judged; the ledger row carries `reportAsked: true`; the outcome row for the `reportAsk` raise says followed.
- The same worker ending twice with plain text: one ask, then a no-report row whose text holds the note line and whose ledger row carries `reportAsked: true`, and an outcome row that says not followed.
- Without the name in `early`: no message, and the no-report row is written at the first turn end, as today. A test shows it.
- A turn end where the spend wrap-up was delivered: no ask. A turn end held as a wait: no ask. A hand-back that is closed as already merged: no ask. An ask that is not delivered: the turn end is judged as today. A test for each.
- No attempt is added by the ask: the attempt's number and the task's attempt count are the same before and after. A test shows it.
- After a reload between the ask and the next turn end (the stored spawn record is all that is left), a second plain turn end is not asked again. A test shows it.
- `hooks/lib/early.ts` is not changed.
- The raised row for `reportAsk` is written only when the ask is delivered.
- No existing test is deleted, weakened or inverted except the two name lists in `tests/node/reminders.node.mjs`, which gain `reportAsk`.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 2,000 bytes; the hand-back says what the added bytes are.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/reportask.node.mjs: shouldAskReport for a briefed, unjudged attempt whose text has no report line, no pause line, no waiting words and no usage-limit words gives true, and the same text with a report line gives false
- Red test: failed before the change (.delegation/MOD-482/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2646 pass, 0 fail, 1465 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2583 pass, 0 fail, Ran 2583 tests across 140 files. [100.39s] · 1.7 min · verify pass reused at merge
- Test files changed: 3 (tests/node/reminders.node.mjs, tests/node/reportask.node.mjs, tests/reportask.test.ts); tests added: 24
- Worker ran:
  - whole-suite `claude plugin test`, validate, node suite and typecheck at the commit -> all pass
  - could not run `tests/reminders.test.ts` on its own (the engine runs whole folders); it ran in the full suite and passed

## Review

Brain review (Fable 5.2): one Sonnet attempt; review 23 confirmed, 0 refuted, 2 misreported (a check-order sentence and a suite time in the hand-back text, no code change needed). Source diff read in full: the ask sits in the worker branch of the turn-end handler after the spend and wait checks, is sent only under early: reportAsk, writes reportAsked only on delivery, adds no attempt, and the next judged turn end settles the reminder. Worker's choices accepted: a spawn record rebuilt from memory or the ledger is not asked; the quiet form carries the note as its own line; the over-spend ledger row carries reportAsked too. register.ts +1,886 bytes (limit 2,000). No repo names reportAsk yet, so nothing changes until one does.
