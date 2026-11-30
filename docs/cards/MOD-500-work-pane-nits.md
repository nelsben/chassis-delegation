---
id: MOD-500
title: "Work pane nits: every row of a long list keeps its status pill, the bar boxes get per-item keys, three repeated calls are made once, and the guide's toolbar sentence is rewritten"
domain: mod
tier: standard
status: merged
issue: 704
scope: [hooks/lib/workpane.tsx, hooks/lib/work.ts, tests/workpane.test.ts, tests/node/workpill.node.mjs, docs/guide.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/**, hooks/register.ts, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/workpill.node.mjs: pictureKinds for 200 marks, 200 pills and 10 bars under a budget of 240 gives pills and bars true and marks false"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #704. Reviews of the Work pane cards left small notes that were never carded. Each was checked against the code on 2026-11-29 and still holds.

The one a person can see: one drawing holds at most 240 pictures. A list row draws a type mark and a status pill, and a parent row a bar, so in a list of about 120 rows or more the pictures run out part way down and the later rows fall back to text lozenges. The list can hold 200 rows (`ROW_CAP`).

**Order.** Other queued Work pane cards change `hooks/lib/workpane.tsx` too. Dispatch this card when none of them is in flight.

## Before you start

Read these:
- In `hooks/lib/workpane.tsx`: `picture` and the comment above it, `markNode`, `pillNode`, `bar`, the list row builder, the board card and the detail view where `badge(it)` and `body(pick)` are called.
- In `hooks/lib/work.ts`: `ROW_CAP`, `leavesOf`, and the row list the list view draws from.
- In `tests/workpane.test.ts`: the assertions on the keys `work-bar-done` and `work-bar-track`, and the test "with 260 leaves on vscode at most 240 Svgs are drawn…".
- `tests/node/workpill.node.mjs`, for the style of the node tests.

## Design

1. **A picture plan for the list.** In `hooks/lib/work.ts`:

~~~
export const PICTURE_BUDGET = 240
export function pictureKinds(n: { marks: number; pills: number; bars: number }, budget = PICTURE_BUDGET): { marks: boolean; pills: boolean; bars: boolean }
~~~

   - `pills` is true when `n.pills <= budget`.
   - `bars` is true when `pills` is true and `n.pills + n.bars <= budget`.
   - `marks` is true when `bars` is true and `n.pills + n.bars + n.marks <= budget`.

   Each kind is drawn for the whole list or not at all, so the first row and the last look the same.

2. **The list view uses it.** Before drawing the list on a surface with `Svg`, count the pictures the rows would ask for: one mark for each row that draws a type mark, one pill for each row that draws a status lozenge, one bar for each parent row whose bar is shown at this width. Call `pictureKinds`. A kind that is false draws its terminal form on every row (the mark's glyph text, the Text lozenge, the box bar). The counter in `picture` stays as the last guard and its limit becomes `PICTURE_BUDGET`. The board and the detail view are unchanged.

3. **Per-item keys on the bar boxes.** `bar` takes the row's id as its first parameter, and its two boxes are keyed `work-bar-done-<id>` and `work-bar-track-<id>`. Use the id the row's own key is built from.

4. **Calls made once.** No output changes.
   - The board card and the detail field each call `badge(it)` twice: hold it in a `const`, as the list row already does.
   - The detail view calls `body(pick)` twice in one expression: hold it in a `const`.

5. **Spacing.** In `hooks/lib/work.ts`, `const leavesOf =(` becomes `const leavesOf = (`.

6. **`docs/guide.md`.** Replace the sentence that begins "The pane has a toolbar that starts with a bold `Work` heading" and ends "(the phone has no search)." with, word for word:

~~~
The pane has a toolbar. It starts with a bold `Work` heading, followed by a search box that filters on Enter, an epic select when there is more than one epic, a Show done toggle and Refresh. On the desktop, the editor and the phone the toolbar is one line of links, and a Filter link opens the search box and the epic select on a line of their own (the phone has no search).
~~~

   The rest of the paragraph is unchanged.

7. **CHANGELOG.md**, under `## Unreleased`, `### Fixed`, word for word:

~~~
- **A long Work list keeps its status pills to the last row.** Past about 120 rows the later rows fell back to text; now the type marks draw as text for the whole list when the pictures would run out, and every row keeps its pill. (MOD-500, #704)
~~~

## Tests

`tests/node/workpill.node.mjs`:
- the red test;
- everything fits (100 marks, 100 pills, 5 bars): all true;
- pills alone over the budget: all false;
- pills fit and bars do not: pills true, bars and marks false.

`tests/workpane.test.ts`:
- the "260 leaves" test: every drawn row has a pill Svg, no row has a mark Svg, and at most 240 Svgs are drawn; retitle it;
- a list of 20 rows still draws mark Svgs;
- the assertions on `work-bar-done` and `work-bar-track` find the boxes by the new keys of a named row.

Run each changed test file alone and `node bin/typecheck.mjs .` in the foreground.

## Left to you

- Where the count in item 2 is taken, as long as it is taken once per drawing.
- Helper names beyond `pictureKinds` and `PICTURE_BUDGET`.

## Not in this card

- Raising the picture limit or `ROW_CAP`.
- The board and detail views' pictures.
- The toolbar, the action column and the board cards (other cards).

## Done when

- A list of 200 rows on a surface with pictures shows a pill on every row.
- The bar boxes carry per-item keys.
- `badge` and `body` are each called once where they were called twice.
- The guide sentence and the CHANGELOG line are in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/workpill.node.mjs: pictureKinds for 200 marks, 200 pills and 10 bars under a budget of 240 gives pills and bars true and marks false
- Red test: failed before the change (.delegation/MOD-500/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 5 s · verify pass reused at merge
- Gate node: pass · 2501 pass, 0 fail, 1318 skipped (engine tests: claude plugin test runs them) · 13 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 3 s · verify pass reused at merge
- Gate test: pass · 2448 pass, 0 fail, Ran 2448 tests across 132 files. [130.57s] · 2.2 min · verify pass reused at merge
- Test files changed: 2 (tests/node/workpill.node.mjs, tests/workpane.test.ts); tests added: 6
- Worker ran:
  - `node bin/typecheck.mjs .` -> exit 0
  - `claude plugin validate` -> passed
  - node suite -> 2501 pass, 0 fail
  - `claude plugin test` on the whole worktree, run once in the foreground -> 2448 pass, 0 fail

## Review

Brain review (Opus 5.5): diff read. PICTURE_BUDGET 240 and the pure pictureKinds (pills, then bars, then marks, each gated on the one before) are in work.ts; the list counts marks, pills and bars once from v.rows and the layout, and each kind is drawn on every row or none, with picture() kept as the last guard. Bar boxes are keyed by the row's slug. badge(it) and body(pick) are each called once. Guide sentence and CHANGELOG line word for word. Known, accepted as the card's scope: board view still spends list picture budget because the table is built eagerly, and a full 240-picture list leaves the side detail pill as its text lozenge.
