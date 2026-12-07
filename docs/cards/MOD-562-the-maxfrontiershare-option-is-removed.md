---
id: MOD-562
title: The maxFrontierShare option is removed
domain: mod
tier: standard
tier_reason: A removal with every place named in the card; no design left
status: merged
judged: a300e48a2c17813585bc720ba5d490e59ca3f3d6
patch: a4bac611e46a354263995e0175540685786eb93b
issue: 835
fixes: []
scope: [.claude-plugin/plugin.json, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/tier.ts, tests/choice.test.ts, tests/node/choice.node.mjs, tests/options.test.ts, tests/repoconfig.test.ts, tests/configcmd.test.ts, docs/configuration.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/types/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: tests/node/configtable.node.mjs: with the manifest entry deleted first, the table and the option cases name a field the manifest lacks
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

The maxFrontierShare repo option is off by default and no repo sets it. The plan tiers line already shows the share of frontier and premium cards at dispatch, so the warning adds a key without adding information. The plan is fewer keys.

## Decided

Read first: `frontierShareWarning` and `tierMixLine` in `hooks/lib/tier.ts`; the lines after the comment `MOD-276: the tier mix of the open cards` in `hooks/register.ts`; every line that names `maxFrontierShare` in `hooks/lib/repoconfig.ts`; `RETIRED_REPO_KEYS` there and its test in `tests/repoconfig.test.ts`.

1. **The option leaves everywhere it is declared:** its entry in `.claude-plugin/plugin.json` (`userConfig.maxFrontierShare`; nothing else in that file changes, the version least of all), its row in `hooks/lib/configtable.ts`, its field in `hooks/lib/regtypes.ts`, its line in the config read in `hooks/register.ts`, and in `hooks/lib/repoconfig.ts` its field in both config types, its name in `REPO_KEYS`, its `case` in the parser and its line in the merge.
2. **A retired repo key.** `RETIRED_REPO_KEYS` gains `'maxFrontierShare'` as its last entry, so a repo file that still sets it (any value) gets no line and the key is dropped, exactly as for the three keys already there.
3. **The warning goes.** `frontierShareWarning` is removed from `hooks/lib/tier.ts`, and `hooks/register.ts` no longer builds or prints the `warning: frontier share ...` line. The `plan tiers` line (`tierMixLine`) and the loop that collects the mix stay as they are.
4. **Tests.**
   - `tests/choice.test.ts`: of the three tests whose titles start `maxFrontierShare`, the first (`0 never warns ...`) and the third (`0.3 stays quiet at a low share`) are deleted. The second is kept with its world, without the option (`{ options: OPTIONS }`), under the title `a high frontier share prints the mix line and no share warning`: it expects the `plan tiers: standard 6 · frontier 15 (frontier 15/21)` line and `spawn: Agent` as today, and that the output does not contain `frontier share`.
   - `tests/node/choice.node.mjs`: the two tests whose titles start `maxFrontierShare` are deleted.
   - `tests/options.test.ts`: the `maxFrontierShare:` case is deleted.
   - `tests/repoconfig.test.ts`: in the test that pins `RETIRED_REPO_KEYS`, the expected list gains `'maxFrontierShare'` at the end, and the parsed object of that test also carries `maxFrontierShare: 0.3` (still no error, and the key is not in the config).
   - `tests/configcmd.test.ts`: the three places that say `63` options (the test title `all 63 at their defaults`, its expected lines, and the expected line that starts `chassis-delegation: 63 options, 3 set`) say `62`.
   These are the only test changes.

## Docs and changelog (word for word)

`docs/configuration.md`: the table row that starts ``| `maxFrontierShare` |`` is removed. In the `/delegation config` row near the top, `63 options` becomes `62 options` and `all 63 at their defaults` becomes `all 62 at their defaults`.

`docs/upgrading.md` is not changed (the release card writes the note).

`CHANGELOG.md`, under `## Unreleased`, `### Removed`, after the entry that is there:

~~~
- **The `maxFrontierShare` option is removed.** It was off by default; the `plan tiers` line at dispatch still shows the share of frontier and premium cards. Nothing needs changing; a repo file that still sets the key gets no error line and the value is ignored. (MOD-562, #835)
~~~

## Red test

The node suite is the red run: delete the manifest entry first and run it. `tests/node/configtable.node.mjs` fails (the table and the option cases name a field the manifest lacks). Save that output as the red file, then make the rest of the change.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Nothing but the order of the edits.

## Not in this card

- The `plan tiers` line, the tier-reason rule and every other option.
- If a test outside the ones named fails, stop, commit what you have and say which test in the report.

## Done when

- `maxFrontierShare` is gone from `.claude-plugin/plugin.json`, `hooks/lib/configtable.ts`, `hooks/lib/regtypes.ts`, `hooks/register.ts` and `hooks/lib/tier.ts`; in `hooks/lib/repoconfig.ts` it appears only in `RETIRED_REPO_KEYS`; elsewhere in the repo the word appears only in `tests/repoconfig.test.ts`, `CHANGELOG.md`, `docs/cards/**` and the history text of `docs/upgrading.md` (forbidden; the release card writes that file).
- `frontierShareWarning` is gone from `hooks/lib/tier.ts` and `hooks/register.ts`; the `plan tiers` line is printed as before.
- The test changes are exactly the ones listed under Decided point 4 (`tests/choice.test.ts`, `tests/node/choice.node.mjs`, `tests/options.test.ts`, `tests/repoconfig.test.ts`, `tests/configcmd.test.ts`). No other existing test is deleted, weakened or inverted.
- The version in `.claude-plugin/plugin.json` is unchanged.
- `docs/configuration.md` and `CHANGELOG.md` carry the changes given under Docs and changelog word for word.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/configtable.node.mjs: with the manifest entry deleted first, the table and the option cases name a field the manifest lacks
- Red test: failed before the change (.delegation/MOD-562/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2810 pass, 0 fail, 1563 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2690 pass, 0 fail, Ran 2690 tests across 149 files. [110.10s] · 1.8 min · verify pass reused at merge
- Test files changed: 5 (tests/choice.test.ts, tests/configcmd.test.ts, tests/node/choice.node.mjs, tests/options.test.ts, tests/repoconfig.test.ts); tests added: 2

## Review

Brain review (Fable 5.2): one Sonnet attempt, $0.37. The diff removes the option from the manifest, the options table, the config type, the repo-file parser and merge, and the warning function and its one call; the retired-key list gains the name so an old repo file gets no error line. The plan tiers line and the mix loop are untouched. Tests changed are the five the card names; counts moved 63 to 62. First review refuted one Done-when line that was the card's fault (it left docs/upgrading.md, a forbidden history file, out of its exceptions); the line was corrected in the card and brief and the same sha re-judged: 18 confirmed, 0 refuted. Gates at a300e48: validate 0, node 2810, typecheck 0, engine 2690. hooks/register.ts 709,374 to 709,139 bytes.
