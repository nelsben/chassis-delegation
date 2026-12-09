---
id: MOD-606
title: The debrief-post function lives in hooks/lib, not hooks/register.ts
domain: mod
tier: standard
tier_reason: a move of three functions with a set pattern to follow and no behaviour change
status: merged
judged: 15fca8eb0c4ae2e357d2b8104555e96880e7c623
patch: 6c89816824740e7ea384ec966adcd39ccce42742
issue: 922
fixes: []
spike: MOD-605
scope: [hooks/register.ts, hooks/lib/postfindings.ts, tests/node/postfindings.node.mjs]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/node/runpath.node.mjs, tests/node/spawn.node.mjs, tests/node/cut.node.mjs, tests/node/regconst.node.mjs, tests/node/regtypes.node.mjs]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

hooks/register.ts is 715,646 bytes against a 720,000-byte ceiling, so the next feature has no room. The move-out read (docs/spikes/MOD-605-findings.md, card 1) found that postCore and its two private helpers can leave the file at low risk. This card moves them and changes no behaviour.

## Tests

- Write `tests/node/postfindings.node.mjs` first and run the node suite: it fails until `hooks/lib/postfindings.ts` exists. That is the red run. The runner finds every `*.node.mjs` in `tests/node` by itself; nothing registers the new file.
- These engine tests reach the moved code and must pass without an edit: `tests/hooks3-debrief.test.ts`, `tests/hooks4-lanes.test.ts`, `tests/options.test.ts`, `tests/debriefdir.test.ts`, `tests/notes.test.ts`.
- These node tests read the text of `hooks/register.ts` and must pass without an edit: `tests/node/regsize.node.mjs`, `tests/node/runpath.node.mjs`, `tests/node/spawn.node.mjs`, `tests/node/cut.node.mjs`, `tests/node/regconst.node.mjs`, `tests/node/regtypes.node.mjs`. Read the ones that could touch your move before you start.
- Run `claude plugin validate .` right after the lib file first compiles, before you finish the move: validate reads which engine calls a file makes, and a refusal there changes the design.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

The design is yours. `hooks/lib/outside.ts` and the `outsideDeps` line in `hooks/register.ts` are the pattern to read first; `hooks/lib/hosthelp.ts` holds helpers a lib file may import directly instead of taking them as deps. List each choice you make in the hand-back as a `choice:` line. Among them:

- which helpers come in through the deps object and which the lib file imports from another `hooks/lib` file;
- the name and members of the deps type, and where in `hooks/register.ts` the object is built;
- whether `findFindings` and `proposalsOf` are exported (for the test) or reached only through `postCore`;
- what the stand-in for `$` in the node test looks like.

## Not in this card

- Any other function of `hooks/register.ts`. The other move-outs in `docs/spikes/MOD-605-findings.md` are separate cards.
- Any change of behaviour, wording, option or stored value, even one that looks like a fix. Name it in the hand-back instead.
- Docs and the changelog: an internal move has no entry.
- The size ceiling in `tests/node/regsize.node.mjs`.

## Done when

- `postCore`, `findFindings` and `proposalsOf` are declared in the new file `hooks/lib/postfindings.ts` and their bodies are no longer in `hooks/register.ts`.
- `hooks/register.ts` keeps a function named `postCore` with the same parameters and return type as today, a short wrapper that calls the moved code, so its three callers are not edited.
- `hooks/lib/postfindings.ts` imports nothing from `hooks/register.ts`, holds no module-level state, and takes the engine interface (`$`) as a parameter and passes it on, never stores it. A comment at the top of the file says so, in the way `hooks/lib/outside.ts` does.
- Every helper the moved code needs that stays in `hooks/register.ts` reaches it through one deps parameter whose type the lib file exports; `hooks/register.ts` builds that object bound to `$` per call, in the shape of `outsideDeps`. The live config (`cfg`, which is reassigned during a session) is read through a getter member of that object, never copied at build time.
- The lib file contains no `$.process.run(`: it runs commands through the `run` helper it is passed.
- No message text, option, ledger field, store key, command answer or tool answer changes, and no existing test file is edited.
- `hooks/register.ts` is at least 8,000 bytes smaller than 715,646, and the hand-back gives its new size in bytes (`wc -c`).
- A new node test, `tests/node/postfindings.node.mjs`, imports the lib file and calls the moved code with a stand-in for `$` and a stand-in deps object; it covers at least one path of each of the three moved functions.
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-606/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2891 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2688 pass, 0 fail, Ran 2688 tests across 152 files. [115.46s] · 1.9 min · verify pass reused at merge
- Test files changed: 1 (tests/node/postfindings.node.mjs); tests added: 15
- Worker ran:
  - node suite before the move -> failed at import because `hooks/lib/postfindings.ts` did not exist (red-1.txt)
  - `claude plugin validate` right after the lib file compiled, as the card asked -> passed

## Review

Brain review (Fable 5.2): read the added lines of the diff and compared every removed line of hooks/register.ts with the new lib file. The 122 removed lines appear word for word in hooks/lib/postfindings.ts except 19, and each of those differs only by a helper reached through the deps parameter or the config read through its getter. The wrapper keeps the name and signature, so the three callers are unchanged. The lib file makes two kinds of engine call (fs.write, session.root), both already made by other lib files. hooks/register.ts is 706,760 bytes, 8,886 smaller. One hand-back sentence overstated the node test (it covers at least one path of each function, as the card asked, not every path); the work itself is as carded. No fixes sent back.
