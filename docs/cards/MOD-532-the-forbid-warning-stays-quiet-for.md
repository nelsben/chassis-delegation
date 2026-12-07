---
id: MOD-532
title: The forbid warning stays quiet for a Done-when line that says the forbidden file stays as it is
domain: mod
tier: economy
tier_reason: one word list in one pure function, with node tests; the card names the words
status: merged
issue: 762
scope: [hooks/lib/card.ts, tests/node/forbidrun.node.mjs, CHANGELOG.md]
forbid: [hooks/register.ts, hooks/lib/version.ts, README.md, docs/**, .claude-plugin/**, hooks/templates/**, hooks/types/**, bin/**, tests/harness.ts, tests/card.test.ts, tests/hooks3-card.test.ts]
red_test: tests/node/forbidrun.node.mjs: forbidCollisions gives no warning for a done-when line that says a forbidden file's past steps stay as they are
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 3
---
## Why

A Done-when line may name a forbidden file only to say it is left alone. The warning `forbid covers paths done-when names` fires for such a line when it uses the plural `stay` or `as they are`, because the list of words that mark a mention as not written holds only `stays`. It fired on three cards in a row, and a warning that is usually wrong stops being read.

## Done when

- The red test passes: `forbidCollisions([], ['docs/upgrading.md'], ['Past upgrade steps in `docs/upgrading.md` are history and stay as they are.'])` is `[]`.
- In `hooks/lib/card.ts` the word list `NEGATION` also matches, as whole words: `stay`, `stayed`, `kept`, `keeps`, `as it is`, `as they are`, `not edited`, `never edited`, `not modified`. Nothing else in that file changes.
- `tests/node/forbidrun.node.mjs` gains one test per added form, each on a forbidden path, each expecting no warning.
- A mention with a write verb and none of these words still gives its own line (`warning: forbid <glob> matches <path> named in done-when`), and a mention with neither still gives the shared line. `tests/node/forbidrun.node.mjs` gains one test for each, or names the existing test that already shows it.
- The existing tests in `tests/card.test.ts` and `tests/hooks3-card.test.ts` pass unchanged; those files are not edited.
- `CHANGELOG.md` gains one line under `### Fixed` in the unreleased section, and no other line changes: `- **A forbid warning no longer fires for a Done-when line that says the forbidden file stays as it is.** Words such as "stay", "kept" and "as they are" now count as saying a path is not written. (MOD-nnn, #762)`, with this card's id in place of MOD-nnn.
- No existing test is deleted, weakened or inverted. `hooks/register.ts` is not touched.

## Testing

- Planned: tests/node/forbidrun.node.mjs: forbidCollisions gives no warning for a done-when line that says a forbidden file's past steps stay as they are
- Red test: failed before the change (.delegation/MOD-532/red-2.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2706 pass, 0 fail, 1527 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2644 pass, 0 fail, Ran 2644 tests across 145 files. [105.67s] · 1.8 min · verify pass reused at merge
- Test files changed: 1 (tests/node/forbidrun.node.mjs); tests added: 12
- Attempts: 2

## Review

Brain review (Fable 5.2): read the whole diff at a3a38d4. hooks/lib/card.ts changes one line: NEGATION gains stay, stayed, kept, keeps, as it is, as they are, not edited, never edited, not modified, as whole words; the earlier words stay. tests/node/forbidrun.node.mjs gains twelve tests, additions only: the card's red line, one per added form on a forbidden path, and the two controls (a write mention keeps its own line, a bare mention keeps the shared line). One note: the test for stay also holds the words as it is, so stay is shown alone only by the regex itself. The changelog line is the card's. Two Haiku attempts: the first review found no test for as they are alone, the second attempt added it. Last review 8 confirmed, none refuted. Gates: validate 0, node 2706, typecheck 0, engine 2644.
