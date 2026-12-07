---
id: MOD-555
title: The brain's running total moves inside a turn: a ledger row's brain stamp includes the model requests of the brain's turn in progress
domain: mod
tier: standard
tier_reason: Changes the generator step hook and the stamp read in the hooks module; not a mechanical card
status: merged
judged: d9320b56505669970f2da9b303fe7f7cd3862983
patch: 80ea134fe55f0f1049d8b22356eeabd98b2fe941
issue: 810
fixes: []
scope: [hooks/register.ts, hooks/lib/brain.ts, tests/node/brainstamp.node.mjs, tests/brainsteps.test.ts, docs/internals.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/cost.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, tests/brain.test.ts]
red_test: tests/node/brainstamp.node.mjs: brainStamp with a pending record adds its usd to usd and to the pair, and leaves turns as stored
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

Issue #810. The brain record advances only when a main-loop turn ends, and a brain that waits on verdicts inside one long turn can dispatch and merge several cards before that turn ends. Their spawn rows and merged rows then carry the same total, so each card's brain cost reads as 0 and the scorecard undercounts the brain.

## Decided

The cause (read, so you need not find it): the brain record is advanced in one place, where a main-loop `turn.complete` calls `flushDrive` with `brainTurn` (search `GH-113: the brain's own turn` in `hooks/register.ts`). Every ledger stamp is made by `brainStampNow`, which reads the stored record. Between two main-loop turn ends the stored record does not change, so every row stamped inside one turn carries the same `usd`.

What exists (read first):

- In `hooks/lib/brain.ts`: `brainTurn` (prices one usage and adds it to a record) and `brainStamp` (the stamp of a record).
- In `hooks/register.ts`: the `turn.step` hook (search `turn.step: a worker steps`), a generator that ends `return yield* next(...)`. The value `next` returns is the step's result; its `usage` is what that one model request cost (the same shape a turn's `usage` has), or `null`. Also `brainStampNow`, and the module variables `brainEffort` and `brainSteps` beside it.

The change:

1. A pending record, a module variable in `hooks/register.ts` (a `BrainRecord` or undefined). It is never written to the store or to `$.state`.
2. In the `turn.step` hook: take the result of `yield* next(...)` into a variable; when the step has no `agentId` and the result's `usage` is not null, the pending record becomes `brainTurn(pending, usage, e.effort, 1)`; then return the same result. A step whose `next` throws adds nothing. A subagent's step adds nothing.
3. The pending record is set to undefined where a main-loop turn end flushes the brain record (beside `brainSteps = 0`), whether or not that turn end carries a usage, and at `session.start`. The turn end's own `brainTurn` call is not changed: the stored record is advanced by the turn's usage exactly as today.
4. `brainStamp` gains an optional fourth parameter, the pending record. With one:
   - `usd` is `round4` of the stored `usd` plus the pending `usd`;
   - for each pair of the pending record's `byPair`, that pair in `pairs` has the pending `usd`, `steps` and `ctx` added (`usd` rounded to four places); a pair that is only in the pending record appears with `turns: 0`;
   - `pair` (the pair with the most dollars) is chosen after the adding;
   - `since`, `turns`, `edits`, `window`, `compactions`, `compactTokens` and `calls` are as today, from the stored record and the drive record.
   - A stored record that is undefined or has no turn still gives no stamp, whatever the pending record holds.
   With no fourth argument, or undefined, the result is exactly today's.
5. `brainStampNow` passes the pending record.
6. A step adds no store write, no `$.state` write and no `session.usage` call.

The texts:

- `docs/internals.md`, the bullet that starts `- MOD-342: a judged line and a` : add at its end, word for word:

~~~
Since MOD-555 the `usd`, and each pair's `usd`, `steps` and `ctx`, include the model requests of the brain's turn in progress, priced one request at a time; `turns` counts finished turns only.
~~~

- `CHANGELOG.md` has no `## Unreleased` section (0.9.81 was just released). Add one directly above the line that reads `## 0.9.81 — 2026-12-07`, in the shape the sections below it have: the line `## Unreleased`, a blank line, the line `### Fixed`, a blank line, then this bullet word for word, then a blank line:

~~~
- **The brain's running total moves inside a turn.** A ledger row's `brain.usd` now includes the model requests of the brain's turn in progress, so cards dispatched and merged inside one long turn no longer show a brain cost of 0. (MOD-555, #810)
~~~

The engine tests (`tests/brainsteps.test.ts`, new):

- The shared harness answers a `turn.step` with `usage: null`, and `tests/harness.ts` is not changed. A test that needs a step with a usage builds its world with `skip: ['turn.step']` and registers its own bottom hook with `on('turn.step', async function* () { return { turnId, index, answer: '', toolUses: [], stopReason: 'tool_use', usage } })`. The harness's own hook (search `MOD-13: the bottom of the step chain` in `tests/harness.ts`) shows the result's shape; `tests/brain.test.ts` shows a test-local bottom hook (`on('tool.call', ...)` in the MOD-239 tests), a main-loop step (`$.turn.step(stepInput(undefined, 'medium'))`, read to its end with `for await`), and how the MOD-342 tests read the judged row and the stored record. Read that file; do not change it.
- The spawn row is the ledger row with `event: 'spawn'`; the judged row is the one with a `verdict`.

## Left to you

- The pending variable's name, and whether the adding in `brainStamp` is a helper.
- How the engine tests are split into `test(...)` blocks.

## Not in this card

- A turn that ends with no usage (an interrupted turn): its requests are dropped from the stored record as today.
- A turn whose requests were answered by two models: the stored record prices the whole turn at the last model as today, so a stamp made inside that turn can be a little above the next one. Readers already never count a step below 0.
- The scorecard, `bin/**`, and any change to how a read uses the stamp.
- `hooks/lib/cost.ts`: the prices and `UsageLike` are used as they are.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Done when

- The red test passes. In tests/node/brainstamp.node.mjs: with a pending record the stamp's usd is the stored usd plus the pending usd (rounded to four places), the pending pair's usd, steps and ctx are added to that pair in pairs, a pair that is only in the pending record appears with turns 0, and turns, edits, window and compactions are the stored record's; with no pending record, or an undefined one, every stamp is exactly as today; a stored record with no turn gives no stamp whatever the pending record holds.
- tests/brainsteps.test.ts (new, engine) shows the case that produced the repeated total: after one finished main-loop turn, two main-loop model steps that return a usage, then a worker spawn and its hand-back inside the same turn, give a spawn row and a judged row whose brain.usd is the stored record's usd plus the dollars of the two steps, and brain.turns 1.
- In tests/brainsteps.test.ts: after the main-loop turn then ends with its usage, the next stamped row's brain.usd equals the stored record's usd (the steps are not counted twice) and brain.turns is 2; a step of a subagent (an agentId on the step) adds nothing to the stamp; a main-loop step whose result has usage null adds nothing; a main-loop step makes no store.set of the brain key.
- In hooks/register.ts the only changes are the pending record (a module variable), its update after a main-loop step in the turn.step hook, its clearing where a main-loop turn end flushes the brain record and at session.start, and brainStampNow passing it. The turn.step hook returns the same result object it got from next.
- docs/internals.md and CHANGELOG.md hold the texts given under Decided. No other line of docs/internals.md changes; in CHANGELOG.md nothing below the line that reads ## 0.9.81 — 2026-12-07 changes.
- No existing test is deleted, weakened or inverted. If an existing test fails, stop and send an amend that names the test and its file.
- The hand-back states the size of hooks/register.ts in bytes before and after. It grows by less than 600 bytes; the hand-back says what the added bytes are.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/brainstamp.node.mjs: brainStamp with a pending record adds its usd to usd and to the pair, and leaves turns as stored
- Red test: failed before the change (.delegation/MOD-555/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2753 pass, 0 fail, 1552 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2676 pass, 0 fail, Ran 2676 tests across 147 files. [106.56s] · 1.8 min · verify pass reused at merge
- Test files changed: 2 (tests/brainsteps.test.ts, tests/node/brainstamp.node.mjs); tests added: 11
- Worker ran:
  - `node bin/typecheck.mjs .` -> exit 0
  - the new engine test file ran inside the full `claude plugin test` (147 files) -> all 5 pass

## Review

Brain review (Fable 5.2): read every changed line at d9320b5. brainStamp takes an optional pending record and adds its usd and its pairs' usd, steps and ctx; turns stay the stored record's; a record with no turn still gives no stamp. The step hook adds a main-loop step's usage to an in-memory pending record and returns the same result; the pending record is cleared at the main-loop turn end and at session.start; no store write per step. The docs sentence and the new Unreleased / Fixed changelog section are word for word. One Sonnet attempt; review 24 confirmed, 1 unverifiable (the per-file pass lines of the new engine file), none refuted. Gates: validate 0, node 2753, typecheck 0, engine 2676. hooks/register.ts 702,347 to 702,763 bytes.
