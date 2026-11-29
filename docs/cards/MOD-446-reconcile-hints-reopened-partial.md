---
id: MOD-446
title: "Reconcile names no broad card on every no-match row, prints no close line for a no-match row, leaves a parent reopened by hand and an issue a `partial: true` card names open, shows the merged card's title on each done row, and its dry run says how many confirm calls the closes take"
domain: mod
tier: standard
status: merged
issue: 642
scope: [hooks/lib/reconcile.ts, hooks/register.ts, docs/guide.md, docs/contracts.md, CHANGELOG.md, tests/node/reconcile.node.mjs, tests/node/reconcileall.node.mjs, tests/node/reconcilematch.node.mjs, tests/reconcile.test.ts, tests/reconcileall.test.ts]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, hooks/lib/card.ts, hooks/templates/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/reconcile.node.mjs: reconcileText prints no '# gh issue close' line for a no-match row"
gate: validate, node, test, typecheck
budget: 3-attempts
spend: 10
---
## Why

Four adopter reports on `/delegation tree reconcile`, all from dry runs; nothing was closed wrongly, but each makes the report harder to trust.

- #642: `overlapOf` names the first merged card whose scope overlaps a no-match row. One card with a wide scope was named on all 82 no-match rows of one report.
- #643: a parent reopened by hand on purpose (planned work under it was never filed) is proposed for closing because every sub-issue it has is closed. And every no-match row gets a commented `# gh issue close … 'not planned'` line; most no-match rows are live epics, and one line uncommented by hand closes a live roadmap item.
- #646: an issue is "done in" a merged card whenever the card's `issue:` names it, even when the card did only part of it. The row gives no hint to check.
- #650: the confirm call stops at the `treeImportBatch` cap and says "run again to continue"; the dry run already knows how many calls it will take.

## Before you start

Read all of `hooks/lib/reconcile.ts`. In `hooks/register.ts` read `reconcileWith` (the `view` helper's `gh issue view` argv, how each sub-issue and the root are built, the confirm loop and `closeOne`) and where `cardsById` is filled from `indexedCards`. Read `tests/node/reconcile.node.mjs` and `tests/reconcile.test.ts` for how the lists and gh are mocked. Read the reconcile paragraph of `docs/guide.md` (search `tree reconcile <n> [--confirm]`) and step 6 of the planning steps (search `Retire what already shipped`), and the card field table in `docs/contracts.md` (search `` | `fixes` | ``).

## Design

1. **No close line for a no-match row (#643 point 2).** `closeLinesOf` drops the `# gh issue close <n> … --comment 'not planned'` lines. A no-match row prints its row only. The confirm run already never closes one; that stays.
2. **Broad overlap (#642).** In `reconcileOf`, after the loop, for one report:
   - for each merged card, count the no-match rows whose scope block it overlaps (any position, not only the first);
   - a card is broad when its count is 3 or more and more than half the no-match rows of that report;
   - each no-match row names, as today's `(scope overlaps <ID>)`, the first overlapping merged card in merged order that is not broad, or nothing;
   - `Reconciled` gains `broad: { card: string; count: number }[]` (merged order); after the no-match rows, one row per broad card, word for word: `<ID>'s scope overlaps <count> of the <total> no-match rows above; not named on each`.
   In `reconcile all` this is judged per epic, as each epic is its own `reconcileOf` call.
3. **Reopened by hand (#643 point 1).**
   - The `view` helper in `reconcileWith` adds `stateReason` to its `--json` list (that one argv only; the other `gh issue view` calls in the file stay). A sub-issue's view and the root's view set `reopened: true` when `stateReason`, upper-cased, is `REOPENED`. GitHub gives that reason to an open issue whose last state change was a reopen.
   - `ReconSub` and the `root` input gain `reopened?: boolean`.
   - In `reconcileOf`, an open sub-issue with `reopened` that would land in `done`, `partlyDone` (item 4), `childrenDone` or `cardsDone` lands instead in a new list `reopened: { number; title; why }[]`, where `why` is the tail that row would have had: `done in <ID> (#<pr>)`, `partly done in <ID>`, `all <k> sub-issues closed` or `<k> merged card(s) under it` (the same singular and plural as today's row). Row, word for word: `#<n> <title> — reopened by hand, left open (<why>)`. No close line of any kind.
   - A root with `reopened` gets no `root` entry; when it would have had one, it gets a `reopened` row instead, listed last, with why `all <k> sub-issues closed`.
   - The counts line adds ` · <r> reopened by hand` when there is at least one.
4. **Partial cards and card titles (#646).**
   - A card field `partial: true` (the first word, any case) marks a card that did only part of its issue. `CardLite` and `MergedCard` gain `partial?: boolean` and `title?: string`; `reconcileWith` fills both from the indexed card (its title, and `fields.partial`), and `mergedCards` carries them. A merged ledger row with no card file has neither.
   - In `reconcileOf`, where a merged card names the sub-issue: when that card has `partial`, the sub-issue goes to a new list `partlyDone: { number; title; card; pr? }[]`, row `#<n> <title> — partly done in <ID> (#<pr>): the card says partial: true; left open` (no ` (#<pr>)` without a pr), and no close line. Otherwise it is `done` as today.
   - A `done` row ends with `: "<card title>"` when the card has a title, the title cut to 80 characters with `…` added when cut. The close comment (`doneComment`) does not change.
   - A partly-done sub-issue is not listed as closable, so it holds the root open, as a no-match row does.
   - The card tool gets no new input; the brain writes `partial: true` into a card file by hand.
5. **Confirm calls (#650).** `reconcileText` and `reconcileAllText` take the cap (`cfg.treeImportBatch`) as a new last argument. When the report has at least one live close line (done, childrenDone, root; not the commented cardsDone lines), the text ends with one line, word for word, `n` the number of live close lines across the whole report:
   - `n` is 1: `--confirm runs this close in one call`
   - `n` up to the cap: `--confirm runs these <n> closes in one call`
   - above the cap: `--confirm runs these <n> closes in <k> calls of up to <cap>; run it again after each stop` with `k = ceil(n / cap)`.
   With no live close line, no such line.
6. **Docs.**
   - `docs/guide.md`, the reconcile paragraph and step 6: drop the sentence parts about the commented `not planned` lines; add the reopened row, the partly-done row, the broad-overlap row, the title on done rows and the confirm-calls line, in the paragraph's style (state the rows word for word).
   - `docs/contracts.md`, card field table: a `partial` row after `fixes`: `partial: true`; read by reconcile only: an issue this merged card names in `issue:` is listed as partly done and left open, never closed.
7. **CHANGELOG.md**, under `## Unreleased`: in `### Added`, after the existing bullets, word for word:

~~~
- **Reconcile shows the merged card's title on each done row, lists an issue that a card marked `partial: true` names as partly done and leaves it open, and its dry run says how many confirm calls the closes take.** (MOD-446, #646, #650)
~~~

   and in `### Fixed` (add the heading after `### Added` when absent), word for word:

~~~
- **Reconcile no longer names one wide merged card on every no-match row, prints no close line for a no-match row, and leaves a parent reopened by hand open.** (MOD-446, #642, #643)
~~~

## Tests

- `tests/node/reconcile.node.mjs`:
  - the red test;
  - broad: 4 no-match rows all overlapping `MOD-1` and one overlapping `MOD-2` too: no row names `MOD-1`, that one row names `MOD-2`, and the broad row reads `MOD-1's scope overlaps 4 of the 4 no-match rows above; not named on each`; with 2 rows both overlapping `MOD-1` it is still named (count under 3);
  - reopened: a sub-issue with every sub-issue closed and `reopened: true` gives the reopened row and no close line; one a merged card names gives `reopened by hand, left open (done in MOD-9 (#41))`; a reopened root gives the reopened row last and no root close line;
  - partial: a merged card with `partial: true` gives the partly-done row and no close line, and the root stays unproposed;
  - title: a done row ends `: "<title>"`; an 81-character title is cut to 80 plus `…`; a card with no title gives today's row;
  - confirm line: 1, cap, and cap+1 live closes each give the exact line; none gives no line;
  - update the existing tests that pin the `not planned` lines.
- `tests/node/reconcileall.node.mjs` and `tests/node/reconcilematch.node.mjs`: update the pinned `not planned` lines; one `reconcileAllText` test of the confirm line counting closes across two epics.
- `tests/reconcile.test.ts`, engine: the view mock answers `stateReason: 'REOPENED'` for one sub-issue whose sub-issues are all closed: the dry run shows the reopened row, and `--confirm` does not close it. Update the existing `not planned` expectation.
- Do not edit `tests/harness.ts`. No home-folder path in a test.

Run in the foreground only the node files you touch and `tests/reconcile.test.ts` (however the repo's lessons say to run one engine file; if a filter does not narrow the run, say so), and `node bin/typecheck.mjs .` (must exit 0). The verifier runs the full suites.

## Left to you

How the broad count is computed and stored inside `reconcileOf`; whether the reopened check sits in one helper; the wording of the guide's added sentences, within Design 6, as long as every row is quoted word for word.

## Done when

A reconcile report never names a broad merged card on each no-match row and lists it once instead; a no-match row has no close line; a parent or sub-issue reopened by hand is listed as reopened and never closed, dry run or confirm; an issue named by a `partial: true` merged card is listed as partly done and never closed; done rows carry the card title; the dry run ends with the confirm-calls line when there is a live close. All gates pass.

## Testing

- Planned: tests/node/reconcile.node.mjs: reconcileText prints no '# gh issue close' line for a no-match row
- Red test: failed before the change (.delegation/MOD-446/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 20 s · verify pass reused at merge
- Gate node: pass · 2408 pass, 0 fail, 1286 skipped (engine tests: claude plugin test runs them) · 45 s · verify pass reused at merge
- Gate test: pass · 2412 pass, 0 fail, Ran 2412 tests across 116 files. [279.38s] · 4.7 min · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 8 s · verify pass reused at merge
- Test files changed: 5 (tests/allow.test.ts, tests/node/reconcile.node.mjs, tests/node/reconcileall.node.mjs, tests/node/reconcilematch.node.mjs, tests/reconcile.test.ts); tests added: 12
- Attempts: 2

## Review

Brain review (Opus 5.5): read the whole diff of reconcile.ts and register.ts. A no-match row no longer gets a commented not-planned close line. A merged card whose scope overlaps 3 or more no-match rows and more than half of them is listed once as broad and named on no row; each row names its first overlapping card that is not broad. The reconcile view adds stateReason, and a reopened sub-issue or root that would have been proposed for a close is listed as reopened by hand and left open; because it is not in the done list, it also blocks the root's close. A merged card with partial: true lists its issue as partly done and left open. Done rows end with the card title, cut at 80 characters. The dry run ends with the confirm-calls line at treeImportBatch. allow.ts gains one more exact, read-only gh issue view field list (the existing one plus stateReason), pinned in tests/allow.test.ts and granted by amend. Attempt 1's one refute (a five-cell row in the four-column contracts table, placed before fixes) was fixed in attempt 2 with the row I dictated; the re-check confirmed 5 and refuted none. Follow-up, not in this card: merge finish still closes a partial card's own issue. Accept.
