---
id: MOD-568
title: The brain's repeat-command and fresh-session rows are fixed at their thresholds; the driveWarn, driveWarnTokens and freshSessionTokens options are removed
domain: mod
tier: standard
tier_reason: A removal with every place and every test named in the card; no design left
status: merged
judged: cb2b92e4f9f8eca54fe8dcda2496764287d56bdb
patch: 58806371735f089ea3acde891c44a2fa3a85d212
issue: 848
fixes: []
scope: [.claude-plugin/plugin.json, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/lib/configcmd.ts, hooks/lib/drive.ts, hooks/register.ts, tests/options.test.ts, tests/drive.test.ts, tests/hooks3-card.test.ts, tests/configcmd.test.ts, docs/configuration.md, docs/spend.md, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, tests/node/regsize.node.mjs, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/repoconfig.ts, hooks/lib/reminders.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/types/**, bin/**, hooks/templates/**, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs (the configtable test fails once the three manifest entries are deleted and the table rows are still there)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

Part of the option clean-up: the three options were never set, so the two reminders are fixed at what they do when unset and the options leave the list. The repeat-command row stays on from a brain context of 200K and the fresh-session row shows once a session at 400K.

## Decided

Read first: `driveStep`, `freshSessionRow` and the two threshold constants in `hooks/lib/drive.ts`; every line of `hooks/register.ts` that names `driveWarn`, `driveWarnTokens`, `freshSessionTokens`, `driveStep` or `freshSessionRow` (nine lines); the two `inEffect` cases in `hooks/lib/configcmd.ts`.

1. **What is fixed.** The repeat-command row (the brain ran the same command a third time, or polled a job) is always on and speaks from a brain context of 200K tokens (`DRIVE_THRESHOLD_TOKENS`). The fresh-session row shows once a session at a brain context of 400K tokens or more (`FRESH_SESSION_TOKENS`). That is what the three options did when unset. Nothing can change either.
2. **The three options leave** `.claude-plugin/plugin.json` (the last three entries of `userConfig`; mind the comma of the entry before them), `hooks/lib/configtable.ts` (the three rows), `hooks/lib/regtypes.ts` (the three fields with their comments) and `hooks/lib/configcmd.ts` (the `inEffect` cases `'freshSessionTokens'` and `'driveWarnTokens'`). They are user options, not repo-file keys: `hooks/lib/repoconfig.ts` does not change.
3. **`hooks/lib/drive.ts`.**
   - `driveStep`'s input loses `enabled`; the `!i.enabled ||` test goes. `threshold` stays a parameter.
   - `freshSessionRow(context, threshold)` keeps both parameters. The `!(threshold > 0) ||` test goes (`if (context < threshold) return undefined`). Its row says `(threshold 400K)` where it said `(freshSessionTokens 400K)`: `chassis-delegation: brain context 412K (threshold 400K): start a fresh session at the next phase boundary; cards, the ledger and lessons carry over`. Its doc comment loses the `0 (off)` clause.
4. **`hooks/register.ts`.**
   - The three config-read lines go.
   - `const speaks = driveSpeaks(driveWatch, command)`.
   - The `driveStep` call passes `threshold: DRIVE_THRESHOLD_TOKENS` and no `enabled`.
   - In `freshSessionGuard`: the `if (!(cfg.freshSessionTokens > 0)) return` line goes; the row is `freshSessionRow(await brainContextTokens($), FRESH_SESSION_TOKENS)`; the comment above the function says `at or above 400K` where it named the option.
   - `if (cfg.driveWarn && r && typeof r.stdout === 'string')` becomes `if (r && typeof r.stdout === 'string')`.
5. **The reminder names do not change.** `showReminder($, 'driveWarn', …)`, the `freshSession` reminder and everything in `hooks/lib/reminders.ts` stay as they are: `driveWarn` there is a reminder's name in the ledger, not the option.

## Docs and changelog (word for word)

`docs/configuration.md`:

- The `driveWarn`, `driveWarnTokens` and `freshSessionTokens` rows are removed.
- `56 options` becomes `53 options` and `all 56 at their defaults` becomes `all 53 at their defaults`.

`docs/spend.md`, the `## Spend controls` table: the three rows `driveWarn`, `driveWarnTokens` and `freshSessionTokens` are replaced by these two, in the same place:

~~~
| Repeat-command row | Brain runs the same command a third time (leading `NAME=value` assignments and `cd <dir> &&` ignored; a repeat whose output changed does not count) or polls a job, at a brain context of 200K or more | always on | One row a turn with the dollars per call | n/a |
| Fresh-session row | The brain's context | `400K` | One row, once a session: start a fresh session at the next phase boundary | n/a |
~~~

`docs/guide.md`: in the sentence `The brain waits with the `verdict` tool; the `driveWarn` row points here.`, `` the `driveWarn` row `` becomes `the repeat-command row`.

`CHANGELOG.md`, under `## Unreleased`, `### Removed`, after the entries that are there:

~~~
- **The `driveWarn`, `driveWarnTokens` and `freshSessionTokens` options are removed.** The row that tells the brain it ran the same command a third time, or polled a job, is always on from a brain context of 200K, and the fresh-session row shows once a session at 400K, as both did with the three unset. The fresh-session row now reads `brain context 412K (threshold 400K): …`. A name still set in the user options file is named there as `no such option` and ignored: neither row can be turned off or moved any more. (MOD-568, #848)
~~~

## Tests

Every test that names one of the options, passes `enabled` to `driveStep`, or pins the fresh-session row's text is listed here with what becomes of it. No other test is expected to change.

- `tests/options.test.ts`: the cases `driveWarn: off raises no warning on a third identical run in a big session`, `driveWarnTokens: 500K raises no warning at 300K (the built-in 200K does)` and `freshSessionTokens: 100K suggests a fresh session at 150K (the built-in 400K does not)` are deleted (their fields leave the manifest; `tests/node/configtable.node.mjs` allows no case for a field the manifest lacks). The `bench` helper stays: the `MOD-119 (#187)` test uses it.
- `tests/drive.test.ts`:
  - `enabled: true` leaves the four `driveStep` calls that pass it (the `run` helper, the `step` helper, and the two calls with `context: 300_000`).
  - `a poll at or above the threshold fires on its own; off, it never does`: the title becomes `a poll at or above the threshold fires on its own`; its second line (the call with `enabled: false`) is deleted.
  - In `MOD-53: the fresh-session row`: the two expected rows say `(threshold 400K)` where they say `(freshSessionTokens 400K)`; the test `0 is off` is deleted.
- `tests/hooks3-card.test.ts`:
  - `MOD-53: two brain turns ending above freshSessionTokens append the fresh-session row once`: the title becomes `MOD-53: two brain turns ending above 400K append the fresh-session row once`; its last expectation becomes `brain context 510K (threshold 400K)`.
  - `MOD-53: below the threshold, or with freshSessionTokens 0, no row` becomes `MOD-53: below the threshold, no row`: no options argument, `percent: 39`, and the usage figure `390_000` where it has `900_000`. Its expectation stays.
- `tests/configcmd.test.ts`:
  - In the `MANIFEST` fixture, `driveWarn: { type: 'boolean', default: true },` becomes `gitGuard: { type: 'boolean', default: true },`, and `expect(lines).toContain('driveWarn = on (default)')` becomes `expect(lines).toContain('gitGuard = on (default)')`. If that line is not printed in that form for `gitGuard`, or another test of the file then fails, take the fixture entry out with no replacement and delete the one expectation instead, and say so in the hand-back.
  - The lines `expect(all).toContain('driveWarnTokens = 200K (default)')` and `expect(shownValue('freshSessionTokens', 400000)).toBe('400K')` are deleted.
  - `56` becomes `53` in the test title `all 56 at their defaults` and in the strings `56 options, 0 set`, `all 56 at their defaults` and `56 options, 3 set`.
- Unchanged and expected to pass: `tests/reminders.test.ts`, `tests/node/reminders.node.mjs`, `tests/node/evidence.node.mjs` and `tests/fixtures/evidence/ledger-g.jsonl` (`driveWarn` there is the reminder's name), `tests/node/configtable.node.mjs`.
- If a test not named here fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Whether the `'tokens'` member of `Render` in `hooks/lib/configtable.ts` and its handling in `hooks/lib/configcmd.ts` stay: no option uses it after this card. Remove it if type-check stays clean and no test pins it; say which you did.
- A helper or an import left unused by the removals goes.

Write one `choice:` line in the hand-back for each of these you decided.

## Not in this card

- `hooks/lib/reminders.ts`, the reminder names, the reminder rows in the ledger, `waitStallMin`, `gitGuard`, `guardBranches`: unchanged.
- The upgrading notes (`docs/upgrading.md`): the release card writes them. `docs/upgrading.md` and `CHANGELOG.md` below `## Unreleased` still name the three options on purpose.

## Done when

- `driveWarn`, `driveWarnTokens` and `freshSessionTokens` are gone from `.claude-plugin/plugin.json`, `hooks/lib/configtable.ts`, `hooks/lib/regtypes.ts` and `hooks/lib/configcmd.ts`, and `hooks/register.ts` reads none of them from the config, as the Decided section says.
- In `hooks/lib/drive.ts`, `driveStep` takes no `enabled`, and `freshSessionRow` has no off value and prints `(threshold 400K)`; `hooks/register.ts` passes `DRIVE_THRESHOLD_TOKENS` and `FRESH_SESSION_TOKENS`.
- Within `hooks/`, `tests/`, `.claude-plugin/plugin.json`, `docs/configuration.md`, `docs/spend.md` and `docs/guide.md`, the word `driveWarn` is left only as the reminder's name (in `hooks/lib/reminders.ts`, the `showReminder` call in `hooks/register.ts`, `tests/reminders.test.ts`, `tests/node/reminders.node.mjs`, `tests/node/evidence.node.mjs`, `tests/fixtures/evidence/ledger-g.jsonl`), and `driveWarnTokens` and `freshSessionTokens` are in none of them.
- `docs/configuration.md`, `docs/spend.md`, `docs/guide.md` and `CHANGELOG.md` carry the text given under Docs and changelog, word for word; the option count reads 53 in `docs/configuration.md` and in `tests/configcmd.test.ts`.
- The tests in `tests/options.test.ts`, `tests/drive.test.ts`, `tests/hooks3-card.test.ts` and `tests/configcmd.test.ts` are changed as the Tests section lists. No existing test is deleted, weakened or inverted except the ones this card names.
- The hand-back states the size of `hooks/register.ts` in bytes before and after, and carries one `choice:` line for each Left-to-you item decided.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs (the configtable test fails once the three manifest entries are deleted and the table rows are still there)
- Red test: failed before the change (.delegation/MOD-568/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2800 pass, 0 fail, 1547 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2665 pass, 0 fail, Ran 2665 tests across 150 files. [114.17s] · 1.9 min · verify pass reused at merge
- Test files changed: 4 (tests/configcmd.test.ts, tests/drive.test.ts, tests/hooks3-card.test.ts, tests/options.test.ts); tests added: 4

## Review

Brain review (Fable 5.2): the diff is the card's removal. The three options leave the manifest, the table, regtypes and the two inEffect cases; driveStep takes no enabled flag; freshSessionRow has no off value and prints (threshold 400K); register.ts passes the two constants and the reminder names are untouched. Worker choice (left to it): the 'tokens' render kind is removed with its handling in configcmd.ts (the K/M input form, the display helper, the error clause), since no option uses it. The gitGuard fixture route held, so the fallback was not needed. Gates: validate pass, node 2800, typecheck 0, engine 2665. register.ts 705,850 to 705,547 bytes. Review: 15 confirmed, 0 refuted, 1 unverifiable (the order of the red-run edits).
