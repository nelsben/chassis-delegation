---
id: MOD-642
title: The tree reconcile function lives in hooks/lib, not hooks/register.ts
domain: mod
tier: standard
tier_reason: a move of one function with a set pattern to follow and no behaviour change
status: merged
judged: bec5804c25a8c5f6d286786a7e1dbed34f8c56ad
patch: 54f46b343920e1df555219a307160aa5fbd8d71a
issue: 995
fixes: []
spike: MOD-605
scope: [hooks/register.ts, hooks/lib/reconcilerun.ts, tests/node/reconcilerun.node.mjs]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/node/runpath.node.mjs, tests/node/spawn.node.mjs, tests/node/cut.node.mjs, tests/node/regconst.node.mjs, tests/node/regtypes.node.mjs, tests/node/postfindings.node.mjs, tests/node/cardrun.node.mjs, tests/node/retireprobe.node.mjs, tests/node/finalizereview.node.mjs, tests/node/verifydispatch.node.mjs, tests/node/reconcile.node.mjs, tests/node/reconcileall.node.mjs, tests/node/reconcilematch.node.mjs, hooks/lib/reconcile.ts, hooks/lib/postrule.ts, hooks/lib/repoview.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

`hooks/register.ts` is 715,303 bytes against a 720,000-byte ceiling, and the next steps of the build order all add to it. The move-out read (docs/spikes/MOD-605-findings.md, card 6) found that `reconcileWith` can leave the file at medium risk: it is the first move whose code writes module variables (`landRepo` and `sessionRoot`). This card moves it and changes no behaviour. The line numbers in the findings are out of date: `reconcileWith` now starts near `hooks/register.ts:5830` and runs to just above `fileOne`, and since MOD-638 it also calls `postBlocked` on `--confirm`.

## Tests

- Write `tests/node/reconcilerun.node.mjs` first and run the node suite before you change any source: it fails until `hooks/lib/reconcilerun.ts` exists. Save that output as the red run. The runner finds every `*.node.mjs` in `tests/node` by itself; nothing registers the new file. `tests/node/verifydispatch.node.mjs` and `tests/node/finalizereview.node.mjs` show ways to stand in for `$` and the deps object.
- These engine tests reach the moved code and must pass without an edit: `tests/reconcile.test.ts`, `tests/reconcileall.test.ts`, `tests/finishissue.test.ts`, `tests/merge.test.ts`, `tests/reminders.test.ts`.
- These node tests must pass without an edit: `tests/node/reconcile.node.mjs`, `tests/node/reconcileall.node.mjs`, `tests/node/reconcilematch.node.mjs`, and the tests that read the text of `hooks/register.ts`: `tests/node/regsize.node.mjs`, `tests/node/runpath.node.mjs`, `tests/node/spawn.node.mjs`, `tests/node/cut.node.mjs`, `tests/node/regconst.node.mjs`, `tests/node/regtypes.node.mjs`, and the node tests of the earlier moves (`postfindings`, `cardrun`, `retireprobe`, `finalizereview`, `verifydispatch`). Read the ones that could touch your move before you start.
- Run `claude plugin validate .` right after the lib file first compiles, before you finish the move.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Decided

- The two writes, `landRepo = …` and `sessionRoot = root`, reach `hooks/register.ts` through one setter member of the deps object (for example `setLandRoot(repo, root)`), defined in `hooks/register.ts` and holding exactly those two assignments. The lib file never assigns a module variable of `hooks/register.ts`. Any place in the moved code that reads `landRepo` or `sessionRoot` after setting them reads them through a getter member.

## Left to you

The rest of the design is yours. `hooks/lib/verifydispatch.ts`, `hooks/lib/finalizereview.ts`, `hooks/lib/retireprobe.ts`, `hooks/lib/cardrun.ts`, `hooks/lib/postfindings.ts` and the deps lines beside `outsideDeps` in `hooks/register.ts` are the pattern to read first; `hooks/lib/hosthelp.ts` holds helpers a lib file may import directly instead of taking them as deps. List each choice you make in the hand-back as a `choice:` line. Among them:

- which helpers come in through the deps object (`postBlocked`, `pauseOffBudget`, `loadRepoConfig` and the card and ledger reads among them) and which the lib file imports from another `hooks/lib` file;
- what happens to each small module-level helper of `hooks/register.ts` the moved code reads: passed in, or declared in a lib file and imported where it is used, declared once either way;
- the name and members of the deps type, and the setter's name;
- what the stand-in for `$` in the node test looks like;
- which imports of `hooks/register.ts` the move leaves unused, and that you removed them.

## Not in this card

- Any other function of `hooks/register.ts`, its two callers and `postBlocked` included. The other move-outs in `docs/spikes/MOD-605-findings.md` are separate cards.
- Any change of behaviour, wording, option or stored value, even one that looks like a fix. Name it in the hand-back instead.
- Docs and the changelog: an internal move has no entry.
- The size ceiling in `tests/node/regsize.node.mjs`.

## Done when

- `reconcileWith` is declared in the new file `hooks/lib/reconcilerun.ts` and its body is no longer in `hooks/register.ts`.
- `hooks/register.ts` keeps a function named `reconcileWith` with the same parameters and return type as today, a short wrapper that calls the moved code, so its two callers are not edited.
- `hooks/lib/reconcilerun.ts` imports nothing from `hooks/register.ts`, holds no module-level state, and takes the engine interface (`$`) as a parameter and passes it on, never stores it. A comment at the top of the file says so, in the way `hooks/lib/postfindings.ts` does.
- Every helper the moved code needs that stays in `hooks/register.ts` reaches it through one deps parameter whose type the lib file exports; `hooks/register.ts` builds that object bound to `$` per call, in the shape of `postDeps`, under its own one-line comment naming this card. The live config (`cfg`) is read through a function member at the moment of use, never copied when the object is built. The writes of `landRepo` and `sessionRoot` go through the one setter member the Decided section names.
- The lib file contains no `$.process.run(`, no `$.agent.spawn(`, no `spawnSelf(` and no `$.state` reference: it runs commands through the `run` helper it is passed.
- No message text, option, ledger field, store key, command answer or tool answer changes, and no existing test file is edited.
- `hooks/register.ts` is at least 10,000 bytes smaller than 715,303, and the hand-back gives its new size in bytes (`wc -c`).
- A new node test, `tests/node/reconcilerun.node.mjs`, imports the lib file and calls the moved code with a stand-in for `$` and a stand-in deps object; it covers at least the not-a-GitHub-remote answer and one path that calls the setter.
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-642/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 5 s · verify pass reused at merge
- Gate node: pass · 3144 pass, 0 fail, 1689 skipped (engine tests: claude plugin test runs them) · 13 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 3 s · verify pass reused at merge
- Gate test: pass · 2805 pass, 0 fail, Ran 2805 tests across 158 files. [167.14s] · 2.8 min · verify pass reused at merge
- Test files changed: 1 (tests/node/reconcilerun.node.mjs); tests added: 5
- Worker ran:
  - the node suite before any source change -> 5 fail, all new tests, because `reconcilerun.ts` did not exist (`.delegation/MOD-642/red-1.txt`)
  - `claude plugin validate .` right after the lib file compiled -> passed

## Review

Brain review (Opus 5.5): read the register.ts diff: the wrapper keeps reconcileWith's signature and calls reconcileWithIn($, reconcileDeps($), a); reconcileDeps beside postDeps binds run, loadRepoConfig, postBlocked, pauseOffBudget, indexedCards, ledgerAt, setLandRoot (the two assignments only) and cfg as a getter. The reviewer diffed the moved body against the base: only d. substitutions. register.ts 702,353 bytes (-12,950). Reviewer 19 confirmed, 1 misreported (count of named node tests; none edited), 1 unverifiable. Hygiene scan clean.
