---
id: MOD-649
title: The merge-finish functions live in hooks/lib, not hooks/register.ts
domain: mod
tier: standard
tier_reason: a move of three functions with a set pattern to follow and no behaviour change
status: merged
judged: 7a0302f570f2ed22052a1176ce564f4ab5746f02
patch: db6c236a5919cdac3a461e6ad3adeb9cd278ff8c
issue: 1009
fixes: []
spike: MOD-605
scope: [hooks/register.ts, hooks/lib/mergefinish.ts, tests/node/mergefinish.node.mjs]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/node/runpath.node.mjs, tests/node/spawn.node.mjs, tests/node/cut.node.mjs, tests/node/regconst.node.mjs, tests/node/regtypes.node.mjs, tests/node/postfindings.node.mjs, tests/node/cardrun.node.mjs, tests/node/retireprobe.node.mjs, tests/node/finalizereview.node.mjs, tests/node/verifydispatch.node.mjs, tests/node/reconcilerun.node.mjs, tests/node/landrun.node.mjs, tests/node/treeimport.node.mjs, tests/node/mergeprepare.node.mjs, tests/node/finishissue.node.mjs, tests/node/finishkeep.node.mjs, tests/node/release.node.mjs, tests/node/blocked.node.mjs, tests/node/mergestyle.node.mjs, tests/node/testingsection.node.mjs, hooks/lib/landrun.ts, hooks/lib/treeimport.ts, hooks/lib/mergeprepare.ts, hooks/lib/mergecmd.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

`hooks/register.ts` is 652,391 bytes against a 720,000-byte ceiling, and the next steps of the build order all add to it. The move-out read (docs/spikes/MOD-605-findings.md, card 11) found that the merge finish can leave the file at medium risk. This card moves it and changes no behaviour. The line numbers in the findings are out of date: `mergeFinish` now runs from near `hooks/register.ts:3912` to 3998, `mergeFinishGone` from near 4005 to 4068, and `finishRecord` from near 4071 to 4209 (about 22,800 bytes together). Since the findings were written, MOD-638 added a `repoVisibility` read in `finishRecord` (it reads `cfg.redact`), and MOD-648 moved `MergeConf` to `hooks/lib/mergeprepare.ts`; both stay as they are.

## Tests

- Write `tests/node/mergefinish.node.mjs` first and run the node suite before you change any source: it fails until `hooks/lib/mergefinish.ts` exists. Save that output as the red run. The runner finds every `*.node.mjs` in `tests/node` by itself; nothing registers the new file. `tests/node/mergeprepare.node.mjs` (MOD-648, the newest move) and `tests/node/treeimport.node.mjs` show ways to stand in for `$` and the deps object. Drive at least one refusal of `mergeFinish` and one path that sets the merge context.
- These engine tests reach the moved code and must pass without an edit: `tests/merge.test.ts`, `tests/finishissue.test.ts`, `tests/landsweep.test.ts`, `tests/pathlog.test.ts`, `tests/reminders.test.ts`, `tests/reconcile.test.ts`, `tests/hooks4-store.test.ts`, `tests/targetfault.test.ts`, `tests/repoconfig.test.ts`, `tests/setup.test.ts`.
- These node tests must pass without an edit: `tests/node/finishissue.node.mjs`, `tests/node/finishkeep.node.mjs`, `tests/node/release.node.mjs`, `tests/node/blocked.node.mjs`, `tests/node/mergestyle.node.mjs`, `tests/node/testingsection.node.mjs`, and the tests that read the text of `hooks/register.ts`: `tests/node/regsize.node.mjs`, `tests/node/runpath.node.mjs`, `tests/node/spawn.node.mjs`, `tests/node/cut.node.mjs`, `tests/node/regconst.node.mjs`, `tests/node/regtypes.node.mjs`, and the node tests of the earlier moves (`postfindings`, `cardrun`, `retireprobe`, `finalizereview`, `verifydispatch`, `reconcilerun`, `landrun`, `treeimport`, `mergeprepare`). Read the ones that could touch your move before you start.
- Run `claude plugin validate .` right after the lib file first compiles, before you finish the move.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 5 minutes; give the call a timeout of 420000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Decided

- The moved code is `mergeFinish`, `mergeFinishGone` and `finishRecord`, with `MERGED_CAP`, the one constant only they read (with its comment). `mergeFinishGone` and `finishRecord` have no caller outside the moved code; check that with a grep before you move each one.
- `releaseBlocked` stays in `hooks/register.ts`: the accept path near `hooks/register.ts:3679` calls it too.
- These stay in `hooks/register.ts` (other code calls them, or they hold its state) and reach the lib file through the deps object: `run`, `appendLedger`, `brainStampNow`, `cardNameIn`, `cardRepo`, `clearOwed`, `dropPathLogs`, `isIgnored`, `ledgerAt`, `loadAttempts`, `loadAttemptsRaw`, `saveAttempts`, `mergeWorktree`, `originOwnerAt`, `raiseReminder`, `settleReminders`, `readRecent`, `redraw`, `releaseBlocked`, `repoVisibility`, `sessionIdOf`, `storeSet`, `unlockWorktree`, `splitLabel` and `whyOf`. If the moved code calls another function of `hooks/register.ts` not in this list, it comes in the same way.
- The module variables: the lib writes the merge context through a `setMergeCtx` setter member, `landRepo` through a `setLandRepo` setter member, and `parentLine` through a `setParentLine` setter member; it reads the config through a `cfg` getter member. Each setter does exactly the one assignment. The lib file never assigns a module variable of `hooks/register.ts`. `MergePrepareDeps` already has a `setMergeCtx` member of the same shape; the new deps type may share it.
- `MergeConf` is imported as a type from `hooks/lib/mergeprepare.ts`; that file is not edited.
- The one caller of `mergeFinish` (near `hooks/register.ts:3900`) keeps calling a `mergeFinish($, o)` in `hooks/register.ts`, now a one-line wrapper over the lib function, as `mergePrepare` is since MOD-648.

## Left to you

The rest of the design is yours. `hooks/lib/mergeprepare.ts` and the `mergePrepareDeps` line in `hooks/register.ts` are the pattern to read first; `hooks/lib/hosthelp.ts` holds helpers a lib file may import directly instead of taking them as deps. List each choice you make in the hand-back as a `choice:` line. Among them:

- the name and members of the deps type, which `hooks/lib/mergefinish.ts` exports (it may import `MergePrepareDeps` and build on it with `Pick`);
- whether the two moved helpers take `$`, the deps object, or both;
- which helpers the lib file imports from another `hooks/lib` file instead of taking them as deps;
- what the stand-in for `$` in the node test looks like;
- which imports of `hooks/register.ts` the move leaves unused, and that you removed them.

## Not in this card

- Any other function of `hooks/register.ts`: `releaseBlocked`, `runMerge` and `runVerify` stay. The other move-outs in `docs/spikes/MOD-605-findings.md` are separate cards.
- Any change of behaviour, wording, option or stored value, even one that looks like a fix. Name it in the hand-back instead, and move the code as it is.
- Docs and the changelog: an internal move has no entry.
- The size ceiling in `tests/node/regsize.node.mjs`.

## Done when

- `mergeFinish`, `mergeFinishGone`, `finishRecord` and `MERGED_CAP` live in a new `hooks/lib/mergefinish.ts`, and `hooks/register.ts` keeps a one-line `mergeFinish($, o)` wrapper that its caller still calls; `releaseBlocked` stays in `hooks/register.ts`
- The lib file imports nothing from `hooks/register.ts`, assigns none of its module variables, and holds no module state; `mergeCtx`, `landRepo` and `parentLine` are set only through `setMergeCtx`, `setLandRepo` and `setParentLine`, and the config is read through a `cfg` getter
- `tests/node/mergefinish.node.mjs` exists, failed before the move (the red run) and passes after; it drives the lib function with a stand-in `$` and deps object
- Every engine and node test named in the card passes with no edit, and the node, typecheck and engine suites are green
- `hooks/register.ts` is at least 20,000 bytes smaller than 652,391 bytes, and no behaviour, wording, option or stored value changed

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-649/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 11 s · verify pass reused at merge
- Gate node: pass · 3170 pass, 0 fail, 1692 skipped (engine tests: claude plugin test runs them) · 32 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.341 from .claude-plugin/types · 7 s · verify pass reused at merge
- Gate test: pass · 2808 pass, 0 fail, Ran 2808 tests across 158 files. [197.92s] · 3.3 min · verify pass reused at merge
- Test files changed: 1 (tests/node/mergefinish.node.mjs); tests added: 3
- Worker ran:
  - engine suite (`claude plugin test .`) in the foreground -> 2808 pass, 0 fail.

## Review

Brain review (Opus 5.5): a normalized diff of the three moved functions at b431aac against hooks/lib/mergefinish.ts shows only the deps parameter, d.-prefixed calls, setMergeCtx (twice), setLandRepo and setParentLine for the four module writes, and d.cfg() for the three config reads; no wording or logic change. releaseBlocked stays and comes in through the deps; MergeConf is imported as a type; unused imports removed. register.ts 652,391 to 630,169 bytes. Reviewer: 15 confirmed, 1 misreported (a removed-import count, 22 vs 23). The worker took the red run after the move with the lib file set aside, not before; the red still shows the lib file missing. Gates green (node 3170, engine 2808). Hygiene scan clean.
