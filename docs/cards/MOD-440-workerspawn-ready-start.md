---
id: MOD-440
title: "With workerSpawn mod on Claude Code 2.1.332 or later, a ready worktree row is started by the mod as soon as a slot frees, with a row naming its agent id; the fallback's row and the docs stop saying a mod-started worker runs outside the mod's hooks on 2.1.332 or later"
domain: mod
tier: standard
status: merged
issue: 635
scope: [hooks/register.ts, hooks/lib/scheduler.ts, .claude-plugin/plugin.json, docs/configuration.md, docs/contracts.md, docs/alignment.md, CHANGELOG.md, tests/scheduler.test.ts, tests/workerspawn.test.ts, tests/node/*.mjs]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, hooks/templates/**, hooks/lib/review.ts, hooks/lib/reviewspawn.ts, hooks/lib/repoconfig.ts, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/scheduler.test.ts: fallbackRow with inHooks true ends 'Its hand-back wakes this session.' and does not say it runs outside the mod's hooks"
gate: validate, node, test, typecheck
budget: 3-attempts
spend: 10
---
## Why

MOD-439 (#633) made `dispatch` start a worktree worker itself under `workerSpawn: mod`. A card that `dispatch` queued still waits for the brain. When a slot frees, the verdict row carries `ready: <id> — run its spawn block`, and the brain spends a turn making that call. The fallback starts the card only after `readyFallbackMinutes` (default 10). This card makes the mod start a ready worktree row at once under `workerSpawn: mod` (#635).

The fallback's row, the `readyFallbackMinutes` description and two docs also say a mod-started worker "runs outside the mod's hooks: no git guard, no effort setting, cost known only at the end". A live probe on 2.1.332 showed the mod's `tool.call` and `turn.step` hooks reach an agent the mod starts, and that its `$.agent.list()` row carries live cost. So that sentence is true only below 2.1.332.

## Before you start

Read these parts of `hooks/register.ts`:
- `readyRows`, `noteReady`, `armFallback`, `fallbackCheck`, `queuedKind` and `selfSpawnReady`;
- the two `readyRows` callers (the foreground `tool.call` Agent result and the background `turn.complete` hand-back), and how the second appends the rows and calls `wakeBrain`;
- `spawnSelf` and its `startedBy` input (MOD-439);
- `engineVersionOnce` and `workerByMod`.

Read `fallbackRow`, `readyLine` and `NEVER_STARTS` in `hooks/lib/scheduler.ts`, and their tests in `tests/scheduler.test.ts`. Read `tests/workerspawn.test.ts` (MOD-439) for how the engine version and `$.agent.spawn` are mocked. Read the `readyFallbackMinutes` entry in `.claude-plugin/plugin.json`, its row in `docs/configuration.md`, the fallback paragraph in `docs/contracts.md` (search `readyFallbackMinutes`) and the "ready fallback" bullet in `docs/alignment.md`.

## Design

1. **Pure text, `hooks/lib/scheduler.ts`.**
   a. `fallbackRow` takes an optional `inHooks?: boolean`. When it is true, the row's last sentence `It runs outside the mod's hooks: no git guard, no effort setting, cost known only at the end.` becomes `Its hand-back wakes this session.` When it is false or absent, the row is unchanged.
   b. A new `modReadyLine(label)` = `ready: <label> — the mod starts it now (workerSpawn mod)`.
   c. A new `modStartedRow({ label, attempt, budget, agentId?, alias? })` = `chassis-delegation: <label> was ready and the mod started it (attempt <n>/<budget>[, <alias>][, agent <agentId>]). Its hand-back wakes this session[; to resume it, SendMessage to <agentId>].` The bracketed parts appear only when the value is given.
   d. A new `modNotStartedRow(label, task, reason)` = `chassis-delegation: ready <label> not started by the mod (<reason>) — run its spawn block (/dispatch <task> prints it again)`.
2. **The start, `hooks/register.ts`.** "Mod-started" below means `workerByMod($)` is true and the row's `queuedKind` is `worktree`.
   a. In `readyRows`, after the rate-limit hold (unchanged) and before the lines are returned: each fresh row that is mod-started gets `modReadyLine` in place of `readyLine`. Every other row keeps `readyLine`.
   b. When at least one fresh row is mod-started, `readyRows` arms a start with `$.clock.after(0, …)`. It does not start the worker inside `readyRows`: that runs inside a hook, and the start goes through `spawnTurns`.
   c. The start runs over the rows still ready when it fires, head first, at most as many as are ready. For each mod-started row, it calls `spawnSelf` with the row's prompt, description, subagent type and folder (as `selfSpawnReady` does), with `startedBy: 'mod'` and no `fallback`. On success it posts `modStartedRow` with `appendRow`; nothing wakes the brain for it. On a refusal or a throw it posts `modNotStartedRow` with `appendRow` and wakes the brain with that text, as a lone `ready:` line wakes it today (`wakeBrain($, '', undefined, text)`). A refused row stays queued, so the brain's call and the fallback still apply to it.
   d. The start respects `rateHeld` (no start while a usage limit holds) and does not run twice at once (a busy flag like `fallbackBusy`). A row the brain spawned meanwhile is no longer queued and is skipped.
   e. With `workerSpawn: brain`, on an older engine, or for a `repo=here` or `repo=none` row, nothing in this item changes behaviour.
3. **The fallback's row.** `selfSpawnReady` passes `inHooks: true` to `fallbackRow` when the engine is at the 2.1.332 floor (`engineAtLeast(await engineVersionOnce($), REVIEW_SPAWN_MIN)`), and nothing otherwise. Update the doc comments of `spawnSelf` and `selfSpawnReady` to say the hooks reach the worker from 2.1.332.
4. **Text elsewhere.**
   - `.claude-plugin/plugin.json`, `readyFallbackMinutes` description: replace the sentence `A mod-started worker runs outside the mod's hooks: no git guard, no effort setting, cost known only at the end.` with `Below Claude Code 2.1.332 a mod-started worker runs outside the mod's hooks (no git guard, no effort setting, cost known only at the end); from 2.1.332 the hooks reach it. With workerSpawn mod a ready worktree row is started at once, not after this wait.`
   - `docs/configuration.md`, the `readyFallbackMinutes` row: append ` With \`workerSpawn: mod\` on Claude Code 2.1.332 or later a ready worktree row is started at once.`
   - `docs/contracts.md`, the fallback paragraph: say the worker runs outside the mod's hooks only below 2.1.332, and add one sentence on the `workerSpawn: mod` start at once, with its `startedBy: mod` record.
   - `docs/alignment.md`, the "ready fallback" bullet: the same correction (outside the hooks only below 2.1.332).
5. **CHANGELOG.md:** under `## Unreleased`, in the `### Added` subsection that MOD-439 created, add after MOD-439's bullet, word for word:

~~~
- **With `workerSpawn` set to `mod` on Claude Code 2.1.332 or later, a ready worktree row is started by the mod as soon as a slot frees, with a row naming its agent id; the fallback's row no longer says such a worker runs outside the mod's hooks on 2.1.332 or later.** (MOD-440, #635)
~~~

## Tests

- `tests/scheduler.test.ts`:
  - the red test;
  - `fallbackRow` without `inHooks` is exactly today's text (keep the existing test);
  - `modReadyLine`, `modStartedRow` with and without `agentId` and `alias`, and `modNotStartedRow`, each pinned to exact text.
- `tests/workerspawn.test.ts`, engine, version mocked at 2.1.332, `workerSpawn: mod`, `maxWorkers: 1`:
  - card A runs and card B is queued; A's hand-back is judged. The row carries `ready: B — the mod starts it now (workerSpawn mod)`. After the clock fires, `$.agent.spawn` was called for B, a `modStartedRow` for B was posted, and B's attempt record has `startedBy: 'mod'` and no `source: 'fallback'`.
  - the same with `workerSpawn: brain`: the row carries today's `ready:` line, and no spawn is made for B when the clock is advanced less than `readyFallbackMinutes`.
  - with `mod`, B's start refused: `modNotStartedRow` is posted and B stays queued.
- Use the harness's existing clock and spawn mocks, as the MOD-15 and MOD-439 tests do. Do not edit `tests/harness.ts`.

Run in the foreground only `tests/scheduler.test.ts` and `tests/workerspawn.test.ts` (however the repo's lessons say to run one engine file; if a filter does not narrow the run, say so), any node file you touch, and `node bin/typecheck.mjs .` (must exit 0). The verifier runs the full suites.

## Left to you

Names of the start function, its timer and its busy flag; whether the start shares code with `fallbackCheck`; the exact wording of the two doc sentences in Design 4 (contracts and alignment), within what Design 4 says.

## Done when

Under `workerSpawn: mod` on 2.1.332, a queued worktree card is started by the mod right after a slot frees: the verdict row says the mod starts it, a started row with the agent id follows, and its record has `startedBy: 'mod'`. A refusal leaves it queued with a row telling the brain to run its spawn block. With `brain` or an older engine nothing changes. The fallback row's last sentence depends on the engine version, and the four docs no longer say the hooks miss a mod-started worker on 2.1.332 or later. All gates pass.

## Testing

- Planned: tests/scheduler.test.ts: fallbackRow with inHooks true ends 'Its hand-back wakes this session.' and does not say it runs outside the mod's hooks
- Red test: failed before the change (.delegation/MOD-440/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2368 pass, 0 fail, 1265 skipped (engine tests: claude plugin test runs them) · 9 s · verify pass reused at merge
- Gate test: pass · 2391 pass, 0 fail, Ran 2391 tests across 113 files. [111.54s] · 1.9 min · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Test files changed: 3 (tests/node/spawn.node.mjs, tests/scheduler.test.ts, tests/workerspawn.test.ts); tests added: 7
- Worker ran:
  - `tests/scheduler.test.ts` and `tests/workerspawn.test.ts` -> 44 pass, 0 fail.
  - `tests/workerspawn.test.ts` alone after the last test-title edit -> 11 pass, 0 fail.
  - `claude plugin test` has no file filter, so I ran subsets through a scratch copy of the plugin with only the chosen tests.
  - the full `claude plugin test` suite ran before the `tests/node/spawn.node.mjs` change and the one test-title edit, not after them; the final `validate` and `typ

## Review

Brain review (Opus 5.5): read the full diff of register.ts and scheduler.ts. readyRows marks only fresh worktree rows under workerByMod and arms a zero-delay timer instead of starting inside the hook; modStartReady goes head first through spawnSelf with startedBy mod and no fallback, holds under rateHeld, is guarded against re-entry with a re-arm flag, posts the started row without waking the brain, and posts and wakes on a refusal while the row stays queued. The fallback row's last sentence follows the 2.1.332 floor. The reviewer's one misreport is a summary header (one test runs at 2.1.331, one under brain), not a defect. Accept.
