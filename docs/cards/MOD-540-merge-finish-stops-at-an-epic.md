---
id: MOD-540
title: Merge finish stops at an epic: its close is printed for a person to run
domain: mod
tier: standard
tier_reason: engine tests across merge finish and three docs pages, so no cheaper draw on the first attempt
status: merged
issue: 775
scope: [hooks/lib/tree.ts, hooks/lib/mergecmd.ts, hooks/register.ts, tests/node/finishissue.node.mjs, tests/node/tree.node.mjs, tests/finishissue.test.ts, tests/merge.test.ts, docs/guide.md, docs/contracts.md, docs/review-and-merge.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/lib/landnudge.ts, hooks/lib/reconcile.ts, hooks/templates/**, docs/internals.md]
red_test: tests/node/finishissue.node.mjs: walkAncestors on task, story, epic closes the story and returns epic for the top issue, and finishLines prints the two comment lines and no live close for it
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

Merge finish closes a task's issue and then each ancestor whose sub-issues are all closed, and that walk also closes the epic at the top. Closing an epic is the owner's call, because an epic often has work that is not filed yet. This card gives the mod one shared answer to "is this an epic" and makes finish stop there; the next card does the same for tree reconcile.

## Decided

What an epic is (two new exported pure functions in `hooks/lib/tree.ts`):

- `hasEpicLabel(view: unknown): boolean` is true when the parsed issue view's `labels` list holds a label named `type:epic`.
- `isEpicView(view: unknown): boolean` is true when `hasEpicLabel(view)` is true, or when the view has at least one sub-issue (`subIssues.nodes`) and its `parent` is `null` or absent.
- Both take the parsed JSON of a `gh issue view` answer. A value that is not an object gives `false`. A caller must pass a view that asked for `parent`.

The walk (`hooks/lib/mergecmd.ts`):

- `Ancestor` gains `epic?: boolean`.
- `walkAncestors` returns one more optional field, `epic?: { number: number; total: number; comment: string }`.
- When the walk reaches an ancestor with `epic: true`: with a sub-issue still open it returns today's `stop`, unchanged; with every sub-issue closed it pushes no close for it, ends the walk and returns `epic` with that ancestor's number, the count of its sub-issues, and the comment it would have used (`all <k> tasks done` for the direct parent, `all <k> sub-issues done` above it).
- An ancestor without `epic: true` is handled exactly as today.
- `closesOf` keeps its shape. It never lists an epic, because the walk pushes no close for one.
- `finishLines`: when the walk returns `epic`, the place where the still-open line goes today (last in the block) holds two lines, in this order:
  - `# epic #<n>: all <m> children closed; it closes on the owner's yes`
  - `# gh issue close <n> --repo <owner/repo> --comment '<comment>'` (the comment quoted as the live close lines quote theirs)
- No live `gh issue close` line is printed for an epic.

Finish (`hooks/register.ts`):

- Every `Ancestor` finish builds from a `gh issue view` answer carries `epic: isEpicView(<that parsed answer>)`, the direct parent included. The view already asks for `labels` and `parent`; no command changes.
- Finish runs no close on an epic. Because `closesOf` stops at the epic, finish reads no issue above it.
- The parent nudge (`parentNudge`) and its wording are not changed.

The texts:

- `docs/guide.md`, the table row that starts `| \`is it done\``: `the finish closes the task and its ancestors.` becomes `the finish closes the task and its ancestors below the epic.`
- `docs/guide.md`, directly after the table row that starts `| Each ancestor above the task, up to four levels`, add the row: ``| An epic (an issue with the `type:epic` label, or with sub-issues and no parent) whose children are all closed | nothing: finish prints its close as a comment for a person to run | `# epic #<n>: all <m> children closed; it closes on the owner's yes` |``
- `docs/contracts.md`, the table row that starts `| Merge finish, close of the parent`: add at the end of its second cell: ``An epic (an issue with the `type:epic` label, or with sub-issues and no parent) is never closed by finish: the block prints `# epic #<n>: all <m> children closed; it closes on the owner's yes` and its `gh issue close` line as a comment.``
- `docs/contracts.md`, the line that ends `#8 closed too when every other sub-issue of #8 is closed.`: it becomes `#8 closed too when every other sub-issue of #8 is closed and #8 is not an epic.`
- `docs/review-and-merge.md`, the paragraph that starts `A card whose frontmatter has \`issue: <n>\``: add the same sentence as in `docs/contracts.md` at the end of that paragraph.
- `CHANGELOG.md`, under `## Unreleased`, at the end of the list under the heading `### Changed` (it exists), with:

```
- **Merge finish no longer closes an epic.** Finish closes a parent whose children are all closed, as before, and stops at the epic: its close is printed for a person to run. An issue with the `type:epic` label, or with sub-issues and no parent, counts as an epic. (MOD-540, #775)
```

Existing tests that pin the old behaviour (they change; nothing else in those files does):

- `tests/finishissue.test.ts`, the test `two views answered: the task, the parent and the grandparent are closed in order`: issue 40 has sub-issues and no parent, so it is now an epic. The test is renamed to say so; it expects the closes `['52', '50']`, the two comment lines for #40 (`all 1 children closed` and `--comment 'all 1 sub-issues done'`) in the output, and no `closed #40`.
- `tests/merge.test.ts`, the two tests whose names start `MOD-200:` in `describe('MOD-195: the parent close line')`. The describe's shared `parentView` fixture answers issue 50 with sub-issues and no `parent`, so issue 50 is an epic there now. The third test of that describe (`the view fails: today's comment line`) fails the view and needs no change: these tests must go on testing a real parent close. Give the parent's view a `parent` and answer the view of that grandparent.

## Left to you

- How the grandparent's view is answered in the `tests/merge.test.ts` MOD-200 group (an epic with every sub-issue closed, or with one still open), and which assertions on the block's lines change because of the extra line. Pick the form that changes the fewest assertions. The hand-back lists every existing test you changed, by file and name, and what changed in it.
- How the direct parent's flag reaches `walkAncestors` (the `chain` form already carries one `Ancestor` per level).
- `tests/reminders.test.ts` also answers issue 50 with sub-issues and no parent, so it is an epic there now. Its tests assert only the `parentNudge` reminder rows, which this card does not change, so they should pass unchanged; the file is read, not changed.
- If another existing test fails because its top issue is now an epic, and its file is not in scope, stop and send an amend for that file; do not work around it.
- `hooks/lib/landnudge.ts` and `hooks/lib/reconcile.ts` are forbidden on purpose: the nudge keeps its wording, and reconcile is the next card.

## Not in this card

- `tree reconcile` still closes an epic: the next card changes it and uses `isEpicView`.
- No new command and no new field in the issue view.
- No change to the task's own close or to the comment words of a parent's close.
- The upgrading note is written by the release card.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms).

## Done when

- The red test passes. In `tests/node/finishissue.node.mjs`, a chain of a story (every sub-issue closed, no `epic`) and above it an issue with `epic: true` and every sub-issue closed gives one close (the story) and `epic: { number, total, comment: 'all <k> sub-issues done' }`; `finishLines` for the same input ends with `# epic #<n>: all <m> children closed; it closes on the owner's yes` and then `# gh issue close <n> --repo <owner/repo> --comment 'all <m> sub-issues done'`, and holds no live `gh issue close <n>` line for the epic.
- A node test in `tests/node/finishissue.node.mjs` shows an epic that is the direct parent: only the task is closed and the commented close line carries `all <k> tasks done`.
- A node test in `tests/node/finishissue.node.mjs` shows an epic with one sub-issue still open: the walk returns today's `stop`, `finishLines` prints today's `# parent #<n>: K of M still open (...)` line, and no epic line is printed.
- A node test in `tests/node/finishissue.node.mjs` shows a chain of four ancestors with no `epic` flag and every sub-issue closed: four closes, as today, and no `epic` in the result.
- `tests/node/tree.node.mjs` tests `isEpicView` and `hasEpicLabel` in `hooks/lib/tree.ts`: the `type:epic` label gives true with or without a parent; sub-issues with `parent: null` and sub-issues with no `parent` key give true; sub-issues with a parent give false; no sub-issues, no parent and no label give false; a value that is not an object gives false.
- In `tests/finishissue.test.ts` the test that closed issue 40 now expects the closes `['52', '50']`, both comment lines for #40 in the output, and no `closed #40`. No `gh issue close 40` call is run.
- In `tests/merge.test.ts` the MOD-200 tests still assert that finish runs a real parent close: their parent view carries a `parent`, and the grandparent's view is answered. The hand-back lists every existing test changed, by file and name, with what changed.
- `docs/guide.md`, `docs/contracts.md` and `docs/review-and-merge.md` carry the sentences and the table row the card gives, word for word, and `CHANGELOG.md` carries the `### Changed` entry under `## Unreleased`.
- `hooks/lib/landnudge.ts` and `hooks/lib/reconcile.ts` are not changed, and `tree reconcile` behaves as before.
- No existing test is deleted, weakened or inverted except the ones this card names: the one test in `tests/finishissue.test.ts` and the MOD-200 group in `tests/merge.test.ts`.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It may grow by up to 400 bytes: the import of `isEpicView` and the `epic` flag on each ancestor finish builds.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/finishissue.node.mjs: walkAncestors on task, story, epic closes the story and returns epic for the top issue, and finishLines prints the two comment lines and no live close for it
- Red test: failed before the change (.delegation/MOD-540/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2713 pass, 0 fail, 1527 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2644 pass, 0 fail, Ran 2644 tests across 145 files. [102.86s] · 1.7 min · verify pass reused at merge
- Test files changed: 4 (tests/finishissue.test.ts, tests/merge.test.ts, tests/node/finishissue.node.mjs, tests/node/tree.node.mjs); tests added: 8
- Worker ran:
  - the red run before any source change -> 5 failures (the walk and `finishLines` tests, plus the three `isEpicView` tests); the two cases that already held today'

## Review

Brain review (Fable 5.2): read every changed line of hooks/lib, hooks/register.ts and the docs at 5106039. isEpicView and hasEpicLabel are in hooks/lib/tree.ts: the type:epic label, or sub-issues with no parent. walkAncestors returns the epic with its comment and pushes no close for it when every sub-issue is closed; an epic with one open still returns today's stop. finishLines prints the epic line and the commented close in the slot of the still-open line. Finish sets the flag on the direct parent and on each ancestor from its own view, so nothing above an epic is read. The one named finishissue test and the shared fixture of the MOD-195 describe changed as the card allows; tests/reminders.test.ts is unchanged. One nit kept for a later docs card: the contracts table cell had no full stop before the added sentence. One Sonnet attempt; review 13 confirmed, none refuted. Gates: validate 0, node 2713, typecheck 0, engine 2644. hooks/register.ts 698,423 to 698,764 bytes.
