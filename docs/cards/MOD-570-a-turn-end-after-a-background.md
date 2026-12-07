---
id: MOD-570
title: A turn end after a background start with no hand-back call is a wait, whatever the worker's words
domain: mod
tier: standard
tier_reason: every rule decided in the card; hook wiring in a large file
status: merged
judged: a1fb9a5df0f46cb56c55482a2af5b0940f084b96
patch: b7fb95464a81839811c26396ac50384fa088535a
issue: 853
fixes: []
scope: [hooks/lib/steps.ts, hooks/lib/waitstate.ts, hooks/register.ts, hooks/templates/brief.md, docs/guide.md, tests/node/waitbackground.node.mjs, tests/node/templates.node.mjs, tests/waitstate.test.ts, tests/reportask.test.ts, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

A briefed worker that starts a background command or a monitor and ends its turn to wait on it is judged no-report unless its last paragraph happens to match the wait words. Two thirds of no-report runs were verdicts written while the worker waited. Telling the wait from the worker's own background starts, not its words, stops those false verdicts.

## Decided

Read first: `hooks/lib/waitstate.ts` (`saysWaiting`, `heldByOwnRun`, `extractPause`); `hooks/lib/steps.ts` (`StepRecord`, `StepCall`, `newStepRecord`, `stepAfter`); in `hooks/register.ts` the `steps` map and its drop at the verdict row (`steps.delete`), `noteStep`, `noteLate`, `endWait`, the tool-call hook registered with no matcher (it starts with `endWait` and `driveGuard`), and in the turn-complete hook the wait test (the `if` under the comment `MOD-435: or its turn ended with no report`) and the `asked` line after it; line 69 of `hooks/templates/brief.md`.

1. **What a background start is.** A call by a briefed worker that the tool-call hook saw and that was not refused, and that is one of:
   1. a call of the tool `Bash` whose input has `run_in_background` set to `true`, and whose result is not an error (`out.isError !== true`);
   2. a call of the tool `Monitor` whose result is not an error;
   3. a call of the tool `Bash` whose result, written out with `JSON.stringify(out.result)`, contains `was moved to the background (ID:`.

   Nothing else. The words "in the background" in a command's output are not a start. A pure function in `hooks/lib/waitstate.ts` takes the tool name, the call's input and the hook's result and says yes or no.
2. **Where it is counted.** `StepRecord` gains an optional `background?: number`, absent at zero; `StepCall` gains an optional `background?: boolean`. `stepAfter` adds one when the call's `background` is true. `noteStep` (which runs only for a call that was not refused) passes the answer of point 1; its `out` parameter type widens to carry `result`. `newStepRecord` is unchanged (no `background` key). The record is dropped at the verdict row as today, so a resumed attempt starts at zero. Nothing is stored.
3. **The mark "handed back this turn".** A new module set in `hooks/register.ts`. The tool-call hook with no matcher adds `e.agentId` to it, next to its `endWait` call, when the tool is `SubagentHandback`. In the turn-complete hook, for a subagent's turn end, the id is taken out of the set once (`const handedBack = <set>.delete(agentId)`) at the first point where `agentId` is known, before any `return` that a briefed worker's turn end can take, so the mark never outlives the turn.
4. **The rule.** A pure function in `hooks/lib/waitstate.ts` takes the turn's text, the record's background count and the mark, and says the turn is held when all of these hold: the count is 1 or more; the mark is false; the text has no report line (`extractReport`), no pause line (`extractPause(text)`) and no usage-limit words (`detectRateLimit`). In the turn-complete hook's wait test, with every condition before it unchanged, the held test becomes: `saysWaiting(text)`, or this rule (count from `steps.get(agentId)?.background ?? 0`), or the existing no-report-and-`heldByOwnRun` test, in that order, so the rule runs before the agent listing is read.
5. **A held turn is today's wait, unchanged:** `noteWait` as W-1 left it, no report ask (the `asked` line already needs `!waitedOnly`), no judge, no pause counted, no attempt used.
6. **The late path.** `noteLate` takes the mark as one more parameter, and its early return (today `saysWaiting(text) || (!report && heldByOwnRun(…))`) also returns when the rule of point 4 holds for that worker.
7. **A turn in which the worker called the hand-back tool is judged as today**, whatever the record says. The word test (`saysWaiting`) stays as it is.
8. **The brief.** In `hooks/templates/brief.md`, line 69 is replaced. Old:

   ~~~
   - To stop while your own background job runs, print as the last line of that message a pause line, not a report: `[[pause v=1 task={{id}} reason=<one line>]]`. A pause is not an attempt; a third in one attempt, or a stop with neither line, is charged.
   ~~~

   New:

   ~~~
   - To wait on a background command or a monitor you started, end your message there: you are woken when it ends, and the wait is not an attempt. To stop for any other reason, print as the last line of that message a pause line, not a report: `[[pause v=1 task={{id}} reason=<one line>]]`. A pause is not an attempt; a third in one attempt, or a stop with neither line while nothing of yours runs in the background, is charged.
   ~~~
9. **Bytes.** `hooks/register.ts` is about 706,500 bytes with a ceiling of 720,000: aim for under 1,500 added bytes there.

## Docs and changelog (word for word)

`docs/guide.md`: directly after the sentence `A worker waiting on its own background job wakes the brain once; past `waitStallMin` (default 20) it says the worker is stalled.` add, on the same line after one space:

~~~
A briefed worker whose turn ends after it started a background command (`run_in_background`, or a command the platform moved to the background) or a monitor in this attempt, with no hand-back call in that turn, no report line, no pause line and no usage-limit words, is waiting too, whatever its last words say.
~~~

`CHANGELOG.md`, under `## Unreleased`, `### Changed`, after the entries that are there:

~~~
- **A worker waiting on its own background work is held as a wait, whatever its words.** A briefed worker whose turn ends after it started a background command or a monitor, with no hand-back call and no report line, is waiting: no verdict is written and no attempt is used, and the stalled line still speaks after `waitStallMin`. Before, only a turn whose last paragraph matched the wait words was held, and the rest were judged no-report while the worker waited. (MOD-570, #853)
~~~

## Tests

- `tests/node/waitbackground.node.mjs` (new; the red test is here):
  - The start test of point 1: `Bash` with `run_in_background: true` and a plain result is a start; the same with `isError: true` is not; `Monitor` is; `Monitor` with `isError: true` is not; a `Bash` result holding `Command did not complete within its 120s timeout and was moved to the background (ID: b1)` is; one holding `Command was moved to the background (ID: b2) after running for 30s` is; a `Bash` result holding `the suite is still running in the background` is not; a `Read` is not.
  - The rule of point 4: count 1, no mark, plain text `Gate started.` is held; each condition failing alone is not held (count 0; the mark true; a report line; a pause line; usage-limit text `You've hit your usage limit. Please wait for the background job; resets at 5pm.`).
  - `saysWaiting('Gate started.')` is false (so the engine tests below test the new rule, not the word test).
  - `stepAfter` with `background: true` twice gives `background` 2; `newStepRecord(...)` has no `background` key, and `stepAfter` with no `background` leaves it absent.
- `tests/waitstate.test.ts`, a new describe `MOD-570: a turn end after a background start is a wait`, with the world, `setup` (including its bottom `tool.call` hook) and `texts` of the `MOD-569: a worker's call ends its wait` describe:
  1. The worker calls `$.tool.call({ tool: 'Bash', command: 'npm test', run_in_background: true, agentId: 'agent-4' } as never)`; its turn ends with `Gate started.`: exactly one submitted text, the one holding `T-4 waiting on its own background job`; none holds `no-report`. Its next turn (a new turn id) ends with `REPORT`: a submitted text holds `T-4 attempt 1`.
  2. The same with `{ tool: 'Monitor', command: 'tail -f out.log', agentId: 'agent-4' }` in place of the command: the same expectations.
  3. A `Bash` call with no `run_in_background`, then `Gate started.`: a submitted text holds `no-report`.
  4. A background start, then `$.tool.call({ tool: 'SubagentHandback', message: 'Gate started.', agentId: 'agent-4' } as never)`, then the turn ends with `Gate started.`: a submitted text holds `no-report`.
  5. A background start, then the turn ends with `You've hit your usage limit. Please wait for the background job; resets at 5pm.`: a submitted text holds `no-report (rate limited`, as in the existing MOD-99 usage-limit test.
- `tests/reportask.test.ts`, one new test beside `a turn end held as a wait: no ask`, in the same world with `reportAsk` in `early`: the worker makes one background start (as case 1), its turn ends with `Gate started.`: `asks(w)` is empty.
- `tests/node/templates.node.mjs`: in the `MOD-457` test `the new line comes before the pause line`, the string `'- To stop while your own background job runs'` becomes `'- To wait on a background command or a monitor you started'`. This is the one existing test this card changes. Add one test: the brief template holds the new line of point 8 word for word.
- Expected to pass unchanged: every other test of `tests/waitstate.test.ts`, `tests/node/waitwords.node.mjs`, `tests/node/steps.node.mjs` (its `seenOf` compared whole: `seen` does not change in this card), `tests/steps.test.ts`, `tests/latereview.test.ts`, `tests/latehandback.test.ts`, `tests/node/latehandback.node.mjs`, every other test of `tests/reportask.test.ts`, `tests/node/redrule.node.mjs`. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The names of the two pure functions and of the mark set (grep `hooks/lib` and `hooks/register.ts` for each name first).
- Where exactly in the turn-complete hook the mark is taken out, within point 3's rule.
- Write one `choice:` line in the hand-back for each of these you decided.

## Not in this card

- A `background` field on the verdict row's `seen` object and its line in `docs/internals.md`: the next card.
- W-3 (a pause while a background start is on record gets the own-job allowance): a later card.
- The agent listing (`$.agent.list`) is not read for this rule.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- The pure start test and the pure held rule are in hooks/lib/waitstate.ts, and tests/node/waitbackground.node.mjs passes
- StepRecord and StepCall in hooks/lib/steps.ts carry the optional background count and flag, and noteStep in hooks/register.ts passes it
- A turn end of a briefed worker after a background start, with no hand-back call that turn, no report, no pause and no usage-limit words, writes no verdict and sends no report ask (tests/waitstate.test.ts MOD-570 describe, tests/reportask.test.ts)
- noteLate in hooks/register.ts returns early on the same rule
- hooks/templates/brief.md line 69 is replaced word for word, and tests/node/templates.node.mjs finds the new line
- docs/guide.md and CHANGELOG.md carry the text of the card word for word
- No existing test is deleted, weakened or inverted beyond the one MOD-457 find string the card names
- hooks/register.ts bytes before and after are stated in the hand-back
- The gates pass: validate, node, typecheck, test

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-570/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 16 s · verify pass reused at merge
- Gate node: pass · 2817 pass, 0 fail, 1556 skipped (engine tests: claude plugin test runs them) · 30 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 11 s · verify pass reused at merge
- Gate test: pass · 2674 pass, 0 fail, Ran 2674 tests across 150 files. [149.80s] · 3.8 min · verify pass reused at merge
- Test files changed: 4 (tests/node/templates.node.mjs, tests/node/waitbackground.node.mjs, tests/reportask.test.ts, tests/waitstate.test.ts); tests added: 14
- Worker ran:
  - node suite -> 2817 pass, 0 fail
  - the five new engine tests in `tests/waitstate.test.ts` (describe MOD-570) and the new reportask test -> all pass in the full engine run
  - could not run the new engine tests against the old code (no separate red run for them; the card named the red test as the pure file)

## Review

Brain review (Opus 5.5): the diff matches the card. isBackgroundStart and heldByBackground are pure in waitstate.ts; the StepRecord count is absent at zero; the per-turn mark handedBackNow is set in the no-matcher tool-call hook beside endWait and taken out once right after agentId is known; the turn-end test runs saysWaiting, then the background rule, then the agent-listing test; noteLate returns on the same rule. Brief line 69, guide and changelog word for word. register.ts 706,515 to 707,176 bytes. Review 20 confirmed, 1 unverifiable, 0 misreported. Hygiene scan clean.
