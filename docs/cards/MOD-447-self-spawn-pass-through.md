---
id: MOD-447
title: "A worker the mod starts itself (workerSpawn mod at dispatch, and the ready-row start) is passed through by the mod's own agent.spawn hook by its prompt alone, so the hook no longer waits behind spawnSelf's turn until the decision runs out of time"
domain: mod
tier: standard
status: merged
issue: 648
scope: [hooks/register.ts, hooks/lib/scheduler.ts, tests/workerspawn.test.ts, tests/node/*.mjs, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, hooks/lib/serial.ts, hooks/templates/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/selfspawn.node.mjs: selfKey gives the same key for one prompt whatever cwd is given, absent or with a trailing slash"
gate: validate, node, test, typecheck
budget: 3-attempts
spend: 10
---
## Why

Issue #648. With `workerSpawn: mod` on Claude Code 2.1.332, every real dispatch of a worktree card in this repo (four cards out of four) answered `Subagent spawn denied by a plugin: <ID>: the spawn decision ran out of time; make the Agent call again`. The Agent call made by hand right after worked at once.

The brain's diagnosis, from reading the code (check it before you build on it):

- `dispatchBody` calls `spawnSelf` with `cwd: worktree`. `spawnSelf` adds `promptKey(input)` (cwd and prompt) to `selfDecided`, takes a `spawnTurns` turn, and inside it calls `$.agent.spawn`.
- From 2.1.332 the engine raises the mod's own `agent.spawn` hook for that spawn. The hook passes a spawn through only when `selfDecided` holds `promptKey({ prompt: e.prompt, cwd: e.cwd })`.
- The refusal names the card id (`decisionId` from the header), and it is `decideInBudget`'s `outOfTimeDeny`. `spawnSelf` never calls `decideInBudget`, so the refusal came from the hook's own full decision: the pass-through did not match. The likely cause is that the engine hands the hook a `cwd` that is not the string `spawnSelf` passed (absent, resolved, or normalised).
- The hook's decision then waits on `spawnTurns`, which `spawnSelf` holds until `$.agent.spawn` returns, which waits on the hook. Nothing moves until the budget runs out.

The test kit steps a hook-made spawn past the mod's own hook (`STEPPED_PAST` in `tests/harness.ts`), which was the engine's behaviour before 2.1.332, so no engine test could see this.

## Before you start

Read in `hooks/register.ts`: `spawnSelf`, `selfDecided` and `selfIds` (their declarations and every use), the `agent.spawn` hook (search `on('agent.spawn'`), `decideInBudget`, and the three `spawnSelf` callers that pass `startedBy: 'mod'` or a `cwd` (the dispatch start, the ready-row start from MOD-440, `selfSpawnReady`). Read `promptKey` in `hooks/lib/scheduler.ts` and every other use of it (it also keys the queue; that use must not change). Read `tests/workerspawn.test.ts`, and the kit's `agent.spawn` handling and `STEPPED_PAST` in `tests/harness.ts` (read only).

## Design

1. **Key by prompt.** A new pure `selfKey(prompt)` in `hooks/lib/scheduler.ts` returns the prompt itself (or a fixed prefix plus it); `spawnSelf` adds and deletes `selfKey(input.prompt)` in `selfDecided` and `selfIds`, and the `agent.spawn` hook looks up `selfKey(e.prompt)`. A spawn prompt names its brief, its task or its marker, so two spawns in flight with one prompt do not occur; if one did, both are the mod's own and passing both through is right. `promptKey` stays as it is for the queue and every other use.
2. **Never wait on our own turn.** Belt and braces: while `spawnSelf` is inside its turn, a module counter says so. When the hook finds no `selfDecided` match but the counter is above 0, it writes one debug line naming the cwd it got, the cwd `spawnSelf` passed, and the first 80 characters of the prompt, then decides as today (it does not pass through on the counter alone). That line is how the next live failure, if any, is diagnosed.
3. **Debug evidence.** In the pass-through branch, a debug line when `e.cwd` differs from the cwd `spawnSelf` passed (both values), so a live run shows whether the engine changes the cwd.
4. Nothing else changes: the decision, the slot, the record (`startedBy: 'mod'`), the rows, `spawnTurns` and `decideInBudget`.
5. **CHANGELOG.md**, under `## Unreleased`, `### Fixed` (add the heading after `### Added` when absent), word for word:

~~~
- **With `workerSpawn` set to `mod`, a worker the mod starts at dispatch or from a ready row is no longer refused "the spawn decision ran out of time": the mod's own spawn hook passes it through by its prompt.** (MOD-447, #648)
~~~

## Tests

- `tests/node/selfspawn.node.mjs` (new), pure: the red test; two different prompts give different keys.
- `tests/workerspawn.test.ts`, engine: reproduce the wait if the kit lets you without editing `tests/harness.ts`. One way: under `workerSpawn: mod`, have the test's own `$.agent.spawn` mock (as the MOD-439 tests do) raise the mod's `agent.spawn` hook with the same prompt and a different `cwd` (or none) while `spawnSelf`'s call is in flight, and check the dispatch answer says `4. started:` and no `ran out of time`. If the kit cannot raise the mod's hook from a spawn the mod made, say so in the hand-back, keep the node test, and add an engine test that a dispatch under `workerSpawn: mod` still records `startedBy: 'mod'` with the new key.
- Keep every existing `tests/workerspawn.test.ts` test passing unchanged.
- Do not edit `tests/harness.ts`. No home-folder path in a test.

Run in the foreground only the new node file and `tests/workerspawn.test.ts` (however the repo's lessons say to run one engine file; if a filter does not narrow the run, say so), and `node bin/typecheck.mjs .` (must exit 0). The verifier runs the full suites.

## Left to you

Whether `selfKey` adds a prefix; the counter's name; the exact debug wording; the engine test's shape, within the Tests section. If reading the code shows the diagnosis above is wrong (the hook does match and the wait is elsewhere), stop and hand back with what you found instead of building Design 1.

## Done when

The mod's own `agent.spawn` hook passes a `spawnSelf` spawn through whatever `cwd` the engine hands it, so a dispatch under `workerSpawn: mod` starts the worker instead of timing out; the queue's `promptKey` is unchanged; a live mismatch leaves a debug line with both cwds. All gates pass.

## Testing

- Planned: tests/node/selfspawn.node.mjs: selfKey gives the same key for one prompt whatever cwd is given, absent or with a trailing slash
- Red test: failed before the change (.delegation/MOD-447/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 12 s · verify pass reused at merge
- Gate node: pass · 2411 pass, 0 fail, 1287 skipped (engine tests: claude plugin test runs them) · 24 s · verify pass reused at merge
- Gate test: pass · 2413 pass, 0 fail, Ran 2413 tests across 116 files. [205.97s] · 3.4 min · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 13 s · verify pass reused at merge
- Test files changed: 2 (tests/node/selfspawn.node.mjs, tests/workerspawn.test.ts); tests added: 4
- Worker ran:
  - `claude plugin test <dir> tests/workerspawn.test.ts` -> the file argument does not narrow the run; the whole engine suite ran (about 5 minutes) and passed
  - could not run the engine test against the old code (it would hang or deny on the old key), so I have not confirmed it fails there
  - the unmatched-spawn debug line also fires for a brain spawn that arrives during a `spawnSelf` turn. It is debug only and changes no behaviour.

## Review

Brain review (Opus 5.5): read the whole diff of register.ts and scheduler.ts. spawnSelf and the mod's own agent.spawn hook now key selfDecided and selfIds by selfKey(prompt), so a folder the engine changes or drops no longer misses the pass-through and no longer waits behind the spawnTurns turn spawnSelf holds. promptKey is unchanged and still keys runnerStarted. Two debug lines leave evidence for the next live failure: a pass-through whose folder differs, and an unmatched spawn while a spawnSelf turn is open (debug only, no change to the decision). The reviewer's one misreport is the card's own wrong premise that promptKey keys the queue (the queue is keyed by task and subtask); the code is right. The engine test re-raises the spawn with a changed folder while the mod's own spawn is in flight. It was not seen to fail on the old code, and the live proof waits for 0.9.78 to load. Review: 16 confirmed, 0 refuted, 4 unverifiable, 1 misreported. Accept.
