---
id: MOD-588
title: Land always shows the issue first; the landAuto and landNudge options leave
domain: mod
tier: standard
tier_reason: Many call sites and tests in one flow, all decided in the card
status: merged
judged: 3474d546635b97e8647f00880ea0af7a57af27f3
patch: 0c62862f84d5c326d561037c85a5d0dd202507df
issue: 889
fixes: []
scope: [hooks/register.ts, hooks/lib/landnudge.ts, hooks/lib/land.ts, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, .claude-plugin/plugin.json, tests/land.test.ts, tests/options.test.ts, tests/landnudge.test.ts, tests/landnudge-band.test.ts, tests/reminders.test.ts, tests/configcmd.test.ts, docs/configuration.md, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/reminders.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: claude plugin test . (tests/land.test.ts: with nothing set, land without confirm files nothing and shows the new closing line; with confirm: true it files)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

landAuto lets the brain file an issue with no yes from the person and has never been turned on; landNudge turns the two land reminders off and has never been turned off. Step 3.1 rules that confirm: true is the person's yes to the one issue shown and no setting files without it, so both options go.

## Decided

Read first: in `hooks/register.ts`, the option read near line 565 (`landNudge:` and `landAuto:`), the parent-nudge block near line 4687, the land function near lines 5435 and 5491 (`filing` and the MOD-205 early return), and the band and prompt hooks near lines 11911, 11991 and 12287; `hooks/lib/landnudge.ts` (`nudgeLine`); `LAND_TOOL` in `hooks/lib/land.ts`; the two rows in `hooks/lib/configtable.ts`; the `Config` fields in `hooks/lib/regtypes.ts`; the two entries in `.claude-plugin/plugin.json`.

1. **`landAuto` leaves and land is fixed at what off does today.** In `hooks/register.ts`: the `landAuto:` line of the option read goes; `const filing = cfg.landAuto || a.confirm === true` becomes `a.confirm === true`; the early return becomes `if (a.confirm !== true) return [...]` with the same lines, except that its last line becomes exactly `nothing filed: call land again with confirm: true once the person says yes`. Its MOD-205 comment says the call shows the issue and files only on confirm. The same holds in a strict and a loose repo; nothing reads `rules` here.
2. **`confirm: true` is the person's yes to the one issue shown; no setting files without it.** In `hooks/lib/land.ts`, the `confirm` description becomes exactly `true only after the person has said yes to the issue shown; without it the call shows the issue and files nothing.` The `LAND_USAGE` line does not change.
3. **`nudgeLine` loses its `landAuto` argument.** In `hooks/lib/landnudge.ts`, the `'prompt'` overload takes no second argument and always answers `lead: propose landing this as an issue (land shows it; file on the person's yes) or say it is not work`. The `lead: land this as an issue (land or land_plan) or say it is not work` text leaves the source. The `'parent'` form does not change. In `hooks/register.ts` the call becomes `nudgeLine('prompt')`.
4. **`landNudge` leaves; the two reminders always run.** In `hooks/register.ts`: the `landNudge:` line of the option read goes; `cfg.landNudge &&` goes from the parent-nudge condition near 4687 and from the `landPending` assignment near 11991; `if (landPending && cfg.landNudge)` becomes `if (landPending)`; `const nudge = cfg.landNudge ? (landLine ?? parentLine) : undefined` becomes `const nudge = landLine ?? parentLine`. The reminder's name stays `landNudge` in `hooks/lib/reminders.ts`, in the `raiseReminder($, 'landNudge')` call and in ledger rows; none of those change.
5. **Both leave the option lists.** The `landAuto` and `landNudge` rows leave `hooks/lib/configtable.ts`; `landNudge: boolean` and `landAuto: boolean` leave `Config` in `hooks/lib/regtypes.ts`; both entries leave `.claude-plugin/plugin.json` (49 options become 47). They are person options, not repo keys: `RETIRED_REPO_KEYS` does not change. An options file that still sets either gets the existing `<name>: no such option (ignored)` line; nothing new prints it.
6. **Bytes.** `hooks/register.ts` is 708,650 bytes, ceiling 720,000; it should get smaller.

## Docs and changelog (word for word)

`docs/configuration.md`: the `landNudge` row and the `landAuto` row are deleted.

`docs/guide.md`:

- Line 16, in the `file this` row: `It files only with \`confirm: true\` after your yes (or on the brain's call when \`landAuto\` is on).` becomes `It files only with \`confirm: true\` after your yes.`
- Line 323: the text from `By default (MOD-208) land files nothing without your yes;` up to and including `(with landAuto on it says \`land\`).` becomes `Land files nothing without your yes: it writes the body, shows the issue (title, type, parent and the \`gh\` line) and ends \`nothing filed: call land again with confirm: true once the person says yes\`, and files only when called again with \`confirm: true\` after your yes (\`--confirm\` for the command you type). This is the same in a strict and a loose repo.`
- Line 382: `the band says \`lead: land this as an issue (land or land_plan) or say it is not work\`` becomes `the band says \`lead: propose landing this as an issue (land shows it; file on the person's yes) or say it is not work\``, and the last sentence, `Turn them off with \`/delegation config landNudge off\`.`, is deleted.

`CHANGELOG.md`, under `## Unreleased`, under a `### Removed` heading added after the `### Changed` section:

~~~
- **The `landAuto` and `landNudge` options are removed.** The land tool and `/delegation land` always show the issue first and file it on `confirm: true` (`--confirm`), which is what `landAuto` off did; the closing line now reads `nothing filed: call land again with confirm: true once the person says yes`. The two land reminders always run, which is what `landNudge` on did. An options file that still sets either gets `<name>: no such option (ignored)`. (MOD-588, #889)
~~~

## Tests

- `tests/land.test.ts` (engine; the red test is here). In the describe `MOD-205: landAuto` (rename it `MOD-588: land shows first`): `CLOSING` becomes the new closing line of point 1; `on ignores confirm and files` is deleted; the other tests there drop their `landAuto` option and keep their expectations. New test: with no options set, a land call with no `confirm` runs no `gh issue create` and its text holds `title: ` and the closing line; the same call again with `confirm: true` runs `gh issue create` and its text holds `filed #`.
- `tests/land.test.ts`, every other test that sets `landAuto: true` (lines 90, 107, 122, 132, 168, 178, 339, 646, 664, 671, 680, 688, 698, 829, 843): drop `landAuto` from its options, keeping any other option there, and add `confirm: true` to each land tool call it makes that is meant to file, or `--confirm` to each `/delegation land` it types that is meant to file. Expectations stay. Tests that set `landAuto: false` drop it.
- `tests/options.test.ts`: the tests `landNudge: a flagged prompt is cleared …`, `landAuto: off makes land show the issue …` and `MOD-208: landAuto on restores filing at once` are deleted. The test at line 291 (`project: set to owner/number …`) drops `landAuto` and adds `confirm: true` to its filing land calls.
- `tests/landnudge.test.ts`: `both forms` loses its `nudgeLine('prompt', true)` expectation; the test `MOD-205: landAuto off says propose` is deleted.
- `tests/landnudge-band.test.ts`: `LINE` becomes the propose line of point 3; the `/lead: land this/` pattern becomes `/lead: propose landing this/`; each test drops `{ options: { landAuto: true } }`.
- `tests/reminders.test.ts`: each `landAuto: true` leaves the options (`LEAD` becomes `{}` or goes; `ledgerFile: false` stays where set); each `/lead: land this/` pattern becomes `/lead: propose landing this/`. Every expectation on the reminder name `landNudge` stays.
- `tests/configcmd.test.ts` lines 278, 281 and 338: `49` becomes `47` in the test name and the three count strings. These are the whole-line assertions this card changes by name.
- New, in `tests/options.test.ts`, beside the two `parseUserOptions` expectations at lines 162-163: `parseUserOptions('{"landAuto":true}')` equals `{ options: {}, errors: ['landAuto: no such option (ignored)'] }`, and the same for `{"landNudge":false}` with `landNudge`.
- `tests/node/reminders.node.mjs`, `tests/node/evidence.node.mjs` and `tests/fixtures/evidence/ledger-g.jsonl` use the reminder name and pass unchanged. No test compares the land tool's whole schema; `tests/landtree.test.ts` looks for `nothing filed` only and passes unchanged.
- Every other test passes unchanged. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: for the red run, run the engine suite once on the folder before the source change and keep its output (the red test is an engine test), then make the change, run the node suite, `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The new tests' names.
- Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- The reminder name `landNudge` and anything in `hooks/lib/reminders.ts`.
- `land_plan` and `tree_import`: their confirm lines do not change.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- With no options set, a land call with no confirm files nothing and ends with the new closing line; the same call with confirm: true files it
- nudgeLine takes no landAuto argument and always gives the propose wording; the two land reminders run with nothing set
- landAuto and landNudge leave configtable, regtypes Config and plugin.json (49 options become 47); an options file setting either gets <name>: no such option (ignored)
- The reminder name landNudge is unchanged in reminders.ts, raiseReminder and ledger rows
- Docs and changelog match the card word for word

## Testing

- Planned: claude plugin test . (tests/land.test.ts: with nothing set, land without confirm files nothing and shows the new closing line; with confirm: true it files)
- Red test: failed before the change (.delegation/MOD-588/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2864 pass, 0 fail, 1570 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2692 pass, 0 fail, Ran 2692 tests across 150 files. [109.37s] · 1.8 min · verify pass reused at merge
- Test files changed: 6 (tests/configcmd.test.ts, tests/land.test.ts, tests/landnudge-band.test.ts, tests/landnudge.test.ts, tests/options.test.ts, tests/reminders.test.ts); tests added: 39

## Review

Brain review (Opus 5.5): step 3.1-C as carded. landAuto and landNudge leave (49 to 47 options); land files only on confirm: true with the new closing line; nudgeLine always gives the propose wording; the reminder name landNudge is unchanged in reminders.ts, the raise call and ledger rows; RETIRED_REPO_KEYS unchanged. Docs and changelog word for word. register.ts 708,397 bytes. One Sonnet attempt; review 27 confirmed, 1 unverifiable (red order, likely from the got line). Card error of mine: LAND_USAGE still ends "--confirm files the issue when the landAuto option is off"; the card said it does not change, so the worker left it; the 0.9.84 release card drops that phrase. Hygiene scan clean.
