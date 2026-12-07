---
id: MOD-497
title: "The model probe goes: the probeModels and candidateIds options, the daily one-token ask and its two store records are removed"
domain: mod
tier: standard
status: merged
issue: 690
scope: [hooks/register.ts, hooks/lib/live.ts, hooks/lib/watch.ts, hooks/lib/configtable.ts, hooks/lib/configcmd.ts, .claude-plugin/plugin.json, docs/configuration.md, tests/options.test.ts, tests/configcmd.test.ts, tests/live.test.ts, tests/watch.test.ts, tests/node/configtable.node.mjs, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/types/**, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/options.test.ts: /delegation config probeModels on answers that there is no option \"probeModels\""
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Hold

This is one of three cards that each retire a feature which is not about delegation: the pacing bar (MOD-496), the model probe (this card) and the live eval (MOD-498). The owner released all three on 6 December 2026.

The three share `hooks/register.ts`, `hooks/lib/configtable.ts`, `hooks/lib/configcmd.ts`, `.claude-plugin/plugin.json`, `tests/options.test.ts`, `tests/configcmd.test.ts` and `CHANGELOG.md`. Dispatch them one at a time, each after the one before it has merged.

## Why

Issue #690. With `probeModels` on, the mod asks each model id in `candidateIds` one token at session start and once a day after, and shows a toast the first time an id answers. Nothing else reads the result: no tier, alias or dispatch uses it. It is off by default, it spends a model call per listed id per day when on, and telling a person that a new model id answers is not part of delegating work.

## Before you start

Read these:
- In `hooks/register.ts`:
  - `probe` (under the heading `agent types + model probes`), `probeTimer`, `PROBE_EVERY_MS`;
  - the block in the session-start handler that begins `if (cfg.probeModels && cfg.candidateIds.length > 0)`;
  - the `probeModels` and `candidateIds` fields of the options type and their two parse lines;
  - the store keys `answered` and `modelsFailed` in `K`;
  - the imports of `idsHashOf`, `probeSkipped`, `ProbeFailed` and `parseCandidateIds`.
- In `hooks/lib/live.ts`: `idsHashOf`, `ProbeFailed`, `probeSkipped`. In `hooks/lib/watch.ts`: `parseCandidateIds`.
- The two rows in `hooks/lib/configtable.ts`, the `candidateIds` and `probeModels` cases in `hooks/lib/configcmd.ts` (and the words "probeModels without ids" in the doc comment above them), the two entries in `.claude-plugin/plugin.json`, the two rows in `docs/configuration.md`.

## Design

1. **`hooks/register.ts`.** Delete `probe`, `probeTimer`, `PROBE_EVERY_MS`, the session-start block, the two option fields and their parse lines, the two `K` entries, and the four imports. Anything that cancels `probeTimer` at session end or reload goes with it. `noteAgentTypes` and everything else under that heading stay; the heading becomes `agent types`.

2. **The libs.** Delete `idsHashOf`, `ProbeFailed` and `probeSkipped` from `hooks/lib/live.ts`, and `parseCandidateIds` from `hooks/lib/watch.ts`. If any of the four has another caller, leave that one and say so in the hand-back.

3. **The options.** Both rows leave `hooks/lib/configtable.ts`, both cases leave `hooks/lib/configcmd.ts` (and the doc comment's mention), both entries leave `.claude-plugin/plugin.json`, both rows leave `docs/configuration.md`. Nothing reads a value a user still has set. `/delegation config probeModels …` answers with the existing `no option "probeModels"` text.

4. **The store.** No code deletes `delegation.models.answered` or `delegation.models.failed`. They are two small records, written once; nothing reads them after this card.

5. **CHANGELOG.md**, under `## Unreleased`, `### Removed`, word for word:

~~~
- **The model probe is gone.** The `probeModels` and `candidateIds` options and the daily one-token ask of each listed model are removed: nothing used the answer but a toast. Nothing needs changing; a value still set for either option is ignored. (MOD-497, #690)
~~~

6. **The upgrading note.** `docs/upgrading.md` is written by the release card, which copies this sentence into its step, word for word:

~~~
The model probe is removed (`probeModels`, `candidateIds`): no action needed, a value still set for either option is ignored.
~~~

## Tests

- The red test, in `tests/options.test.ts`; delete that file's `probeModels` and `candidateIds` tests and the helper they alone use.
- `tests/live.test.ts`: delete the probe test ("the probe stops asking a model after 3 failures…") and any unit test of the three deleted helpers.
- `tests/watch.test.ts`: delete the `parseCandidateIds` case and its import.
- `tests/configcmd.test.ts` and `tests/node/configtable.node.mjs`: delete the `probeModels` in-effect case; any pinned count or list of options goes down by two.

Run each changed test file alone and `node bin/typecheck.mjs .` in the foreground.

## Left to you

Nothing beyond the order of the deletions.

## Not in this card

- The new-agent-type toast (`noteAgentTypes`).
- The tier map, the alias drift warning and `aliasLines`.

## Done when

- No file under `hooks/` or `tests/` names `probeModels`, `candidateIds` or the probe's helpers, except the red test in `tests/options.test.ts`.
- The two rows are gone from `docs/configuration.md` and the CHANGELOG line is in. Past upgrade steps in `docs/upgrading.md` are history and stay as they are.
- No existing test is deleted, weakened or inverted except the ones this card names.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/options.test.ts: /delegation config probeModels on answers that there is no option "probeModels"
- Red test: failed before the change (.delegation/MOD-497/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2511 pass, 0 fail, 1308 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2437 pass, 0 fail, Ran 2437 tests across 132 files. [97.32s] · 1.6 min · verify pass reused at merge
- Test files changed: 4 (tests/configcmd.test.ts, tests/live.test.ts, tests/options.test.ts, tests/watch.test.ts); tests added: 2
- Worker ran:
  - `claude plugin test` takes a folder, not a file, so I could not run one test file alone and ran the whole suite each time (about 90 s) -> the first full run sho

## Review

Brain review (Fable 5.2): read the diff stat (12 files, +18/−157) and every added line in the largest file: two import lines shortened and two headings reworded, nothing else added. The Removed line sits under Unreleased. Review: 20 confirmed, 0 refuted, 2 unverifiable (the order of the worker's runs, which git cannot show). Worker choice accepted: a describe title trimmed to match what is left. The largest file went from 714,140 to 712,469 bytes.
