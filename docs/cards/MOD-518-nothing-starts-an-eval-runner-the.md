---
id: MOD-518
title: Nothing starts an eval runner: the idle and after-verdict starts, the paid second run and the runner's hand-back path are removed, and the eval library file is deleted
domain: mod
tier: standard
status: merged
issue: 742
scope: [hooks/register.ts, hooks/lib/evaltrigger.ts, tests/evaltrigger.test.ts, tests/background.test.ts, tests/options.test.ts, tests/node/spawn.node.mjs, tests/node/configtable.node.mjs, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/**, hooks/lib/configtable.ts, hooks/lib/configcmd.ts, hooks/lib/repoconfig.ts, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: tests/background.test.ts: with autoEval on and an evalCommand set, the idle timer firing after the main branch moved starts no agent
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #742. The mod can start a background agent that runs a repo's eval command once for each new commit on the remote main branch, and a second, paid run after a clean first one. No config in use sets the command, so the runner has never run, and nothing in the card-to-verdict loop waits on it. The eval runner leaves whole; this is the first of four cards, and it removes what starts a runner and what receives its hand-back.

## Decided

- The eval runner leaves whole, with no replacement and no period where it warns first. This card is the first of four: the options, the display and the store keys are the next cards. After this card the eight eval options are still listed and are read by nothing; that is intended.
- In `hooks/register.ts` these go: `maybeEval`, `startEvalRunner`, `evalOut`, the eval branch of the agent hand-back path (the code that reads the runner's block, records it, toasts it and then calls `liveEligible` to start the second run), `evalTimer` and `evalBusy` with the idle-timer code that sets them, the store key `K.live` and its write, and every import from `./lib/evaltrigger`.
- `hooks/lib/evaltrigger.ts` and `tests/evaltrigger.test.ts` are deleted.
- The eight option fields of the options type and their parse lines stay in this card. A parse line that used a default imported from the deleted file takes the literal value instead (10 minutes, $1, $50). The next card removes all of them.
- The store keys `lastSha`, `evalInflight` and `evals` stay defined, with the types `EvalInflight` and `EvalEntry`; the state fill still reads them until the third card. Where those types used `EvalTier`, the field is `string`.
- A hand-back from a runner started before the upgrade gets no special case. It is treated as any agent the mod did not start.
- These stay: the debrief runner, the helper that spawns an agent as the session itself, the helper that appends a row to the conversation, the word `eval` in the gate deny list and in guard comments, and the tier classifier's case file under `tests/eval/` with every test that reads it.
- `CHANGELOG.md`, under `## Unreleased`, `### Removed`, word for word (the next two cards add their ids inside the bracket):

~~~
- **The eval runner is gone.** The mod no longer starts a background agent to run an eval command when the main branch moves, nor the paid second run after it. `autoEval`, `evalCommand`, `evalIdleMinutes`, `evalAgent`, `evalLive`, `evalLiveCommand`, `evalLiveMaxUsd` and `sessionUsdCap` are removed, with the "last eval" lines on the dashboard, in the status tool and in the state kept across a compaction. Nothing needs changing: a value still set is ignored, and the `evalCommand`, `autoEval` and `evalLiveCommand` lines left in a repo's config file do no harm and may be deleted. (MOD-518, #742)
~~~

- The upgrading document is the release card's. It copies this sentence: "The eval runner is removed (`autoEval`, `evalCommand`, `evalIdleMinutes`, `evalAgent`, `evalLive`, `evalLiveCommand`, `evalLiveMaxUsd`, `sessionUsdCap`): no action needed; you may delete the `_evalCommand`, `evalCommand`, `autoEval` and `evalLiveCommand` lines from `.chassis-delegation.json`. If you ran an eval this way, run it from your own script or CI."

## Left to you

- How to take the eval half out of the idle-timer code where it shares lines with the debrief's half.
- Whether a helper used only by the runner has another caller. One with none is deleted; one with any stays.
- The order of the deletions.

## Not in this card

- The eight options in the manifest, the config table, the config command and the repo-file parser.
- The dashboard, the status tool, the compaction state, the metrics and the three store keys.
- `autoEval: false` in the options of tests about something else.

Run each changed test file alone and `node bin/typecheck.mjs .` in the foreground.

## Done when

- `hooks/lib/evaltrigger.ts` and `tests/evaltrigger.test.ts` do not exist, and nothing imports from them.
- No file under `hooks/` names `maybeEval`, `startEvalRunner`, `evalOut`, `evalTimer`, `evalBusy`, `liveEligible` or `evalRunnerPrompt`.
- The red test passes, and a second test in the same file passes: after a consistent verdict with the options on, no eval agent is started.
- In `tests/background.test.ts` every test under the heading `2D: the eval trigger` is deleted except the two new ones, and the hand-back names the deleted tests. The debrief tests in that file pass unchanged.
- In `tests/options.test.ts` the eight tests whose titles begin `autoEval:`, `evalIdleMinutes:`, `evalCommand:`, `evalLive:`, `evalLiveCommand:`, `evalLiveMaxUsd:`, `sessionUsdCap:` and `evalAgent:` are deleted, with any helper only they use. No pinned count of options changes in this card.
- In `tests/node/spawn.node.mjs` the list of functions that may spawn an agent loses `startEvalRunner`, and the test title that says "debrief and eval runners" says "debrief runner".
- `/delegation config` still lists the eight eval options: the tests in `tests/configcmd.test.ts` pass unchanged.
- No existing test is deleted, weakened or inverted except the ones this card names, and one more: in `tests/node/configtable.node.mjs` the test "tests/options.test.ts has one case per manifest field" skips the eight eval options through a `RUNNER_GONE` list, because the manifest keeps those options until the next card (MOD-519) removes them and the list with them.
- The CHANGELOG line is in, word for word.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/background.test.ts: with autoEval on and an evalCommand set, the idle timer firing after the main branch moved starts no agent
- Red test: failed before the change (.delegation/MOD-518/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2492 pass, 0 fail, 1290 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2400 pass, 0 fail, Ran 2400 tests across 131 files. [101.08s] · 1.7 min · verify pass reused at merge
- Test files changed: 5 (tests/background.test.ts, tests/evaltrigger.test.ts, tests/node/configtable.node.mjs, tests/node/spawn.node.mjs, tests/options.test.ts); tests added: 3
- Worker ran:
  - ran the whole engine suite red before any source change -> both new 2D tests failed, 2 fail in total
  - `node bin/typecheck.mjs` -> exit 0

## Review

Brain review (Fable 5.2): read the stat and every added line in hooks/register.ts (types to `tier: string`, three literal defaults, comment rewording; no new logic). The first review refuted one Done-when line: the worker added a `RUNNER_GONE` skip list to tests/node/configtable.node.mjs so the per-manifest-field test passes while the manifest still lists the eight options. That was a gap in the card, not a defect: the card deleted the option tests and kept the manifest. The card now names the exception and MOD-519 removes the list. Re-judged at 3f4ae68: consistent; review 19 confirmed, 0 refuted, 1 unverifiable. hooks/register.ts 712,469 to 706,856 bytes.
