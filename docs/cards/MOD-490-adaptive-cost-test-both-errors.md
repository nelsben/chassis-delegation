---
id: MOD-490
title: "The adaptive suggestion's cost test needs a gap over two standard errors of both pairs' means, and its simulation scenarios are rates over 60 seeds instead of five chosen seeds"
domain: mod
tier: standard
status: merged
issue: 682
scope: [hooks/lib/adaptive.ts, tests/node/adaptive.node.mjs, tests/node/adaptivesim.mjs, docs/configuration.md, .claude-plugin/plugin.json, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/types/**, hooks/register.ts, hooks/lib/choice.ts, hooks/lib/explore.ts, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/adaptive.node.mjs: over MANY_SEEDS with both pairs equal in rate and in cost, suggest returns a pair for the dominant class on at most 10% of seeds"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #682. `suggest` in `hooks/lib/adaptive.ts` shows a cheaper pair when its mean usd per confirmed card is under the default pair's by more than one standard error of the candidate's own mean. That test is too weak to act on. Measured with the simulation in `tests/node/adaptivesim.mjs` over 300 seeds (201 to 500), share of seeds on which the dominant class gets a suggestion:

| scenario | today (one error, candidate only) | two errors, both pairs |
| --- | --- | --- |
| equal rate, cheaper pair (0.52 vs 0.89) | 1.000 | 1.000 |
| equal rate, equal cost | 0.300 | 0.030 |
| both pairs at a true 0.90, equal cost (rescue on) | 0.227 | 0.010 |
| both pairs at a true 0.90, cheaper pair (rescue on) | 0.850 | 0.823 |
| candidate cost 10% lower | 0.623 | 0.177 |
| 15 points lower | 0 | 0 |
| 7 points lower | 0.003 | 0.003 |

So an equal-cost pair is suggested on about three runs in ten today. The simulation's scenario (v) hides this: it runs on five seeds (110 to 114) chosen so that it holds. A suggestion is only shown today, so this was acceptable. The later cards that log and then apply a pick need a test that holds as a rate.

## Before you start

Read these, whole:
- `hooks/lib/adaptive.ts`.
- `tests/node/adaptivesim.mjs`.
- `tests/node/adaptive.node.mjs`.
- The `adaptive` row in `docs/configuration.md` and the `adaptive` entry in `.claude-plugin/plugin.json`.

## Design

1. **The cost test.** In `hooks/lib/adaptive.ts` add `export const COST_Z = 2`, with a doc comment that says: the gap must exceed this many standard errors of the difference of the two means, and cards are not paired (a card runs on one pair only), so a paired test is not possible.

   In `suggest`, the cost line becomes: the candidate qualifies only when the default pair's `usdSe` is defined and

~~~
d.usdPerConfirmed - s.usdPerConfirmed > COST_Z * Math.sqrt(s.usdSe ** 2 + d.usdSe ** 2)
~~~

   A default pair with no defined `usdSe` (fewer than two confirmed cards) gives no suggestion. Nothing else in `suggest` changes: the 20-card floor, the Wilson bound, the 5-point tolerance, the last-10 rule and "the cheapest qualifying pair" stay. `suggestionLine` is unchanged.

   Update the file's header comment and `suggest`'s doc comment to the new rule.

2. **The simulation, `tests/node/adaptivesim.mjs`.** Remove `SEEDS` and the comment that explains how it was chosen. Add `export const FEW_SEEDS = MANY_SEEDS.slice(0, 5)` for the two structural tests in item 3. `simulate` and every other export are unchanged.

3. **The scenarios, `tests/node/adaptive.node.mjs`.** Every scenario that looped over `SEEDS` becomes a rate over `MANY_SEEDS`, for the dominant class at the last card:

   | scenario | assertion |
   | --- | --- |
   | (i) equal rate, cheaper pair | `CHEAP` on at least 95% of seeds; no seed names another pair; the four minor classes give none on every seed |
   | (ii) 15 points lower | none on every seed |
   | (iii) 7 points lower | a pair on at most 5% of seeds. The "within 3 points of always-default" branch is deleted: it cannot hold, since 7 points on a 0.9 share is 6.3 points |
   | (iv) drop after card 150 | deleted: the many-seed test "a 20-point drop after card 150 is withdrawn…" already is this scenario as a rate |
   | (v) equal rate and cost | a pair on at most 10% of seeds (the red test). The existing many-seed assertion `costHit / MANY_SEEDS.length` at most 0.45 becomes at most 0.10 |
   | (vi) rescue accounting | unchanged in what it checks, run on `FEW_SEEDS` (it checks each card's usd, not a rate) |
   | (vii) 50 points lower, rescued | none on every seed |
   | (viii) two candidates | unchanged, run on `FEW_SEEDS` if it used `SEEDS` |
   | new: both pairs at a true 0.90, equal cost, rescue on | a pair on at most 10% of seeds |
   | new: the default at 0.90 and the cheaper pair at 0.75, no rescue | none on every seed |

   Keep the describe titles; change a test's title where its wording no longer fits.

4. **The hand-built ledgers**, same file:
   - The test "the cost gap must exceed one standard error of the candidate's own mean" is retitled for the new rule and its numbers changed so that it checks both sides of the new threshold.
   - Add a case whose gap is above one combined standard error and below two: none.
   - Add a case whose default pair has one confirmed card: none.
   - Fix any other hand-built case that passed only under the old rule by widening its cost gap, not by loosening the rule.

5. **The two descriptions of the rule.**
   - `docs/configuration.md`, the `adaptive` row: replace "is under the default's by more than one standard error of its own mean" with "is under the default's by more than two standard errors of the difference of the two means".
   - `.claude-plugin/plugin.json`, the `adaptive` entry's `description`: replace "by more than one standard error" with "by more than two standard errors of the difference of the two means". Change nothing else in that file.

6. **CHANGELOG.md**, under `## Unreleased`, `### Changed`, word for word:

~~~
- **The adaptive suggestion needs a clearer cost gap.** A cheaper pair is suggested only when its mean cost per confirmed card is under the default's by more than two standard errors of the difference; an equal-cost pair was suggested on about three runs in ten before, and is on about three in a hundred now. (MOD-490, #682)
~~~

## Tests

All in `tests/node/adaptive.node.mjs`, as items 3 and 4 say. Run that file alone in the foreground, and `node bin/typecheck.mjs .`. The file runs the simulation over 60 seeds several times: say in the hand-back how long it took, and if it is over 20 seconds, reuse one simulation per seed across the scenarios that share its parameters.

## Left to you

- The exact numbers of the hand-built cases in item 4.
- Whether scenarios that share parameters share one simulation run.

## Not in this card

- The withdrawal rule (any failure in the last 10).
- A Beta posterior in place of the Wilson bound.
- Logging or applying a pick: the next two adaptive cards.
- `tests/node/adaptive-replay.mjs`.

## Done when

- `suggest` uses the two-error test on both pairs' standard errors, through `COST_Z`.
- No test reads seeds 110 to 114, and scenarios (i), (ii), (iii), (v) and (vii) are rates over `MANY_SEEDS`.
- The docs row, the option's description and the CHANGELOG line are in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/adaptive.node.mjs: over MANY_SEEDS with both pairs equal in rate and in cost, suggest returns a pair for the dominant class on at most 10% of seeds
- Red test: failed before the change (.delegation/MOD-490/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 10 s · verify pass reused at merge
- Gate node: pass · 2504 pass, 0 fail, 1318 skipped (engine tests: claude plugin test runs them) · 21 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 4 s · verify pass reused at merge
- Gate test: pass · 2448 pass, 0 fail, Ran 2448 tests across 132 files. [166.08s] · 2.8 min · verify pass reused at merge
- Test files changed: 2 (tests/node/adaptive.node.mjs, tests/node/adaptivesim.mjs); tests added: 10
- Worker ran:
  - ran the stashed old source against the new tests -> the red-test scenarios (v), the 0.90 equal-cost case and (vii) fail (0.3, 0.217 and 4 seeds respectively), a

## Review

Brain review (Opus 5.5): source diff read whole, tests read through the review. suggest now needs the default pair's usdSe and a gap over COST_Z (2) times sqrt(se_candidate^2 + se_default^2). The guard on usdSe is redundant with usdPerConfirmed (statsOf sets both) but kept as the card says. COST_Z's doc comment says why the test is unpaired. The simulation scenarios are now rates over MANY_SEEDS; (iv) and (iii)'s within-3-points branch are deleted, as the card's table says, and SEEDS gives way to FEW_SEEDS for (vi). The red test failed on the old rule (0.30 against at most 0.10). The configuration row, the plugin.json description and the CHANGELOG line carry the new wording. One worker choice is noted, not a defect: the many-seed drop test's floor for "had a suggestion at card 150" falls from 0.95 to 0.7, because the stricter rule fires on about 0.85 of seeds there; the "withdrawn within 30 cards" floor stays 0.9. The review's one misreported row ((viii) never used seeds) is minor. This does not touch the MOD-467 eligible finding, which stays open.
