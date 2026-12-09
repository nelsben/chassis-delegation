---
id: MOD-590
title: A worker's turn stopped from outside is a labelled pause and is not asked for its report
domain: mod
tier: standard
tier_reason: every rule decided; an engine test of the turn-end and pause path
status: merged
judged: c6cd05597bb45a657b34bec0e6d6f0fa71905639
patch: 2e8c86061c5adb12f0230f1370b2ea7ff3a51aef
issue: 894
fixes: []
scope: [hooks/lib/turnend.ts, hooks/lib/waitstate.ts, hooks/lib/regtypes.ts, hooks/lib/attempts.ts, hooks/register.ts, tests/node/turnend.node.mjs, tests/turnend.test.ts, docs/guide.md, docs/internals.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

A worker whose turn is stopped from outside is treated like one that went silent: its row says no-report, the attempt is charged, and where the report ask is on the mod messages the stopped worker, which starts it again. The turn-end event says how the turn ended (isAborted and reason) and the mod reads neither field. A live check shows the hook hears a stopped worker's turn end with isAborted true.

## Decided

Read first: in `hooks/register.ts`, the worker branch of the `turn.complete` handler (from `const handedBack = handedBackNow.delete(agentId)` to the call of `finalize`), `pausedHandback`, the pause step of `finalizeOnce` (under the comment `MOD-226 (#270): a pause line and no report line is a pause`), the `blocked` and `malformed` advice overrides below it, `hostStopFor` and `resumedIfNew`; in `hooks/lib/waitstate.ts`, `pauseRow`, `pauseCapFor`, `pauseCapLine` and `textKey`; `Measured` in `hooks/lib/regtypes.ts`. Models for the tests: `tests/waitstate.test.ts` (the `MOD-226` block) and `tests/reportask.test.ts`.

Seen live on the current engine: a stopped worker's turn-end event has `isAborted: true`, `reason: 'aborted'`, an empty `answer` and no `usage`.

1. **`endedOf`.** A new file `hooks/lib/turnend.ts` exports `type Ended = 'aborted' | 'error' | 'refusal'` and the pure `endedOf(e: { isAborted?: unknown; reason?: unknown }): Ended | undefined`: `'aborted'` when `isAborted === true` or `reason === 'aborted'`; `'error'` when `reason === 'error'`; `'refusal'` when `reason === 'refusal'`; else `undefined` (an ordinary end, or an engine that sends neither field). The words in items 4 to 7 live in this file too, as exported constants or small functions, so `hooks/register.ts` holds calls only.
2. **Read once.** The worker branch of the `turn.complete` handler calls `endedOf(e)` once and carries the value to the judge.
3. **An interrupted turn.** That is a turn end where all of these hold: `endedOf` says `'aborted'`; the spawn is briefed (not ad hoc, not a reviewer) and not a foreground worker; no wrap-up was just sent (`warned` is false); the attempt is open after `resumedIfNew` ran (`spawn.verdictAttempt !== spawn.attempt`); the text has no report line; the text has no usage-limit words (`detectRateLimit` finds none); and `hostStopFor` finds no host stop. Call `hostStopFor` for this test only when `endedOf` says `'aborted'`. For an interrupted turn, in the handler:
   - it is not held as a wait: the waiting-words test, the background-start test and the own-agents test are skipped, and `noteWait` is not called;
   - it is not asked for its report: `askReport` is not called. `hooks/lib/reportask.ts` does not change;
   - it goes to `finalize` at once, like any hand-back.
4. **The judge records it as a pause.** In `finalizeOnce`, an interrupted turn (the same test: aborted, no report block, briefed, no usage-limit words, no host stop) is a pause with the reason `stopped from outside (interrupted)`. This wins over a pause line and over waiting words in the same text.
   - The count is the attempt's own pause count: `n = (spawn.pauses ?? 0) + 1`.
   - The cap is `cfg.pauseCap` exactly. It never goes through `pauseCapFor`, whatever the reason's words or the step record's background count.
   - `n` below the cap: `pausedHandback` records it. The attempt stays open and nothing is charged.
   - `n` at the cap: it is charged as any capped pause is (item 6).
5. **The interrupt's pause row.** `pauseRow` gains an optional `next`; absent, the row is byte for byte today's (`next=resume`, the wait text on the second line). For the interrupt the rows are, with no wait text:
   - long: `chassis-delegation: verdict=paused task=<label> attempt=<n/m> pause=<n>/<cap - 1> next=ask the person — stopped from outside (interrupted)`
   - short: `chassis-delegation: <label> attempt <n/m> paused (<n>/<cap - 1>) · next=ask the person — stopped from outside (interrupted)`
   - `setLastVerdict` gets `next: 'ask the person'`.
   - The ledger's pause row gains `ended: 'aborted'`.
   - The spawn record's `pausedAs` is `interrupt:<n>` (the pause number), not `textKey(text)`. Why: an interrupted turn's text is empty, so two interrupts in one attempt would have the same text key and `resumedIfNew` would read the second as a repeat of the first and drop it. No text key can equal `interrupt:<n>`, so the worker's next turn end, whatever it says, reopens the same attempt.
6. **The capped interrupt** (the third pause of the attempt at the default cap) is judged `no-report` and charged, as any capped pause. Its lines hold today's pause-cap line and `note: the turn was stopped from outside (interrupted); the mod cannot tell by whom`. Its advice is `{ kind: 'none', next: 'ask the person before resuming agent=<id>' }`, set beside the `blocked` and `malformed` overrides, whatever the budget.
7. **Labels on a judged row.** When the judged turn end has an `Ended` value and the host-stop rule did not rewrite the row (`hostEnded` is false), the row's lines gain one note:
   - `aborted`: `note: the turn was stopped from outside (interrupted); the mod cannot tell by whom`
   - `error`: `note: the turn ended on an error (an API failure or the context limit)`
   - `refusal`: `note: the turn ended on a refusal`

   This covers an aborted turn end that does carry a report line: it is judged as today and gains the note. For `error` and `refusal` nothing else changes: the wait tests, the report ask, the charge and the advice are today's. A turn end that is asked for its report is not judged, so its label shows only when that turn end is the one judged.
8. **The ledger.** The verdict row of a judged briefed attempt gains `ended` (the `Ended` value) when there is one, host stop or not. It is absent on an ordinary end.
9. **Unchanged.** A usage-limit turn and a host-stopped turn are handled as today whatever the event says (item 8 still applies). An ad hoc agent, a reviewer, a foreground worker and a turn end on an attempt already judged are handled as today.
10. **Bytes.** `hooks/register.ts` is 708,397 bytes and the ceiling is 720,000 (`tests/node/regsize.node.mjs`, which you may not change). Keep words and logic in `hooks/lib/turnend.ts`.

## Docs and changelog (word for word)

`docs/guide.md`: a new paragraph directly after the paragraph that begins `A worker that must stop while its own background job runs prints a pause line`:

~~~
A worker whose turn is stopped from outside (interrupted) with no report line is recorded as a pause too, with the reason `stopped from outside (interrupted)` and `next=ask the person`. The mod cannot tell who stopped it, so it does not ask that worker for its report line and does not hold it as a wait: ask the person before you resume it. It counts as one of the attempt's pauses against the plain `pauseCap`, never the cap of 12, so the third pause is charged. A row for a turn that ended on an API error, the context limit or a refusal says so in a `note:` line.
~~~

`docs/internals.md`: a new bullet directly after the bullet that begins `- MOD-543: a verdict line carries \`seen\``, starting with this card's own id in place of `<id>`:

~~~
- <id>: a verdict line carries `ended` (`aborted`, `error` or `refusal`) when the judged turn's end event said so (`isAborted`, or its `reason`); it is absent on an ordinary end and on an engine that sends neither field. The pause line written for an interrupted turn carries `ended: aborted`. An interrupted turn's text is empty, so its pause is kept on the spawn record as `pausedAs: interrupt:<n>`, not as a text key.
~~~

`CHANGELOG.md`: a new `## Unreleased` heading above `## 0.9.84 — 2026-12-07`, with a `### Changed` heading and these two entries, each ending with this card's id and issue number in the form the entries below use (`(MOD-nnn, #nnn)`):

~~~
- **A worker stopped from outside is labelled so, and is not asked for its report.** When a worker's turn is interrupted, its row says the turn was stopped from outside and tells the brain to ask the person before resuming; the mod no longer asks that worker for its report line or holds it as a wait. A turn that ended on an API error, the context limit or a refusal is labelled too. The ledger row carries `ended`.
- **An interrupted turn is a pause, not an attempt.** An interrupted turn with no report keeps its attempt open, as a pause does, with `next=ask the person`; it counts against the plain `pauseCap`, so the third pause in one attempt is charged.
~~~

## Tests

`tests/node/turnend.node.mjs` (new, pure):

- `endedOf` over the four reasons, `isAborted: true` with no reason, and an event with neither field.
- The three notes and the two `next` texts are the words above.
- `pauseRow` with `next: 'ask the person'` prints the long row of item 5; with no `next` it prints `next=resume` and the wait text as today.

`tests/turnend.test.ts` (new, engine; each engine test costs about 600 ms, so keep to these). `tests/harness.ts` is on the forbid list and its `turnInput` fixes `isAborted: false` and `reason: 'answer'`: spread its value and override the two fields.

- An aborted turn end with an empty answer and `early: ['reportAsk']` set: no message is sent to the worker; the row is `verdict=paused` with `next=ask the person`; the attempt number does not move; the ledger pause row has `ended: 'aborted'`.
- The same turn end after a background start on the worker's step record: not held as a wait (the paused row arrives).
- Three aborted turn ends with an empty answer in one attempt: pause 1/2, pause 2/2, then a `no-report` row with the pause-cap line, the aborted note and `next=ask the person before resuming agent=`.
- An aborted turn end that carries a report line: judged as today, with the aborted note and `ended: 'aborted'` on the ledger row.
- A turn end with `reason: 'error'` and no report: without `reportAsk` the row is `no-report` with the error note and the ledger row has `ended: 'error'`; with `reportAsk` set the worker is asked, as today.
- An ordinary turn end: no `ended` field on the ledger row and no note.

Pinned today and not to change: `tests/node/pausecap.node.mjs` reads `pause=2/4` and `pause=2/2` from `pauseRow`; `tests/waitstate.test.ts` reads `next=resume` and `paused (4/11)` from the pause rows.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- How the `Ended` value reaches `finalizeOnce` and `pausedHandback` (a field on `Measured`, or an argument).
- How `pausedHandback` takes the interrupt's `next`, `ended` and `pausedAs`, and how `pauseRow` leaves the wait text out.
- Whether `ended` also sits on the stored attempt record or only on the ledger row.
- The names of the constants and helpers in `hooks/lib/turnend.ts`, other than `endedOf` and `Ended`.
- How the engine test shows that no message was sent to the worker.

## Not in this card

- A foreground worker's stopped turn (its hand-back is judged by the tool-call hook, which does not see the turn-end event).
- Telling who stopped the worker.
- Any change to the report ask, the wait rule, `pauseCapFor` or the own-job allowance.
- An option or an `early` name.

## Done when

- hooks/lib/turnend.ts (new) exports endedOf and the Ended type as decided, and tests/node/turnend.node.mjs (new) covers the four reasons, the flag alone, an event with neither field, the note and next words, and pauseRow with and without next
- An interrupted turn of a briefed background worker with no report line is not asked for its report (early reportAsk set) and is not held as a wait (a background start on its step record), and its row is verdict=paused with next=ask the person and the reason stopped from outside (interrupted); the attempt number does not move and the ledger pause row has ended aborted
- Three interrupted turns with an empty answer in one attempt give pause 1/2, pause 2/2, then a charged no-report row with today's pause-cap line, the aborted note and next=ask the person before resuming agent=<id>
- An interrupted turn that carries a report line is judged as today and gains the aborted note; its ledger verdict row has ended aborted
- A turn end with reason error or refusal and no report is labelled with its note on the judged row and ended on the ledger row; the wait tests, the report ask, the charge and the advice for it are today's
- An ordinary turn end writes no ended field and no note, and a worker's own pause line still prints next=resume with the wait text
- docs/guide.md, docs/internals.md and CHANGELOG.md carry the words the card gives
- hooks/register.ts is at most 720,000 bytes and the validate, node, typecheck and test gates pass

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-590/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2871 pass, 0 fail, 1577 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2699 pass, 0 fail, Ran 2699 tests across 151 files. [107.56s] · 1.8 min · verify pass reused at merge
- Test files changed: 2 (tests/node/turnend.node.mjs, tests/turnend.test.ts); tests added: 14
- Worker ran:
  - the engine suite twice in the foreground -> 2699 pass, 0 fail both times

## Review

Brain review (Fable 5.2): read the whole source diff. endedOf and the row words sit in hooks/lib/turnend.ts; register.ts grew 1,773 bytes to 710,170 (ceiling 720,000). The interrupt test is the same in the handler and the judge (aborted, no report line, no usage-limit words, no host stop), so a host-stopped or usage-limit turn keeps today's path. The interrupt's pause uses cfg.pauseCap directly, is keyed interrupt:<n> so a second empty-text interrupt is counted, drops the own-job wait text, and says next=ask the person in the long row, the short row and the last verdict. The capped interrupt is a charged no-report with advice kind none. Error and refusal are labelled only. A worker's own pause row is byte for byte unchanged when no next is given. Reviewer: 19 confirmed, 2 unverifiable (how many times the suite ran, and the order the engine tests were written), neither a defect. Known edge kept from the design: the interrupt shares the attempt's pause count, so a worker that already paused twice is charged on its first interrupt. Not covered: a foreground worker's stopped turn, and a stop made by hand in the window is taken as the same event as the session's own stop, which is the one seen live.
