---
id: MOD-650
title: The verify run lives in hooks/lib, not hooks/register.ts
domain: mod
tier: standard
tier_reason: a move of runVerify and ten helpers with a set pattern to follow and no behaviour change
status: merged
judged: d4df503f92abb71dc89b628d9949b8f9396dd35f
patch: de63ac74c2d6f3623c62def8f8c5fdb9e0d91bd6
issue: 1011
fixes: []
spike: MOD-605
scope: [hooks/register.ts, hooks/lib/verifyrun.ts, tests/node/verifyrun.node.mjs]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/node/runpath.node.mjs, tests/node/spawn.node.mjs, tests/node/cut.node.mjs, tests/node/regconst.node.mjs, tests/node/regtypes.node.mjs, tests/node/postfindings.node.mjs, tests/node/cardrun.node.mjs, tests/node/retireprobe.node.mjs, tests/node/finalizereview.node.mjs, tests/node/verifydispatch.node.mjs, tests/node/reconcilerun.node.mjs, tests/node/landrun.node.mjs, tests/node/treeimport.node.mjs, tests/node/mergeprepare.node.mjs, tests/node/mergefinish.node.mjs, tests/node/patchid.node.mjs, tests/node/livemode.node.mjs, tests/node/liveproc.node.mjs, hooks/lib/gaterun.ts, hooks/lib/retireprobe.ts, hooks/lib/landrun.ts, hooks/lib/treeimport.ts, hooks/lib/mergeprepare.ts, hooks/lib/mergefinish.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

`hooks/register.ts` is 630,169 bytes against a 720,000-byte ceiling, and the next steps of the build order all add to it. The move-out read (docs/spikes/MOD-605-findings.md, card 12) found that the verify run can leave the file at medium risk: one caller, no module-variable assignment, one pinned test. This card moves it and changes no behaviour. The line numbers in the findings are out of date. On main today: `runVerify` runs from near `hooks/register.ts:5956` to 6055; its helpers are `applyHandbackAmends` (near 6205), `bothLines` (near 1735), `verifyNoRepo` (near 6063), `liveNote` (near 5942), `lockWorktree` (near 5871), `readRed` (near 5582), `statArtefact` (near 5860), `loadedWordsNow` (near 5911), `patchIdOf` (near 3507), `pathsAtBase` (near 6131) and `readMachineLoad` (near 5889).

## Tests

- Write `tests/node/verifyrun.node.mjs` first and run the node suite before you change any source: it fails until `hooks/lib/verifyrun.ts` exists. Save that output as the red run. The runner finds every `*.node.mjs` in `tests/node` by itself; nothing registers the new file. `tests/node/mergefinish.node.mjs` (MOD-649, the newest move) and `tests/node/mergeprepare.node.mjs` show ways to stand in for `$` and the deps object. Drive at least one path of `runVerify` that ends without running a gate (a refusal or the no-repo path) and one call of `patchIdOf` or `pathsAtBase` through a stand-in `run`.
- These engine tests reach the moved code and must pass without an edit: `tests/verify.test.ts`, `tests/norepo.test.ts`, `tests/verifynative.test.ts`, `tests/verifylock.test.ts`, `tests/live.test.ts`, `tests/gaterun.test.ts`, `tests/patchid.test.ts`, `tests/hooks3-base.test.ts`.
- These node tests must pass without an edit: `tests/node/patchid.node.mjs`, `tests/node/livemode.node.mjs`, `tests/node/liveproc.node.mjs`, and the tests that read the text of `hooks/register.ts`: `tests/node/regsize.node.mjs`, `tests/node/runpath.node.mjs`, `tests/node/spawn.node.mjs`, `tests/node/cut.node.mjs`, `tests/node/regconst.node.mjs`, `tests/node/regtypes.node.mjs`, and the node tests of the earlier moves (`postfindings`, `cardrun`, `retireprobe`, `finalizereview`, `verifydispatch`, `reconcilerun`, `landrun`, `treeimport`, `mergeprepare`, `mergefinish`). Read the ones that could touch your move before you start.
- The moved code calls `$.clock.sleep` and `$.store.set`, which no lib file calls yet. Run `claude plugin validate .` right after the lib file first compiles, before you finish the move, and say in the hand-back what it printed.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 5 minutes; give the call a timeout of 420000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Decided

- The moved code is `runVerify` and ten helpers: `applyHandbackAmends`, `verifyNoRepo`, `liveNote`, `lockWorktree`, `readRed`, `statArtefact`, `loadedWordsNow`, `patchIdOf`, `pathsAtBase` and `readMachineLoad`, with `PATCH_MAX` and the local `GATE_TAIL_LINES = 8` (near `hooks/register.ts:9932`), each with its comment. Before you move each helper, grep for callers outside the moved code; if one has another caller, it stays in `hooks/register.ts` and comes in through deps, and you say so in the hand-back.
- `bothLines` and the `BothRow` type stay in `hooks/register.ts` (the code near line 1948 reads `BothRow`); `bothLines` reaches the lib file through deps.
- The `VerifyResult` type moves to `hooks/lib/verifyrun.ts` and is exported; `hooks/register.ts` imports it back as a type (`runCardless` near line 6313 returns it).
- In the lib file, the moved `GATE_TAIL_LINES` keeps its name. `hooks/register.ts` already imports `GATE_TAIL_LINES as GATE_KEEP_LINES` from `hooks/lib/gaterun.ts` (value differs); that import is not changed, and the lib file does not import the gaterun one under that name.
- The gate-tail map stays in `hooks/register.ts`. The lib file reaches it through two deps members defined in `hooks/register.ts`: `dropGateTail(key)`, holding the one `gateTails.delete(key)`, and `addGateTail(key, lines)`, holding exactly `setBounded(gateTails, key, [...(gateTails.get(key) ?? []), ...lines], MAP_CAPS.gateTails)`. The two writes in `runVerify` become `addGateTail` calls with the same lines in the same order. `tests/node/cut.node.mjs` then passes unedited.
- These stay in `hooks/register.ts` and reach the lib file through the deps object: `run`, `allowCfg`, `adoptRepo`, `appendLedger`, `bothLines`, `gateTimeoutMs`, `inFlightHere`, `laneOf`, `loadAttempts`, `loadRepoConfig`, `outsideDeps`, `sessionIdOf`, `spawnGate`, `takeEngineTurn`, `unlockWorktree` and `workerRepo`. The config is read through a `cfg` getter member, never copied (`loadRepoConfig` reassigns it). If the moved code calls another function of `hooks/register.ts` not in this list, it comes in the same way. `PATCH_ARGS` is imported from `hooks/lib/retireprobe.ts`.
- The one caller of `runVerify` (in `finalizeOnce`, near `hooks/register.ts:6642`) keeps calling a `runVerify($, spawn, block, text)` in `hooks/register.ts`, now a one-line wrapper over the lib function, as `mergeFinish` is since MOD-649.

## Left to you

The rest of the design is yours. `hooks/lib/mergefinish.ts` and the `mergeFinishDeps` line in `hooks/register.ts` are the pattern to read first; `hooks/lib/hosthelp.ts` holds helpers a lib file may import directly instead of taking them as deps. List each choice you make in the hand-back as a `choice:` line. Among them:

- the name and members of the deps type, which `hooks/lib/verifyrun.ts` exports;
- whether the moved helpers take `$`, the deps object, or both;
- which helpers the lib file imports from another `hooks/lib` file instead of taking them as deps;
- what the stand-in for `$` in the node test looks like;
- which imports of `hooks/register.ts` the move leaves unused, and that you removed them.

## Not in this card

- Any other function of `hooks/register.ts`: `finalizeOnce`, `runCardless` and `bothLines` stay. The other move-outs in `docs/spikes/MOD-605-findings.md` are separate cards.
- Any change of behaviour, wording, option or stored value, even one that looks like a fix. Name it in the hand-back instead, and move the code as it is.
- Docs and the changelog: an internal move has no entry.
- The size ceiling in `tests/node/regsize.node.mjs`.

## Done when

- `runVerify`, `applyHandbackAmends`, `verifyNoRepo`, `liveNote`, `lockWorktree`, `readRed`, `statArtefact`, `loadedWordsNow`, `patchIdOf`, `pathsAtBase`, `readMachineLoad`, `PATCH_MAX`, `GATE_TAIL_LINES` and the `VerifyResult` type live in a new `hooks/lib/verifyrun.ts` (a helper with a caller outside the moved code stays, named in the hand-back), and `hooks/register.ts` keeps a one-line `runVerify($, spawn, block, text)` wrapper that `finalizeOnce` still calls; `bothLines` and `BothRow` stay in `hooks/register.ts`
- The lib file imports nothing from `hooks/register.ts`, assigns none of its module variables, and holds no module state; the gate-tail map is written only through `addGateTail` and `dropGateTail` members defined in `hooks/register.ts`, and the config is read through a `cfg` getter
- `tests/node/verifyrun.node.mjs` exists, failed before the move (the red run) and passes after; it drives the lib functions with a stand-in `$` and deps object
- Every engine and node test named in the card passes with no edit, `claude plugin validate .` passes, and the node, typecheck and engine suites are green
- `hooks/register.ts` is at least 18,000 bytes smaller than 630,169 bytes, and no behaviour, wording, option or stored value changed

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-650/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 3183 pass, 0 fail, 1692 skipped (engine tests: claude plugin test runs them) · 12 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.341 from .claude-plugin/types · 5 s · verify pass reused at merge
- Gate test: pass · 2808 pass, 0 fail, Ran 2808 tests across 158 files. [168.64s] · 2.8 min · verify pass reused at merge
- Test files changed: 1 (tests/node/verifyrun.node.mjs); tests added: 13
- Worker ran:
  - `node bin/typecheck.mjs .` -> exit 0
  - unused-import scan of `register.ts` and `verifyrun.ts` -> only the four earlier unused names remain

## Review

Brain review (Opus 5.5): a normalised diff of each of the eleven moved functions against the base (4c97331) shows only deps substitutions (`run`, `adoptRepo`, `workerRepo`, `loadAttempts`, `inFlightHere`, `outsideDeps`, `spawnGate`, `takeEngineTurn`, `unlockWorktree`, `appendLedger`, `sessionIdOf`, `bothLines`, `loadRepoConfig` through `d`), the added `d` parameter, and the gate-tail writes: `gateTails.delete` became `dropGateTail`, and the two `setBounded(gateTails, ...)` writes became `addGateTail(key, [...])` with the same lines in the same order. The `addGateTail` member in `verifyRunDeps` holds exactly the card's `setBounded(gateTails, key, [...(gateTails.get(key) ?? []), ...lines], MAP_CAPS.gateTails)`, so `tests/node/cut.node.mjs` passes unedited. register.ts went from 630,169 to 606,999 bytes. The reviewer's one misreported row and the worker's note trace back to my card: the card said the moved code calls `$.clock.sleep` and `$.store.set`, but both are in `takeEngineTurn`, which stays and comes in through deps; my grep range for the card took in that function. No code change is needed. The hygiene scan of the added lines is clean.
