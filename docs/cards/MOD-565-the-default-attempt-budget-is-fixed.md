---
id: MOD-565
title: The default attempt budget is fixed at 2
domain: mod
tier: standard
tier_reason: A removal with one fixed value and a mechanical rule for the test fallout; no design left
status: merged
judged: 200dfbc60bf700cd507d6d45198321a508e508e2
patch: 56fcd10740136716b50e217e53cb184ed774701e
issue: 842
fixes: []
scope: [.claude-plugin/plugin.json, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/lib/regconst.ts, hooks/lib/configcmd.ts, hooks/lib/configeff.ts, hooks/register.ts, tests/**, docs/configuration.md, docs/guide.md, docs/contracts.md, docs/evidence.md, CHANGELOG.md]
forbid: [tests/harness.ts, tests/node/regsize.node.mjs, tests/fixtures/BE-101-the-rate-ladder-loads-the-current-tables.md, hooks/lib/brief.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/types/**, bin/**, hooks/templates/**, docs/cards/**]
red_test: node --test tests/node/configtable.node.mjs (fails once the manifest entry is deleted and the table row is still there)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 15
---
## Why

Step 1.9 of the option clean-up: `defaultBudget` is fixed and leaves the manifest and the code. The owner agreed the fixed value is 2, not the old built-in 3, so a card or brief with no valid budget line now gets two attempts. Many tests rely on the old 3 through fixtures with no budget line, so this card also says how each such test is repaired.

## Decided

Read first: the config read in `hooks/register.ts` (the line `const budget = typeof o.defaultBudget === 'number' …` and the `defaultBudget: budget,` line under it), every `cfg.defaultBudget` in that file, `parseBudget` and `budgetWarning` in `hooks/lib/brief.ts` (read only; the file is forbidden and does not change), `hooks/lib/regconst.ts`, and `tests/fixtures/sample-card.ts`.

1. **The value.** `hooks/lib/regconst.ts` gains `export const DEFAULT_BUDGET = 2` with a one-line doc comment: the attempts for a task whose card or brief names no valid budget. Nothing else in that file changes.
2. **The option leaves.** Its entry leaves `.claude-plugin/plugin.json`, its row leaves `hooks/lib/configtable.ts`, its field leaves the `Config` type in `hooks/lib/regtypes.ts`. In `hooks/register.ts` the two lines of the config read named above go, and every `cfg.defaultBudget` becomes `DEFAULT_BUDGET`, added to the existing import from `./lib/regconst`. There are twelve; grep to be sure none is left.
3. **Two leftovers.** In `hooks/lib/configcmd.ts` the `case 'defaultBudget':` and its return line go. In `hooks/lib/configeff.ts`, `validUser`'s number test becomes `v >= 0` for every field, and its doc comment loses `(defaultBudget 1 or more)`.
4. **Nothing else changes in the code.** `parseBudget`, `budgetWarning` and `budgetAttempts` keep their `fallback` parameter. The card tool's own default (it writes a budget line on every card) is not this option and stays.

## Docs and changelog (word for word)

`docs/configuration.md`: the `defaultBudget` row is removed; `60 options` becomes `59 options` and `all 60 at their defaults` becomes `all 59 at their defaults` wherever they stand.

`docs/guide.md`: `falls back to `defaultBudget`; `/dispatch` warns once:` becomes `falls back to 2 attempts; `/dispatch` warns once:`, and on the next line `using the default 3` becomes `using the default 2`.

`docs/contracts.md`, the `budget` row of the brief table: the default cell `` `defaultBudget` `` becomes `2`.

`docs/evidence.md`: `The attempt budget (default 3) caps the rest.` becomes `The attempt budget (3 by default when this was measured, 2 since) caps the rest.`

`CHANGELOG.md`, under `## Unreleased`, `### Changed`, after the entries that are there:

~~~
- **A card or brief with no budget line gets 2 attempts, and the `defaultBudget` option is removed.** The built-in was 3. A card that needs more says so on its own line (`budget: 3-attempts`); cards written by the card tool already carry one and are not affected. A `defaultBudget` still set in the user options file is named there as `no such option` and ignored. (MOD-565, #842)
~~~

## Tests

The red test is `tests/node/configtable.node.mjs`, unchanged: delete the manifest entry first and run the node suite to see it fail.

Named changes:

- `tests/options.test.ts`: the case `defaultBudget: 5 gives a brief with no budget= five attempts (the built-in 3)` is deleted (a field the manifest lacks may have no case there).
- `tests/defaultbudget.test.ts` (new, engine): the deleted case without its `set` line, expecting `tier=standard → sonnet (brief) · attempt 1/2`. Copy the small helpers it needs from `tests/options.test.ts`.
- `tests/hooks2-queue.test.ts`: `WARN` reads `using the default 2`, and the numbers that test expects from the default follow.
- `tests/fixtures/sample-card.ts`: `FIXTURE_HEADER` ends `budget=2-attempts report=chassis.report.v1]]` and the comment above it says `default budget 2`. `FIXTURE_CARD` and the `.md` file beside it stay: the card's `budget: frontier-60m` is there on purpose, as a budget off the grammar that falls back to the default.
- `tests/dispatch.test.ts`: the calls that render that header pass `budget: 2`, and the `.replace(' budget=3-attempts', …)` calls name `budget=2-attempts` on both sides.
- `tests/configcmd.test.ts`: every option count `60` reads `59`.
- `tests/brief.test.ts` passes unchanged (it passes its own fallback).

Everything else. Many tests relied on the old 3 without saying so. Make the code change, run the node suite and the engine suite once, and sort each failing test into one of two kinds:

1. **The test writes its own brief header, card text or stored record, and that fixture has no valid budget.** Give the fixture an explicit budget of 3: ` budget=3-attempts` in a brief header, `budget: 3-attempts` on a card, `budget: 3` in a stored record. Put it in the file's helper when the file has one, so one line repairs the file. The expectations stay as they are.
2. **The test dispatches the sample card (or another card whose budget line is off the grammar) and shows what the default gives.** Change the expected number: `budget=3-attempts` to `budget=2-attempts`, `attempt 1/3` to `attempt 1/2`, and so on. If the test's story needs a third attempt to play out, give that test's card `budget: 3-attempts` with a `.replace('budget: frontier-60m', 'budget: 3-attempts')` instead and leave its expectations.

Prefer kind 1 wherever both would work. A test that fails for any other reason, or that neither kind repairs: stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite in the foreground (about 2 minutes; give the call a timeout of 300000 ms). This card needs the engine suite at least twice: once to collect the failures, once at the end. If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Which helper in each test file carries the explicit budget.
- The doc comment's words on `DEFAULT_BUDGET`.

## Not in this card

- The step-up and resume rules: they read the budget a task has and do not change.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.
- Any other option.

## Done when

- `defaultBudget` is named in no file under `hooks/` or `tests/`, nor in `.claude-plugin/plugin.json`, `docs/configuration.md`, `docs/guide.md` or `docs/contracts.md`. (`CHANGELOG.md`, `docs/cards/**` and the history text of `docs/upgrading.md` still name it; `docs/upgrading.md` is forbidden, the release card writes it.)
- `hooks/lib/regconst.ts` exports `DEFAULT_BUDGET = 2`, and `hooks/register.ts` reads it in every place that read `cfg.defaultBudget`; the `Config` type in `hooks/lib/regtypes.ts` has no `defaultBudget` field.
- `hooks/lib/configcmd.ts` has no `case 'defaultBudget'`, and `validUser` in `hooks/lib/configeff.ts` takes any finite number of 0 or more for every number option.
- A new engine test in `tests/defaultbudget.test.ts` shows a worker spawned from a brief with no `budget=` gets the notice `tier=standard → sonnet (brief) · attempt 1/2`.
- `tests/options.test.ts` has no case whose title starts `defaultBudget:`; `tests/hooks2-queue.test.ts` expects `using the default 2`; `FIXTURE_HEADER` in `tests/fixtures/sample-card.ts` ends `budget=2-attempts report=chassis.report.v1]]` and `FIXTURE_CARD` there is unchanged.
- Every option count in `tests/configcmd.test.ts` and `docs/configuration.md` that read `60` reads `59`, and the `defaultBudget` row is gone from `docs/configuration.md`.
- `docs/guide.md`, `docs/contracts.md`, `docs/evidence.md` and `CHANGELOG.md` carry the texts given under Docs and changelog, word for word.
- In every other changed test file, each changed line does one of two things named under Tests: it gives a fixture that had no valid budget an explicit budget of 3, or it changes an expected 3 to 2 for a card or brief with no valid budget. The hand-back lists every changed test file with which of the two it got and in how many places.
- No existing test is deleted, weakened or inverted except the ones this card names.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: node --test tests/node/configtable.node.mjs (fails once the manifest entry is deleted and the table row is still there)
- Red test: failed before the change (.delegation/MOD-565/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2805 pass, 0 fail, 1556 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2678 pass, 0 fail, Ran 2678 tests across 150 files. [129.85s] · 2.2 min · verify pass reused at merge
- Test files changed: 12 (tests/background.test.ts, tests/configcmd.test.ts, tests/defaultbudget.test.ts, tests/dispatch.test.ts, tests/fixtures/sample-card.ts, tests/hooks.test.ts, tests/hooks2-dispatch.test.ts, tests/hooks2-queue.test.ts, +4 more); tests added: 3
- Worker ran:
  - engine suite run three times in the foreground. The first run showed 22 failures, the second 1 (the third brief in item 8, which I had missed), and the third ru
  - `tests/brief.test.ts` passed unchanged, as the card said.
  - final node suite, typecheck and validate re-run on the committed tree, all clean.

## Review

Brain review (Fable 5.2): read the whole diff at 200dfbc (24 files). The option leaves the manifest, the table, the Config type, the config command and the user-option check; `DEFAULT_BUDGET = 2` sits in hooks/lib/regconst.ts and all twelve uses in hooks/register.ts read it (706,942 to 706,782 bytes). Docs and changelog are the card's words. Every changed test line is one of the card's two repairs (an explicit `budget=3-attempts` on the fixture, or the expected default moved from 3 to 2), plus the named changes and the new tests/defaultbudget.test.ts. One change the card did not name: tests/node/regconst.node.mjs pins the exact export list of regconst.ts and now lists eight names; that is the same assertion with the new export, a miss in the card, not in the work. Gates at 200dfbc: validate pass, node 2805, typecheck 0, engine 2678. Review: 17 confirmed, 3 unverifiable, 1 misreported (a describe name in a choice line), 0 refuted.
