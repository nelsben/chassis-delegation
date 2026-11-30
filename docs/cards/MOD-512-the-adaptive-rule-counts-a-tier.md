---
id: MOD-512
title: The adaptive rule counts a tier-down exploratory card in its evidence, whatever tier it ran on
domain: mod
tier: economy
tier_reason: One condition in one pure function plus one hand-built node test; the existing helpers are the template
status: merged
issue: 729
fixes: [MOD-275]
scope: [hooks/lib/adaptive.ts, tests/node/adaptive.node.mjs, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/**, hooks/register.ts, hooks/lib/choice.ts, hooks/lib/explore.ts, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts, tests/node/adaptivesim.mjs]
red_test: tests/node/adaptive.node.mjs: suggest over default sonnet/medium standard-tier cards and explored tier-down rows (tier economy, explore true, exploreFrom sonnet/medium, haiku/medium) that pass and cost less gives haiku/medium
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 4
---
## Why

Issue #729. `eligible` in `hooks/lib/adaptive.ts` keeps a card only when its first row's tier is standard or frontier. A tier-down exploratory card runs on tier `economy`, so it is dropped: in this repo's ledger, 44 of 45 exploratory cards never reach the test, and no tier-down pair can ever be suggested. The MOD-467 spike found it (docs/spikes/MOD-467-findings.md, Q1 and Decisions). The tests missed it because the hand-built ledger gives explored rows tier `standard`.

Design. Read `eligible` and `suggest` in `hooks/lib/adaptive.ts`, `cardOutcomes` and `CardOutcome` in `hooks/lib/choice.ts` (read only), and the `MOD-275: the suggestion function, on hand-built ledgers` block in `tests/node/adaptive.node.mjs` (the `row`, `explored` and `ledger` helpers).
1. In `eligible`, skip the tier check when `c.explored` is true. The draw already required a standard or frontier card, so the tier an explored card then ran on says nothing about eligibility. The effortSource and reason checks stay as they are for every card. Update the doc comment to say why.
2. Nothing else in `suggest`, `statsOf` or the cost test changes.
3. CHANGELOG.md, under `## Unreleased`, `### Fixed`, word for word: `- **The adaptive rule sees tier-down exploratory cards.** An exploratory card that ran one tier down was left out of the evidence because it ran on the economy tier, so no tier-down pair could be suggested. (#729)`

Tests, in `tests/node/adaptive.node.mjs` inside the hand-built block:
- the red test: a ledger of default `sonnet/medium` cards on tier `standard` and explored cards with `tier: 'economy'`, alias `haiku`, effort `medium`, `explore: true`, `exploreFrom: 'sonnet/medium'`, all passing and cheaper by a clear gap, gives `haiku/medium`;
- the same rows with `explore` removed from the economy rows give none (an economy card that did not explore stays out);
- the existing test that maps every row to tier `economy` still gives none, unchanged.
Run that file alone (`node tests/node/run.mjs tests/node/adaptive.node.mjs` or the repo's usual form) and `node bin/typecheck.mjs .`, in the foreground.

Left to the worker: the cost numbers in the new ledger, and helper names.

Not in this card: the 30-card explore cap (`hooks/lib/explore.ts`), the rescued-rate issue (an explored card counts confirmed when a later attempt rescues it), and `docs/configuration.md`, which already says the evidence is the cards eligible to explore.

## Done when

- `eligible` keeps an explored card whatever its first row's tier, and still drops a non-explored card on a tier other than standard or frontier.
- The red test passes and failed before the change.
- The existing economy-tier test passes unchanged.
- The CHANGELOG line is in, word for word.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/adaptive.node.mjs: suggest over default sonnet/medium standard-tier cards and explored tier-down rows (tier economy, explore true, exploreFrom sonnet/medium, haiku/medium) that pass and cost less gives haiku/medium
- Red test: failed before the change (.delegation/MOD-512/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2514 pass, 0 fail, 1322 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2452 pass, 0 fail, Ran 2452 tests across 133 files. [88.01s] · 88 s · verify pass reused at merge
- Test files changed: 1 (tests/node/adaptive.node.mjs); tests added: 1
- Worker ran:
  - none beyond the gate.

## Review

Brain review (Opus 5.5): diff read whole. eligible now skips only the tier check for an explored card (`!c.explored && …`); the effortSource and reason checks still apply to every card, and the doc comment says why. The new test builds real tier-down rows (tier economy, haiku/medium, explore true, exploreFrom sonnet/medium) and gets haiku/medium; the same rows without explore give none. The existing all-economy test is unchanged and still gives none, because the default pair's cards drop out. Red: 1 fail before the change. The CHANGELOG line is word for word. The one misreported row (90 s against 88 s) is rounding. This also feeds MOD-491's wouldApply log, which now sees tier-down evidence. Not in this card: the 30-card explore cap and the rate that hides a rescued first attempt, both left open as MOD-467 found.
