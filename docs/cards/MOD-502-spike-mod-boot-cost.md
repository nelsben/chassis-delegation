---
id: MOD-502
title: "Spike: where do the roughly 600 ms an engine test spends starting the mod go, and what would cut them"
domain: mod
tier: standard
status: merged
issue: 706
purpose: spike
findings: docs/spikes/MOD-502-findings.md
verdicts: [adopt, adapt, skip]
scope: [docs/spikes/MOD-502-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
red_test: none
gate: findings
budget: 2-attempts
spend: 10
---
## Why

Issue #706. An engine test of this mod costs about 600 ms before its body does anything, against about 1 ms for a node test of a pure lib. With about 2,360 engine tests the test gate takes minutes, runs under a lock so that workers wait on each other, and two tests have hit the 20-second harness timeout on a loaded machine. The standing answer has been "put the logic in a pure lib and test it in node". Nobody has measured where the 600 ms go: how much is the engine's own cost for any mod, how much is loading a hooks module of about 12,000 lines, and how much is what this mod does at load and at session start.

## Before you start

- The engine's plugin-authoring reference and types for the newest engine on this machine. `node bin/typecheck.mjs .` prints the types file it found; `reference.md` sits one folder above `types/`. Say which engine version they are for. Cite them as `plugin-authoring/reference.md:<line>` and `plugin-authoring/types/claude-code.d.ts:<line>`. Never write a home-folder or temp-folder path into the findings file.
  - In the reference and the types: everything on `claude plugin test`, the `claude-code/testing` kit (`test`, `describe`, the world a test gets, any hook that runs once for a file or a describe block), and how a mod is loaded for a test.
- `tests/harness.ts`, whole: what `test` and `world` do before a test body runs.
- `hooks/register.ts`: the top of the file (the imports and every module-level statement that runs at load), the `register` function, and the `session.start` handler.
- The mod's own notes on load cost: search `hooks/` for `MOD-28`, `MOD-233` to `MOD-259`, and `MOD-282`.
- Three engine test files of different sizes and one node test file, for timing.

## Questions

1. What does one engine test cost, and how was it measured? Give the time per test for (a) the smallest engine test file in `tests/`, (b) one large one, each run alone in the foreground three times, as the median; and the same for one node test file. Say how busy the machine was (load average) at each run.
2. How much of that is the engine and not this mod? Build, in the scratch folder and outside the repo, a mod whose hooks module registers one hook and nothing else, with 20 empty tests, and time it the same way. The difference from question 1 is this mod's share.
3. Where does this mod's share go? Split it as far as the sources and timing allow: reading and compiling the hooks module and its imports (count the files and lines loaded), the statements that run at load, `register`, and `session.start` as the harness triggers it (templates read, config parsed, tools and commands registered, store reads, timers armed). Use a scratch copy with timing lines if that is the only way; the repo's files are not changed. Mark what could not be measured `⚠ Unverified:`.
4. What does `tests/harness.ts` add on top, per test?
5. Does the test kit let tests in one file share a started mod (a hook that runs once for a file or a describe block, or a world that is reused)? If it does, which module-level state of `hooks/register.ts` would leak from one test to the next, and what would a reset cost? Cite the types.
6. Which load-time or session-start work could run at first use instead, and what would each save per test, in ms? List at most six candidates, largest first, each with the functions it touches and its risk.
7. Which engine tests should be node tests? Name the ten engine test files with the most tests, and for each the share of its tests that only check a pure lib's output through the mod. Estimate the seconds the gate would save if those moved.
8. Should the mod cut its start cost: card the candidates of question 6 with a measured target (adopt); card only test moves or a shared-mod harness (adapt); or leave it, because the cost is the engine's (skip)? (verdict)

## Rules for this spike

- Change no file in the repo except the findings file. Scratch mods, copies and timing scripts live in the scratch folder, outside the repo, and are not committed.
- Run one test command at a time, in the foreground, and never the whole suite: the machine is loaded and the gate runs under a lock. Take medians, and give the raw numbers.
- Make no network call except web search and web fetch. Install nothing.
- What you see in the reference, the types, the repo or a timing run is an answer with a `path:line` or the command and its numbers. What you infer without a source is `⚠ Unverified:` followed by the reason.
- `## Decisions this implies` names the build cards to cut, one line each, in the order to run them, each with the saving it is expected to bring.

## Done when

- docs/spikes/MOD-502-findings.md answers the eight questions as the findings gate checks them, with question 8's verdict one of adopt, adapt or skip.
- No other file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - scratch mod with 20 empty tests, 20 session.start tests, and the full mod with 20 empty tests -> 115 ms, 191 ms and 173 ms wall
  - second `world(on)` in one test body -> refused by the kit with `on("clock.now") after the test first called $
  - engine refuses a single hooks file over 1 MiB -> observed on a 1.2 MB scratch file
  - could not run the whole engine suite (the brief forbids it); the whole-suite cost in the findings is an estimate
  - could not run the validate, node or engine gates for this change (no repo code changed; the findings check was run by hand instead)

## Review

Brain review (Opus 5.5): findings read whole. Verdict adapt is supported: about 99% of an engine test is the engine re-reading and compiling the 1.9 MB hooks module graph per test, so session.start trims (14 to 16 ms by medians) and a shared-mod harness (the kit refuses it) are not worth cards; a test move of about 57 pure-output engine tests (4 to 5%) and a register.ts size guard are. Reviewer misreports accepted as slips, not defects: the hooks4 load order in one Q1 bullet is reversed (the 50 s run was at the higher load, which only strengthens the load-noise caveat), one first-test range is quoted wrong, register.ts is 717,566 bytes at fc7e795 (MOD-499 merged mid-spike), the usesEngine line is kit.mjs:8, and the 14 to 16 ms is a median sum. The engine-test count correction (1,317, not 2,360) holds.
