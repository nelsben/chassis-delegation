---
id: MOD-561
title: The loadThrottle option is removed
domain: mod
tier: standard
tier_reason: A removal with every place named in the card; no design left
status: merged
judged: c18e9d4ef901ebeb5e0f8ae22d743b18c1bd874c
patch: a4cb47099a7ccdb2c66b96e4bb2d2f73752f54a1
issue: 834
fixes: []
scope: [.claude-plugin/plugin.json, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/register.ts, hooks/lib/load.ts, tests/sched.test.ts, tests/options.test.ts, tests/configcmd.test.ts, docs/configuration.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/types/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: tests/node/configtable.node.mjs: with the manifest entry deleted first, the table and the option cases name a field the manifest lacks
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

The loadThrottle option is off by default and nobody has it on. It is one more option to carry, test and document, and the plan is fewer keys. Removing it leaves the slot count at maxWorkers whatever the machine load.

## Decided

Read first: `claimSlot` in `hooks/register.ts`; the last ten lines of `hooks/lib/load.ts`; `tests/sched.test.ts`; the `loadThrottle:` case in `tests/options.test.ts`.

1. **The option leaves everywhere it is declared:** its entry in `.claude-plugin/plugin.json` (`userConfig.loadThrottle`; nothing else in that file changes, the version least of all), its row in `hooks/lib/configtable.ts`, its field in `hooks/lib/regtypes.ts`, and its line in the config read in `hooks/register.ts`.
2. **`claimSlot`** behaves as it does today with the option off: the slot count is `cfg.maxWorkers`, no machine-load read is made there, and no deny text ever ends with a `held: machine loaded` part. The constants `reading`, `throttled`, `slotsNow` and `heldByLoad` go with it.
3. **`hooks/lib/load.ts`:** `throttledSlots` and `heldLoadLine` are removed. `isLoaded`, `loadedWords`, `readMachineLoad` in `hooks/register.ts` and `loadedWordsNow` stay: they serve the loaded-machine words on a red gate. Drop the imports that are left unused.
4. **Tests.** `tests/sched.test.ts` is deleted whole (every test in it is a `loadThrottle` test). The `loadThrottle:` case in `tests/options.test.ts` is deleted. In `tests/configcmd.test.ts` the three places that say `64` options (the test title `all 64 at their defaults`, its expected lines, and the expected line `chassis-delegation: 64 options, 3 set (1 repo, 2 yours, 0 host, 0 locked)`) say `63`. These are the only test changes; no new test is needed (the node test `tests/node/configtable.node.mjs` already fails when the manifest, the table and the option cases disagree).
5. **A value still set** for the option in a settings file or in the user's options file is ignored, as for the options removed before it. No retired-key list is needed: it was not a repo-file key.

## Docs and changelog (word for word)

`docs/configuration.md`: the table row that starts ``| `loadThrottle` |`` is removed. In the `/delegation config` row near the top, `65 options` becomes `63 options` and `all 65 at their defaults` becomes `all 63 at their defaults` (the file said 65 where the count was 64; after this card it is 63).

`docs/upgrading.md` is not changed (its old line about the option is history; the release card writes the new note).

`CHANGELOG.md`, under `## Unreleased`: a new heading `### Removed` after the `### Changed` section and before `## 0.9.81`, with:

~~~
- **The `loadThrottle` option is removed.** It was off by default; the slot count is `maxWorkers` whatever the machine load. Nothing needs changing; a value still set for it is ignored. (MOD-561, #834)
~~~

## Red test

The node suite is the red run: delete the manifest entry first and run it. `tests/node/configtable.node.mjs` fails (the table and the option cases name a field the manifest lacks). Save that output as the red file, then make the rest of the change.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Nothing but the order of the edits.

## Not in this card

- `maxWorkers`, `maxWorkersByTier` and the loaded-machine words on a red gate.
- Any other option.
- If a test outside the ones named fails, stop, commit what you have and say which test in the report.

## Done when

- `loadThrottle` is gone from `.claude-plugin/plugin.json`, `hooks/lib/configtable.ts`, `hooks/lib/regtypes.ts` and `hooks/register.ts`; the only places the word still appears in the repo are `docs/upgrading.md`, `CHANGELOG.md` and `docs/cards/**`.
- `claimSlot` in `hooks/register.ts` uses `cfg.maxWorkers` as the slot count and reads no machine load; `throttledSlots` and `heldLoadLine` are gone from `hooks/lib/load.ts`; `isLoaded`, `loadedWords` and `readMachineLoad` stay.
- `tests/sched.test.ts` is deleted, the `loadThrottle:` case in `tests/options.test.ts` is deleted, and the three `64` option counts in `tests/configcmd.test.ts` read `63`. No other existing test is deleted, weakened or inverted.
- The version in `.claude-plugin/plugin.json` is unchanged.
- `docs/configuration.md` and `CHANGELOG.md` carry the changes given under Docs and changelog word for word.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/configtable.node.mjs: with the manifest entry deleted first, the table and the option cases name a field the manifest lacks
- Red test: failed before the change (.delegation/MOD-561/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2812 pass, 0 fail, 1566 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2693 pass, 0 fail, Ran 2693 tests across 149 files. [118.85s] · 2 min · verify pass reused at merge
- Test files changed: 3 (tests/configcmd.test.ts, tests/options.test.ts, tests/sched.test.ts); tests added: 1
- Worker ran:
  - none beyond the gate and the red test

## Review

Brain review (Fable 5.2): one Sonnet attempt ($0.37), review 16 confirmed, 0 refuted; gates at c18e9d4: validate 0, node 2812, typecheck 0, engine 2693 (the suite lost the deleted file's tests); hooks/register.ts 710,158 to 709,374 bytes; the option count is 63 in the table, the tests and the docs.
