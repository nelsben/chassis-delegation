---
id: MOD-643
title: The land function lives in hooks/lib, not hooks/register.ts
domain: mod
tier: standard
tier_reason: a move of one function and three helpers with a set pattern to follow and no behaviour change
status: merged
judged: 880f2b6479ec4c007d05cc0f39e65f2ef2de4e4a
patch: 55a331aa55666bbb62c4a978bda492ee86a23e01
issue: 997
fixes: []
spike: MOD-605
scope: [hooks/register.ts, hooks/lib/landrun.ts, tests/node/landrun.node.mjs]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/node/runpath.node.mjs, tests/node/spawn.node.mjs, tests/node/cut.node.mjs, tests/node/regconst.node.mjs, tests/node/regtypes.node.mjs, tests/node/postfindings.node.mjs, tests/node/cardrun.node.mjs, tests/node/retireprobe.node.mjs, tests/node/finalizereview.node.mjs, tests/node/verifydispatch.node.mjs, tests/node/reconcilerun.node.mjs, tests/node/land.node.mjs, tests/node/planstate.node.mjs, tests/node/landtree.node.mjs, hooks/lib/landtree.ts, hooks/lib/planstate.ts, hooks/lib/postrule.ts, hooks/lib/repoview.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

`hooks/register.ts` is 702,353 bytes against a 720,000-byte ceiling, and the next steps of the build order all add to it. The move-out read (docs/spikes/MOD-605-findings.md, card 8) found that `landWith` can leave the file at medium risk. Card 7 there (`planWith`) no longer exists: it left with the `land_plan` tool in 0.9.89. This card moves `landWith` and the three helpers only it calls, and changes no behaviour. The line numbers in the findings are out of date: `landWith` now starts near `hooks/register.ts:5213`, `planParentOf` and `addToPlan` follow it (near 5338 and 5358), and `viewIssue` sits near 5838, just above `viewIssueForTree`. Since the findings were written, MOD-633 added the approved-plan path (`planParentOf`, `addToPlan`) and MOD-637/638 added the `postBlocked` refusal; both move with it unchanged.

## Tests

- Write `tests/node/landrun.node.mjs` first and run the node suite before you change any source: it fails until `hooks/lib/landrun.ts` exists. Save that output as the red run. The runner finds every `*.node.mjs` in `tests/node` by itself; nothing registers the new file. `tests/node/reconcilerun.node.mjs` and `tests/node/verifydispatch.node.mjs` show ways to stand in for `$` and the deps object.
- These engine tests reach the moved code and must pass without an edit: `tests/land.test.ts`, `tests/planland.test.ts`, `tests/landnudge-band.test.ts`, `tests/background.test.ts`, `tests/compaction.test.ts`, `tests/reminders.test.ts`.
- These node tests must pass without an edit: `tests/node/land.node.mjs`, `tests/node/planstate.node.mjs`, `tests/node/landtree.node.mjs`, and the tests that read the text of `hooks/register.ts`: `tests/node/regsize.node.mjs`, `tests/node/runpath.node.mjs`, `tests/node/spawn.node.mjs`, `tests/node/cut.node.mjs`, `tests/node/regconst.node.mjs`, `tests/node/regtypes.node.mjs`, and the node tests of the earlier moves (`postfindings`, `cardrun`, `retireprobe`, `finalizereview`, `verifydispatch`, `reconcilerun`). Read the ones that could touch your move before you start.
- Run `claude plugin validate .` right after the lib file first compiles, before you finish the move.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 3 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Decided

- The moved code is `landWith`, `planParentOf`, `addToPlan` and `viewIssue`. Nothing else in `hooks/register.ts` calls the last three, so they leave the file with it; `fileOne`, `closeFiled`, `addToProject`, `redactRules`, `postBlocked`, `approvalRecordsOf`, `indexedCards` and `ledgerAt` stay in `hooks/register.ts` (other code calls them) and reach the lib file through the deps object.
- The two writes, `landRepo = …` and `sessionRoot = root`, reach `hooks/register.ts` through a setter member with the same shape as the `setLandRoot` member of `reconcileDeps` (MOD-642): exactly those two assignments. The lib file never assigns a module variable of `hooks/register.ts`.

## Left to you

The rest of the design is yours. `hooks/lib/reconcilerun.ts` (the newest move, with a setter) and the `reconcileDeps` and `postDeps` lines in `hooks/register.ts` are the pattern to read first; `hooks/lib/hosthelp.ts` holds helpers a lib file may import directly instead of taking them as deps. List each choice you make in the hand-back as a `choice:` line. Among them:

- the name and members of the deps type, which `hooks/lib/landrun.ts` exports (it may import the `ReconcileDeps` type and build on it, but `hooks/lib/reconcilerun.ts` is not in scope and is not edited);
- which helpers come in through the deps object and which the lib file imports from another `hooks/lib` file (`readText`, `exists` and the pure land helpers are imports today);
- what the stand-in for `$` in the node test looks like;
- which imports of `hooks/register.ts` the move leaves unused, and that you removed them.

## Not in this card

- Any other function of `hooks/register.ts`, `treeImportWith`, `fileOne`, `closeFiled` and `addToProject` included. The other move-outs in `docs/spikes/MOD-605-findings.md` are separate cards.
- Any change of behaviour, wording, option or stored value, even one that looks like a fix (for example, `addToPlan` answers "added to the plan" when the file already held the issue). Name it in the hand-back instead.
- Docs and the changelog: an internal move has no entry.
- The size ceiling in `tests/node/regsize.node.mjs`.

## Done when

- `landWith`, `planParentOf`, `addToPlan` and `viewIssue` are declared in the new file `hooks/lib/landrun.ts` and their bodies are no longer in `hooks/register.ts`.
- `hooks/register.ts` keeps a function named `landWith` with the same parameters and return type as today, a short wrapper that calls the moved code, so its two callers are not edited.
- `hooks/lib/landrun.ts` imports nothing from `hooks/register.ts`, holds no module-level state, and takes the engine interface (`$`) as a parameter and passes it on, never stores it. A comment at the top of the file says so, in the way `hooks/lib/reconcilerun.ts` does.
- Every helper the moved code needs that stays in `hooks/register.ts` reaches it through one deps parameter whose type a lib file exports; `hooks/register.ts` builds that object bound to `$` per call, in the shape of `reconcileDeps`, under its own one-line comment naming this card. The live config (`cfg`) is read through a function member at the moment of use, never copied when the object is built. The writes of `landRepo` and `sessionRoot` go through the one setter member the Decided section names.
- The lib file contains no `$.process.run(`, no `$.agent.spawn(`, no `spawnSelf(` and no `$.state` reference: it runs commands through the `run` helper it is passed.
- No message text, option, ledger field, store key, command answer or tool answer changes, and no existing test file is edited.
- `hooks/register.ts` is at least 8,500 bytes smaller than 702,353, and the hand-back gives its new size in bytes (`wc -c`).
- A new node test, `tests/node/landrun.node.mjs`, imports the lib file and calls the moved code with a stand-in for `$` and a stand-in deps object; it covers at least the not-a-GitHub-remote answer, the refused answer when `postBlocked` returns a reason on confirm, and one path that calls the setter.
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-643/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 8 s · verify pass reused at merge
- Gate node: pass · 3153 pass, 0 fail, 1689 skipped (engine tests: claude plugin test runs them) · 23 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.341 from .claude-plugin/types · 19 s · verify pass reused at merge
- Gate test: pass · 2805 pass, 0 fail, Ran 2805 tests across 158 files. [464.89s] · 7.8 min · verify pass reused at merge
- Test files changed: 1 (tests/node/landrun.node.mjs); tests added: 9
- Attempts: 2

## Review

Brain review (Opus 5.5): attempt 1 was refuted on typecheck only, caused by the engine types changing under main (fixed by MOD-645); attempt 2 rebased on f2db291 and ran all four gates green (engine 2805 pass, no load failures). Read the register.ts diff: the wrapper keeps landWith's signature and calls landWithIn($, landDeps($), a); landDeps sits beside reconcileDeps with the same setLandRoot setter shape (the two assignments only) and cfg as a getter; unused land imports removed. The reviewer confirmed the four functions are in hooks/lib/landrun.ts, no module state, no forbidden $ calls, the three named node-test cases. register.ts 692,432 bytes (-9,921). Reviewer 15 confirmed, 3 unverifiable (timing and the attempt-1 choice lines). Hygiene scan clean.
