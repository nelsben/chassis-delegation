---
id: MOD-609
title: The review-closing function lives in hooks/lib, not hooks/register.ts
domain: mod
tier: standard
tier_reason: a move of two functions with a set pattern to follow and no behaviour change
status: merged
judged: 5ec3cac9a0a537df5ea3da9cd76049845601bbb3
patch: 4e5c8f357964df962a7f034089d6072e545e21eb
issue: 929
fixes: []
spike: MOD-605
scope: [hooks/register.ts, hooks/lib/finalizereview.ts, tests/node/finalizereview.node.mjs]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/node/runpath.node.mjs, tests/node/spawn.node.mjs, tests/node/cut.node.mjs, tests/node/regconst.node.mjs, tests/node/regtypes.node.mjs, tests/node/postfindings.node.mjs, tests/node/cardrun.node.mjs, tests/node/retireprobe.node.mjs]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

hooks/register.ts is 688,749 bytes against a 720,000-byte ceiling. The move-out read (docs/spikes/MOD-605-findings.md, card 4) found that finalizeReview and the helper only it calls can leave the file at low risk. This card moves them and changes no behaviour.

## Tests

- Write `tests/node/finalizereview.node.mjs` first and run the node suite before you change any source: it fails until `hooks/lib/finalizereview.ts` exists. Save that output as the red run. The runner finds every `*.node.mjs` in `tests/node` by itself; nothing registers the new file. `tests/node/retireprobe.node.mjs` and `tests/node/cardrun.node.mjs` show ways to stand in for `$` and the deps object.
- These engine tests reach the moved code and must pass without an edit: `tests/review.test.ts`, `tests/hooks4-review.test.ts`, `tests/reviewrepo.test.ts`, `tests/lessonproposals.test.ts`, `tests/advisorcue.test.ts`, `tests/latehandback.test.ts`, `tests/modresume.test.ts`, `tests/owed.test.ts`, `tests/options.test.ts`.
- These node tests read the text of `hooks/register.ts` and must pass without an edit: `tests/node/regsize.node.mjs`, `tests/node/runpath.node.mjs`, `tests/node/spawn.node.mjs`, `tests/node/cut.node.mjs`, `tests/node/regconst.node.mjs`, `tests/node/regtypes.node.mjs`, `tests/node/postfindings.node.mjs`, `tests/node/cardrun.node.mjs`, `tests/node/retireprobe.node.mjs`. Read the ones that could touch your move before you start.
- Run `claude plugin validate .` right after the lib file first compiles, before you finish the move.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

The design is yours. `hooks/lib/postfindings.ts`, `hooks/lib/cardrun.ts`, `hooks/lib/retireprobe.ts` and the three deps lines beside `outsideDeps` in `hooks/register.ts` are the pattern to read first; `hooks/lib/hosthelp.ts` holds helpers a lib file may import directly instead of taking them as deps. List each choice you make in the hand-back as a `choice:` line. Among them:

- which helpers come in through the deps object and which the lib file imports from another `hooks/lib` file;
- what happens to each small module-level helper of `hooks/register.ts` the moved code reads (a const arrow such as a renderer or a lane or glyph lookup): passed in, or declared in a lib file and imported where it is used, declared once either way;
- the name and members of the deps type;
- whether `proposeLesson` is exported (for the test) or reached only through `finalizeReview`;
- what the stand-in for `$` in the node test looks like;
- which imports of `hooks/register.ts` the move leaves unused, and that you removed them.

## Not in this card

- Any other function of `hooks/register.ts`, the two callers included. The other move-outs in `docs/spikes/MOD-605-findings.md` are separate cards.
- Any change of behaviour, wording, option or stored value, even one that looks like a fix. Name it in the hand-back instead.
- Docs and the changelog: an internal move has no entry.
- The size ceiling in `tests/node/regsize.node.mjs`.

## Done when

- `finalizeReview` and `proposeLesson` are declared in the new file `hooks/lib/finalizereview.ts` and their bodies are no longer in `hooks/register.ts`.
- `hooks/register.ts` keeps a function named `finalizeReview` with the same parameters and return type as today, a short wrapper that calls the moved code, so its two callers are not edited.
- `hooks/lib/finalizereview.ts` imports nothing from `hooks/register.ts`, holds no module-level state, and takes the engine interface (`$`) as a parameter and passes it on, never stores it. A comment at the top of the file says so, in the way `hooks/lib/postfindings.ts` does.
- Every helper the moved code needs that stays in `hooks/register.ts` reaches it through one deps parameter whose type the lib file exports; `hooks/register.ts` builds that object bound to `$` per call, in the shape of `postDeps`, under its own one-line comment naming this card. The live config (`cfg`, which is reassigned during a session) is read through a function member of that object at the moment of use, never copied when the object is built.
- The lib file contains no `$.process.run(`, no `$.agent.spawn(` and no `$.state` reference.
- No message text, option, ledger field, store key, command answer or tool answer changes, and no existing test file is edited.
- `hooks/register.ts` is at least 6,000 bytes smaller than 688,749, and the hand-back gives its new size in bytes (`wc -c`).
- A new node test, `tests/node/finalizereview.node.mjs`, imports the lib file and calls the moved code with a stand-in for `$` and a stand-in deps object; it covers at least one path of each of the two moved functions.
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-609/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2911 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2688 pass, 0 fail, Ran 2688 tests across 152 files. [109.53s] · 1.8 min · verify pass reused at merge
- Test files changed: 1 (tests/node/finalizereview.node.mjs); tests added: 6
- Worker ran:
  - ran `claude plugin validate` right after the lib file first compiled -> passed
  - ran the full engine suite once in the foreground -> 2688 pass, 0 fail, no re-run needed

## Review

Brain review (Fable 5.2): read the added lines of the diff and compared every removed line of hooks/register.ts with the new lib file. Of 100 removed lines, 35 are not word for word in hooks/lib/finalizereview.ts, and every one differs only by a helper or small lookup reached through the deps parameter, the config read through its function member, a function header that gained the deps parameter, or an import the move left unused. The wrapper keeps the name and signature, so the two callers are unchanged. The lib file makes two kinds of engine call (fs.write, session.root), both made by other lib files already, and no spawn, process or state call. hooks/register.ts is 681,291 bytes, 7,458 smaller. No fixes sent back.
