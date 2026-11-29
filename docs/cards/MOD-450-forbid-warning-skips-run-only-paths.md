---
id: MOD-450
title: "The card tool gives no forbid warning for a path the done-when only runs or reads (run, passes, exits), as it gives none for a negated one"
domain: mod
tier: economy
tier_reason: One regex and one branch in a pure function, with node tests; the MOD-318 negation path is the template
status: merged
issue: 647
scope: [hooks/lib/card.ts, tests/node/forbidrun.node.mjs, CHANGELOG.md]
forbid: [hooks/register.ts, hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, hooks/templates/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/forbidrun.node.mjs: forbidCollisions with forbid tests/** and done-when 'tests/gate_any.sh runs and passes' gives no warning"
gate: validate, node, typecheck
budget: 2-attempts
spend: 3
---
## Why

Issue #647. A card's done-when said a gate script runs and passes, and the card forbade the tests folder that holds it. The card tool printed `warning: forbid covers paths done-when names: tests/gate_any.sh (tests/**)`. The worker never changes the script, so the warning is noise, and noise teaches the brain to skip these warnings.

## Before you start

Read in `hooks/lib/card.ts`: `WRITE_VERB`, `NEGATION`, `mentionOf`, `forbidCollisions` and `forbidFix`, and every other caller of `mentionOf`. Read one existing node test of `forbidCollisions` (search `forbidCollisions` in `tests/node/`) for the import shape.

## Design

1. A new regex `RUN_VERB` beside `NEGATION`, matching whole words: run, runs, ran, running, execute, executes, executed, executing, pass, passes, passed, passing, exit, exits, exited, read, reads.
2. `mentionOf` returns a fourth value, `'run'`, for a mention whose window has no negation and no write verb but matches `RUN_VERB`. The order in one window is: negation, then write verb, then run verb. Across statements, as today: any write mention makes the path `'write'`; otherwise a negated mention makes it `'negated'`; otherwise a run mention makes it `'run'`; otherwise `'other'`.
3. Every reader of `mentionOf` treats `'run'` exactly as it treats `'negated'` (in `forbidCollisions`: no warning; in `forbidFix` and any other caller: whatever a negated mention gets today).
4. A mention with no verb keeps today's `'other'` and today's shared warning line.
5. **CHANGELOG.md**, under `## Unreleased`, `### Fixed`, word for word:

~~~
- **The card tool gives no forbid warning for a path the done-when only runs or reads.** (MOD-450, #647)
~~~

## Tests

`tests/node/forbidrun.node.mjs` (new): the red test; `tests/gate_any.sh exits 0` gives no warning; `tests/gate_any.sh is updated and runs` keeps its own `matches … named in done-when` line (write wins); a bare mention `tests/gate_any.sh` with no verb keeps the shared `covers` line; `forbidFix` treats a run-only path as it treats a negated one. Run that file and `node bin/typecheck.mjs .` in the foreground.

## Left to you

The regex's exact spelling within item 1.

## Done when

A done-when that only runs, passes, exits or reads a forbidden path gives no forbid warning; a write mention and a bare mention keep today's lines; the CHANGELOG line is in; the validate, node and typecheck gates pass.

## Testing

- Planned: tests/node/forbidrun.node.mjs: forbidCollisions with forbid tests/** and done-when 'tests/gate_any.sh runs and passes' gives no warning
- Red test: failed before the change (.delegation/MOD-450/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 5 s · verify pass reused at merge
- Gate node: pass · 2418 pass, 0 fail, 1301 skipped (engine tests: claude plugin test runs them) · 20 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 17 s · verify pass reused at merge
- Test files changed: 1 (tests/node/forbidrun.node.mjs); tests added: 4
- Worker ran:
  - node suite for forbidrun.node.mjs alone -> 4 pass, 0 fail.
  - could not run claude plugin test (engine suite not in this card's gate set; not needed for the pure logic change).

## Review

Brain review (Opus 5.5): read the whole diff of card.ts and the new node test. RUN_VERB is the card's word list as written; mentionOf checks negation, then a write verb, then a run verb, and ranks write over negated over run over other across statements. forbidCollisions treats 'run' as it treats 'negated' (no warning), and forbidFix is untouched. Tests pin a run-only, an exit-only and a read-only mention to no warning, write over run to its own line, and a bare mention to the covers line. Not in scope, seen at this card's own dispatch: the dispatch's separate red_test-outside-scope warning still fires for a path that is only sample text in the red test. Reviewer: 14 confirmed, 0 refuted. Accept.
