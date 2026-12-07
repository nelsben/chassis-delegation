---
id: MOD-580
title: init folds into setup: the init tool leaves, setup --scaffold writes the scaffold even where a check fails, and /delegation init points there
domain: mod
tier: standard
tier_reason: Several call sites and tests in one flow, all decided in the card
status: merged
judged: 874ed1306d70e0e431e8a2b6a5659c2e23974119
patch: acd3039231b9c1996dbdf27058f0eceb59d00a7a
issue: 873
fixes: []
scope: [hooks/register.ts, hooks/lib/init.ts, tests/hooks2-init.test.ts, tests/init.test.ts, tests/background.test.ts, tests/selfcheck.sh, docs/install.md, docs/guide.md, docs/contracts.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/setup.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: claude plugin test . (tests/hooks2-init.test.ts: setup --scaffold writes the four files where a check fails; /delegation init answers the pointer line)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

Two tools and two commands scaffold a repo; init checks nothing and setup writes only when every required check holds, so a repo on a stack whose gate setup cannot detect is scaffolded only by init. Step 3.1-D of the build order folds the two into one route.

## Decided

Read first: in `hooks/register.ts`, `targetRoot`, `runInit`, `runSetup`, `SETUP_TOOL`, `INIT_TOOL`, `pathOfCall`, the `$.tool.register` calls for both tools in `session.start`, the `delegation` command's `$.command.register` call (its description and argument hint), the `command.run` hook for `delegation` (its `init` and `setup` branches) and the two `tool.call` hooks for `mcp__chassis-delegation__init` and `mcp__chassis-delegation__setup`; in `hooks/lib/init.ts`, `initPlan`, `initText` and `RESTART_NOTE`; in `tests/hooks2-init.test.ts`, the describe `5B: /delegation init and the init tool` and the MOD-45 test that ends with the `/nowhere` and `/other` init calls.

1. **The `init` tool leaves.** `INIT_TOOL`, its `$.tool.register` call and its `tool.call` hook are deleted. The registered tools are, in this order, `dispatch`, `verdict`, `card`, `setup`, `merge`, `land`, `land_plan`, `tree_import`, `tree`: nine.
2. **The setup tool takes `scaffold`.** `SETUP_TOOL.inputSchema.properties` gains `scaffold: { type: 'boolean', description: 'true: also write the scaffold (the sample card among it) where a required check fails' }`; `path` stays and `additionalProperties` stays `false`. Its description gains one last sentence: `With scaffold true it writes the scaffold, the sample card among it, even where a required check fails; it never overwrites a file.` The setup tool's hook passes `scaffold: true` on when the call's input has `scaffold === true`; anything else is false.
3. **The command takes `--scaffold`.** In `/delegation setup …`, when the first word after `setup` is `--scaffold`, scaffold is on and the rest (trimmed) is the path, as today. `/delegation setup` and `/delegation setup <path>` do what they do today.
4. **What setup does with scaffold on.**
   - Every required check holds: exactly what it does without the flag, except that the plan is `initPlan(root, existing)` with the sample card (not `{ sample: false }`), so the report also lists the sample card.
   - A required check fails: the report is setup's checks as always (the setup heading, the check lines and the tree lines), then a blank line, then what `/delegation init` prints today for that root: the full init plan with the sample card and the config template as it stands (no `scaffoldConfig`), the written and left lines, the restart note in the session's own repo only (as `runInit` passes `!target.other` today), and the local-cards line when the card folder is git-ignored. No handover lines. Nothing is written over an existing file.
5. **The heading and the note.** `initText`'s first line becomes `chassis-delegation scaffold in <root>:` (setup's own scaffold report uses it too). `RESTART_NOTE` becomes `If Claude Code says an update is pending, restart the session once before dispatching; the scaffold itself needs no re-run.`
6. **`/delegation init`.** `/delegation init` and `/delegation init <anything>` write nothing and answer exactly `init has folded into setup: /delegation setup --scaffold [path] writes the same files`.
7. **The command's register call.** The description becomes `Delegation state; "setup" checks this repo and scaffolds it; "setup --scaffold" writes the scaffold even where a check fails`. In the argument hint, `[setup [path]|init [path]|` becomes `[setup [--scaffold] [path]|`; the rest of the hint stays to the character.
8. **`targetRoot`**'s `who` parameter loses `'init'`; a refused path now reads `setup refused: path …`.
9. **Bytes.** `hooks/register.ts` is 707,749 bytes, ceiling 720,000. This card should leave it smaller or at most 500 bytes larger.

No printed line holds the word `init` but the line of point 6.

## Docs and changelog (word for word)

`docs/install.md`:

- Line 26: `` `/delegation init` is the bare scaffold. `` becomes `` `/delegation setup --scaffold` writes the scaffold even where a required check fails. ``
- Line 29: `(bare init only)` becomes `` (`--scaffold` only) ``.
- Line 35: `init puts cards under` becomes `the scaffold puts cards under`.
- Line 71: `, not by \`/delegation init\`` is deleted (the parenthesis then ends `run by \`/delegation setup\` and the \`setup\` tool)`).
- Line 80: `1. runs init (no sample card);` becomes `1. writes the scaffold (no sample card);`.

`docs/guide.md`:

- The row `` | `/delegation init [path]` | you | the bare scaffold | `` becomes `` | `/delegation setup --scaffold [path]` | you | the scaffold, the sample card among it, even where a required check fails; `/delegation init` now only points here | ``.
- The row `` | `mcp__chassis-delegation__init` | the model | `/delegation init` (optional `path`) | `` is deleted.
- In the `mcp__chassis-delegation__setup` row, `(optional \`path\`,` becomes `` (optional `path` and `scaffold`, ``.

`docs/contracts.md`:

- Line 423: `` so `/delegation init` there writes the child's own files. `` becomes `` so `/delegation setup --scaffold` there writes the child's own files. ``
- Line 453: `` `/delegation setup <path>` and `/delegation init <path>` (the tools' `path`) check `` becomes `` `/delegation setup <path>` and `/delegation setup --scaffold <path>` (the setup tool's `path`) check ``.

`tests/selfcheck.sh` line 60: `/delegation init` becomes `/delegation setup`.

`CHANGELOG.md`: add `## Unreleased` with a `### Changed` heading directly above `## 0.9.82 — 2026-12-07` (blank lines as in the sections below it), holding:

~~~
- **`init` has folded into `setup`.** The `init` tool is removed; `/delegation setup --scaffold` (the setup tool with `scaffold: true`) prints the checks and writes the same files, the sample card among them, even where a required check fails. `/delegation init` now answers one line that points there. The scaffold report's heading reads `chassis-delegation scaffold in <root>:`. (MOD-580, #873)
~~~

## Tests

- `tests/hooks2-init.test.ts` (engine; the red test is here). In the describe `5B: /delegation init and the init tool` (rename it `5B: /delegation setup --scaffold`):
  - The test `init writes the four files and says so; a second init overwrites nothing` becomes `setup --scaffold writes the four files where a check fails; a second run overwrites nothing`: same world; `expect(w.tools).not.toContain('init')` and `expect(w.tools).toHaveLength(9)`; `/delegation setup --scaffold` writes the four files with the same `wrote …` expectations and the same `.gitignore` and sample-card expectations, and its text holds a `✗ ` check line and `chassis-delegation scaffold in ${ROOT}:`; the second run is `$.tool.call({ tool: 'mcp__chassis-delegation__setup', scaffold: true })` and holds the same `left …` line and leaves `mine` as it is.
  - New: `/delegation init` and `/delegation init /other` each answer exactly the line of point 6, and no file is written (the files map is unchanged).
  - In the MOD-86 helper, `delegation('init')` becomes `delegation('setup --scaffold')`; the expectations stay.
  - In the MOD-45 test, the two `mcp__chassis-delegation__init` calls become `mcp__chassis-delegation__setup` calls with the same `path` and `scaffold: true`; the expectations stay (`is not a git checkout`; `left /other/.chassis-delegation.json (exists; never overwritten)`).
- `tests/background.test.ts` line 42: the list loses `'init'`.
- `tests/init.test.ts` line 63: the note string ends `the scaffold itself needs no re-run.`. No other change there.
- Every other test passes unchanged. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: for the red run, run the engine suite once on the folder before the source change and keep its output (the red test is an engine test), then make the change, run the node suite, `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Whether `runInit` stays as a function setup calls or is folded into `runSetup`.
- Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- `--strict` (step 3.1-A) and any other setup flag.
- The setup report's Project and target-branch lines (a later card).
- `hooks/lib/init.ts`'s file name, `initPlan`, `INIT_FILES` and the code comments that mention init elsewhere: unchanged.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- Every numbered point under Decided holds, and the Docs and changelog section is applied word for word.
- The tests named under Tests change as written there, and every other test passes unchanged.
- hooks/register.ts is smaller than 707,749 bytes or at most 500 bytes larger.
- The node suite, the typecheck and the engine suite are green.

## Testing

- Planned: claude plugin test . (tests/hooks2-init.test.ts: setup --scaffold writes the four files where a check fails; /delegation init answers the pointer line)
- Red test: failed before the change (.delegation/MOD-580/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s
- Gate node: pass · 2842 pass, 0 fail, 1561 skipped (engine tests: claude plugin test runs them) · 10 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s
- Gate test: pass · 2677 pass, 0 fail, Ran 2677 tests across 150 files. [127.25s] · 2.1 min
- Test files changed: 4 (tests/background.test.ts, tests/hooks2-init.test.ts, tests/init.test.ts, tests/selfcheck.sh); tests added: 2
- Worker ran:
  - I did not run `setup --scaffold` against a real repo; the new engine tests cover only the failing-check path, the second run through the tool, and `--scaffold` 

## Review

Brain review (Opus 5.5): the init tool and hook are gone (nine tools); setup takes scaffold and /delegation setup --scaffold [path]; a failing check with scaffold writes the init plan with the sample card and the template config; /delegation init answers the pointer line; heading and restart note reworded; docs, CHANGELOG, selfcheck and tests as carded; two extra printed lines (the /dispatch no-folder hint, the usage line) lose init per the card's rule. register.ts 706,524 (-1,225). One Sonnet attempt; review 20 confirmed, 1 unverifiable, none refuted. Gates: validate 0, node 2842, typecheck 0, engine 2677.
