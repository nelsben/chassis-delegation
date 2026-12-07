---
id: MOD-574
title: The brief's gate line says how to run a long gate
domain: mod
tier: economy
tier_reason: one template sentence replaced three times plus an additions-only node test
status: merged
judged: 466c198d6dfe81f3346f021cf26fa7ed21eb3594
patch: 7dd86adda2c14d504d93fc0b1bcb443cc076413a
issue: 856
fixes: []
scope: [hooks/templates/brief.md, tests/node/templates.node.mjs, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, docs/cards/**, hooks/register.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 3
---
## Why

A worker running a gate in the foreground keeps the default command timeout, so a long gate times out or gets pushed to the background with no plan. Ben agreed W-4 (2026-12-07): the brief says a foreground gate may take a timeout up to 10 minutes, and a longer one runs in the background with the worker woken when it ends.

## Decided

Read first: the three `- Gate:` lines of `hooks/templates/brief.md` (the `{{#worktree}}`, `{{#none}}` and `{{#here}}` variants); the describe `MOD-306: the gate line tells the worker to run the gate in the foreground, in all three modes` in `tests/node/templates.node.mjs`.

1. In each of the three gate lines, the text `Run it in the foreground (not run_in_background);` becomes:

   ~~~
   Run it in the foreground (not run_in_background), with the command's timeout raised to cover it (up to 10 minutes); a gate that runs longer is started in the background, and you end your message and are woken when it ends;
   ~~~

   The text before and after it in each line stays to the character. If any of the three lines does not hold that text exactly once, stop and say so in the report.
2. Nothing else in the template changes. The sentence `Keep any foreground wait under 5 minutes; kill what hangs.` stays. The refusal of a backgrounded engine suite stays as it is.

## Docs and changelog (word for word)

`CHANGELOG.md`, under `## Unreleased`, `### Changed`, after the entries that are there:

~~~
- **The brief says how to run a long gate.** The gate sentence now tells a worker to raise the command's timeout for a gate of up to ten minutes, and to start a longer one in the background and wait for it. (MOD-574, #856)
~~~

## Tests

- `tests/node/templates.node.mjs` (the red test is here), additions only: a new describe `MOD-574: the gate line says how to run a long gate` with one test per mode (`worktree`, `none`, `here`), each checking that `renderSections(read('hooks/templates/brief.md'), <mode>)` includes `with the command's timeout raised to cover it (up to 10 minutes); a gate that runs longer is started in the background, and you end your message and are woken when it ends;`, and one test that the template text holds `Run it in the foreground (not run_in_background);` zero times.
- Expected to pass unchanged: the `MOD-306` describe (its text `Run it in the foreground (not run_in_background)` is still in each line) and every other test. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Nothing. Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- A repo's own brief template: it keeps its own words.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- Each of the three gate lines in hooks/templates/brief.md carries the new sentence in place of `Run it in the foreground (not run_in_background);`, the rest of each line unchanged
- The CHANGELOG entry is under Unreleased / Changed word for word
- tests/node/templates.node.mjs has the MOD-574 describe; the MOD-306 describe passes unchanged

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-574/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 2824 pass, 0 fail, 1558 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2674 pass, 0 fail, Ran 2674 tests across 150 files. [158.45s] · 2.6 min · verify pass reused at merge
- Test files changed: 1 (tests/node/templates.node.mjs); tests added: 4

## Review

Brain review (Opus 5.5): the diff matches the card. Each of the three gate lines swaps the one sentence and the rest of each line is unchanged. The CHANGELOG entry is under Unreleased / Changed word for word, and the MOD-574 node describe is additions only, with MOD-306 unchanged. The hand-back carried only the report line and `choice: none`, which is thin but meets the contract. The hygiene scan is clean. Review: 8 confirmed, 0 refuted.
