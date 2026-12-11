---
id: MOD-646
title: The tree-import function lives in hooks/lib, not hooks/register.ts
domain: mod
tier: standard
tier_reason: a move of one function and one helper with a set pattern to follow and no behaviour change
status: merged
judged: 1f17cbc076ae26594a47ef324578b120a94e0296
patch: 8a8eaeec14e9a611be5f3810a3767b6f43c84805
issue: 1003
fixes: []
spike: MOD-605
scope: [hooks/register.ts, hooks/lib/treeimport.ts, tests/node/treeimport.node.mjs]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/node/runpath.node.mjs, tests/node/spawn.node.mjs, tests/node/cut.node.mjs, tests/node/regconst.node.mjs, tests/node/regtypes.node.mjs, tests/node/postfindings.node.mjs, tests/node/cardrun.node.mjs, tests/node/retireprobe.node.mjs, tests/node/finalizereview.node.mjs, tests/node/verifydispatch.node.mjs, tests/node/reconcilerun.node.mjs, tests/node/landrun.node.mjs, tests/node/landtree.node.mjs, tests/node/planstate.node.mjs, tests/node/work.node.mjs, hooks/lib/landrun.ts, hooks/lib/landtree.ts, hooks/lib/planstate.ts, hooks/lib/plancheck.ts, hooks/lib/entries.ts, hooks/lib/land.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

`hooks/register.ts` is 693,085 bytes against a 720,000-byte ceiling, and the next steps of the build order all add to it. The move-out read (docs/spikes/MOD-605-findings.md, card 9) found that `treeImportWith` and `viewIssueForTree` can leave the file at medium risk. This card moves them and changes no behaviour. The line numbers in the findings are out of date: `viewIssueForTree` now sits near `hooks/register.ts:5682` and `treeImportWith` near 5870 to 6142. Since the findings were written the function has grown to about 15,300 bytes: MOD-626 added the version 2 plan check, and MOD-640 added the approval gates and the entry posts (`postEntry`, the approval entry, the decisions and questions on the top epic). All of it moves unchanged.

## Tests

- Write `tests/node/treeimport.node.mjs` first and run the node suite before you change any source: it fails until `hooks/lib/treeimport.ts` exists. Save that output as the red run. The runner finds every `*.node.mjs` in `tests/node` by itself; nothing registers the new file. `tests/node/landrun.node.mjs` (MOD-643, the newest move) and `tests/node/reconcilerun.node.mjs` show ways to stand in for `$` and the deps object.
- These engine tests reach the moved code and must pass without an edit: `tests/landtree.test.ts`, `tests/plan.test.ts`, `tests/planorder.test.ts`, `tests/background.test.ts`.
- These node tests must pass without an edit: `tests/node/landtree.node.mjs`, `tests/node/planstate.node.mjs`, `tests/node/work.node.mjs`, and the tests that read the text of `hooks/register.ts`: `tests/node/regsize.node.mjs`, `tests/node/runpath.node.mjs`, `tests/node/spawn.node.mjs`, `tests/node/cut.node.mjs`, `tests/node/regconst.node.mjs`, `tests/node/regtypes.node.mjs`, and the node tests of the earlier moves (`postfindings`, `cardrun`, `retireprobe`, `finalizereview`, `verifydispatch`, `reconcilerun`, `landrun`). Read the ones that could touch your move before you start.
- Run `claude plugin validate .` right after the lib file first compiles, before you finish the move.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 3 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Decided

- The moved code is `treeImportWith` and `viewIssueForTree`. Nothing else in `hooks/register.ts` calls `viewIssueForTree`, so it leaves with it. These stay in `hooks/register.ts` (other code calls them or they read its config) and reach the lib file through the deps object: `run`, `loadRepoConfig`, `redactRules`, `postBlocked`, `knownChecks`, `approvalRecordsOf`, `pauseOffBudget`, `repoVisibility`, `entryPost`, `entryRead`, `fileOne`, `closeFiled`, `addToProject`.
- The two writes, `landRepo = …` and `sessionRoot = root`, reach `hooks/register.ts` through a `setLandRoot` member with the same shape as the one in `reconcileDeps` and `landDeps`: exactly those two assignments. The lib file never assigns a module variable of `hooks/register.ts`.
- The config is read through a `cfg` getter member, as in `landDeps`; `repoRules(cfg)` and `cfg.baseRef` become reads of that getter at the same points.
- Both callers (the `/delegation tree import` command near `hooks/register.ts:11939` and the `tree_import` tool hook near 12003) keep calling a `treeImportWith($, a)` in `hooks/register.ts`, now a one-line wrapper over the lib function, as `landWith` is since MOD-643.

## Left to you

The rest of the design is yours. `hooks/lib/landrun.ts` and the `landDeps` line in `hooks/register.ts` are the pattern to read first; `hooks/lib/hosthelp.ts` holds helpers a lib file may import directly instead of taking them as deps. List each choice you make in the hand-back as a `choice:` line. Among them:

- the name and members of the deps type, which `hooks/lib/treeimport.ts` exports (it may import the `LandDeps` type from `hooks/lib/landrun.ts` and build on it, but `hooks/lib/landrun.ts` is not in scope and is not edited);
- which helpers come in through the deps object beyond the list above and which the lib file imports from another `hooks/lib` file (the pure tree helpers of `hooks/lib/landtree.ts`, `hooks/lib/land.ts`, `hooks/lib/planstate.ts`, `hooks/lib/plancheck.ts` and `hooks/lib/entries.ts` are imports today);
- what the stand-in for `$` in the node test looks like;
- which imports of `hooks/register.ts` the move leaves unused, and that you removed them.

## Not in this card

- Any other function of `hooks/register.ts`, `entryPost`, `entryRead`, `fileOne`, `closeFiled` and `addToProject` included. The other move-outs in `docs/spikes/MOD-605-findings.md` are separate cards.
- Any change of behaviour, wording, option or stored value, even one that looks like a fix (for example, the `shown` map in `treeImportWith` is built and never read). Name it in the hand-back instead, and move it as it is.
- Docs and the changelog: an internal move has no entry.
- The size ceiling in `tests/node/regsize.node.mjs`.

## Done when

- `treeImportWith` and `viewIssueForTree` live in a new `hooks/lib/treeimport.ts`, and `hooks/register.ts` keeps a one-line `treeImportWith($, a)` wrapper that both callers still call
- The lib file imports nothing from `hooks/register.ts`, assigns none of its module variables, and holds no module state; `landRepo` and `sessionRoot` are set only through a `setLandRoot` deps member, and the config is read through a `cfg` getter
- `tests/node/treeimport.node.mjs` exists, failed before the move (the red run) and passes after; it drives the lib function with a stand-in `$` and deps object
- Every engine and node test named in the card passes with no edit, and the node, typecheck and engine suites are green
- `hooks/register.ts` is at least 14,000 bytes smaller than 693,085 bytes, and no behaviour, wording, option or stored value changed

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-646/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 7 s · verify pass reused at merge
- Gate node: pass · 3164 pass, 0 fail, 1692 skipped (engine tests: claude plugin test runs them) · 21 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.341 from .claude-plugin/types · 8 s · verify pass reused at merge
- Gate test: pass · 2808 pass, 0 fail, Ran 2808 tests across 158 files. [218.84s] · 3.7 min · verify pass reused at merge
- Test files changed: 1 (tests/node/treeimport.node.mjs); tests added: 7
- Worker ran:
  - node suite before the move -> 7 failures, all the new MOD-646 tests, since the lib file did not exist; saved to red-1.txt

## Review

Brain review (Opus 5.5): a mechanical diff of the old body at c6c4143 against hooks/lib/treeimport.ts shows only the deps substitutions (d.loadRepoConfig, d.redactRules, d.setLandRoot for the two module writes in the same order, d.postBlocked, d.cfg() for repoRules and baseRef, d.knownChecks, d.approvalRecordsOf, d.pauseOffBudget, d.repoVisibility, d.entryPost, d.entryRead, d.fileOne, d.closeFiled, d.addToProject, viewIssueForTree taking d); no wording or logic change. The wrapper and treeImportDeps sit beside landDeps; unused imports removed. register.ts 693,085 to 677,999 bytes. Reviewer: 16 confirmed, 1 unverifiable (test stand-in shape). Gates green (node 3164, engine 2808). Hygiene scan clean.
