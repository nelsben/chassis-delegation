---
id: MOD-464
title: "An attempt numbered past its budget prints as 'attempt 4 (budget 2)', not as the fraction 4/2; rows within the budget are unchanged"
domain: mod
tier: standard
status: merged
issue: 700
scope: [hooks/lib/attempts.ts, hooks/lib/verify.ts, hooks/lib/quiet.ts, hooks/lib/rows.ts, hooks/lib/review.ts, hooks/lib/cleanstop.ts, hooks/lib/cost.ts, hooks/lib/scheduler.ts, hooks/lib/status.ts, hooks/lib/tier.ts, hooks/lib/waitstate.ts, hooks/register.ts, CHANGELOG.md, tests/node/attemptof.node.mjs, tests/hooks2.test.ts]
forbid: [hooks/lib/version.ts, hooks/lib/storeloss.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, .claude-plugin/types/**, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/attemptof.node.mjs: attemptOf(4, 2) gives the text 4 (budget 2) and attemptOf(2, 2) gives 2/2"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #700. A verdict row read `… attempt 4/2 reviewed …`. The first number is the attempt's place on the ladder, which counts verify runs, blocked runs and failed exploring runs. The second is the budget, which does not count them (`budgetCount` in `hooks/lib/attempts.ts`). Printed as a fraction, a ladder number above the budget reads as a broken budget, and it is not one.

The change is one pure helper and the same one-line swap at each place a row prints the fraction. The scope is wide because the print sites are spread over eleven files; each edit is mechanical.

## Before you start

Read these:
- In `hooks/lib/attempts.ts`: `attemptsFor`, `budgetCount`, `nextAttempt`.
- In `hooks/lib/verify.ts`: `attemptFraction` and `verdictLine`. In `hooks/lib/quiet.ts`: `quietLine`, `reviewLine`.
- `mergeRejudged` in `hooks/lib/cleanstop.ts`: it parses `attempt <n>/<m>` out of a row.
- The assertion in `tests/hooks2.test.ts` that holds `attempt=4/3`.

## Design

1. `attemptOf(attempt, budget)` goes in `hooks/lib/attempts.ts`. It is pure:
   - `attempt <= budget`: `<attempt>/<budget>`, as today;
   - `attempt > budget`: `<attempt> (budget <budget>)`.

2. `attemptFraction` in `hooks/lib/verify.ts` keeps its verify form and uses `attemptOf` for the rest.

3. Every other place that prints `<attempt>/<budget>` after the word `attempt` prints `attemptOf` instead. Find them with a search for `attempt ${` and `attempt=${` followed by `}/${` in `hooks/register.ts` and `hooks/lib`. They are in:
   - `quiet.ts` (two rows), `rows.ts`, `review.ts` (two lines), `cost.ts`, `scheduler.ts` (two rows), `status.ts`, `tier.ts`, `waitstate.ts`;
   - `verify.ts` (the two worker messages);
   - `hooks/register.ts` (the paused row, the two `started` and `spawn prepared` lines, the `re-judging` line).

   A row within the budget is byte-for-byte today's. A site the search finds that is not in this list gets the same swap; name it in the hand-back.

4. `mergeRejudged` in `hooks/lib/cleanstop.ts` reads both forms: its pattern takes `attempt \d+/\d+` or `attempt \d+ \(budget \d+\)`.

5. `tests/hooks2.test.ts` pins `attempt=4/3` in one assertion; it becomes `attempt=4 (budget 3)`. No other test pins an attempt above its budget.

6. **CHANGELOG.md**, under `## Unreleased`, `### Fixed` (add a heading that is not there), word for word:

~~~
- **An attempt numbered past its budget prints as `attempt 4 (budget 2)`, not `4/2`.** The number is the attempt's place on the ladder, which also counts verify runs and blocked runs; rows within the budget are unchanged. (MOD-464, #700)
~~~

## Tests

`tests/node/attemptof.node.mjs` (new):
- the red test;
- `attemptOf(1, 2)` is `1/2`;
- `attemptFraction` for a verify with `counted` is unchanged, and for a build attempt above its budget gives the new form;
- `quietLine` and `reviewLine` for attempt 4 with budget 2 hold `attempt 4 (budget 2)`, and for attempt 1 with budget 2 hold `attempt 1/2`;
- `mergeRejudged` joins a prior line in the `(budget n)` form and one in the fraction form.

Run `tests/node/attemptof.node.mjs` and `tests/hooks2.test.ts` alone and `node bin/typecheck.mjs .` in the foreground.

## Left to you

- Whether a print site calls `attemptOf` directly or through `attemptFraction`.

## Not in this card

- Changing what the ladder or the budget counts.
- The ledger's `attempt` and `budget` fields: they stay numbers.
- Numbering the next attempt from the ledger after a lost record (MOD-459).

## Done when

- No row prints an attempt above its budget as a fraction.
- Every row within its budget is unchanged.
- `mergeRejudged` reads both forms.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/attemptof.node.mjs: attemptOf(4, 2) gives the text 4 (budget 2) and attemptOf(2, 2) gives 2/2
- Red test: failed before the change (.delegation/MOD-464/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 17 s · verify pass reused at merge
- Gate node: pass · 2484 pass, 0 fail, 1314 skipped (engine tests: claude plugin test runs them) · 35 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 8 s · verify pass reused at merge
- Gate test: pass · 2444 pass, 0 fail, Ran 2444 tests across 122 files. [232.02s] · 3.9 min · verify pass reused at merge
- Test files changed: 2 (tests/hooks2.test.ts, tests/node/attemptof.node.mjs); tests added: 7
- Attempts: 2

## Review

Brain review (Opus 5.5): diff read whole, over both attempts. attemptOf in attempts.ts gives "4 (budget 2)" past the budget and "n/b" otherwise. attemptFraction keeps its verify form. Every print site the card listed calls attemptOf, and mergeRejudged reads both forms. Attempt 1 was refuted: the dashboard and Work pane attempt cell (live.ts worktreeRows) still printed n/b. A brain sweep before the resume found a second missed site, the work.ts "Dispatched to" timeline line. Both were granted in one amend (scope+=hooks/lib/live.ts, hooks/lib/work.ts) and fixed in attempt 2, with node tests through worktreeRows and workActivity. A zero stays 0/b. The pane files are untouched. Existing pins of 1/3, 1/2 and 2/2 are within budget and unchanged. The corrected readLine reason is accepted, and the pattern is unchanged. Note for the owner: the Work pane truncates long text at the line end, so "4 (budget 2)" can clip in a narrow view; the pane is tabled.
