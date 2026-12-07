---
id: MOD-564
title: The tree import batch is fixed at 20 and the treeImportBatch option is removed
domain: mod
tier: standard
tier_reason: A removal with every place named in the card; no design left
status: merged
judged: af7acc7585611696c245e7fe2f6abf10d75ebc06
patch: 796474601f93d23f45a9d77b44c5e0eb5aa65477
issue: 840
fixes: []
scope: [.claude-plugin/plugin.json, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/lib/landtree.ts, hooks/register.ts, tests/options.test.ts, tests/landtree.test.ts, tests/reconcileall.test.ts, tests/node/landtree.node.mjs, tests/configcmd.test.ts, docs/configuration.md, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, hooks/lib/reconcile.ts, docs/upgrading.md, README.md, .claude-plugin/types/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: tests/node/configtable.node.mjs: with the manifest entry deleted first, the table and the option cases name a field the manifest lacks
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

Step 1.9 of the build order fixes never-set options at their defaults so the option count falls. No repo or person sets treeImportBatch; the number 20 becomes built in and the option leaves the manifest, the options table and the code that reads it. Nothing a run does with the option unset changes.

## Decided

Read first: in `hooks/register.ts` the config read line `treeImportBatch: treeBatch(o.treeImportBatch)`, the five uses of `cfg.treeImportBatch` and the two doc comments that name `treeImportBatch`; `TREE_BATCH_DEFAULT`, `treeBatch` and the `TREE_IMPORT_TOOL` description in `hooks/lib/landtree.ts`; the tests named under Tests.

The number 20 becomes built in. Nothing a run does with the option unset changes.

1. **The option leaves everywhere it is declared.**
   - `.claude-plugin/plugin.json`: the `userConfig.treeImportBatch` entry. Nothing else in that file changes, the version least of all.
   - `hooks/lib/configtable.ts`: its row.
   - `hooks/lib/regtypes.ts`: the `treeImportBatch` field (and its comment, if it has one).
   - `hooks/register.ts`: the config read line.
2. **The code reads the constant.** Each of the five `cfg.treeImportBatch` in `hooks/register.ts` becomes `TREE_BATCH_DEFAULT`, imported from `./lib/landtree` in the import that names `treeBatch` today (`treeBatch` leaves that import). `treeBatch` and its comment are deleted from `hooks/lib/landtree.ts`; `TREE_BATCH_DEFAULT` stays as it is.
3. **Three texts name the number, not the option.**
   - The line a reconcile prints at the close cap: `stopped at treeImportBatch; run again to continue` becomes `stopped at 20 closes; run again to continue`, built from the constant.
   - In the `TREE_IMPORT_TOOL` description in `hooks/lib/landtree.ts`: `at most the treeImportBatch option (default 20) creates per run` becomes `at most 20 creates per run`.
   - The two doc comments in `hooks/register.ts`: `(at most treeImportBatch)` becomes `(at most 20)` and `stops after treeImportBatch creates` becomes `stops after 20 creates`.
4. **Nothing else changes:** `reconcileText`, `reconcileAllText` and `confirmLine` keep their `cap` parameter; the pacing, the plan file and every other printed line stay.

## Docs and changelog (word for word)

`docs/configuration.md`: the `treeImportBatch` row is removed; in the `/delegation config` row `61 options` becomes `60 options` and `all 61 at their defaults` becomes `all 60 at their defaults`.

`docs/guide.md`: the option is named in eight sentences. Each change is the phrase only; the rest of the sentence stays.

~~~
at most `treeImportBatch` of them (the rest are listed            ->  at most 20 of them (the rest are listed
up to `treeImportBatch`, and `--confirm runs these <n> closes in  ->  up to 20, and `--confirm runs these <n> closes in
at most `treeImportBatch` per run and a second apart              ->  at most 20 per run and a second apart
the `treeImportBatch` read cap counts                             ->  the read cap of 20 counts
at most `treeImportBatch` per run; a merged-cards row             ->  at most 20 per run; a merged-cards row
at most `treeImportBatch` issues (default 20, 1 to 100), at least ->  at most 20 issues, at least
at most `treeImportBatch` issues (default 20), a second apart     ->  at most 20 issues, a second apart
at most `treeImportBatch` per run, and reports                    ->  at most 20 per run, and reports
~~~

After the change `docs/guide.md` does not name `treeImportBatch`.

`CHANGELOG.md`, under `## Unreleased`, `### Removed`, after the entries that are there:

~~~
- **The `treeImportBatch` option is removed.** A tree import files at most 20 issues per run, and a tree reconcile reads and closes at most 20 per run, as they did with the option unset. Nothing needs changing; a value still set in the user options file is named there as `no such option` and ignored. (MOD-564, #840)
~~~

In the same file, the last sentence of the `effortNudge` entry (MOD-563) is corrected. It reads `Nothing needs changing; a repo file or a setting that still sets the option gets no error line and the value is ignored.` and becomes:

~~~
Nothing needs changing; a repo file that still sets the option gets no error line and the value is ignored, and the user options file names it as `no such option`.
~~~

## Tests

- `tests/node/configtable.node.mjs` is the red test: delete the manifest entry first and run the node suite; it fails on the table row and the options case. It is not changed.
- `tests/options.test.ts`: the case `treeImportBatch: 1 makes a tree import create one issue and stop` is deleted.
- `tests/node/landtree.node.mjs`: the test `the batch option is 1 to 100, default 20` is deleted (its function is gone).
- `tests/landtree.test.ts`: the test `the batch option stops the run and says how to continue` loses its `{ options: { treeImportBatch: 2 } }` and is renamed `the batch of 20 stops the run and says how to continue`. It imports a plan of 22 items (pass it as `setup`'s third argument; 22 top-level `epic` items with distinct titles is enough). Expected: the first run makes 20 creates and its last line is `filed 20 of 22; run again to continue`; the second run makes 2 creates and its text does not hold `run again to continue`.
- `tests/reconcileall.test.ts`: the test `every epic is walked in one run, newest first, with the cap per epic` loses its `{ options: { treeImportBatch: 1 } }`. Epics 10 and 20 each get 21 open sub-issues (for example 101 to 121 and 201 to 221); epic 30 keeps one. The three heading-order expectations and `not.toContain('epics (')` stay. The two `not read` expectations become the 21st sub-issue of each: `#221 — not read: run /delegation tree reconcile 20` and `#121 — not read: run /delegation tree reconcile 10`. Add that the text does not hold `#220 — not read`.
- `tests/configcmd.test.ts`: every `61` option count reads `60`: `all 61 at their defaults` in one test title and in its expected line, `61 options, 0 set` and `61 options, 3 set`.
- No other test names the option (checked at commit 912183c). If another test fails, stop, commit what you have and say what failed in the report.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- How the 22-item plan and the 21 sub-issues are built in the two tests.
- Whether the `stopped at 20 closes` line is a template string over the constant or a constant of its own.

## Not in this card

- The history text in `docs/upgrading.md` and older `CHANGELOG.md` entries that name the option: they stay.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.
- Any other option of step 1.9.

## Done when

- `treeImportBatch` is gone from `.claude-plugin/plugin.json`, `hooks/lib/configtable.ts`, `hooks/lib/regtypes.ts`, `hooks/register.ts` and `hooks/lib/landtree.ts`; `treeBatch` is deleted from `hooks/lib/landtree.ts` and `TREE_BATCH_DEFAULT` stays 20.
- Every cap in `hooks/register.ts` that read `cfg.treeImportBatch` reads `TREE_BATCH_DEFAULT`; the reconcile's cap line reads `stopped at 20 closes; run again to continue`; the `TREE_IMPORT_TOOL` description in `hooks/lib/landtree.ts` says `at most 20 creates per run`.
- `tests/landtree.test.ts` shows a 22-item plan filing 20 then 2 with the last line `filed 20 of 22; run again to continue` on the first run; `tests/reconcileall.test.ts` shows the 21st open sub-issue of an epic listed as not read and the 20th read.
- The tests named in the card's Tests section are deleted or changed as that section says, and every `61` option count in `tests/configcmd.test.ts` reads `60`. No existing test is deleted, weakened or inverted except the ones this card names.
- `docs/configuration.md` has no `treeImportBatch` row and its counts read `60 options` and `all 60 at their defaults`; `docs/guide.md` does not name `treeImportBatch` and says 20 in the eight places the card lists; `CHANGELOG.md` holds the new entry word for word under `### Removed` after the entries there, and the `effortNudge` entry's last sentence reads as the card gives it.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/configtable.node.mjs: with the manifest entry deleted first, the table and the option cases name a field the manifest lacks
- Red test: failed before the change (.delegation/MOD-564/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2805 pass, 0 fail, 1556 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2678 pass, 0 fail, Ran 2678 tests across 149 files. [117.70s] · 2 min · verify pass reused at merge
- Test files changed: 5 (tests/configcmd.test.ts, tests/landtree.test.ts, tests/node/landtree.node.mjs, tests/options.test.ts, tests/reconcileall.test.ts); tests added: 3
- Worker ran:
  - the node suite with only the manifest entry deleted (red run) -> 3 fail, as the card predicted

## Review

Brain review (Fable 5.2): one Sonnet attempt ($0.45), review 23 confirmed, 0 refuted, 1 unverifiable (that the engine suite ran in the foreground). Gates at af7acc7: validate 0, node 2805, typecheck 0, engine 2678. The option is gone from the manifest, the table, the type and the config read; the five reads use TREE_BATCH_DEFAULT (20); the reconcile cap line and the tool description say 20. The two reworked engine tests show the batch of 20 with no option set. The changelog also corrects the effortNudge entry: a name still set in the user options file is named there as no such option. hooks/register.ts 707,004 to 706,942 bytes.
