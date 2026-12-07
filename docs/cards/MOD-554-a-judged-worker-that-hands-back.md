---
id: MOD-554
title: A judged worker that hands back again at the same commit leaves one row and a late mark, where today it leaves nothing
domain: mod
tier: standard
tier_reason: engine tests across the turn-end, send and ledger paths, so no cheaper draw on the first attempt
status: merged
issue: 807
fixes: []
scope: [hooks/register.ts, hooks/lib/attempts.ts, hooks/lib/regtypes.ts, tests/latehandback.test.ts, tests/node/latehandback.node.mjs, tests/rows.test.ts, docs/internals.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, hooks/lib/verify.ts, hooks/lib/review.ts, hooks/lib/reportask.ts]
red_test: tests/latehandback.test.ts: a background worker judged consistent whose later turn, with a new turn id, ends with a report line naming the judged sha leaves one row that says handed back again at the judged commit, and its record carries late
gate: validate, node, typecheck, test
budget: 3-attempts
spend: 10
---
## Why

A worker whose attempt is already judged can end a turn again without that being a new attempt: it reports late, after the mod judged its commit from git, or it answers a message from the main assistant without a new commit. Today that hand-back leaves no row and no mark, so nothing says the worker answered and late reports cannot be counted. This card makes it leave one row and one mark, and changes no verdict.

## Decided

What exists (read first, mostly not changed):

- A briefed worker whose attempt is judged has `verdictAttempt` equal to `attempt` on its spawn record. When such a worker ends a turn again, the worker branch of the `turn.complete` handler in `hooks/register.ts` calls `resumedIfNew`. That function reopens the attempt in four cases it names (a pending resume, a malformed report, a pause, a no-report followed by a report), records a resume attempt when the report names a sha other than the one judged (`isResumeAfterJudged` in `hooks/lib/attempts.ts`), and otherwise returns the spawn unchanged. For an unchanged, judged spawn nothing further runs: no row, no mark.
- A message the main assistant sends to a judged worker is a recorded resume only when the last verdict failed (`resumeTarget`). After a passing verdict, or a verdict judged from git that passed, the message is delivered and nothing is recorded; the `session.send` hook notes the delivery time in the map `messaged` under the worker's agent id.
- The host can deliver one turn end twice. In the test harness `turnInput` gives every turn end of one agent the same turn id unless a fourth argument is passed; `tests/hooks4-store.test.ts` has `a hand-back delivered twice (notification and tool result) leaves exactly one verdict row on the ledger`.
- `appendRow` (in `hooks/lib/hosthelp.ts`) adds a row to the rows the session shows; `wakeBrain` starts a turn of the main assistant for a row and already honours the option `wakeOnVerdict`. `noteWait` in `hooks/register.ts` shows how a one-line row is built (`${PLUGIN}: …`), appended and woken for.
- `ledgerRowKey` in `hooks/lib/attempts.ts` gives the key a ledger row is written under; a row with no `verdict` and no known `kind` has no key and is always written.

The turn the verdict came from:

- `SpawnRecord` in `hooks/lib/regtypes.ts` gains `verdictTurn?: string`. Where the worker branch of the `turn.complete` handler has the attempt judged, the turn id of that turn end is written with `verdictAttempt`. Every other route to a verdict (a foreground worker's Agent result, `dispatch verify`, a record from before this card) leaves it unset. A later write of `verdictAttempt` by another route drops it: `finalizeOnce`, the over-spend verdict (`overSpend`), the mirror of a verify's review onto the worker (`mirrorVerifyReview`) and the hand-back after the task closed each leave `verdictTurn` out of the spawn record they write. One write keeps it on purpose: the review's own write of the spawn record (the one beside `reviewLine`), because a review is not a new judgement of the worker's turn and a reviewed attempt must still be able to hand back late.

When a hand-back is late. A pure function in `hooks/lib/attempts.ts` (no `$`) decides, and all of these must hold:

- the last record of the worker's line of attempts has the spawn's attempt number, a `kind` of `spawn` or `resume`, a verdict other than `pending`, a `sha`, this worker's `agentId`, and none of `retired`, `blocked` and `late`;
- the spawn's `verdictTurn` is set, this turn end carries a turn id, and the two differ;
- the hand-back holds a report line, or the map `messaged` holds a delivery to this worker later than the record's `verdictAt`. A report line counts whatever sha it names here: one that named another sha was made a resume attempt before this point.

The function also says whether the main assistant is woken: only when `messaged` holds a delivery to this worker later than the record's `verdictAt`.

The delivery time must outlive the main assistant's turn. `flushWakes` empties `messaged` at the end of each turn of the main assistant, and the usual order is: the main assistant sends the message, its turn ends, the worker ends its turn later. So the time the late check reads is kept in a second module map beside `messaged` (agent id to delivery time), set at the same place in the `session.send` hook and never emptied by `flushWakes`. Wherever this card says `messaged` holds a delivery, read that second map. It is not saved across a reload of the mod: after a reload an earlier delivery is forgotten, and the internals bullet says so. `messaged` itself and `flushWakes` do not change.

Where it runs, in the worker branch of the `turn.complete` handler, after `resumedIfNew` returned and only when the spawn it returned is still judged (`verdictAttempt` equals `attempt`):

- not for an ad hoc spawn, a reviewer, a foreground worker (`foreground` as that branch already computes it), a turn end after a wrap-up message (`warned`), or a spawn that carries `malformed`, `pausedAs` or `pauseCharged`;
- not when the turn's text is the wait the code already tells apart: `saysWaiting` gives true, or the text has no report line and `heldByOwnRun` gives true.

What it does when the function says yes, once:

- The attempt's record gains `late: 'report'` when the hand-back held a report line, else `late: 'none'`, and `lateAt` (the time). `AttemptRecord` gains both fields. Nothing else on the record changes: not the verdict, not the sha, not the count.
- One ledger row: `kind: 'late'`, the task, subtask, attempt and sha of the record, `late`, `at`, the worker's `agentId`, `judgedFrom` when the record carries it, and the session and root fields the mod's other ledger rows carry. It has no `verdict` field. `ledgerRowKey` gives it the key `late|<task>|<subtask>|<attempt>`, so it is written once per attempt.
- One row, word for word, with the plugin's name first as `noteWait` writes it, then the task label, then:

~~~
handed back again at the judged commit <sha> with a report line: nothing was judged again. To judge it again: dispatch task=<ID> verify=<sha> (or /dispatch <ID> --verify <sha>)
~~~

  For `late: 'none'` the words `with a report line` read `with no report line`. `<sha>` is the record's sha as recorded; `<ID>` is the task id.
- The row is appended with `appendRow` always, and passed to `wakeBrain` only when the function says the main assistant is woken.
- Nothing is verified, no reviewer is started, no attempt is added, nothing is charged, no reminder is raised or settled, and the spawn record changes only by what the record write needs.

A later hand-back of the same attempt finds `late` on the record and adds nothing.

The texts:

- `docs/internals.md`, under `## Known issues`: one bullet that starts `**A judged worker that hands back again**` and says when the row is written (a new turn, a report line or a message from the main assistant since the verdict), what it changes (nothing but the `late` mark and one ledger row of kind `late`), when the main assistant is woken, and that a foreground worker's result is unchanged.
- `CHANGELOG.md`, under `## Unreleased`, `### Fixed`, word for word:

~~~
- **A worker that hands back again at the commit already judged is no longer silent.** The hand-back leaves one row that names the commit and the command that judges it again. It changes no verdict and uses no attempt. (MOD-554, #807)
~~~

## Left to you

- The names of the pure function and its inputs, and how the turn id reaches the place where `verdictAttempt` is written.
- Whether `resumedIfNew`'s reopen cases drop `verdictTurn` with the other verdict fields; either is right, since the next judgement writes or clears it.
- How the record is written back; the code that marks a record `retired` shows a way.
- How the engine tests deliver a message from the main assistant to a judged worker; `tests/hooks.test.ts` shows a way. That file is read, not changed.

## Not in this card

- A foreground worker's hand-back through its Agent result: it shows the stored verdict text again, as today.
- A hand-back whose report names a sha when the judged record has none (a blocked or no-report attempt): as today.
- A message that reached the worker without a `session.send` event: it is not in `messaged`, so it wakes no one.
- Keeping the delivery time across a reload of the mod.
- Any change to `resumedIfNew`'s cases, to the verifier, to the reviewer or to what a resume is.
- Dropping a hand-back the platform delivers again to the main conversation.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms).

## Done when

- The red test passes. In `tests/latehandback.test.ts` (new, engine): the row holds the words given under Decided with `with a report line`, the record carries `late: 'report'` and `lateAt`, the record's verdict and sha are unchanged, the task still has one attempt, the ledger holds one row of kind `late` for the attempt, and no verifier command ran for the second turn end.
- The same after a verdict judged from git (`judgedFrom: 'git'` on the record): the row, the mark, a ledger row that carries `judgedFrom`, and no second verify. `tests/gitverify.test.ts` shows the set-up and is read, not changed.
- A later turn end whose report names a newer sha is a resume attempt as today, with no `late` mark and no late row. A test shows it.
- A third turn end at the judged sha, with another new turn id, adds no row and no ledger row. A test shows it.
- With no message from the main assistant since the verdict, a late report line appends the row and starts no turn of the main assistant, with `wakeOnVerdict` on. With a message delivered to the worker after a consistent verdict and a later turn end with no report line, the row says `with no report line`, the record carries `late: 'none'`, and with `wakeOnVerdict` on the main assistant is woken with the row. A test for each.
- A message delivered to the worker in a turn of the main assistant that has since ended (the test ends the main assistant's turn between the send and the worker's turn end) still gives the `with no report line` row, the `late: 'none'` mark and, with `wakeOnVerdict` on, the wake. A test shows it.
- The four writes named under Decided leave `verdictTurn` out, and the review's write keeps it. A test in `tests/latehandback.test.ts` shows the second: after the judged attempt is reviewed (the reviewer's hand-back is recorded; `tests/review.test.ts` shows the set-up and is read, not changed), a later turn end of the worker with a new turn id and a report line at the judged sha still leaves the late row and the `late: 'report'` mark.
- Today's path, each shown by a test in `tests/latehandback.test.ts`: (a) a second turn end with the same turn id as the judged one leaves nothing; (b) a later turn end with no report line and no message from the main assistant since the verdict leaves nothing; (c) a later turn end whose text says the worker waits leaves nothing; (d) a spawn judged with no turn id recorded (seed the spawn record without `verdictTurn`) leaves nothing.
- `tests/node/latehandback.node.mjs` (new, node) checks the pure function in `hooks/lib/attempts.ts` for each condition under Decided (each one failing alone gives no), for the two `late` values and for the wake answer, and checks that `ledgerRowKey` gives a row of kind `late` the key `late|<task>|<subtask>|<attempt>`.
- `tests/hooks4-store.test.ts` and `tests/hooks.test.ts` are not in scope and pass unchanged. If a test anywhere fails only because a spawn record it compares whole now carries `verdictTurn`, or a ledger it counts now holds a row of kind `late`, stop and send an amend that names the test and its file.
- `docs/internals.md`: the list under `## Known issues` gains the bullet described under Decided, directly after the bullet that starts `**A worker whose turn the host ended**`. One other sentence of that file changes: in the bullet that starts `**A worker judged from git**`, the sentence `A late report at the same sha writes nothing; at a newer sha it is a resume attempt as ever.` becomes `A late report at the same sha leaves one row and a late mark and judges nothing again (MOD-554); at a newer sha it is a resume attempt as ever.` No other line of that file changes.
- `CHANGELOG.md` holds the entry given under Decided under `## Unreleased`, `### Fixed`. No other line of `CHANGELOG.md` changes.
- No existing test is deleted, weakened or inverted except the one this card names in `tests/rows.test.ts`: in the test `one row per attempt, however many times the hand-back fires` (under `MOD-74: a row when a worker hands back`), only the split pattern changes, from `'T-4 handed back'` to `'T-4 handed back ·'`, and its expected count stays 2. Its second turn end is a late hand-back and now leaves the late row, whose words `handed back again` the old pattern also counted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 2,200 bytes; the hand-back says what the added bytes are.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/latehandback.test.ts: a background worker judged consistent whose later turn, with a new turn id, ends with a report line naming the judged sha leaves one row that says handed back again at the judged commit, and its record carries late
- Red test: failed before the change (.delegation/MOD-554/red-3.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2694 pass, 0 fail, 1527 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2644 pass, 0 fail, Ran 2644 tests across 145 files. [103.20s] · 1.7 min · verify pass reused at merge
- Test files changed: 3 (tests/latehandback.test.ts, tests/node/latehandback.node.mjs, tests/rows.test.ts); tests added: 20
- Worker ran:
  - nothing beyond the gate and the red run.
- Attempts: 3

## Review

Brain review (Fable 5.2): read every changed line of hooks/, docs/ and tests/rows.test.ts at fda3073. lateHandback, lateText and lateRow in hooks/lib/attempts.ts are pure and match the card; noteLate runs in the worker branch of the turn-end handler only for a judged, briefed background worker, writes the late mark, one ledger row of kind late and one row, and wakes the main assistant only after a delivery later than the verdict. Two corrections came out of the run and are in the card: the delivery time is kept in a second map that the end of a main-assistant turn does not empty (the first design would almost never have fired the no-report row), and verdictTurn is dropped by the over-spend, verify-mirror and after-close writes as well as finalizeOnce, while the review's write keeps it so a reviewed attempt can still hand back late (a test shows it). tests/rows.test.ts changes only its split pattern. Three Sonnet attempts (the first stopped on that test, the second on the review's refute of the verdictTurn rule); last review 14 confirmed, none refuted. Gates: validate 0, node 2694, typecheck 0, engine 2644. hooks/register.ts 696,381 to 698,423 bytes.
