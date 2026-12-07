---
id: MOD-468
title: "The frontier advisor split ends: a card with no advisor field gets the rule none on every tier, and the spend docs say which model and effort to run the brain on"
domain: mod
tier: standard
status: merged
issue: 667
scope: [hooks/lib/advisor.ts, hooks/lib/card.ts, docs/guide.md, docs/spend.md, CHANGELOG.md, tests/node/advisor.node.mjs, tests/advisorrule.test.ts]
forbid: [hooks/register.ts, hooks/lib/dispatch.ts, hooks/lib/version.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/explore.ts, hooks/lib/regtypes.ts, hooks/lib/attempts.ts, hooks/templates/**, hooks/types/**, bin/**, README.md, docs/upgrading.md, docs/configuration.md, .claude-plugin/**, docs/cards/**, docs/spikes/**, tests/harness.ts, tests/node/regsize.node.mjs, tests/node/advisorreport.node.mjs, tests/fixtures/**]
red_test: "tests/node/advisor.node.mjs: advisorRuleOf('frontier', undefined, id) gives { rule: 'none', source: 'tier' } for ten different ids"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #667. Since MOD-366 a frontier card with no `advisor:` field is split in half by its id: half get the rule `once` (the worker may call the session's advisor once, before it changes a file), half get `none`. The split was a trial so the two halves could be compared. The comparison is now read and the call did not pay for itself, so the split ends.

The docs also say nothing about which model to run the brain seat on, though the brain is most of a session's spend and the project has measured both seats.

## Decided

The read (7 December 2026, twelve ledgers, split rows only):

| Rule | Attempts | First attempt consistent | Usd | Usd per consistent card |
| --- | --- | --- | --- | --- |
| `none` | 170 | 74 of 115 (64%) | 869.96 | 10.23 |
| `once` | 168 | 70 of 115 (61%) | 1078.78 | 13.16 |

Both lines have 20 attempts or more and `once` is not ahead on either measure. So: every card with no `advisor:` field gets `none`, whatever its tier.

The brain seat over the same ledgers: Opus at high effort 997 cards, 69% consistent on the first attempt, $2.44 a merged card; the top model at medium effort 143 cards, 79%, $3.15; the top model at high effort 161 cards, 66%, $5.32.

What exists (read first):

- In `hooks/lib/advisor.ts`: `advisorRuleOf`, `advisorRuleLine` and the comment above them.
- In `hooks/lib/card.ts`: the `advisor` property of the card tool's input (its `description`).
- In `docs/guide.md`: the `advisor:` line of the card example (search `advisor: once`), and the section `### Advisor use across sessions`, down to the paragraph that starts ``Read `rules` by tier``.
- In `docs/spend.md`: the section `## The brain's spend`.

The rule:

1. `advisorRuleOf`: any card whose field is not one of the two words returns `{ rule: 'none', source: 'tier' }`, whatever the tier. The `tier` parameter stays in the signature (callers pass it) and is unused; name it `_tier`. The `task` parameter stays too, as `_task`. The `fnv1a32` draw goes, and its import. The return type becomes `'card' | 'tier'`. The doc comment says: the card's own word when it is one of the two, else `none`.
2. The record and row types that carry `advisorRuleSource?: 'card' | 'split'` are not in scope and stay: old ledger rows carry `split`. `hooks/register.ts` is not in scope and needs no change: it writes the source only when it is not `tier`.
3. `hooks/lib/card.ts`, the `advisor` description becomes, word for word:

~~~
Whether the worker may call the session's advisor: none, or once before it changes any file. Absent: none. Set once to let this card's worker call it.
~~~

4. `docs/guide.md`, the comment on the card example's `advisor:` line becomes, word for word:

~~~
# optional: none | once; whether the worker may call the session's advisor, once before it changes any file. Absent: none, for every tier
~~~

5. `docs/guide.md`, in the paragraph that starts `The brief carries one`: the bracket ``(with `advisorRuleSource` `card` or `split` when the tier did not decide)`` becomes ``(with `advisorRuleSource` `card` when the card's own word decided; rows written before MOD-468 may carry `split`)``.
6. `docs/guide.md`, a new paragraph directly after the one that starts ``Read `rules` by tier``, word for word:

~~~
Until MOD-468 a frontier card with no `advisor:` field was split in half by its id, `once` or `none`, so the two could be compared; those rows carry `advisorRuleSource: split`. The comparison is closed: the call did not pay for itself, so a card with no `advisor:` field now gets `none` on every tier. Set `advisor: once` on a card to allow the call.
~~~

The brain seat:

- `docs/spend.md`, section `## The brain's spend`: one new bullet at the end of the bullet list, word for word:

~~~
- **Which model for the brain.** Run the brain on the top model at medium effort, or on Opus at high effort. In this project's own sessions the two seats cost $3.15 and $2.44 per merged card. Do not run the top model at high effort for routine dispatch, verdict and merge steps: it costs more and the cards pass no more often.
~~~

The changelog:

- `CHANGELOG.md`, under `## Unreleased`, `### Changed`, word for word:

~~~
- **No worker calls the advisor unless its card says `advisor: once`.** The trial that split frontier cards in half by id is over. The spend docs now say which model and effort to run the brain on. (MOD-468, #667)
~~~

The tests:

- `tests/node/advisor.node.mjs`: the test `a frontier card is split by its id, the same answer every time` is replaced by the red test (ids `T-1` to `T-10`, and an empty-string field gives the same). The test `of T-1 to T-200 on a frontier card, 80 to 120 draw once` is removed: there is no draw. Both are named here. The tests of the card's own word and of the other tiers stay as they are.
- `tests/advisorrule.test.ts`: the test `two frontier cards whose ids draw differently: one once, one none, both split` is replaced by one frontier card with no `advisor:` field: its brief carries `advisorRuleLine('none')` once, and its spawn row has `advisorRule: 'none'` and no `advisorRuleSource`.

## Left to you

- Whether the `draw` and `drawOf` helpers in the two test files, and the `fnv1a32` import in `tests/advisorrule.test.ts`, go with the tests that used them.

## Not in this card

- `bin/advisor.mjs` and its `rules` and `cues` output, and its fixtures and tests (`tests/node/advisorreport.node.mjs`, `tests/fixtures/**`): old rows still carry `split` and the report still reads them.
- The brain's own advisor line (`brainAdvisorLine`) and the advisor cues.
- `hooks/lib/explore.ts`: `fnv1a32` stays there for the exploratory draw.
- `docs/upgrading.md`: the release card carries the sentence.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms).

## Done when

- The red test passes: a frontier card with no `advisor:` field gets `none` with the source `tier`, the same for every id.
- `tests/advisorrule.test.ts` holds the replaced test described under Decided, and every other test in it passes unchanged.
- `hooks/lib/card.ts`, `docs/guide.md` (three places), `docs/spend.md` and `CHANGELOG.md` hold the texts given under Decided. No other line of `docs/spend.md` or `CHANGELOG.md` changes.
- No existing test is deleted, weakened or inverted except the three this card names (two in `tests/node/advisor.node.mjs`, one in `tests/advisorrule.test.ts`). If another test fails because a frontier card it dispatches now gets `none`, stop and send an amend that names the test and its file.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/advisor.node.mjs: advisorRuleOf('frontier', undefined, id) gives { rule: 'none', source: 'tier' } for ten different ids
- Red test: failed before the change (.delegation/MOD-468/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2676 pass, 0 fail, 1503 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2620 pass, 0 fail, Ran 2620 tests across 143 files. [103.35s] · 1.7 min · verify pass reused at merge
- Test files changed: 2 (tests/advisorrule.test.ts, tests/node/advisor.node.mjs); tests added: 2
- Worker ran:
  - node suite run before and after the change -> red before (1 fail, the frontier case), 2676 pass 0 fail after.
  - claude plugin validate -> passed.
  - node bin/typecheck.mjs . -> exit 0.
  - claude plugin test on the worktree -> 2620 pass, 0 fail.

## Review

Brain review (Fable 5.2): read every changed line at 0444842. advisorRuleOf now returns the card's own word when it is none or once and none with source tier otherwise, on every tier; the id draw and its import are gone; the record types that carry split stay for old rows and hooks/register.ts is untouched. The card tool's advisor description, the three guide.md places, the spend.md bullet and the changelog entry are word for word as the card gives them. The three named tests were replaced or removed and no other test changed. Rows chosen from the 7 December 2026 read: none 74 of 115 first attempts consistent at $10.23 a consistent card, once 70 of 115 at $13.16. One exploratory Haiku attempt; review 14 confirmed, none refuted. Gates: validate 0, node 2676, typecheck 0, engine 2620.
