# MOD-502 findings: where an engine test's start cost goes

Engine under test: Claude Code 2.1.332 (`node bin/typecheck.mjs .` prints "engine types 2.1.332"); the reference and types cited below are that engine's `plugin-authoring/reference.md` and `plugin-authoring/types/claude-code.d.ts`. Repo state: `fc7e795`, mod 0.9.79. All timings were taken on a 10-core Mac under load average 6 to 10 (the machine is never idle; each run's load is given). `claude plugin test` accepts a `--file <test file> <folder>` option that `claude plugin test --help` does not list; every single-file timing below uses it, and its JSON report (`claude-plugin-test-report {...}`) gives the engine's own milliseconds per test beside the wall time I took around the process.

Short answer: the engine's share of an engine test is about 5 ms. This mod's share is 300 to 540 ms, and 90 percent or more of it is the engine reading and compiling the mod's hooks module graph (87 files, 1.9 MB) afresh for every test. What the mod itself does at load and at `session.start` is 20 to 35 ms. The test kit has no way to share a started mod between tests.

## Q1
How it was measured: `claude plugin test --file <file> <worktree>` run alone in the foreground three times per file, wall time around the process plus the engine's per-test milliseconds from its report; the median of three is given. Node tests: `node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs <file>`. Load is the 1-minute load average before the run.

| File | Tests (engine) | Raw wall ms (3 runs) | Median | Load before |
|---|---|---|---|---|
| (a) `tests/budgetverify.test.ts`, the smallest | 1 (1) | 1547, 1292, 1295 | 1295 ms wall; engine-reported 1036, 1040, 1029 so 1036 ms for the one test | 6.17, 6.17, 6.07 |
| `tests/suffixrows.test.ts`, also 1 test | 1 (1) | 1266, 1284, 1130 | 1266 ms wall; engine-reported 1011, 998, 900 so 998 ms | 6.07, 6.07, 5.99 |
| mid: `tests/configcmd.test.ts` | 43 (35) | 16729, 14575, 17381 | 16729 ms wall; engine-reported total 16117, 14277, 17036 ms, so 460, 408, 487 ms per engine test, median 460 ms (the 8 pure tests cost about 0) | 9.79, 10.16, 9.67 |
| (b) large: `tests/hooks4.test.ts` | 135 (134) | 91480, 86714, 49956 | 86714 ms wall, 642 ms per test (678, 642, 370 ms per test over the three runs) | 7.51, 8.22, 10.21 |
| (control) `tests/allow.test.ts`, 68 pure tests, no engine test | 68 (0) | 1202, 606, 530 | 606 ms wall, 8.9 ms per test; engine-reported 0.8 ms per test | 7.51, 7.51, 7.51 |
| node, `tests/node/run.mjs tests/node/advisor.node.mjs` | 20 | 243, 245, 239 | 243 ms wall, 12.1 ms per test | 7.54 |
| node, `run.mjs tests/allow.test.ts` (68 pure tests under the kit shim) | 68 | 184, 190, 204 | 190 ms wall, 2.8 ms per test | 7.54 |
| bare `node -e 0` | 0 | 38, 39, 38 | 38 ms | 7.54 |

Findings from these numbers:
- An engine test costs 370 to 680 ms in a file that runs many of them, depending on load (hooks4 ran 50 s at the same code on a quieter minute and 91 s on a busier one). The card's 600 ms is the loaded-machine figure.
- A file with one engine test costs about 1.0 s for that test: the first test of a file is 150 to 400 ms dearer than the rest (see Q3's first-test rows: 468 to 818 ms against 276 to 521 ms).
- A node test is under 1 ms of its own; the wall per test in the node rows is the 38 ms node start plus the 150 ms TypeScript loader, spread over the tests.
- A test file whose tests never touch `$` does not load the mod at all (Q2).
- Test counts: loading each test file under the node kit (`tests/node/kit.mjs:7` marks a test `usesEngine` when its body takes a parameter) gives 2,447 tests of which 1,317 are engine tests, in 90 of the 122 files; the other 1,130 take no `$` and cost about 0 ms.
- ⚠ Conflict: the card says "about 2,360 engine tests"; the count by `usesEngine` is 1,317 engine tests of 2,447 in all. The cost model below uses 1,317.
- Whole-suite estimate (not run, by instruction): 1,317 tests times 0.37 to 0.68 s is 490 to 900 s of CPU, spread over the file children.

## Q2
Scratch mod outside the repo: a manifest, `hooks/hooks.json` naming `./register.ts`, and a `register` that registers one `session.start` hook that calls `next(e)` (4 lines); 20 tests per file, three runs each, `claude plugin test --file`, load 6.4 to 7.8.

| Scratch test file | Raw wall ms | Median wall | Engine ms per test |
|---|---|---|---|
| 20 tests with empty bodies | 115, 114, 117 | 115 ms | 0.2 (the plugin is never loaded: no `$` call) |
| 20 tests that each register a `session.start` hook and call `await $.session.start(...)` | 191, 209, 189 | 191 ms | 5.4 (total 107, 116, 107 ms over 20; first test 13 ms, later ones 5 to 6 ms) |

- The same 20 empty tests against this mod (scratch copy) took 381, 173, 170 ms wall (median 173): a test that never calls `$` does not load the mod either.
- So the engine's own cost of a test that loads a plugin and runs one hook is about 5 ms, and this mod's share of a 370 to 680 ms engine test is the rest: about 99 percent.
- The repo's own hooks module registers its hooks in `register` at `hooks/register.ts:11912`; the scratch mod's `register` is the same call shape with one hook, so the difference is the code each loads.
- Control for the harness: a scratch mod of one tiny file driven through `tests/harness.ts`'s `world(on)` and `$.session.start` took 13 to 16 ms per test, so the harness plus the engine floor is about 15 ms (see Q4).

## Q3
Method: a scratch copy of the whole mod (hooks, manifest, `tests/harness.ts`) with timing lines in `hooks/register.ts`: a first import `./lib/t0stamp` stamps `Date.now()` as module evaluation starts, a stamp after the import block (the first module-level statement, `hooks/register.ts:915`), one after the module-level statements (just above `export const register`, `hooks/register.ts:11912`), stamps at the start and end of `register`, and laps through the `session.start` handler (`hooks/register.ts:12458` to about 12590). A test calls `world(on)` then `await $.session.start(sessionStart)` and reads the stamps from the debug log. Three file runs of three tests each, then repeated with a lap added around the registrations. The repo's files were not changed.

What is loaded (static count over the import graph from `hooks/register.ts`): 87 files (register.ts plus 86 others), 34,272 lines, 1,899,217 bytes. `hooks/register.ts` alone is 12,835 lines and 717,395 bytes (`hooks/hooks.json` names only it). The engine refuses a single file over 1 MiB ("is over 1048576 bytes and was not read", observed on a scratch file), so register.ts is at about 68 percent of that cap. `import()` is not available either: "A module holding `import()` does not load" (`plugin-authoring/types/claude-code.d.ts:29`), which is why the lazy-import idea from the performance audit cannot be used.

Timeline of one test (milliseconds, scratch copy, tests 2 and 3 of a file, load 7 to 9; test 1 is cold):

| Step | Range | Notes |
|---|---|---|
| `world(on)` | 0 to 1 | harness (Q4) |
| from the first `$` call to the first module of the hooks graph starting to evaluate | 276 to 521 (cold first test 463 to 753) | this is the engine reading, transforming and compiling 87 files; 90 to 95 percent of the test |
| evaluating the imports and the module-level statements (`hooks/register.ts:915` to 11912) | 0 to 3 | they only define functions and a few `let`s |
| `register()` (`hooks/register.ts:11912`) | 0 to 1 (first test up to 5) | clears per-process maps, registers about 80 hooks |
| engine between `register` and the `session.start` handler | 1 to 7 | |
| `session.start` handler (`hooks/register.ts:12458`) | 14 to 35 | laps below |
| after the handler | 0 to 3 | |

`session.start` laps (ms): `readLandRepoAtStart` 1 to 3 (first test 4 to 6); `restoreReloadState` 1 to 2; `hostPlatformOnce` 0 to 2; `holdUpgradeNote` 1 to 2; `refreshBrainKey` 0 to 1; the two `$.command.register` and nine `$.tool.register` calls 5 to 10; `loadedTemplates` (three `fs.read`) 0 to 2; `migrateTaskKeys` 1 to 4; `pruneStore('start')` 4 to 9; `loadRepoConfig` 2 to 5; `noteAgentTypes` with `agent.list` 0 to 2. The sweeps and the sampler (`sweepMergeGates`, `sampleSpend`, `hooks/register.ts:12566`) are started with `void` and were not timed (they run after the lap marks).

Where the load time goes, by removal:
- Replacing `hooks/register.ts` with a file of side-effect imports of the other 86 files and a one-hook `register` left 270 to 345 ms per test, against 400 to 540 ms for the whole mod in the same session: the 86 lib files are about 60 percent of the load and `register.ts` about 40 percent.
- Synthetic scaling (scratch mods of generated typed functions, test 2 to 5 per run): one tiny file 13 to 16 ms; 86 files of 0.1 KB each (about 9 KB) 58 ms; one 700 KB file 155 ms; 86 files totalling 1.2 MB about 300 ms. That is about 0.2 to 0.25 ms per KB of code and about 0.5 ms per file.
- Stripping every full-line comment from all 87 files (1,899,212 to 1,405,847 bytes, 26 percent fewer) changed the per-test time from about 410 to about 415 ms: the cost follows code, not comment text.
- Every test re-reads the graph: the stamp at the top of the first import differs per test and sits 276 ms or more after the test starts, in every test of a file, not only the first.
- ⚠ Unverified: how the 280 to 520 ms divide between reading the files, stripping TypeScript and compiling JavaScript; the engine exposes no breakdown and the scratch variants only show that it scales with code size.
- ⚠ Unverified: whether the OS file cache or an engine cache accounts for the first test of a file being 150 to 400 ms dearer; no variant isolated it.

## Q4
`tests/harness.ts` adds, per test, almost nothing next to the load:
- `test` (`tests/harness.ts:10`) spreads the options and sets `timeoutMs` to 20,000 (`tests/harness.ts:7`, MOD-282) before calling the engine's `test`: no measurable cost.
- `world(on, options)` (`tests/harness.ts:185`) builds one object, a mocked clock and env (`tests/harness.ts:239` to 240), and registers about 37 hooks through the local `hook()` helper (`tests/harness.ts:231`) plus 6 direct `on` registrations (`process.spawn`, `session.append`, `agent.spawn`, `turn.step` and others): measured 0 to 1 ms in the timeline (the `world` row of Q3).
- A scratch mod of one tiny file run through `world(on)` and `$.session.start` took 13 to 16 ms per test from test 2 on (Q2's control); the engine alone with one hook is 5 ms, so the harness and its hook answers are about 10 ms, and the `fs.read` and `process.run` answers are in memory.
- Each test's world is built in the test body, so the harness module itself is imported once per file, not per test.

## Q5
No. The test kit has no hook that runs once for a file or a describe block and no reusable world:
- The kit's exports are `describe`, `expect`, `mock`, `test` and `tier` (`plugin-authoring/types/claude-code.d.ts:22134`, `22357`, `22685`, `23157`, `23209`). `describe` only names a group: "its body runs at once, while the file loads" (`...d.ts:22129`). `tier` says which tier the plugin loads in, once per file (`...d.ts:23204`). There is no `beforeAll`, `afterAll`, `beforeEach` or `afterEach` (a search of the testing module found none).
- Each `test` loads the plugin on its first `$` call: "It registers hooks before its first call on `$`, which loads the plugins" (`...d.ts:23163`). The measurements agree: the module graph is re-evaluated in every test (Q3).
- A second `world(on)` inside one test cannot work: the engine answers `TypeError: on("clock.now") after the test first called $: the hooks beneath the plugins are registered before that, as a module registers its hooks in register()` (observed on a scratch test that built two worlds in one body).
- What one world reused across scenarios inside a single test body would leak: the module has 107 top-level `let` bindings and 49 `const x = new Map/Set` (`hooks/register.ts:915` to 1053 and beyond). `register` resets about 15 of them (`hooks/register.ts:11912` to 11935) and `session.start` resets the Work pane state and a few caches (`hooks/register.ts:12459` to 12480), but `spawnSeq`, `worktreeCache`, `recordsCache`, `heldWakes`, `messaged`, `sampleTimer`, `idleTimer`, `slotSeq` and `reloadLoads` (`hooks/register.ts:975` to 1038) are touched by neither. Timers armed on the mocked clock and the `finalizing`, `remembered` and `spawnCache` maps would carry from one scenario to the next.
- Cost of a reset if one were wanted: a second `$.session.start` is 14 to 35 ms (Q3), but it does not reset the state above; a full reset would need a new mod-side reset function (or the module reload `register` does), which the kit gives a test no way to trigger. ⚠ Unverified: that no other hook path re-runs `register` in a test; the types name none.

## Q6
All candidates are `session.start` work (the module-level and `register` work is 1 to 6 ms and cannot move). Savings are per test that calls `$.session.start` (about 900 test lines use `sessionStart`), from the Q3 laps. Largest first:
1. `pruneStore($, 'start')` (`hooks/register.ts:1257`, called at 12564): 4 to 9 ms, median about 7. Touches `pruneStore`, `sizeEst.reset`, `lastPrune`, `pruneReadAt`, `scanWanted`. Run at the first store write or on a timer instead. Risk: medium; the store-size guarantee of MOD-243 and MOD-427 would depend on a write happening, and prune tests would need to trigger it.
2. `migrateTaskKeys($, true)` (`hooks/register.ts:6805`, called at 12563): 1 to 4 ms, about 2. Touches `migrateTaskKeys`, `bareChecked`. Run at the first per-task key read. Risk: high; every task-key reader would have to wait on it or read a bare key the migration has not moved.
3. `readLandRepoAtStart` (`hooks/register.ts:3234`): 1 to 3 ms, about 2. Run at first land use. Risk: medium; MOD-454 item 5 wants it before the restore at 12460.
4. `restoreReloadState` (`hooks/register.ts:3251`): 1 to 2 ms, about 1.5. Risk: high; the held wakes must be back before any hook reads them.
5. `holdUpgradeNote` (`hooks/register.ts:10902`): 1 to 2 ms, about 1.5. Run when the note is first shown. Risk: low to medium; it must run before `migrateTaskKeys` moves keys (comment at 12480).
6. `loadedTemplates` at `session.start` (`hooks/register.ts:12553`): 0 to 2 ms, about 1. Its three other callers (`hooks/register.ts:5095`, `9851`, `11751`) already read at first use. Risk: low; the one "could not load" toast of MOD-28 would move to first use.
Not candidates: the 2 command and 9 tool registrations (5 to 10 ms) must exist before the brain lists tools; `loadRepoConfig` (2 to 5 ms) fills `cfg`, which nearly every hook reads; `noteAgentTypes` is 0 to 2 ms.
Together the six save about 14 to 16 ms of a 370 to 680 ms test: 2 to 4 percent. Each of them also adds first-use branches and a test per branch.

## Q7
The ten engine test files with the most engine tests (count of tests whose body takes `$`, by `tests/node/kit.mjs:7`): `hooks4.test.ts` 134, `hooks3.test.ts` 129, `hooks2.test.ts` 103, `workpane.test.ts` 95, `options.test.ts` 89, `land.test.ts` 62, `merge.test.ts` 52, `hooks.test.ts` 45, `background.test.ts` 39, `configcmd.test.ts` 35: 783 of the 1,317 engine tests.

Share that only checks a pure lib's output through the mod. No mechanical test can say it exactly (most tests build their setup through helpers such as `setup(on)`, `boot(...)`, `handBack(...)`), so this is a proxy: an engine test counts when it makes exactly one host call (`$.command.run`, `$.tool.call`, `say(...)`) and reads no `w.` world field. A pseudo-random sample of 20 of these ten files' engine tests was also read by eye: 17 assert on store rows, spawns, notices, sent messages or ledger lines (real wiring), 2 mount and press UI through the kit (`workpane.test.ts:702`, `828`), and 1 only checks a returned text (`configcmd.test.ts:334`).

| File | Engine tests | Proxy candidates | Share |
|---|---|---|---|
| `hooks4.test.ts` | 134 | 4 | 3% |
| `hooks3.test.ts` | 129 | 0 | 0% |
| `hooks2.test.ts` | 103 | 7 | 7% |
| `workpane.test.ts` | 95 | 0 (14 by the proxy are UI mounts, which need the kit) | 0% |
| `options.test.ts` | 89 | 17 | 19% |
| `land.test.ts` | 62 | 16 | 26% |
| `merge.test.ts` | 52 | 0 | 0% |
| `hooks.test.ts` | 45 | 0 | 0% |
| `background.test.ts` | 39 | 0 | 0% |
| `configcmd.test.ts` | 35 | 13 | 37% |
| total | 783 | 57 | about 7% |

Saving if those 57 moved to node tests: 57 times 0.37 to 0.68 s is 21 to 39 s of CPU, against 490 to 900 s for the 1,317 engine tests: about 4 to 5 percent of the gate's engine time. The moves also need the pure function each test reaches (the table builder behind `/delegation config`, the land argument parser) to be callable from node, which most already are (`hooks/lib/configtable.ts`, `hooks/lib/configcmd.ts`, `hooks/lib/land.ts`).
- ⚠ Unverified: the proxy misses candidates hidden behind helpers and may count a test that also relies on a hook the single call raises; the true share could be 5 to 15 percent. The sample is 20 tests.

## Q8
Reading the numbers (sources: Q1 to Q7 above; `hooks/register.ts:11912`, `plugin-authoring/types/claude-code.d.ts:23163`): the engine's cost is about 5 ms of a test; the mod's load and start work is 20 to 35 ms; the rest, 300 to 540 ms, is the engine compiling the mod's code, 0.2 to 0.25 ms per KB, on every test, and the kit lets no test share it (Q5). Cutting the Q6 start work would save 2 to 4 percent. Moving the engine tests that only check a pure function's output would save 4 to 5 percent and also takes them out of the lock and out of the 20 s timeout risk. A shared-mod harness is not possible with this kit, and the one lever that matters (loading less code per test) is not on the card's menu: it needs either a smaller code graph or an engine option. So this is not "adopt" (the Q6 candidates are too small to justify first-use branches), and not "skip" (about 57 tests can move cheaply and register.ts is near the engine's 1 MiB file cap).

Verdict: adapt

## Decisions this implies
- Card a test-move change: move the engine tests that only check a returned text to tests/node (about 57, mostly in `configcmd.test.ts`, `land.test.ts`, `options.test.ts`, `hooks2.test.ts`, `hooks4.test.ts`); expected saving 21 to 39 s of CPU of 490 to 900 s (4 to 5 percent), measured by running the touched files before and after.
- Do not card the six first-use candidates of Q6: together they save 14 to 16 ms of a 370 to 680 ms test (2 to 4 percent) at the price of first-use branches in store and restore code.
- Do not build a shared-mod harness: the kit refuses `on` after the first `$` call, has no per-file hook, and leaves about 150 module-level bindings uncleared.
- Card a guard that fails a node test when `hooks/register.ts` passes 900,000 bytes (it is 717,395 now; the engine refuses a file over 1,048,576), and keep new logic in `hooks/lib/` files, so the load cost grows by lib file and not by register.ts; saving: none now, it protects against a load failure.
- Correct the standing premise in the next notes: the suite has 1,317 engine tests, not 2,360, and an engine test is 370 to 680 ms under load 7 to 10.
