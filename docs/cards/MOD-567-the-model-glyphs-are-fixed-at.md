---
id: MOD-567
title: The model glyphs are fixed at the built-in set and the modelGlyphs option is removed
domain: mod
tier: standard
tier_reason: A removal with every place and every test named in the card; no design left
status: merged
judged: 39480398b50a3ca7051b3b91db6a9e13ae560779
patch: 91f916e966ec93e9ea7b44275f82a21f643af581
issue: 846
fixes: []
scope: [.claude-plugin/plugin.json, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/lib/configcmd.ts, hooks/lib/glyph.ts, hooks/lib/cut.ts, hooks/lib/workpane.tsx, hooks/register.ts, tests/options.test.ts, tests/glyph.test.ts, tests/glyphrows.test.ts, tests/workpane.test.ts, tests/configcmd.test.ts, tests/hooks4-store.test.ts, tests/node/cut.node.mjs, docs/configuration.md, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, tests/node/regsize.node.mjs, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/repoconfig.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/types/**, bin/**, hooks/templates/**, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs (the configtable test fails once the manifest entry is deleted and the table row is still there)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

Part of the option clean-up (build order step 1.9): an option nobody needs to turn leaves the list. The glyph per model stays as it is with the option unset; the custom map, the off switch and the map parser go with the option.

## Decided

Read first: `hooks/lib/glyph.ts` (all of it); every line of `hooks/register.ts` that names `glyph` (the import, the two config-read lines, `glyphOf`, `glyphDescription`, `glyphLogged`, `noteGlyphIssues` and its one call, the `workTree(…)` call); the `glyphs` prop and `badge` in `hooks/lib/workpane.tsx`; `MAP_CAPS` in `hooks/lib/cut.ts`.

1. **What is fixed.** Every row, the Agent description and the Work pane carry the built-in glyph per model (`BUILTIN_GLYPHS`: haiku 🟢, sonnet 🔵, opus 🟣, fable 🟠, any other ⚪), which is what an unset `modelGlyphs` did. No custom map and no `off`.
2. **The option leaves** `.claude-plugin/plugin.json` (the `modelGlyphs` entry), `hooks/lib/configtable.ts` (its row), `hooks/lib/regtypes.ts` (the fields `glyphs` and `glyphsText` with their comment) and `hooks/lib/configcmd.ts` (the `case 'modelGlyphs'` of `inEffect` and the `builtinGlyphText` import).
3. **`hooks/lib/glyph.ts`.** `parseGlyphs`, `glyphIssues`, `builtinGlyphText` and the private `oneGrapheme` go. `GlyphMap`, `BUILTIN_GLYPHS`, `modelGlyph(alias, map)`, `withGlyph(description, glyph, map)` and the private `firstGrapheme` stay, signatures unchanged. Comments that name a removed function are corrected.
4. **`hooks/register.ts`.**
   - The import becomes `import { BUILTIN_GLYPHS, modelGlyph, withGlyph } from './lib/glyph'`.
   - The two config-read lines (`glyphs: parseGlyphs(…)`, `glyphsText: …`) go.
   - `glyphOf` becomes `(alias: string | undefined): string => (alias ? modelGlyph(alias, BUILTIN_GLYPHS) : '')`.
   - `glyphDescription` becomes `(description: string, alias: string | undefined): string => withGlyph(description, glyphOf(alias), BUILTIN_GLYPHS)`.
   - `glyphLogged`, `noteGlyphIssues` and its one call go.
   - The `workTree(…)` call passes `glyphs: BUILTIN_GLYPHS`.
   - The comments on those lines no longer name the option.
5. **`hooks/lib/cut.ts`.** `MAP_CAPS` loses `glyphLogged` (five entries).
6. **`hooks/lib/workpane.tsx`.** The prop becomes `glyphs?: GlyphMap` and its comment loses the option's name and `'off'`; `badge` loses `|| v.glyphs === 'off'`. A caller that passes no `glyphs` still gets no badge.
7. **Not a repo-file key.** `modelGlyphs` was a user option only: `hooks/lib/repoconfig.ts` and `RETIRED_REPO_KEYS` do not change. A value still set in the user options file is named there by the existing `modelGlyphs: no such option (ignored)` line of `parseUserOptions`; no code is added for that.

## Docs and changelog (word for word)

`docs/configuration.md`:

- The `modelGlyphs` row is removed.
- `57 options` becomes `56 options` and `all 57 at their defaults` becomes `all 56 at their defaults`.

`docs/guide.md`, under `## What the person sees`: a new bullet directly after the bullet that starts `- Toasts:`:

~~~
- A glyph per model: haiku 🟢, sonnet 🔵, opus 🟣, fable 🟠, any other ⚪. It sits before the model's name on every row, leads the Agent description (the task's label and its completion notice) and marks the Worker cell of the Work pane. An editor's running-agent row shows the agent's live activity, not its description, so the glyph does not show there; open `/delegation work` to see it.
~~~

`CHANGELOG.md`, under `## Unreleased`, `### Removed`, after the entries that are there:

~~~
- **The `modelGlyphs` option is removed.** Every row, the Agent description and the Work pane carry the built-in glyph per model (haiku 🟢, sonnet 🔵, opus 🟣, fable 🟠, any other ⚪), as they did with the option unset. A map or `off` still set in the user options file is named there as `no such option` and ignored: a custom glyph goes back to the built-in one, and `off` no longer hides the glyphs. (MOD-567, #846)
~~~

## Tests

Every test that names the option or a removed function is listed here with what becomes of it. No other test is expected to change.

- `tests/options.test.ts`: the case `modelGlyphs: off removes the glyph from a started row` is deleted (its field leaves the manifest; `tests/node/configtable.node.mjs` allows no case for a field the manifest lacks).
- `tests/glyph.test.ts`:
  - The import loses `glyphIssues` and `parseGlyphs`.
  - In `a custom map wins; an alias the map names (a future model) is found by its own name`, the first line becomes `const m: GlyphMap = { ...BUILTIN_GLYPHS, sonnet: '🟦', nova: '⭐' }`; its three expectations stay.
  - The describe `MOD-78: parseGlyphs` is renamed `MOD-78: withGlyph`. Its tests `pairs, off, empty` and `a malformed entry is ignored and named; a too-long glyph is refused; a variation selector is one glyph` are deleted. `withGlyph prefixes once` stays as it is.
  - The describe `MOD-78: the pure rows` does not change.
- `tests/glyphrows.test.ts`:
  - The test `modelGlyphs off leaves the description and every row bare` is deleted.
  - The describe `MOD-78: a custom map` is renamed `MOD-78: every row`. Its one test loses its options argument, its title becomes `the built-in glyph shows on the host row, the started row, the handed-back row, the verdict row and the status section`, and each `🟦` in it becomes `🔵` (five places). Nothing else in it changes.
- `tests/workpane.test.ts`: the test `with modelGlyphs off the list draws the plain dot as before` is deleted.
- `tests/configcmd.test.ts`:
  - The test `MOD-78: modelGlyphs: empty lists the built-in map on its in effect line; off and pairs show none` is replaced by `modelGlyphs is no option`: the same two set-up lines, then `expect(await say($, 'modelGlyphs')).toBe(unknownName('modelGlyphs', TABLE_FIELDS))`.
  - `57` becomes `56` in the test title `all 57 at their defaults` and in the strings `57 options, 0 set` and `57 options, 3 set`.
- `tests/hooks4-store.test.ts`, the `MOD-248: bounded module maps` test: the expected `MAP_CAPS` loses `glyphLogged: 500`, and the name list becomes `['handedBackPosted', 'offered']`.
- `tests/node/cut.node.mjs`: the describe title says `five maps`, and the first name list becomes `['handedBackPosted', 'offered']`.
- Unchanged and expected to pass: the other tests of `tests/glyphrows.test.ts` and `tests/workpane.test.ts` (they draw the built-in glyphs), `tests/node/configtable.node.mjs`.
- If a test not named here fails, stop, commit what you have and say in the report which test and why.

## Running the gates

The red run is the node suite through its runner (the one file run alone does not fail): `node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs`.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- An import left unused by the removals goes (the `GlyphMap` import in `hooks/lib/regtypes.ts`, if nothing else there uses it).
- Whether the `'text'` render kind in `hooks/lib/configtable.ts` still has a user; leave it where another row uses it or where removing it widens the diff.

## Not in this card

- `dashboardBand` and every other option: unchanged.
- The glyphs themselves, where they are drawn, and `withGlyph`'s rule of never prefixing twice: unchanged.
- The upgrading notes (`docs/upgrading.md`): the release card writes them. `docs/upgrading.md` and `CHANGELOG.md` history below `## Unreleased` still name the option on purpose.

## Done when

- `modelGlyphs` is gone from `.claude-plugin/plugin.json`, `hooks/lib/configtable.ts`, `hooks/lib/regtypes.ts` (the fields `glyphs` and `glyphsText`) and `hooks/lib/configcmd.ts`, as the card's Decided section says.
- `hooks/lib/glyph.ts` no longer exports `parseGlyphs`, `glyphIssues` or `builtinGlyphText`; `modelGlyph`, `withGlyph`, `GlyphMap` and `BUILTIN_GLYPHS` keep their signatures.
- In `hooks/register.ts`, `glyphOf` and `glyphDescription` use `BUILTIN_GLYPHS`, `glyphLogged` and `noteGlyphIssues` are gone, and the `workTree` call passes `glyphs: BUILTIN_GLYPHS`; `MAP_CAPS` in `hooks/lib/cut.ts` has no `glyphLogged`; the `glyphs` prop of `hooks/lib/workpane.tsx` is `GlyphMap` with no `'off'`.
- `/delegation config modelGlyphs` answers with the unknown-name line, and the option count reads 56 in `docs/configuration.md` (two places) and `tests/configcmd.test.ts` (three places).
- `docs/configuration.md`, `docs/guide.md` and `CHANGELOG.md` read as the card's Docs and changelog section gives them, word for word.
- Each test the card's Tests section names is deleted or changed as it says there, and no other test changes.
- In `hooks/`, `tests/`, `.claude-plugin/plugin.json`, `docs/configuration.md` and `docs/guide.md` the word `modelGlyphs` is left only in the replaced test of `tests/configcmd.test.ts`.
- No existing test is deleted, weakened or inverted except the ones this card names.
- The hand-back states the size of `hooks/register.ts` in bytes before and after, and which Left-to-you choices were taken.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs (the configtable test fails once the manifest entry is deleted and the table row is still there)
- Red test: failed before the change (.delegation/MOD-567/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2801 pass, 0 fail, 1550 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2669 pass, 0 fail, Ran 2669 tests across 150 files. [116.28s] · 1.9 min · verify pass reused at merge
- Test files changed: 7 (tests/configcmd.test.ts, tests/glyph.test.ts, tests/glyphrows.test.ts, tests/hooks4-store.test.ts, tests/node/cut.node.mjs, tests/options.test.ts, tests/workpane.test.ts); tests added: 3
- Worker ran:
  - `grep -rn modelGlyphs` over `hooks/`, `tests/`, `plugin.json`, `docs/configuration.md` and `docs/guide.md` -> only the replaced `configcmd.test.ts` test

## Review

Brain review (Fable 5.2): the diff is the card's removal and nothing more. The option leaves the manifest, the table, regtypes and configcmd; glyph.ts keeps the built-in map and the two functions the rows use; register.ts reads the built-in map directly and the bounded glyph log set is gone with its cap. Tests changed are exactly the ones the card names. Gates: validate pass, node 2801, typecheck 0, engine 2669. register.ts 706,461 to 705,850 bytes. Review: 15 confirmed, 0 refuted, 2 unverifiable (how the runs were made), 1 misreported (the hand-back wrote `choice: none` while listing its two Left-to-you choices in prose: the GlyphMap import removed, the 'text' render kind kept; nothing in the work changes).
