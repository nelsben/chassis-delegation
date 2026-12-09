---
id: MOD-607
title: The card tool's body lives in hooks/lib, not hooks/register.ts
domain: mod
tier: standard
tier_reason: a move of two functions with a set pattern to follow and no behaviour change
status: merged
judged: f275b42269e3e015efb76d3385d6c1083f1f7abe
patch: 0081d12395126b827f9d179eaeff316568b1dd34
issue: 925
fixes: []
spike: MOD-605
scope: [hooks/register.ts, hooks/lib/cardrun.ts, tests/node/cardrun.node.mjs]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/node/runpath.node.mjs, tests/node/spawn.node.mjs, tests/node/cut.node.mjs, tests/node/regconst.node.mjs, tests/node/regtypes.node.mjs, tests/node/postfindings.node.mjs, hooks/lib/postfindings.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

hooks/register.ts is 706,760 bytes against a 720,000-byte ceiling, so a feature of any size has little room. The move-out read (docs/spikes/MOD-605-findings.md, card 2) found that runCardBody and the helper only it calls can leave the file at low risk. This card moves them and changes no behaviour.

## Tests

- Write `tests/node/cardrun.node.mjs` first and run the node suite: it fails until `hooks/lib/cardrun.ts` exists. That is the red run. The runner finds every `*.node.mjs` in `tests/node` by itself; nothing registers the new file. `tests/node/postfindings.node.mjs` shows one way to stand in for `$` and the deps object.
- These engine tests reach the moved code and must pass without an edit: `tests/card.test.ts`, `tests/hooks3-card.test.ts`, `tests/hooks4-store.test.ts`, `tests/choice.test.ts`, `tests/brainseat.test.ts`, `tests/ownfirst.test.ts`.
- These node tests read the text of `hooks/register.ts` and must pass without an edit: `tests/node/regsize.node.mjs`, `tests/node/runpath.node.mjs`, `tests/node/spawn.node.mjs`, `tests/node/cut.node.mjs`, `tests/node/regconst.node.mjs`, `tests/node/regtypes.node.mjs`, `tests/node/postfindings.node.mjs`. Read the ones that could touch your move before you start.
- Run `claude plugin validate .` right after the lib file first compiles, before you finish the move: it decides where the `$.model.classify` call lives (see Done when).

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

The design is yours. `hooks/lib/postfindings.ts` and the `postDeps` line in `hooks/register.ts` are the pattern to read first; `hooks/lib/hosthelp.ts` holds helpers a lib file may import directly instead of taking them as deps. List each choice you make in the hand-back as a `choice:` line. Among them:

- which helpers come in through the deps object and which the lib file imports from another `hooks/lib` file;
- the name and members of the deps type, and where in `hooks/register.ts` the object is built;
- whether `upstreamNames` is exported (for the test) or reached only through `runCardBody`;
- what the stand-in for `$` in the node test looks like;
- which imports of `hooks/register.ts` the move leaves unused, and that you removed them.

## Not in this card

- Any other function of `hooks/register.ts`, `runCard` included. The other move-outs in `docs/spikes/MOD-605-findings.md` are separate cards.
- Any change of behaviour, wording, option or stored value, even one that looks like a fix. Name it in the hand-back instead.
- Docs and the changelog: an internal move has no entry.
- The size ceiling in `tests/node/regsize.node.mjs`.

## Done when

- `runCardBody` and `upstreamNames` are declared in the new file `hooks/lib/cardrun.ts` and their bodies are no longer in `hooks/register.ts`.
- `hooks/register.ts` keeps a function named `runCardBody` with the same parameters and return type as today, a short wrapper that calls the moved code, so `runCard` is not edited.
- `hooks/lib/cardrun.ts` imports nothing from `hooks/register.ts`, holds no module-level state, and takes the engine interface (`$`) as a parameter and passes it on, never stores it. A comment at the top of the file says so, in the way `hooks/lib/postfindings.ts` does.
- Every helper the moved code needs that stays in `hooks/register.ts` reaches it through one deps parameter whose type the lib file exports; `hooks/register.ts` builds that object bound to `$` per call, in the shape of `postDeps`. The values `hooks/register.ts` reassigns during a session (`cfg`, `hostPlatform`) are read through function members of that object at the moment of use, never copied when the object is built.
- The lib file contains no `$.process.run(`: it runs commands through the `run` helper it is passed.
- The moved code makes one engine call no lib file makes today, `$.model.classify`. If `claude plugin validate .` passes with that call in the lib file, it stays there; if validate refuses it, that one call stays in `hooks/register.ts` behind a member of the deps object, and the hand-back says which happened with validate's own words.
- No message text, option, ledger field, store key, command answer or tool answer changes, and no existing test file is edited.
- `hooks/register.ts` is at least 9,000 bytes smaller than 706,760, and the hand-back gives its new size in bytes (`wc -c`).
- A new node test, `tests/node/cardrun.node.mjs`, imports the lib file and calls the moved code with a stand-in for `$` and a stand-in deps object; it covers at least one path of each of the two moved functions.
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-607/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2895 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2688 pass, 0 fail, Ran 2688 tests across 152 files. [109.02s] · 1.8 min · verify pass reused at merge
- Test files changed: 1 (tests/node/cardrun.node.mjs); tests added: 4
- Worker ran:
  - `node bin/typecheck.mjs .` -> exit 0.
  - `claude plugin test` -> 2688 pass, 0 fail, 152 files.
  - node suite -> 2895 pass, 0 fail.
  - red run -> I recorded it by hiding `hooks/lib/cardrun.ts` while the new test and the `hooks/register.ts` import were in place, so it shows 4 failures (the new `

## Review

Brain review (Fable 5.2): read the added lines of the diff and compared every removed line of hooks/register.ts with the new lib file. Of 149 removed lines, 36 are not word for word in hooks/lib/cardrun.ts, and each differs only by a helper reached through the deps parameter, the config or platform read through its function member, or an import the move left unused. The wrapper keeps the name and signature, so runCard is unchanged. Validate passed with the model.classify call in the lib file, the first lib file to make it. hooks/register.ts is 696,509 bytes, 10,251 smaller. One nit, not sent back: the new cardDeps line was put between the MOD-606 comment and the postDeps line it describes; the next move-out card puts each deps line under its own comment.
