---
id: MOD-543
title: A running worker shows its step, and the verdict row records what the mod saw of the run
domain: mod
tier: standard
tier_reason: wide card across the tool-call hook, two printed lines and the verdict row; not an exploratory draw
status: merged
issue: 781
scope: [hooks/lib/steps.ts, hooks/register.ts, hooks/lib/rows.ts, hooks/lib/compaction.ts, tests/node/steps.node.mjs, tests/steps.test.ts, tests/rows.test.ts, tests/compaction.test.ts, docs/internals.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/lib/brain.ts, hooks/lib/card.ts, hooks/lib/waitstate.ts, hooks/lib/reloadstate.ts, hooks/lib/verify.ts, hooks/lib/regtypes.ts, hooks/templates/**]
red_test: tests/node/steps.node.mjs: the marks for a write to the red test file, a write to a source file, two gate commands and a commit give red saved, building, gate run 1, gate run 2, committed
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

While a worker runs, the main assistant sees "running", a clock and a dollar figure, so it cannot tell a slow run from a stuck one. The tool-call hook already sees each call a worker makes; this card turns that into a step shown on the worker's line, and writes the counts of what the hook saw on the verdict row. Later cards (a time limit, a worker rule for writes outside the worktree) are designed from those counts.

## Decided

What exists (read these first):

- The general tool-call hook in `hooks/register.ts` (`on('tool.call', async ($, e, next) =>` with no tool filter) sees every tool call of an agent the engine routes to the mod. After a call that was not refused it calls `noteWrites`, which finds the worker with `spawnByAgent`, leaves out ad hoc agents and reviewers, and resolves the paths a write tool or a Bash command wrote (`bashWrites(command, cwd, home)`).
- `runningWorkers` builds the lines of `/delegation` (`runningLine` in `hooks/lib/rows.ts`). `snapshot` fills `StateSnapshot.running`, which `renderState` in `hooks/lib/compaction.ts` prints as `- running: <task> <tier> agent <id> since <stamp>`.
- `waitStates` holds an entry for a worker that is waiting on its own background job.
- The verdict's ledger row is written in `finalizeOnce` by the `appendLedger` call that spreads `judged` and also writes `verdict`, `next` and `sessionId`. Other rows that spread a record (the over-spend row, the review row, the late row) are not that row and gain nothing.
- In the same hook the result of `next(e)` is `out`: `out.deny` is set for a refused call and `out.isError === true` for a call that failed (the line marked MOD-530 reads both).
- `bashWrites` takes a fourth parameter, `tmp`; `noteWrites` calls it with three and that call stays as it is.

The step record (in memory only):

- A module-level map in `hooks/register.ts`, keyed by the worker's agent id, bounded like the `handbacks` map (`setBounded`, 200 entries). Its value is a record whose type and functions live in a new pure file, `hooks/lib/steps.ts`.
- The worker's hand-back call (the tool `SubagentHandback`) makes no record and is counted nowhere. A worker whose only call was its hand-back has no record, so its row has no `seen`: many existing tests send only that call, and their rows must not change.
- A record is made at the first other call the hook sees from a briefed worker (not ad hoc, not a reviewer). Making it reads the worker's brief once (`readText($, spawn.briefPath)` and `parseHeader`, as `allowIdsOf` does) to find the red test file: the first path `donePaths` (from `hooks/lib/card.ts`) finds in the brief's `red_test`, joined to the worker's folder (`spawn.cwd`). No path, a `red_test` of `none`, or a brief that cannot be read: the record has no red test file, and nothing is logged as an error.
- The record is dropped when the verdict's ledger row is written. A resumed worker starts a new one at its next call.
- Nothing is written to the store, no git command runs, and no file but that one brief is read.

The marks (made after `next(e)`, for a call that was not refused):

| Step | The mark |
| --- | --- |
| `started` | The record exists and holds no other mark |
| `red saved` | The first write whose path is the red test file |
| `building` | The first write to any other path under the worker's folder that is not under its `.delegation/` folder |
| `gate run <n>` | A Bash command that is a gate run (below); `n` counts them from 1 |
| `committed` | A Bash command whose scan says it commits (`bashWrites(...).commit`) and whose call did not fail (`out.isError !== true`) |

- The step is the newest mark made. `red saved` and `building` are each made once. A write after `gate run 1` leaves the step at `gate run 1`; a gate run after `committed` gives the next `gate run <n>`.
- While `waitStates` holds the worker, the step is `waiting`; when it no longer does, the step is the newest mark again.
- A gate run is a Bash command for which `runsEngineSuite(command)` is true, or which holds the whole command of one template of the gate templates the mod already has for the worker's repo (`gateTemplatesOf(cfg.gateMap)`, or the `gateTemplates` held in `taskRepos` for a task in another repo). "Holds" means: with every run of spaces cut to one, the command contains the template's words joined by single spaces, where a word that holds a placeholder (`{files}`, `{worktree}`, `{outdir}`) matches any run of non-space characters. One Bash call is at most one gate run.
- The write paths are the ones `noteWrites` already resolves. The command is not scanned a second time for them, and the scan's arguments do not change, so the write log is as today.

The counts (`seen`), kept in the same record:

- `calls`: every call the hook saw from the worker that was not refused, the hand-back call left out.
- `reads`: calls of `Read`, `Grep` or `Glob`.
- `writes`: calls of a tool in `WRITE_TOOLS`.
- `shell`: calls of `Bash`.
- `gateRuns` and `commits`: the two marks above, counted.
- `outside`: the targets in the scan's `outside` list that are not under the worker's folder and for which `inTempFolder(path, tmp)` is false, with `tmp` from `tmpDirOf($)`. Each target counts once per call. Nothing is refused.
- At the verdict's ledger write the row gains `seen: {calls, reads, writes, shell, gateRuns, commits, outside}` when the worker has a record, whatever the verdict. `seen` also holds `partial: true` when the mod was loaded after the attempt started (its counts then miss the calls before the reload). With no record the row has no `seen`.

The two lines:

- `RunningWorker` (`hooks/lib/rows.ts`) gains `step?: string` and `ceiling?: number`. `runningLine` prints the step in place of the word `running` when the state is `running` and a step is given, and prints ` of $<ceiling>` (two decimals) after the dollars when the state is `running` and the ceiling is above 0. `runningWorkers` sets `step` from the record (absent with no record) and `ceiling` from `spawn.spend`. Example: `T-1 · 🔵 sonnet (standard) · gate run 2 · 14 min · $0.42 of $10.00`.
- `StateSnapshot.running` (`hooks/lib/compaction.ts`) gains `step?: string`. `renderState` ends the line with ` · <step>` when it is given. `snapshot` sets it from the record. The state section shows no dollars: it is built for every prompt, and the step costs no read.
- With no record both lines are as today (apart from the ceiling). After a reload a worker therefore reads `running` until its next call.
- The band, the dashboard pane and the Work pane do not change.

`hooks/lib/steps.ts` (pure, no `$`, no module state) holds: the record's type and an empty record; the function that takes a record and one call (the tool's name, the paths written, the command, whether it is a gate run, whether it commits and did not fail, the count of outside targets) and returns the next record; the function that gives the step from a record and the wait flag; the function that gives the `seen` object; and the gate-run test for a command against templates. It may import `runsEngineSuite` from `hooks/lib/gates.ts`.

`CHANGELOG.md`, under `## Unreleased`, `### Added`:

```
- **A running worker shows its step.** The state line and `/delegation` show `started`, `red saved`, `building`, `gate run n`, `committed` or `waiting` for each live worker, and `/delegation` shows its dollars against its ceiling. A verdict row records what the mod saw of the run (`seen`). Nothing needs changing. (MOD-543, #781)
```

## Left to you

- The record's field names and the names of the functions in `hooks/lib/steps.ts`.
- How the paths `noteWrites` resolves reach the mark (it may return them), within "no second scan for paths".
- How the mod knows it was loaded after the attempt started, for `partial` (for example a stamp taken when the session starts, compared with the spawn's `at`). `hooks/lib/reloadstate.ts` is forbidden: nothing about the record is kept across a reload.
- How each engine test brings its calls about. `tests/hooks3-workers.test.ts` shows `workerCall` and how a bottom-of-stack tool is faked; `tests/automode.test.ts` shows a worker spawned in `auto` mode. The harness sets `TMPDIR` to `/tmp/td` and the root to `/repo/acme-app`.
- `hooks/lib/gates.ts`, `hooks/lib/brain.ts` and `hooks/lib/card.ts` are forbidden on purpose: they are named above because this card calls them as they are. If a mark cannot be made without changing one of them, stop and send an amend.

## Not in this card

- No refusal and no warning for a worker's write outside its worktree.
- No time limit and no stall rule from the step.
- No step for a reviewer or an ad hoc agent, and none kept across a reload.
- No comparison with a real worker's transcript: that is done by hand after a release.
- No change to the write log, the scope check or the spend check.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms).

## Done when

- The red test passes. `tests/node/steps.node.mjs` feeds the pure functions of `hooks/lib/steps.ts` a write to the red test file, a write to a source file, two gate commands and a commit, and reads the step after each: `red saved`, `building`, `gate run 1`, `gate run 2`, `committed`. It also checks: a write under the worker's `.delegation/` folder makes no mark; a second write to a source file after `gate run 1` leaves the step at `gate run 1`; a card with no red test file never gives `red saved`; `waiting` is given while the wait flag is set and the earlier step returns when it clears; a commit command whose call failed makes no mark and no count.
- `tests/steps.test.ts` (new, engine): a briefed worker's tool calls sent with `workerCall` change the worker's line in the state section (it ends ` · <step>`) and its line in `/delegation` (the word `running` is replaced by the step, and the dollars read `$<spent> of $<ceiling>` when the brief has a spend ceiling). A worker the hook has seen no call from keeps today's two lines, except for the ceiling in `/delegation`.
- The same engine test file: after the worker hands back, its verdict row in the ledger holds `seen` with the seven counts `calls`, `reads`, `writes`, `shell`, `gateRuns`, `commits`, `outside`, each equal to what the test sent.
- The same engine test file: a worker's Bash command that redirects to an absolute path outside its worktree and outside the temporary folder is not refused and adds one to `outside`; a redirect into `/tmp` adds nothing.
- The same engine test file: a worker spawned with `permissionMode: 'auto'` gives the same steps and the same `seen` as one spawned in the default mode, for the same calls.
- Nothing is added to the store: a test reads the store's keys before the worker's calls and after its verdict and finds no new kind of key. The write log and every refusal are as before: `tests/hooks3-workers.test.ts`, `tests/brain.test.ts`, `tests/handback.test.ts`, `tests/hooks.test.ts` and `tests/storeloss.test.ts` pass unchanged. If an existing test fails only because a ledger row it compares whole now carries `seen`, stop and send an amend that names the test and its file.
- `tests/rows.test.ts` and `tests/compaction.test.ts` change only by additions, except the one regular expression in `tests/rows.test.ts` for the running worker's line (in `MOD-74: the running: section of /delegation status`), which may gain the ceiling if that test's brief has a spend ceiling (the shared test brief has none, so it most likely stays). `tests/glyph.test.ts`, `tests/background.test.ts` and `tests/hooks4-store.test.ts` pass unchanged.
- `docs/internals.md`: one item is added to the list under `## Store and ledger` for `seen` (its seven counts, `partial`, and that it is absent when the hook saw no call). No other line of that file changes.
- `CHANGELOG.md` holds the entry under Decided, under `## Unreleased`, `### Added`. No other line of that file changes.
- No existing test is deleted, weakened or inverted except the one this card names.
- The validate, node, typecheck and test gates pass.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 2,500 bytes; the hand-back says what the added bytes are.

## Testing

- Planned: tests/node/steps.node.mjs: the marks for a write to the red test file, a write to a source file, two gate commands and a commit give red saved, building, gate run 1, gate run 2, committed
- Red test: failed before the change (.delegation/MOD-543/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2742 pass, 0 fail, 1545 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2669 pass, 0 fail, Ran 2669 tests across 146 files. [119.86s] · 2 min · verify pass reused at merge
- Test files changed: 4 (tests/compaction.test.ts, tests/node/steps.node.mjs, tests/rows.test.ts, tests/steps.test.ts); tests added: 22
- Worker ran:
  - pure suite plus the engine test checked the five-step order, `.delegation` and outside writes making no mark, the waiting step, a failed commit, and all seven c
  - a Bash redirect to `/elsewhere` is not refused and counts one outside; a redirect to `/tmp` counts none -> pass
  - a worker spawned in `permissionMode: 'auto'` -> the same `seen` as the default mode
  - a second `session.start` after 60 s with the worker running (a simulated reload) -> `seen.partial` is true
  - could not run a real worker's transcript against the steps (the card leaves that to a hand check after release)

## Review

Brain review (Fable 5.2): read every changed line of hooks/, docs/ and CHANGELOG.md at 2ac26ab. The new pure file hooks/lib/steps.ts holds the step record, the marks (started, red saved, building, gate run n, committed, waiting), the seen counts, the outside-target filter and the gate-run test. In hooks/register.ts noteWrites now returns the paths it logged and its own scan call is unchanged; noteStep runs after it for a briefed worker's call that was not refused, skips the hand-back, reviewers and ad hoc agents, and keeps the record in a bounded in-memory map; the verdict row written in finalizeOnce gains seen and the record is dropped there; the over-spend, review and late rows gain nothing. runningLine shows the step in place of running and the ceiling after the dollars; the state's running line ends with the step. Nothing is added to the store. No existing test changed. One Sonnet attempt; review 17 confirmed, none refuted, 1 misreported: the hand-back's list of added bytes left out the noteWrites return-type lines and the call-site change, which are in the diff and inside the 2,432 bytes. Not exercised by a test: the out.isError path for a failed commit in the hook (the pure suite covers commit false). Gates: validate 0, node 2742, typecheck 0, engine 2669. hooks/register.ts 699,696 to 702,128 bytes.
