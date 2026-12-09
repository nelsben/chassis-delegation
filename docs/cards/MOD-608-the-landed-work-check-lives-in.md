---
id: MOD-608
title: The landed-work check lives in hooks/lib, not hooks/register.ts
domain: mod
tier: standard
tier_reason: a move of four functions with a set pattern to follow and no behaviour change
status: merged
judged: 88277582752d4e252ca907e0651f9b337334d553
patch: dce8e6f6f2b53c7a9b9d19fe0427ee418c82866b
issue: 927
fixes: []
spike: MOD-605
scope: [hooks/register.ts, hooks/lib/retireprobe.ts, tests/node/retireprobe.node.mjs]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/node/runpath.node.mjs, tests/node/spawn.node.mjs, tests/node/cut.node.mjs, tests/node/regconst.node.mjs, tests/node/regtypes.node.mjs, tests/node/postfindings.node.mjs, tests/node/cardrun.node.mjs]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

hooks/register.ts is 696,509 bytes against a 720,000-byte ceiling. The move-out read (docs/spikes/MOD-605-findings.md, card 3) found that retireProbe and the three helpers only it calls can leave the file at low risk. This card moves them and changes no behaviour.

## Tests

- Write `tests/node/retireprobe.node.mjs` first and run the node suite before you change any source: it fails until `hooks/lib/retireprobe.ts` exists. Save that output as the red run. The runner finds every `*.node.mjs` in `tests/node` by itself; nothing registers the new file. `tests/node/postfindings.node.mjs` and `tests/node/cardrun.node.mjs` show ways to stand in for `$` and the deps object.
- These engine tests reach the moved code and must pass without an edit: `tests/landsweep.test.ts`, `tests/closed.test.ts`, `tests/merge.test.ts`, `tests/mergedverdict.test.ts`, `tests/patchid.test.ts`, `tests/landtarget.test.ts`.
- These node tests read the text of `hooks/register.ts` and must pass without an edit: `tests/node/regsize.node.mjs`, `tests/node/runpath.node.mjs`, `tests/node/spawn.node.mjs`, `tests/node/cut.node.mjs`, `tests/node/regconst.node.mjs`, `tests/node/regtypes.node.mjs`, `tests/node/postfindings.node.mjs`, `tests/node/cardrun.node.mjs`. Read the ones that could touch your move before you start.
- Run `claude plugin validate .` right after the lib file first compiles, before you finish the move.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

The design is yours. `hooks/lib/postfindings.ts`, `hooks/lib/cardrun.ts` and the `postDeps` and `cardDeps` lines in `hooks/register.ts` are the pattern to read first; `hooks/lib/hosthelp.ts` holds helpers a lib file may import directly instead of taking them as deps. List each choice you make in the hand-back as a `choice:` line. Among them:

- which helpers come in through the deps object and which the lib file imports from another `hooks/lib` file;
- the name and members of the deps type;
- where `PATCH_ARGS` is declared: left in `hooks/register.ts` and passed in, or declared in a lib file and imported where it is used;
- which of the three helpers are exported (for the test) or reached only through `retireProbe`;
- what the stand-in for `$` in the node test looks like;
- which imports of `hooks/register.ts` the move leaves unused, and that you removed them.

## Not in this card

- Any other function of `hooks/register.ts`, `patchIdOf` and the four callers included. The other move-outs in `docs/spikes/MOD-605-findings.md` are separate cards.
- Any change of behaviour, wording, option or stored value, even one that looks like a fix. Name it in the hand-back instead.
- Docs and the changelog: an internal move has no entry.
- The size ceiling in `tests/node/regsize.node.mjs`.

## Done when

- `retireProbe`, `commitPredates`, `patchOnTarget` and `cardOnRef` are declared in the new file `hooks/lib/retireprobe.ts` and their bodies are no longer in `hooks/register.ts`.
- `hooks/register.ts` keeps a function named `retireProbe` with the same parameters (defaults included) and return type as today, a short wrapper that calls the moved code, so its four callers are not edited.
- `hooks/lib/retireprobe.ts` imports nothing from `hooks/register.ts`, holds no module-level state, and takes the engine interface (`$`) as a parameter and passes it on, never stores it. A comment at the top of the file says so, in the way `hooks/lib/postfindings.ts` does.
- Every helper the moved code needs that stays in `hooks/register.ts` reaches it through one deps parameter whose type the lib file exports; `hooks/register.ts` builds that object bound to `$` per call, in the shape of `postDeps`.
- The list `PATCH_ARGS` is still declared exactly once and `patchIdOf`, which stays in `hooks/register.ts`, still uses the same list.
- The lib file contains no `$.process.run(`: it runs commands through the `run` helper it is passed.
- In `hooks/register.ts` each of the three deps lines has its own one-line comment directly above it: the MOD-606 comment sits directly above `postDeps` (today `cardDeps` sits between them), `cardDeps` gets a comment naming MOD-607 and `hooks/lib/cardrun.ts`, and the new line gets one naming this card.
- No message text, option, ledger field, store key, command answer or tool answer changes, and no existing test file is edited.
- `hooks/register.ts` is at least 6,500 bytes smaller than 696,509, and the hand-back gives its new size in bytes (`wc -c`).
- A new node test, `tests/node/retireprobe.node.mjs`, imports the lib file and calls the moved code with a stand-in for `$` and a stand-in deps object; it covers at least one path of each of the four moved functions.
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-608/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2905 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2688 pass, 0 fail, Ran 2688 tests across 152 files. [109.54s] · 1.8 min · verify pass reused at merge
- Test files changed: 1 (tests/node/retireprobe.node.mjs); tests added: 10

## Review

Brain review (Fable 5.2): read the added lines of the diff and compared every removed line of hooks/register.ts with the new lib file. Of 100 removed lines, 25 are not word for word in hooks/lib/retireprobe.ts; each differs only by a helper reached through the deps parameter, a function header that gained the deps parameter, the PATCH_ARGS declaration (now exported from the lib file and imported back for patchIdOf), a comment that moved, or two imports the move left unused. The wrapper keeps the name, parameters and defaults, so the four callers are unchanged. The three deps lines each sit under their own comment, which settles the nit from MOD-607. hooks/register.ts is 688,749 bytes, 7,760 smaller. No fixes sent back.
