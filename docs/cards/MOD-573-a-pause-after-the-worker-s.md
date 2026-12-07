---
id: MOD-573
title: A pause after the worker's own background start gets the own-job allowance
domain: mod
tier: standard
tier_reason: every rule decided; an engine test of the pause path
status: merged
judged: b774b69c2b8057a71ef051b937951f6c6d3b515b
patch: be62643ce72c9ff542b58f1c0465a4d31d422194
issue: 855
fixes: []
scope: [hooks/lib/waitstate.ts, hooks/register.ts, docs/configuration.md, CHANGELOG.md, tests/node/pausebackground.node.mjs, tests/waitstate.test.ts]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

A third pause in an attempt is charged unless the reason's words name the worker's own job, so whether a wait on a long render is charged depends on wording. Since MOD-570 the step record counts the worker's background starts; a pause in an attempt with one on record should get the own-job allowance.

## Decided

Read first: `PAUSE_CAP`, `OWN_JOB`, `ownJobWait`, `OWN_WAIT_CAP`, `pauseCapFor`, `SAID_WAIT_REASON`, `pauseRow` and `pauseCapLine` in `hooks/lib/waitstate.ts`; in `hooks/register.ts` the hand-back's pause step (under the comment `MOD-226 (#270): a pause line and no report line is a pause`), the `steps` map and its drop at the verdict row (`steps.delete`), and the `background` field of `StepRecord` in `hooks/lib/steps.ts` (MOD-570: the count of background starts the tool-call hook saw in this attempt, absent at zero).

1. **The cap.** `pauseCapFor(reason, cap = PAUSE_CAP, background = 0)`: when `background` is above zero, or `ownJobWait(reason)` is true, the answer is `Math.max(OWN_WAIT_CAP, cap)`; else `cap`. Nothing else in the function changes.
2. **The one call** in the pause step passes the background count of the worker's step record: `steps.get(<the spawn's agent id>)?.background ?? 0`, or 0 when the spawn has no agent id. This holds for a pause line and for the pause given to a hand-back that only says it waits (`SAID_WAIT_REASON`).
3. **The record is still there at the second and third pause of one attempt:** a pause returns before the verdict row, where the record is dropped. A resumed attempt (after a verdict) starts at zero, as today.
4. **The allowance itself does not change:** twelve, or `pauseCap` when higher; the pause at the cap is still charged. The pause row and the pause-cap line print the cap that applied, as today.
5. **A pause with no background start on record** is counted as today, by the words of its reason.
6. **The brief does not change.**

## Docs and changelog (word for word)

`docs/configuration.md`, the `pauseCap` row: the words `a pause that waits on the worker's own job gets a cap of 12, or `pauseCap` when that is higher.` become:

~~~
a pause that waits on the worker's own job, or any pause in an attempt where the worker started a background command or a monitor, gets a cap of 12, or `pauseCap` when that is higher.
~~~

`CHANGELOG.md`, under `## Unreleased`, `### Changed`, after the entries that are there:

~~~
- **A pause while the worker's own background work runs is not charged.** A pause in an attempt where the worker started a background command or a monitor gets the own-job allowance (twelve, or `pauseCap` when higher), whatever its reason says. Before, the allowance depended on the words of the reason. (MOD-573, #855)
~~~

## Tests

- `tests/node/pausebackground.node.mjs` (new; the red test is here): `pauseCapFor('render 3 of 5', 3, 1)` is 12; `pauseCapFor('render 3 of 5', 3, 0)` is 3; `pauseCapFor('render 3 of 5', 3)` is 3; `pauseCapFor('render 3 of 5', 20, 2)` is 20; `pauseCapFor('my render', 3, 0)` is 12; `ownJobWait('render 3 of 5')` is false.
- `tests/waitstate.test.ts`, a new describe `MOD-573: a pause after a background start gets the own-job allowance`, with the world, `setup` (including its bottom `tool.call` hook) and `texts` of the `MOD-569: a worker's call ends its wait` describe, and the pause line `[[pause v=1 task=T-4 reason=render 3 of 5]]`:
  1. The worker calls `$.tool.call({ tool: 'Bash', command: 'npm test', run_in_background: true, agentId: 'agent-4' } as never)`; then three turns end, each with its own turn id, with `Stopped (<n>).` and the pause line: no submitted text holds `no-report`, and the texts that hold `paused` number three.
  2. The same three turns with no background start: the last submitted text holds `no-report` and `pause cap`, as in the existing MOD-422 test `the third pause in one attempt is charged, with a row saying why`.
- Expected to pass unchanged: every other test of `tests/waitstate.test.ts` (the `pauseCapFor` test with two arguments included), `tests/node/pausecap.node.mjs`, `tests/node/waitbackground.node.mjs`, `tests/configcmd.test.ts`. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The wording of the test titles. Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- A pause the mod records for an interrupted turn (W-5): a later card, which keeps the plain `pauseCap` for that pause.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- pauseCapFor in hooks/lib/waitstate.ts takes a third parameter, background, as the card says
- The pause step in hooks/register.ts passes the step record's background count
- tests/node/pausebackground.node.mjs and the MOD-573 describe in tests/waitstate.test.ts pass
- docs/configuration.md and CHANGELOG.md carry the text of the card word for word
- No existing test is deleted, weakened or inverted
- hooks/register.ts bytes before and after are stated in the hand-back
- The gates pass: validate, node, typecheck, test

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-573/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 7 s · verify pass reused at merge
- Gate node: pass · 2819 pass, 0 fail, 1557 skipped (engine tests: claude plugin test runs them) · 29 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 10 s · verify pass reused at merge
- Gate test: pass · 2673 pass, 0 fail, Ran 2673 tests across 150 files. [139.18s] · 4.1 min · verify pass reused at merge
- Test files changed: 2 (tests/node/pausebackground.node.mjs, tests/waitstate.test.ts); tests added: 6
- Worker ran:
  - node test for the pause-cap config (`tests/node/pausecap.node.mjs`) and `tests/node/waitbackground.node.mjs` -> pass unchanged in the full node suite
  - the engine tests in `tests/waitstate.test.ts` and `tests/configcmd.test.ts` -> pass unchanged in the full engine suite

## Review

Brain review (Opus 5.5): the diff matches the card. pauseCapFor takes a third parameter background (default 0) and gives the own-job allowance when it is above zero. The one call site reads the agent's step record before the n < cap check, so a pause line and a wait-only hand-back are both covered, and so are a second and third pause in the attempt (the record lives until the verdict row). The configuration.md pauseCap row and the CHANGELOG entry carry the card's words. hooks/register.ts grew by 60 bytes. The hygiene scan is clean. Review: 16 confirmed, 0 refuted, 1 unverifiable (foreground run; the gate record holds the totals).
