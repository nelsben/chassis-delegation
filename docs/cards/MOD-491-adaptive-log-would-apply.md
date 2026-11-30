---
id: MOD-491
title: "Each eligible first attempt records the pair the adaptive rule would have applied (or none), nothing about the spawn changes, and the replay script prints how long each class's pick has held"
domain: mod
tier: standard
status: merged
issue: 683
scope: [hooks/lib/adaptive.ts, hooks/lib/attempts.ts, hooks/lib/storeloss.ts, hooks/register.ts, tests/node/adaptive.node.mjs, tests/node/adaptive-replay.mjs, tests/wouldapply.test.ts, docs/configuration.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/**, hooks/lib/choice.ts, hooks/lib/explore.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/adaptive.node.mjs: wouldApplyOf for an eligible attempt-1 card whose class has a suggestion from the card's own pair gives that suggestion's alias/effort, and gives 'none' when the class has no suggestion"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #683. The adaptive suggestion is shown to the brain and nothing more. Before it may ever change a spawn on its own, the plan needs a record of what it would have done: for every card it could have applied to, which pair it named on that day, and whether that answer stayed the same over a week of real cards. The ledger holds no such record today. `tests/node/adaptive-replay.mjs` can recompute a suggestion from the whole ledger, but not what the rule said at the moment each card started.

This card records it and changes no spawn.

## Before you start

Read these:
- `hooks/lib/adaptive.ts`, whole.
- In `hooks/lib/explore.ts`: the first four lines of `explorePlan` (who is eligible) and `ExplorePlan`.
- In `hooks/register.ts`:
  - `explorationOf`;
  - in the Agent spawn hook, the block that reads the ledger and calls `explorationOf` (it starts at the comment `MOD-274: the card's class, and the small share of first attempts…`);
  - the attempt record `rec` built further down, where `explore` and `exploreFrom` are set;
  - the `appendLedger` call with `spawnRow(` just after it;
  - `choiceLines`, for how `suggestPair` is called.
- In `hooks/lib/storeloss.ts`: `SpawnRow`, `SpawnFields` and `spawnRow`.
- In `hooks/lib/attempts.ts`: the `explore` and `exploreFrom` fields of the attempt record.
- `tests/node/adaptive-replay.mjs`, whole.
- One ledger row with `"explore":true` in `.delegation/ledger.jsonl`, for the row shape.

## Design

1. **`wouldApplyOf(i)`**, pure, in `hooks/lib/adaptive.ts`:

~~~
export type WouldApplyInput = {
  mode: AdaptiveMode
  rows: readonly LedgerRowLike[]
  cls: string | undefined
  classOf?: ClassOf
  attempt: number
  tier: string
  kind: string
  hasEffort: boolean
  hasReason: boolean
  /** The pair the card runs on with no exploring: `<alias>/<effort>`, as explorePlan's `from`. */
  ownPair: string
}
export function wouldApplyOf(i: WouldApplyInput): string | undefined
~~~

   - undefined (nothing is recorded) when `mode` is `off`, `cls` is undefined, `attempt` is not 1, `hasEffort` or `hasReason` is true, `tier` is neither standard nor frontier, or `kind` is release, docs or spike. These are `explorePlan`'s own eligibility lines, without the draw.
   - Otherwise it calls `suggest(rows, cls, classOf)`.
     - No suggestion: `'none'`.
     - A suggestion whose `defaultAlias/defaultEffort` is not `ownPair`: `'none'`. The rule compares against the class's most-run pair; a card on another pair is not what it speaks about.
     - Else `'<alias>/<effort>'` of the suggestion.

   Use the types `suggest` already takes; do not add a new row type.

2. **`heldRun(rows, cls, now, classOf?)`**, pure, same file. It answers "how long has the rule named the same pair for this class?".
   - Take the rows where `kind` is `spawn` or `event` is `spawn`, `attempt` is 1, `wouldApply` is a string, and the row's class is `cls` (the row's `class` field, else `classOf(task)` when given).
   - Keep one per task, the earliest by `at`. Sort by `at`.
   - If there is none, or the last one's `wouldApply` is `'none'`: undefined.
   - Else walk back from the last while `wouldApply` is the same pair. Return `{ pair, since, cards, days }`: `since` is the `at` of the first card of that trailing run, `cards` its length, `days` is `(now - since) / 86_400_000`.

3. **The spawn hook**, `hooks/register.ts`:
   - The block that reads the ledger for `explorationOf` runs when `cardCls?.name` is set, `attempt === 1` and (`cfg.explore > 0` or `cfg.adaptive !== 'off'`). `explorationOf` is still called only under its own conditions.
   - After it, compute `wouldApply = wouldApplyOf({ mode: cfg.adaptive, rows, cls: cardCls.name, classOf, attempt, tier: <the tier before exploring>, kind: cardCls.kind, hasEffort: cardCls.hasEffort, hasReason: cardCls.hasReason, ownPair })`.
   - `ownPair` is `explored.from` when the attempt explores. Otherwise build it the way `explorePlan` builds `from`: the alias before exploring, a slash, and `effortChoice(tier, undefined, cfg.effortByTier).effort ?? 'default'`.
   - A failed ledger read leaves `wouldApply` undefined, with the debug line that block already writes.
   - When defined, `wouldApply` goes on the attempt record `rec` (so the verdict row carries it, as it carries `exploreFrom`) and on the spawn-event row.
   - Nothing else about the spawn changes: not the tier, the alias, the effort, the notice or any row text.

4. **Types.** `wouldApply?: string` on the attempt record in `hooks/lib/attempts.ts` and on `SpawnRow` and `SpawnFields` in `hooks/lib/storeloss.ts`; `spawnRow` copies it when set. Doc comment: the pair the adaptive rule named for this card at spawn, or `none`; recorded only, never applied.

5. **`tests/node/adaptive-replay.mjs`** prints one more line per class that has any logged row, after the class's existing line:

~~~
  held: <pair> for <d> days over <n> cards (since <YYYY-MM-DD>)
  held: none (the last logged card had no pick)
~~~

   `<d>` has one decimal. A class with no logged row prints no held line.

6. **`docs/configuration.md`**, the `adaptive` row, one sentence added after the `suggest` sentence: "From this version each first attempt that could explore also records, as `wouldApply` on its ledger rows, the pair the rule named for it at that moment (or `none`); it is a record only, and `tests/node/adaptive-replay.mjs` prints how long each class's pick has held."

7. **CHANGELOG.md**, under `## Unreleased`, `### Added`, word for word:

~~~
- **The ledger records what the adaptive rule would have picked.** Each first attempt that could explore carries `wouldApply`, the pair the rule named for its kind of card at that moment, or `none`; nothing is applied, and the replay script prints how long each pick has held. (MOD-491, #683)
~~~

## Tests

`tests/node/adaptive.node.mjs`:
- the red test;
- `wouldApplyOf` gives undefined for each of: mode off, attempt 2, `hasEffort`, `hasReason`, an economy tier, kind release;
- it gives `'none'` when the suggestion's default pair is not `ownPair`;
- `heldRun`: no logged rows (undefined); a trailing run of three cards on one pair after a `'none'` (cards 3, `since` the first of the three); a last card of `'none'` (undefined); two rows of one task counted once; the verdict row and the spawn-event row of one attempt counted once; another class's rows ignored.

`tests/wouldapply.test.ts` (new, engine): with `adaptive` at its default and an empty ledger, a briefed attempt-1 spawn of a standard build card writes a spawn-event ledger row with `wouldApply: 'none'`; the same card with `effort:` set writes a row with no `wouldApply`. If the harness can seed a ledger that gives a suggestion without changes to `tests/harness.ts`, add the case where the row carries the pair; if it cannot, say so in the hand-back.

Run each changed test file alone and `node bin/typecheck.mjs .` in the foreground.

## Left to you

- Helper names beyond `wouldApplyOf` and `heldRun`.
- How the replay script finds a row's class when the row has no `class` field (it already builds a class lookup from the card folder).

## Not in this card

- Applying a pick, or any change to tier, alias or effort.
- A `/delegation` command or a row that shows the held run.
- The `adaptive` option's values.

## Done when

- An eligible attempt-1 spawn's ledger rows carry `wouldApply`; an ineligible one's do not.
- No spawn differs from today in tier, alias, effort or text.
- `heldRun` and the replay line report the trailing run.
- The docs sentence and the CHANGELOG line are in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/adaptive.node.mjs: wouldApplyOf for an eligible attempt-1 card whose class has a suggestion from the card's own pair gives that suggestion's alias/effort, and gives 'none' when the class has no suggestion
- Red test: failed before the change (.delegation/MOD-491/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 2513 pass, 0 fail, 1322 skipped (engine tests: claude plugin test runs them) · 11 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2452 pass, 0 fail, Ran 2452 tests across 133 files. [113.80s] · 1.9 min · verify pass reused at merge
- Test files changed: 3 (tests/node/adaptive-replay.mjs, tests/node/adaptive.node.mjs, tests/wouldapply.test.ts); tests added: 13
- Worker ran:
  - `node tests/node/adaptive-replay.mjs` on a small hand-made ledger -> printed `held: sonnet/low for 28.3 days over 1 cards (since 2026-11-02)` for the class with
  - the engine suite ran once before the final test-file typing fix and once after at the committed sha -> 2452 pass both times.

## Review

Brain review (Opus 5.5): source diff read whole. wouldApplyOf is pure and repeats explorePlan's eligibility without the draw. It gives the suggested pair, 'none' when the class has no suggestion or the card does not run the pair the suggestion speaks about, and undefined when the card could not explore. heldRun keeps one row per task (the earliest), takes the trailing run of the same pair, and gives nothing when the latest pick is 'none'. In decideSpawn, the ledger block now also runs when adaptive is not off; explorationOf still gates on explore > 0 itself (reviewer confirmed at register.ts:3557). wouldApply is read with the tier and alias from before exploring, set only after a good ledger read, and written to the record and the spawn row. Nothing about the spawn changes. The engine test seeds a ledger through world() files with no harness change. Until #729 (MOD-512) lands, wouldApplyOf inherits the eligible bug, so tier-down evidence is not seen and a tier-down pair logs 'none'; MOD-512 is blocked on this card for that reason. The misreported row is right (spawn-event rows count too), and it narrows the worker's stated limit rather than finding a defect.
