---
id: MOD-572
title: The verdict row's seen counts the worker's background starts
domain: mod
tier: economy
tier_reason: one optional field in a pure function, every line given
status: merged
judged: 66ae8d124505ed2a4b39cebcf38a304b77e1ebb1
patch: b993b07a9505fe9954e2bbb0fa64f2a8851cedee
issue: 854
fixes: []
scope: [hooks/lib/steps.ts, docs/internals.md, CHANGELOG.md, tests/node/steps.node.mjs, tests/steps.test.ts]
forbid: [hooks/register.ts, tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 3
---
## Why

The wait rule of MOD-570 holds a turn end after a background start as a wait. The number that says whether it works is the count of no-report verdicts whose worker had started background work, and the verdict row does not record it yet.

## Decided

Read first: `Seen`, `seenOf` and the `background` field of `StepRecord` in `hooks/lib/steps.ts` (MOD-570 added the field: the count of background starts the tool-call hook saw in this attempt, absent at zero); the paragraph that starts `- MOD-543: a verdict line carries` in `docs/internals.md`.

1. **`Seen`** gains an optional `background?: number`.
2. **`seenOf`** adds `background: r.background` only when `r.background` is above zero, placed after `outside` and before `partial`. Every record with no background start gives the same object as today, so every row and test that compares `seen` whole stays as it is.
3. **Nothing else changes in `hooks/register.ts`.** The verdict row already writes `seenOf` of the record.

## Docs and changelog (word for word)

`docs/internals.md`, in the paragraph that starts `- MOD-543: a verdict line carries`, directly after the sentence that ends `(nothing is refused).` add, after one space:

~~~
`background` (MOD-572) is the count of background starts: a Bash call with `run_in_background`, a Monitor call, or a Bash call whose result says it was moved to the background, none of them refused or failed; it is there only when above zero.
~~~

`CHANGELOG.md`, under `## Unreleased`, `### Added`, after the entries that are there:

~~~
- **The verdict row's `seen` counts the worker's background starts.** `seen.background` is the number of background commands and monitors the worker started in the attempt, written only when above zero. (MOD-572, #854)
~~~

## Tests

- `tests/node/steps.node.mjs` (the red test is here), additions only: `seenOf` of a record made by `stepAfter` with two calls that carry `background: true` has `background` 2 and the other seven counts as given; `seenOf` of a record with no background call has no `background` key (`not.toHaveProperty`); with `partial` and a background count, both keys are there.
- `tests/steps.test.ts`, one new test in the describe `MOD-543: the verdict row records what the hook saw`: the worker makes the calls of `SENT` plus one `{ tool: 'Bash', command: 'npm test', run_in_background: true }`, then hands back `REPORT`: the row's `seen` equals `{ ...SEEN, calls: 10, shell: 6, background: 1 }`. If `gateRuns` also moves because `npm test` reads as a gate run in that world, use the command `sleep 30` instead and say so in the hand-back.
- Expected to pass unchanged: every other test of `tests/steps.test.ts` and `tests/node/steps.node.mjs` (the line comparing `seenOf` whole included), `tests/closed.test.ts`, `tests/node/gatenotes.node.mjs`, `tests/waitstate.test.ts`. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Nothing beyond the wording of the test titles. Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- Any read or report of `seen.background` (the scorecard, `/delegation`): later, after rows exist.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- Seen and seenOf in hooks/lib/steps.ts carry background only when above zero
- tests/node/steps.node.mjs and tests/steps.test.ts gain the tests the card names and pass
- docs/internals.md and CHANGELOG.md carry the text of the card word for word
- No existing test is deleted, weakened or inverted
- The gates pass: validate, node, typecheck, test

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-572/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 15 s
- Gate node: pass · 2816 pass, 0 fail, 1556 skipped (engine tests: claude plugin test runs them) · 30 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 10 s
- Gate test: pass · 2672 pass, 0 fail, Ran 2672 tests across 150 files. [144.34s] · 3.9 min
- Test files changed: 2 (tests/node/steps.node.mjs, tests/steps.test.ts); tests added: 2
- Worker ran:
  - node suite -> 2816 pass, 0 fail (after the matcher change).
  - engine test on the new engine test -> passed (MOD-543 verdict row background test).

## Review

Brain review (Opus 5.5): the diff matches the card. Seen gains background?: number, and seenOf writes it only when above zero, after outside and before partial. stepAfter already sets the count only on a background call. The internals.md sentence and the CHANGELOG Added entry carry the card's words. The node negative check uses `in`, because the kit has no toHaveProperty; that is a fair choice. register.ts is untouched. The hygiene scan is clean. Review: 13 confirmed, 0 refuted, 2 unverifiable (edit order, push state).
