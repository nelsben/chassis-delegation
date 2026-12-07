---
id: MOD-563
title: The effortNudge option and its row clauses are removed
domain: mod
tier: standard
tier_reason: A removal with every place named in the card; no design left
status: merged
judged: 5756f3623ff872597f8c8e2067008e40da139615
patch: 300c5c8f4c5c0e4d07cf30d5e6e54b96b53aa761
issue: 837
fixes: []
scope: [.claude-plugin/plugin.json, hooks/lib/nudge.ts, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/lib/repoconfig.ts, hooks/lib/configeff.ts, hooks/lib/rows.ts, hooks/lib/reloadstate.ts, hooks/types/index.d.ts, hooks/register.ts, tests/tier.test.ts, tests/brain.test.ts, tests/rows.test.ts, tests/options.test.ts, tests/reloadstate.test.ts, tests/node/reloadstate.node.mjs, tests/repoconfig.test.ts, tests/configcmd.test.ts, docs/configuration.md, docs/spend.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/version.ts, hooks/lib/band.tsx, hooks/lib/landnudge.ts, hooks/lib/reminders.ts, hooks/lib/drive.ts, docs/upgrading.md, README.md, .claude-plugin/types/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: tests/node/configtable.node.mjs: with the manifest entry deleted first, the table and the option cases name a field the manifest lacks
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

The effortNudge option adds a clause to two rows that tells the main assistant to raise or lower its own effort. No repo sets it and there is no record of the clause being followed. It carries its own library file, held state and tests; removing the option and the clause together leaves one key fewer and frees room in hooks/register.ts.

## Decided

Read first: `hooks/lib/nudge.ts` (all of it); in `hooks/register.ts` the block headed `MOD-114: the brain's effort nudge`, `postStarted`, `postHandedBack`, the three lines after the comment `MOD-114: this attempt's hand-back is judged now`, `saveReload` and `restoreReloadState`; `hooks/lib/reloadstate.ts` (all of it); the two `MOD-114` blocks in `tests/rows.test.ts`.

The option is two things: a key, and a clause it puts on rows. Both go. The worker's own effort on the started row (`· effort high`) is a different thing and does not change by one character.

1. **The key leaves everywhere it is declared.**
   - `.claude-plugin/plugin.json`: the `userConfig.effortNudge` entry. Nothing else in that file changes, the version least of all.
   - `hooks/lib/configtable.ts`: its row. The group name `Guards and nudges for the brain` stays.
   - `hooks/lib/regtypes.ts`: the `effortNudge` field, its comment and the import of `EffortNudge`.
   - `hooks/lib/configeff.ts`: `'effortNudge'` leaves `MAP_FIELDS`.
   - `hooks/lib/repoconfig.ts`: the import from `./nudge`; both type fields (`effortNudge?: Partial<EffortNudge>` and `effortNudge: EffortNudge`); the entry in `REPO_KEYS`; the parser's `case 'effortNudge'`; `|| key === 'effortNudge'` in the settings layer's list of keys read as JSON; the three merge lines (`const effortNudge = …`, its comment, the `nudgeCardsFor` line) and `effortNudge,` in the returned object. `RETIRED_REPO_KEYS` gains `'effortNudge'` as its last entry, after `'maxFrontierShare'`: a repo file that still sets the key gets no error line and the value is ignored.
   - `hooks/register.ts`: `effortNudge: eff.effortNudge` in the config read.
2. **`hooks/lib/nudge.ts` is deleted.** Nothing else imports from it once point 1 and point 3 are done.
3. **`hooks/register.ts`, the clause.**
   - The import from `./lib/nudge` goes.
   - The block headed `MOD-114: the brain's effort nudge` goes whole: its comment, `nudgedUp`, `nudgeOpen`, `nudgeDownNow`.
   - In the verdict path: `wasNudged`, `down` and `downClause` go, with their comment, and the two rows that end with `downClause` (the `verdictLine` row and the `quietLine` row) lose it. The `saveReload($)` call between them stays where it is.
   - `postStarted`: the `nudge` constant, its comment and `...(nudge ? { nudge } : {})` go. The `effort` part stays.
   - `postHandedBack`: `block`, `up`, the `if (up) { … }` block and `...(up ? { nudge: … } : {})` go. Its `text` parameter may stay unused or go; if it goes, its two callers change with it.
   - `statusReport`: the line `nudgeText(cfg.effortNudge),` goes. The `effortText(…)` line above it stays.
   - `saveReload` and `restoreReloadState`: `nudgedUp` and `nudgeOpen` leave the snapshot call and the restore.
   - Comments that name the nudge on these paths are corrected (for example `MOD-114: with its effort and, when due, the down nudge.` on `postStarted`). An import left unused goes; `extractReport`, `parseReport` and `reportArtefacts` are used elsewhere and stay.
   - Nothing about the land nudge changes: `landNudge`, `parentNudge`, `nudgeLine`, `nudgeBandTree`, `hooks/lib/landnudge.ts`, `hooks/lib/band.tsx`, `hooks/lib/reminders.ts` and `nudgeMove` in `hooks/lib/drive.ts` are a different feature (those four files are forbidden).
4. **`hooks/lib/rows.ts`:** `startedRow` and `handedBackRow` lose the `nudge` field and the text it added; their doc comments say so no longer.
5. **The reload snapshot.** `hooks/types/index.d.ts`: the two lines `nudgedUp: string[]` and `nudgeOpen: boolean` leave `ReloadSnapshot`; nothing else in that file changes. `hooks/lib/reloadstate.ts`: `nudgedUp` leaves `RELOAD_CAPS`; both fields leave `ReloadVars`, `snapshotReload` and `restoreReload`. A value stored before this change still carries both fields: `restoreReload` reads field by field, so it restores as before and the two are dropped. No migration and no version field.
6. **A value still set** for the option in a settings file or in the user's options file is ignored, as for the options removed before it.

## Docs and changelog (word for word)

`docs/configuration.md`: the table row that starts ``| `effortNudge` |`` is removed. In the sentence that starts `Maps (`, `` `effortByTier`, `effortNudge`) `` becomes `` `effortByTier`) ``. In the `/delegation config` row near the top, `62 options` becomes `61 options` and `all 62 at their defaults` becomes `all 61 at their defaults`.

`docs/spend.md`: the table row that starts ``| `effortNudge` |`` is removed.

`docs/upgrading.md` is not changed (its old lines about the option are history; the release card writes the new note).

`CHANGELOG.md`, under `## Unreleased`, `### Removed`, after the entries that are there:

~~~
- **The `effortNudge` option is removed, with the clause it put on rows.** No row ends with `lead: judgment next, raise to high` or `lead: back to medium` any more, and `/delegation status` has no `effort nudge:` line. The worker's effort on the started row stays. Nothing needs changing; a repo file or a setting that still sets the option gets no error line and the value is ignored. (MOD-563, #837)
~~~

## Tests

The red run: delete the manifest entry first and run the node suite; `tests/node/configtable.node.mjs` fails because the table and the option cases name a field the manifest lacks. That file is not changed by this card.

- `tests/tier.test.ts`: `describe('MOD-114: effortNudge', …)` is deleted whole.
- `tests/brain.test.ts`: `describe('MOD-121: effortNudge.cards unset means the card folder', …)` is deleted whole.
- `tests/options.test.ts`: the case whose title starts `effortNudge:` is deleted.
- `tests/rows.test.ts`:
  - In the test `the pure rows: `$?` while the spend is unknown`, the one expectation that passes `nudge: 'lead: next'` is removed; the rest of the test stays.
  - The import from `../hooks/lib/nudge` goes, and the comment above it says only what is left.
  - `describe('MOD-114: the rows (pure)', …)`: its first test keeps its first two expectations (no effort, `effort high`) under the title `the started row names the effort; none when absent`; its third expectation goes. The three other tests in that block (`the handed-back row ends with the up nudge when given`, `cardsHandedBack: …`, `effortNudgeOf: …`) are deleted.
  - `describe('MOD-114: the nudge on the rows (engine)', …)` holds six tests. It becomes `describe('MOD-114: the effort on the started row (engine)', …)` with one test, built from the first of the six: the repo file is `{}`; OPS-9 and OPS-8 are dispatched and their two started-row expectations stay to the character (`… · effort xhigh · hard` and `… · effort high · hard`); OPS-9 hands back with a report whose `artefacts=` names a file in the card folder (`agents/tasks/X.md`, as the `MOD-121` test of this block does today); OPS-8 hands back as it does today (`artefacts=model.glb`) and its verdict row matches `/consistent \(no repo\) · 🟣 opus · .*next=accept$/`; no row holds `lead:`; `/delegation status` does not hold `effort nudge`. The five other tests are deleted. Helpers of the block that are left unused go.
- `tests/reloadstate.test.ts`: `EMPTY` loses `nudgedUp` and `nudgeOpen`.
- `tests/node/reloadstate.node.mjs`: both fields leave the fixtures, the expectations and the two test titles that name them (`nudgedUp 100` leaves the caps title and its two expectations). The line `expect(restoreReload({ wakes: [], nudgedUp: [] })).toBeUndefined()` may stay as it is. One new test: a stored value that carries `loads`, `nudgedUp: ['a/-/1']` and `nudgeOpen: true` beside the other fields restores to exactly what the same value without the two restores to, and the result has neither key.
- `tests/repoconfig.test.ts`, the test whose title starts `MOD-519 (#743)`: the parsed object also carries `effortNudge: { cards: 'x/**' }`, the expected errors stay `[]`, the expected config stays as it is, and the expected retired list ends `'maxFrontierShare', 'effortNudge'`.
- `tests/configcmd.test.ts`: the three places that say `62` options (the test title `all 62 at their defaults`, its expected lines, and the expected line that starts `chassis-delegation: 62 options, 3 set`) say `61`.
- Every other test passes unchanged. If one fails only because a list of `/delegation status` lines or a whole snapshot value it compares has lost the removed line or the two removed fields, change that one expected value and name the test in the hand-back. Anything else that fails: stop, commit what you have and say what failed in the report.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- How the one kept engine test in `tests/rows.test.ts` is put together from the first test's lines.
- Whether `postHandedBack` keeps its `text` parameter.

## Not in this card

- The land nudge and the parent nudge (the band lines and their reminders).
- `effortByTier`, `maxEffort`, `reviewEffort` and the effort on the started row.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- `effortNudge` is gone from `.claude-plugin/plugin.json`, `hooks/lib/configtable.ts`, `hooks/lib/regtypes.ts`, `hooks/lib/configeff.ts` and `hooks/register.ts`; in `hooks/lib/repoconfig.ts` it is named only in `RETIRED_REPO_KEYS`, as the last entry; `hooks/lib/nudge.ts` is deleted.
- No file under `hooks/` names `nudgedUp`, `nudgeOpen`, `nudgeDownNow`, `nudgeUp`, `nudgeDown`, `nudgeText`, `cardsHandedBack` or `effortNudgeOf`; `startedRow` and `handedBackRow` in `hooks/lib/rows.ts` take no `nudge` field; `ReloadSnapshot` in `hooks/types/index.d.ts` has neither `nudgedUp` nor `nudgeOpen`, and nothing else in that file changes.
- `restoreReload` in `hooks/lib/reloadstate.ts` restores a stored value that still carries `nudgedUp` and `nudgeOpen` to the same snapshot as the value without them, shown by a new test in `tests/node/reloadstate.node.mjs`.
- In `tests/repoconfig.test.ts` a repo file that sets `effortNudge` parses with no error line, the parsed config holds no such key, and the expected retired list ends `'maxFrontierShare', 'effortNudge'`.
- The tests named in the card's Tests section are deleted or changed as that section says, and the three `62` option counts in `tests/configcmd.test.ts` read `61`. No existing test is deleted, weakened or inverted except the ones this card names.
- The engine test kept in `tests/rows.test.ts` shows that a hand-back whose report names a file in the card folder posts no row holding `lead:`, that the accept row of another task ends `next=accept`, and that `/delegation status` holds no `effort nudge`.
- `docs/configuration.md` has no `effortNudge` row, its sentence listing the maps no longer names it, and its counts read `61 options` and `all 61 at their defaults`; `docs/spend.md` has no `effortNudge` row; `CHANGELOG.md` holds the entry given in the card word for word, under `### Removed` after the entries there.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/configtable.node.mjs: with the manifest entry deleted first, the table and the option cases name a field the manifest lacks
- Red test: failed before the change (.delegation/MOD-563/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2806 pass, 0 fail, 1557 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2679 pass, 0 fail, Ran 2679 tests across 149 files. [115.28s] · 1.9 min · verify pass reused at merge
- Test files changed: 8 (tests/brain.test.ts, tests/configcmd.test.ts, tests/node/reloadstate.node.mjs, tests/options.test.ts, tests/reloadstate.test.ts, tests/repoconfig.test.ts, tests/rows.test.ts, tests/tier.test.ts); tests added: 6
- Worker ran:
  - engine suite once in the foreground -> 2679 pass, 0 fail.

## Review

Brain review (Fable 5.2): one Sonnet attempt ($0.85), review 22 confirmed, 0 refuted, 2 unverifiable (how the red run was staged; that the engine suite ran once). Gates at 5756f36: validate 0, node 2806, typecheck 0, engine 2679. The option, its parser case, hooks/lib/nudge.ts and the nudge state in register.ts are gone; the repo-file key sits last in the retired list; the reload snapshot loses two fields and an old stored value restores the same. hooks/register.ts 709,139 to 707,004 bytes. Worker choices read and kept: postHandedBack lost its text parameter; the kept rows test checks only the OPS-8 verdict row. One sentence of the changelog entry (a setting that still names the option gets no error line) is inexact for the user options file; MOD-564 corrects it.
