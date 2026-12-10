---
id: MOD-631
title: The land_plan tool leaves: nine tools remain, and a feature with its tasks is filed from a plan file with tree import
domain: mod
tier: standard
tier_reason: a removal across known files, sorted in the card
status: merged
judged: 82adede489513ec114ea32e50e222ca14ceb0f5c
patch: 84a42600e36eef4db7dd4493f103abb26564aada
issue: 971
fixes: []
scope: [hooks/lib/land.ts, hooks/register.ts, hooks/lib/reminders.ts, tests/land.test.ts, tests/node/land.node.mjs, tests/node/reminders.node.mjs, tests/reminders.test.ts, tests/background.test.ts, tests/hooks2-init.test.ts, docs/guide.md, docs/configuration.md, docs/internals.md, docs/contracts.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, docs/spikes/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

Two tools file a tree of issues: `land_plan` from its arguments, and tree import from a plan file. Only the file can carry an outcome, acceptance lines, an order and an approval, so the argument form leaves.

## Decided

### What leaves

- **The tool.** In `hooks/register.ts`, remove these:
  - its registration (`LAND_PLAN_TOOL`, near the other `$.tool.register` calls) and the `debug` line for a failed registration;
  - the `tool.call` handler for `mcp__chassis-delegation__land_plan`;
  - `planWith`.
- **The definition and parser.** In `hooks/lib/land.ts`, remove `LAND_PLAN_TOOL`, `parsePlan` and the item checker it uses.
- **Helpers.** Remove any helper in `register.ts` or `land.ts` that has no other caller once these are gone. Keep every helper that the land tool, tree import, the planned-task match or merge still calls. Grep before each removal.
- **Callers outside the tool.**
  - The tree import handler calls `landSeen($, 'land_plan')`. It now calls `landSeen($, 'land')`.
  - `landSeen`'s parameter type loses `'land_plan'`.
- **Comments.** Fix every comment that names `land_plan` (register.ts near lines 732, 1252, 5808 and 11598 at the base, and land.ts). Say what is true now.

### What stays

- The files under `.delegation/landed/` and every reader of them (`plannedFromLanded`, the resume rules of the land tool and tree import).
- A call of the tool after the upgrade fails as any unknown tool does. Add no stub.

### Reminders (`hooks/lib/reminders.ts`)

- In the `on: 'tool'` event type, `tool` loses `'land_plan'`. The two `settles` checks that name it drop it.
- The `followed` texts change as follows:
  - `landNudge`: `a land, land_plan or card tool call` becomes `a land or card tool call`;
  - `parentNudge`: the same change;
  - `recordOutcome`: `a land, land_plan, tree_import` becomes `a land, tree_import`, with the rest of its sentence unchanged.

### Docs

Fix each place that offers or names the tool:

- `docs/guide.md`:
  - the `plan this` row (line 17 at the base) offers only tree import (`tree_import` / `/delegation tree import <file> --dry-run`);
  - the order sentence (about line 320) names `tree_import` alone;
  - the paragraph that says "To land a whole settled plan at once, use the `land_plan` tool" (about line 330) becomes one sentence: write a plan file under `.delegation/plans/` and run tree import on it;
  - the backfill sentence (about line 332) points to the plan file's `close` field in place of a `land_plan` item;
  - the band paragraph (about line 498): `land`, `land_plan` or `card` becomes `land` or `card`, and the parent-line sentence the same.
- `docs/configuration.md` (the `project` row): `project: false` on `land`.
- `docs/internals.md` (the reminder line): `land` or `card`.
- `docs/contracts.md`: drop the tool's name where it appears.
- Leave `docs/upgrading.md`, `docs/spikes/**` and `CHANGELOG.md` history alone. The release card writes the upgrading paragraph.

### Tests

Sort every test that calls the tool by what it is for, and name each one in the report with what you did to it:

- **A test of the tool itself goes.** These are:
  - the describes `MOD-193: land_plan`, `MOD-213: land_plan parent and no-path items` and `MOD-207: land resume keyed to the plan` (the `planTool` tests in it);
  - the tests titled `a land_plan title holding a redact-list word is redacted before gh`, `land_plan keeps the repo name too`, `land_plan with project: false adds nothing`, `a retry after a partial failure reuses the filed items even when the open cards changed`, and the `planTool` tests of `MOD-214`;
  - in `tests/node/land.node.mjs`, the `MOD-193: parsePlan` and `MOD-284: the order of a land_plan tree` describes.
- **A test that used the tool only to set something else up is rewritten onto the land tool**, keeping its subject. In `tests/land.test.ts` these are:
  - `MOD-244: a second call with no card changed reads no card; a changed card is read again`;
  - `MOD-259: the overlap list of a landed plan leaves out a parked card and a merged card, and keeps an open one` (the open-card list is written by the land tool; tree import writes none);
  - `a closed issue is filed anew`.

  If one of these cannot be kept on the land tool because its subject belonged only to `land_plan`, remove it and say why in the report.
- **Mixed tests:**
  - `tests/node/land.node.mjs`, `parseLandArgs takes --no-project; land_plan and the tool take project: false`: keep the land and the command parts, drop the land_plan part, and retitle it.
  - `tests/node/reminders.node.mjs` (the three `for (const tool of [...])` lists) and `tests/reminders.test.ts` (the `['land', 'land_plan']` list): drop `land_plan` from each list, and from any title that names it.
- **Pinned lists and counts:**
  - `tests/background.test.ts:42` loses `'land_plan'` from the exact tool list;
  - `tests/hooks2-init.test.ts:141` becomes `toHaveLength(9)`.
- Grep `tests/` for `land_plan` at the end. Nothing may remain.

### Changelog

`CHANGELOG.md`: add a new `### Removed` heading as the last heading of `## Unreleased`, after `### Changed`, holding:

~~~
- **The `land_plan` tool.** A feature and its tasks are filed from a plan file with tree import, which can also carry the outcome, the acceptance lines and the order. (MOD-631, #971)
~~~

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

The red run: add one node test to `tests/node/land.node.mjs`, `MOD-631: land.ts exports no LAND_PLAN_TOOL and no parsePlan` (both `undefined` on the imported module), and run the node suite before removing anything. Save that output as the red evidence.

## Left to you

- choice: which helpers become dead and go, within "grep before each removal".
- choice: the wording of the guide's new sentences.

## Not in this card

- No change to tree import, the land tool's behaviour, or the landed-file readers.
- No upgrading paragraph (the release card writes it).

## Done when

- The mod registers nine tools; land_plan, LAND_PLAN_TOOL, parsePlan and planWith are gone, and tree import calls landSeen($, 'land')
- The landed files and their readers are unchanged
- reminders.ts names no land_plan; the followed texts read as the card says
- docs/guide.md, configuration.md, internals.md and contracts.md name no land_plan
- No test under tests/ names land_plan; background.test.ts lists nine tools and hooks2-init.test.ts expects 9
- CHANGELOG.md has a ### Removed heading last under ## Unreleased with the card's line
- validate, node, typecheck and the engine suite pass

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-631/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 15 s · verify pass reused at merge
- Gate node: pass · 3060 pass, 0 fail, 1613 skipped (engine tests: claude plugin test runs them) · 31 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 11 s · verify pass reused at merge
- Gate test: pass · 2729 pass, 0 fail, Ran 2729 tests across 156 files. [147.24s] · 4 min · verify pass reused at merge
- Test files changed: 6 (tests/background.test.ts, tests/hooks2-init.test.ts, tests/land.test.ts, tests/node/land.node.mjs, tests/node/reminders.node.mjs, tests/reminders.test.ts); tests added: 7
- Worker ran:
  - the node suite red before any source change -> 3063 pass, 1 fail (the new test).
  - validate -> "Validation passed" with a README warning about the install line, which is not from this change.

## Review

Brain review (Opus 5.5): the diff matches the card. The mod has nine tools; land_plan, LAND_PLAN_TOOL, parsePlan, planWith and planLineOf are gone, the last having had no other caller. Tree import calls landSeen($, 'land'). The landed files and plannedFromLanded are unchanged. The tests are sorted as the card asks: MOD-244, MOD-259 and the closed-issue test are rewritten onto the land tool. The guide's other mentions were fixed as well, so no doc names the tool. The hygiene scan found nothing. Review: 20 confirmed. The one misreport is the headline sentence about the readers, which leaves out planLineOf; the hand-back's choice line names its removal.
