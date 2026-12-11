---
id: MOD-648
title: The merge-prepare function lives in hooks/lib, not hooks/register.ts
domain: mod
tier: standard
tier_reason: a move of one function and four helpers with a set pattern to follow and no behaviour change
status: merged
judged: 175c0b31343690bf968c4e9d059b82236d25754c
patch: e7a57703bd2534db7127f58c4fa214e64130cf0d
issue: 1007
fixes: []
spike: MOD-605
scope: [hooks/register.ts, hooks/lib/mergeprepare.ts, tests/node/mergeprepare.node.mjs]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/node/runpath.node.mjs, tests/node/spawn.node.mjs, tests/node/cut.node.mjs, tests/node/regconst.node.mjs, tests/node/regtypes.node.mjs, tests/node/postfindings.node.mjs, tests/node/cardrun.node.mjs, tests/node/retireprobe.node.mjs, tests/node/finalizereview.node.mjs, tests/node/verifydispatch.node.mjs, tests/node/reconcilerun.node.mjs, tests/node/landrun.node.mjs, tests/node/treeimport.node.mjs, tests/node/verify-native.git.node.mjs, tests/node/prwordhold.node.mjs, tests/node/testingsection.node.mjs, tests/node/judgedcard.node.mjs, hooks/lib/landrun.ts, hooks/lib/treeimport.ts, hooks/lib/mergecmd.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

`hooks/register.ts` is 677,999 bytes against a 720,000-byte ceiling, and the next steps of the build order all add to it. The move-out read (docs/spikes/MOD-605-findings.md, card 10) found that `mergePrepare` and the four helpers only it calls can leave the file at medium risk. This card moves them and changes no behaviour. The line numbers in the findings are out of date: `reusableGates` now starts near `hooks/register.ts:3887`, `commitMergedCard` near 3966, `redFileIn` near 3981, `mergeTesting` near 3991, and `mergePrepare` runs from near 4051 to 4365 (about 25,000 bytes with its helpers). Since the findings were written, MOD-638 added the pull-request word hold inside `mergePrepare` (it reads `cfg.redact`), and it now calls `repoVisibility`; both move unchanged.

## Tests

- Write `tests/node/mergeprepare.node.mjs` first and run the node suite before you change any source: it fails until `hooks/lib/mergeprepare.ts` exists. Save that output as the red run. The runner finds every `*.node.mjs` in `tests/node` by itself; nothing registers the new file. `tests/node/treeimport.node.mjs` and `tests/node/landrun.node.mjs` (the two newest moves) show ways to stand in for `$` and the deps object. Drive at least one path that sets the merge context and one that refuses before it.
- These engine tests reach the moved code and must pass without an edit: `tests/merge.test.ts`, `tests/mergecheck.test.ts`, `tests/judgedcard.test.ts`, `tests/allow.test.ts`, `tests/configcmd.test.ts`, `tests/finishissue.test.ts`, `tests/pathlog.test.ts`, `tests/reminders.test.ts`, `tests/background.test.ts`.
- These node tests must pass without an edit: `tests/node/verify-native.git.node.mjs`, `tests/node/prwordhold.node.mjs`, `tests/node/testingsection.node.mjs`, `tests/node/judgedcard.node.mjs`, and the tests that read the text of `hooks/register.ts`: `tests/node/regsize.node.mjs`, `tests/node/runpath.node.mjs`, `tests/node/spawn.node.mjs`, `tests/node/cut.node.mjs`, `tests/node/regconst.node.mjs`, `tests/node/regtypes.node.mjs`, and the node tests of the earlier moves (`postfindings`, `cardrun`, `retireprobe`, `finalizereview`, `verifydispatch`, `reconcilerun`, `landrun`, `treeimport`). Read the ones that could touch your move before you start.
- Run `claude plugin validate .` right after the lib file first compiles, before you finish the move.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 3 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Decided

- The moved code is `mergePrepare`, `commitMergedCard`, `reusableGates`, `mergeTesting` and `redFileIn`, with the four constants only they read: `RED_KEEP_BYTES`, `MERGE_CHECK_TIMEOUT_MS`, `fieldText` and `fieldList` (with their comments). Nothing else in `hooks/register.ts` calls or reads any of them; check that with a grep before you move each one, and if one has another reader, leave it in `hooks/register.ts`, pass it in through the deps object, and say so in the hand-back.
- The `MergeConf` type moves to `hooks/lib/mergeprepare.ts`, exported, and `hooks/register.ts` imports it as a type for the caller, `mergeFinish` and `mergeFinishGone`, which stay.
- These stay in `hooks/register.ts` (other code calls them, or they hold its state) and reach the lib file through the deps object: `run`, `mergeWorktree`, `cardNameIn`, `isIgnored`, `loadAttempts`, `storeSet`, `cardRepo`, `takeEngineTurn`, `spawnGate`, `existingBrief`, `originOwnerAt`, `repoVisibility`, `allowCfg` and `whyOf`. If the moved code calls another function of `hooks/register.ts` not in this list, it comes in the same way.
- The module variables: the lib reads the merge context through a `mergeCtx` getter member and writes it through a `setMergeCtx` setter member; it writes `mergeCheckArgvs` through a `setMergeCheckArgvs` setter member; it reads the config through a `cfg` getter member, as in `landDeps`. Each setter does exactly the one assignment. The lib file never assigns a module variable of `hooks/register.ts`. The resets of both variables in the caller (near `hooks/register.ts:3918`) stay where they are.
- The one caller (near `hooks/register.ts:3951`) keeps calling a `mergePrepare($, parsed, o)` in `hooks/register.ts`, now a one-line wrapper over the lib function, as `landWith` and `treeImportWith` are.

## Left to you

The rest of the design is yours. `hooks/lib/treeimport.ts` and the `treeImportDeps` line in `hooks/register.ts` are the pattern to read first; `hooks/lib/hosthelp.ts` holds helpers a lib file may import directly instead of taking them as deps. List each choice you make in the hand-back as a `choice:` line. Among them:

- the name and members of the deps type, which `hooks/lib/mergeprepare.ts` exports (it may import the `LandDeps` or `TreeImportDeps` types and build on them; those two lib files are not in scope and are not edited);
- whether the four moved helpers take `$`, the deps object, or both;
- which helpers the lib file imports from another `hooks/lib` file instead of taking them as deps;
- what the stand-in for `$` in the node test looks like;
- which imports of `hooks/register.ts` the move leaves unused, and that you removed them.

## Not in this card

- Any other function of `hooks/register.ts`: `mergeFinish`, `mergeFinishGone`, `finishRecord` and the merge command itself stay. The other move-outs in `docs/spikes/MOD-605-findings.md` are separate cards.
- Any change of behaviour, wording, option or stored value, even one that looks like a fix. Name it in the hand-back instead, and move the code as it is.
- Docs and the changelog: an internal move has no entry.
- The size ceiling in `tests/node/regsize.node.mjs`.

## Done when

- `mergePrepare`, `commitMergedCard`, `reusableGates`, `mergeTesting`, `redFileIn` and the constants only they read live in a new `hooks/lib/mergeprepare.ts`, with the `MergeConf` type exported from there, and `hooks/register.ts` keeps a one-line `mergePrepare($, parsed, o)` wrapper that its caller still calls
- The lib file imports nothing from `hooks/register.ts`, assigns none of its module variables, and holds no module state; `mergeCtx` is read through a getter and set through `setMergeCtx`, `mergeCheckArgvs` is set through `setMergeCheckArgvs`, and the config is read through a `cfg` getter
- `tests/node/mergeprepare.node.mjs` exists, failed before the move (the red run) and passes after; it drives the lib function with a stand-in `$` and deps object
- Every engine and node test named in the card passes with no edit, and the node, typecheck and engine suites are green
- `hooks/register.ts` is at least 22,000 bytes smaller than 677,999 bytes, and no behaviour, wording, option or stored value changed

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-648/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 11 s · verify pass reused at merge
- Gate node: pass · 3167 pass, 0 fail, 1692 skipped (engine tests: claude plugin test runs them) · 25 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.341 from .claude-plugin/types · 9 s · verify pass reused at merge
- Gate test: pass · 2808 pass, 0 fail, Ran 2808 tests across 158 files. [291.33s] · 4.9 min · verify pass reused at merge
- Test files changed: 1 (tests/node/mergeprepare.node.mjs); tests added: 3
- Worker ran:
  - ran `claude plugin validate .` right after the lib file first compiled -> passed.
  - ran `claude plugin test .` once, in the foreground -> 2808 pass, 0 fail, 333 s; no timeouts, so no re-run.

## Review

Brain review (Opus 5.5): a normalized diff of each moved function at da84781 against hooks/lib/mergeprepare.ts shows only the deps parameter, d.-prefixed calls, setMergeCtx/setMergeCheckArgvs for the three module writes, the union step reading through d.mergeCtx() then setting through d.setMergeCtx() (same assignment), d.cfg().redact for cfg.redact, and a local `d` in mergeTesting renamed `diff` to avoid the parameter clash; no wording or logic change. MergeConf exported from the lib and imported as a type; the one-line wrapper and mergePrepareDeps sit beside the earlier deps lines; the resets in runMerge are untouched; unused imports removed. register.ts 677,999 to 652,391 bytes. Reviewer: 11 confirmed, 2 misreported (a run time and a quoted path, wording only). Gates green (node 3167, engine 2808). Hygiene scan clean.
