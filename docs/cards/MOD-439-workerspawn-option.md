---
id: MOD-439
title: "A workerSpawn option: set to mod on Claude Code 2.1.332 or later, a real dispatch of a worktree card starts the worker itself and answers with started and the agent id; the default, repo=here, repo=none, a dry run, a queued card, an older engine and a refused start keep today's spawn block"
domain: mod
tier: standard
status: merged
issue: 633
scope: [hooks/register.ts, hooks/lib/reviewspawn.ts, hooks/lib/repoconfig.ts, hooks/lib/config*.ts, .claude-plugin/plugin.json, docs/configuration.md, docs/guide.md, CHANGELOG.md, tests/node/*.mjs, tests/*.test.ts]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, hooks/templates/**, hooks/lib/scheduler.ts, hooks/lib/review.ts, hooks/lib/verdicttext.ts, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/reviewspawn.node.mjs: workerByModOn('mod', '2.1.332') is true and workerByModOn('mod', '2.1.331') is false"
gate: validate, node, test, typecheck
budget: 3-attempts
spend: 10
---
## Why

Every card costs the brain one turn just to copy the Agent call that `dispatch` prints (#633). The spike `docs/spikes/MOD-436-findings.md` (verdict adapt) and a live probe on Claude Code 2.1.332 settled what an agent the mod starts with `$.agent.spawn` gets:
- its tool calls reach this mod's `tool.call` hook (the probe's guard refused a write, and the write did not happen);
- its steps reach `turn.step`, and its `turn.complete` carries the answer and usage;
- its `$.agent.list()` row has `spawnedBy` set to the mod, `status: 'running'` and then `'completed'`, and live `tokenCount` and `cost`;
- its hand-back reaches the brain's session and wakes it, as a brain-started worker's does.

The mod already starts the reviewer this way under `reviewSpawn: mod` (MOD-431). This card does the same for a dispatched worker, behind a new option that is off by default.

## Before you start

Read these parts of `hooks/register.ts`:
- `runDispatch`, from the `prepareSpawn` call to its end (search `4. spawn prepared`), and where `here`, `none` and `dryRun` are set;
- `spawnSelf` and `selfSpawnReady`, the mod's existing start path: it goes through `spawnTurns` and `decideSpawn`, so the attempt is recorded as for the brain's call;
- `decideSpawn`'s record, from `const rec: HereRecord` (the `source: e.fallback ? 'fallback' : pick.source` line) and the `SpawnEvent` type;
- `reviewByMod`, with its once-per-load engine version read.

Read `hooks/lib/reviewspawn.ts` (`reviewByModOn`, `REVIEW_SPAWN_MIN`, `engineAtLeast`). Then follow how `reviewSpawn` gets from the user and repo layers into `cfg`, through each place it appears: `hooks/lib/repoconfig.ts` (the type, `REPO_KEYS`, validation, the resolved pick), the `hooks/lib/config*.ts` files, `.claude-plugin/plugin.json` and `docs/configuration.md`. An option that is read from `cfg` without being declared and mapped does nothing, and no gate but the type-check catches that (#623).

## Design

1. **The option.** `workerSpawn`: `brain` (the default) or `mod`. It is a repo key and a userConfig entry, declared, validated and resolved exactly as `reviewSpawn` is, at every place `reviewSpawn` appears. A bad value gives `workerSpawn<where>: needs brain or mod (ignored)`. Its `plugin.json` entry has the title `Worker start (brain | mod)`, default `brain`, options `brain` and `mod`, and this description: `Who starts a dispatched worker. brain (the default): dispatch prints the worker's Agent call for the brain to make. mod: on Claude Code 2.1.332 or later a real dispatch of a worktree card starts the worker itself and answers with its agent id; repo=here, repo=none, a dry run, a queued card, an older engine, an unreadable version or a refused start keep the Agent call. A value here wins over the repo file (.chassis-delegation.json)`.
2. **The floor.** In `hooks/lib/reviewspawn.ts`, export `workerByModOn(mode, version)`: `mode === 'mod' && engineAtLeast(version, REVIEW_SPAWN_MIN)`. Both options use the same floor. In `register.ts`, move the once-per-load version read out of `reviewByMod` into one helper that both `reviewByMod` and a new `workerByMod($)` use. `reviewByMod` must behave exactly as before.
3. **Dispatch starts the worker.** In `runDispatch`, after `prepareSpawn` returns a call (not a deny), and only when all of these hold: `workerByMod($)` is true, the dispatch is a worktree dispatch (not `here`, not `none`), and it is not a dry run (a dry run returns earlier today; keep it so). Then start the worker through `spawnSelf` with the prepared call's `prompt`, `description`, `subagentType`, the prepared alias as `model`, and the worktree as `cwd`. Do not set `fallback`.
   a. **Started:** replace the `4. spawn prepared: …` line, the brief line and the spawn block with these lines, in this order:
      - `4. started: <subagentType> on <alias> · tier=<tier> (<source>) · attempt <n>/<budget> · agent <agentId>`
      - `brief <briefPath> · <place> · branch <branch> · tier=<tier> → <alias>`
      - `The worker runs in the background and its hand-back wakes this session. To resume it, SendMessage to <agentId>.`

      Keep the engine-lanes note and the `verdictRule` line exactly as they come today. When the start's result names no agent id, `agent <agentId>` and the resume sentence say `agent unknown`, and the sentence ends `To resume it, find it in the agent list.`
   b. **Refused or thrown:** today's output unchanged (line 4, the brief line, the spawn block), with one line after the block: `note: the mod could not start the worker (<reason>); make this Agent call`.
   c. **Record:** the attempt record of a worker started this way carries `startedBy: 'mod'`. Thread it as an optional field on the `SpawnEvent` (like `fallback`) and onto `HereRecord`/`AttemptRecord`. `source` stays `pick.source`. Nothing else in the record changes.
4. **Nothing else changes.** The ready queue, the fallback (`selfSpawnReady`, `fallbackRow`, `readyFallbackMinutes`), the verdict, the reviewer start and the spawn hook's decisions all behave exactly as today. A card that `prepareSpawn` reports as queued still answers queued; the next card starts the head of the queue.
5. **Docs.**
   - `docs/configuration.md`: a row after `reviewSpawn`'s, in its style: `` | `workerSpawn` | repo | `brain` | `brain` or `mod` (MOD-439): who starts a dispatched worker. `brain` puts the worker's Agent call in dispatch's answer for the brain to make. `mod` starts it from dispatch on Claude Code 2.1.332 or later, for a worktree card on a real dispatch, and answers with the agent id; repo=here, repo=none, a queued card, an older engine or a refused start keep the call. | ``
   - `docs/guide.md`: one paragraph after the `reviewSpawn` paragraph, saying the same in the guide's voice.
6. **CHANGELOG.md:** above `## 0.9.76 — 2026-11-28` there may already be a `## Unreleased` section (MOD-438 added one with a `### Fixed`). Add, under `## Unreleased`, a `### Added` subsection placed before `### Fixed`, holding this bullet word for word:

~~~
- **A `workerSpawn` option: set to `mod` on Claude Code 2.1.332 or later, a real dispatch of a worktree card starts the worker itself and answers with its agent id; the default, repo=here, repo=none, a queued card, an older engine and a refused start keep the Agent call.** (MOD-439, #633)
~~~

## Tests

- Node (`tests/node/reviewspawn.node.mjs`): the red test; `workerByModOn` with `brain`, `undefined`, an unreadable version (`undefined`), `2.1.400` and `2.2.0`.
- Node, wherever repoconfig is tested today: `workerSpawn` parses `mod` and `brain`, refuses `x` with the line in Design 1, and resolves to `brain` by default.
- Engine (`tests/*.test.ts`, in the file that tests `reviewSpawn` or a new `tests/workerspawn.test.ts`). With the engine version mocked at 2.1.332 and `workerSpawn: mod`:
  - a real dispatch of a worktree card calls `$.agent.spawn` once and answers with the `4. started:` line holding the agent id, and with no spawn block;
  - its attempt record has `startedBy: 'mod'`.
- Engine, also at 2.1.332:
  - the same dispatch with `workerSpawn: brain` answers with today's spawn block and calls no spawn;
  - at 2.1.331 with `mod`, the same;
  - `here` with `mod`, the same;
  - a refused spawn with `mod` answers with the block and the note line.
- Use the harness's existing ways to mock the engine version and `$.agent.spawn`, as the MOD-431 tests do. Do not edit `tests/harness.ts`.

Run in the foreground only the node test file(s) you touched, the one engine test file (`claude plugin test . --filter <file>` or the way the repo's lessons say), and `node bin/typecheck.mjs .` (must exit 0). The verifier runs the full suites.

## Left to you

Helper names; where the start code sits inside `runDispatch`; which engine test file holds the tests; the wording of the guide paragraph.

## Done when

With `workerSpawn: mod` on 2.1.332, `dispatch` of a worktree card starts the worker and answers `4. started: … · agent <id>` with no spawn block, and its attempt record says `startedBy: 'mod'`. Every other case answers exactly as today. The option is declared at every place `reviewSpawn` is. `node bin/typecheck.mjs .` exits 0, and all gates pass.

## Testing

- Planned: tests/node/reviewspawn.node.mjs: workerByModOn('mod', '2.1.332') is true and workerByModOn('mod', '2.1.331') is false
- Red test: failed before the change (.delegation/MOD-439/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 5 s · verify pass reused at merge
- Gate node: pass · 2366 pass, 0 fail, 1260 skipped (engine tests: claude plugin test runs them) · 12 s · verify pass reused at merge
- Gate test: pass · 2384 pass, 0 fail, Ran 2384 tests across 113 files. [165.13s] · 2.8 min · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 5 s · verify pass reused at merge
- Test files changed: 5 (tests/configcmd.test.ts, tests/node/reviewspawn.node.mjs, tests/node/spawn.node.mjs, tests/options.test.ts, tests/workerspawn.test.ts); tests added: 17
- Worker ran:
  - claude plugin test with --filter workerspawn -> the filter did not narrow the run; the whole engine suite ran, first time 2382 pass and 2 fail, both MOD-73 opti
  - node tests/node/spawn.node.mjs caller list -> dispatchBody added as a caller of spawnSelf (the check reads callers by enclosing function), and its planted-calle

## Review

Brain review (Opus 5.5): read the full diff of hooks/register.ts, reviewspawn.ts and attempts.ts. The start goes through spawnSelf (spawnTurns + decideSpawn), so tier, budget, slot and the attempt record are the brain call's; startedBy 'mod' is the only record change; here, none, dry run, queued, an older engine and a refused start keep today's block (with the note on a refusal). The version read is shared and reviewByMod is unchanged in behaviour. The attempts.ts amend is the field the card asked for. Haiku explore attempt, right first time. Accept.
