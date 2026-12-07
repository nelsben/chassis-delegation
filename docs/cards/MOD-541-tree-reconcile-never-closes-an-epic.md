---
id: MOD-541
title: Tree reconcile never closes an epic: its close is printed for a person to run
domain: mod
tier: standard
tier_reason: engine tests across both reconcile commands and the confirm path, so no cheaper draw on the first attempt
status: merged
issue: 776
scope: [hooks/lib/reconcile.ts, hooks/register.ts, tests/node/reconcile.node.mjs, tests/node/reconcileall.node.mjs, tests/reconcile.test.ts, tests/reconcileall.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/lib/tree.ts, hooks/lib/mergecmd.ts, hooks/lib/landnudge.ts, hooks/templates/**, docs/contracts.md, docs/internals.md]
red_test: tests/node/reconcile.node.mjs: a root given epic true and every sub-issue closed gets the two comment lines in the close lines and no live gh issue close line
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

Tree reconcile closes an open parent whose sub-issues are all closed, and that includes the epic at the top. Closing an epic is the owner's call. Merge finish already stops at an epic; this card makes reconcile do the same with the same shared function.

## Decided

The card before this one added `isEpicView` and `hasEpicLabel` to `hooks/lib/tree.ts` and made merge finish stop at an epic. This card does the same for `tree reconcile`. Those two functions are used as they are.

The report (`hooks/lib/reconcile.ts`):

- The `root` input of `reconcileOf` gains `epic?: boolean`, and the `root` it returns gains `epic?: true`, set when the input says so. Nothing else in `reconcileOf` changes: an epic root is listed under the same conditions as any root.
- The root's row (`— open, all <k> sub-issues closed`) and the counts line are unchanged.
- The close lines: for a root with `epic`, the live `gh issue close` line is replaced by two comment lines, in this order:
  - `# epic #<n>: all <m> children closed; it closes on the owner's yes`
  - `# gh issue close <n> --repo <owner/repo> --comment '<the comment the live line carries today>'`
- An epic root is not a live close: `liveCloses` does not count it, so a report whose only proposal is an epic root prints no `--confirm` hint.
- In `reconcileAllText` the two lines sort with the other comment lines, after the live ones, and stay together in that order.

Which root is an epic (`hooks/register.ts`, `reconcileWith`):

- `tree reconcile all` lists issues by the `type:epic` label, so each root there is an epic: `epic` comes from `hasEpicLabel` of the root's view.
- `tree reconcile <n>`: the root's view asks for `stateReason`, not `parent`, and the command allowlist has no view with both. When the root is open, has at least one sub-issue and has no `type:epic` label, reconcile reads the root once more with the field set finish uses, `number,title,state,labels,body,subIssues,parent` (already allowed), and `isEpicView` of that answer decides. A second read that fails or cannot be parsed counts as an epic: nothing is closed. A root with the label needs no second read.
- No file under `hooks/lib/allow.ts` changes.

The confirm path (`hooks/register.ts`):

- For an epic root, reconcile runs no close, with or without `--confirm`, also when `--only` names it. Where it would have run the root's close, it adds the two comment lines above to its output. The existing `left open: run again once its sub-issues are closed` line still prints, as today, when a close below the root failed.
- Sub-issues below the root (`done`, `childrenDone`, and `cardsDone` with `--only`) close as today.

The texts:

- `docs/guide.md`, the table row that starts ``| `tree reconcile <n> --confirm` ``: `and an open parent whose sub-issues are all closed` becomes `and an open parent whose sub-issues are all closed (never an epic: its close is printed as a comment for a person to run)`.
- `docs/guide.md`, the list item that starts `6. **Retire what already shipped.**`: add at its end: ``Reconcile never closes an epic (an issue with the `type:epic` label, or with sub-issues and no parent), with or without `--confirm`: it prints `# epic #<n>: all <m> children closed; it closes on the owner's yes` and the close command as a comment.``
- `CHANGELOG.md`, under `## Unreleased`, `### Changed`: the entry that starts `- **Merge finish no longer closes an epic.**` is replaced by:

```
- **The mod no longer closes an epic.** Finish and `tree reconcile` close a parent whose children are all closed, as before, and stop at the epic: its close is printed for a person to run. An issue with the `type:epic` label, or with sub-issues and no parent, counts as an epic. (MOD-540, MOD-541, #775, #776)
```

Existing tests that pin the old behaviour (they change; nothing else in those files does):

- Every test in `tests/reconcile.test.ts`, `tests/reconcileall.test.ts`, `tests/node/reconcile.node.mjs` and `tests/node/reconcileall.node.mjs` that expects a live close line, or a `gh issue close` call, for a root that is now an epic. Each expects the two comment lines and no close call instead.
- At least one engine test in `tests/reconcile.test.ts` must go on testing a real root close: its root is not an epic (the second view answers with a `parent`).

## Left to you

- Which existing tests change and how: the hand-back lists each one by file and name with what changed.
- Where the second read sits in `reconcileWith` and the names of local variables. The second read may be skipped when the root would not be proposed for a close anyway.
- In the engine tests an unanswered `gh issue view` exits 0 with empty output, which this card reads as an epic. So an existing engine test that closes an unlabelled root, and does not answer the second read, now sees no root close: that is one of the tests this card names.
- If an existing test in a file outside scope fails because its root is now an epic, stop and send an amend for that file; do not work around it.

## Not in this card

- A sub-issue below the root that itself carries `type:epic` closes as today.
- Merge finish is not changed.
- No new command shape, no change to the allowlist.
- The upgrading note is written by the release card.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms).

## Done when

- The red test passes. In `tests/node/reconcile.node.mjs`, `reconcileOf` with a root that has `epic: true` and every sub-issue closed returns the root with `epic: true`; the close lines hold `# epic #<n>: all <m> children closed; it closes on the owner's yes` followed by `# gh issue close <n> --repo <owner/repo> --comment '...'`, and no live `gh issue close <n>` line for it.
- A node test in `tests/node/reconcile.node.mjs` shows a report whose only proposal is an epic root: no `--confirm` hint is printed. A root without `epic` gets its live close line and the hint, as today.
- An engine test in `tests/reconcile.test.ts` shows `tree reconcile <n> --confirm` on a root with the `type:epic` label and every sub-issue closed: no `gh issue close <n>` call runs for the root, the two comment lines are in the output, and no second view of the root is read.
- An engine test in `tests/reconcile.test.ts` shows an unlabelled root with sub-issues: reconcile reads it once more with `--json number,title,state,labels,body,subIssues,parent`; with `parent` null the root is not closed and the two comment lines print; with a `parent` the root is closed as today; with the second read failing the root is not closed.
- An engine test in `tests/reconcile.test.ts` shows `--confirm --only <the epic's number>`: no close call runs for the epic.
- An engine test in `tests/reconcileall.test.ts` shows `tree reconcile all --confirm`: the closes below each root run as today and no root is closed.
- In `hooks/lib/reconcile.ts`, `reconcileAllText` keeps the two epic lines together and in order, after the live lines; a node test in `tests/node/reconcileall.node.mjs` shows it.
- `docs/guide.md` carries the two changes the card gives, word for word, and the `### Changed` entry in `CHANGELOG.md` is the one the card gives, replacing the finish-only entry.
- `hooks/lib/tree.ts`, `hooks/lib/mergecmd.ts` and `hooks/lib/allow.ts` are not changed, and merge finish behaves as before.
- No existing test is deleted, weakened or inverted except the ones this card names: tests in the four reconcile test files that expect a close of a root that is now an epic. The hand-back lists each by file and name.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It may grow by up to 900 bytes: the second read, the `epic` flag on the root, and the two lines on the confirm path.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/reconcile.node.mjs: a root given epic true and every sub-issue closed gets the two comment lines in the close lines and no live gh issue close line
- Red test: failed before the change (.delegation/MOD-541/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2721 pass, 0 fail, 1535 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2652 pass, 0 fail, Ran 2652 tests across 145 files. [104.86s] · 1.7 min · verify pass reused at merge
- Test files changed: 4 (tests/node/reconcile.node.mjs, tests/node/reconcileall.node.mjs, tests/reconcile.test.ts, tests/reconcileall.test.ts); tests added: 18
- Worker ran:
  - the whole engine suite twice (before and after the docs edit) -> 2652 pass, 0 fail.

## Review

Brain review (Fable 5.2): read every changed line of hooks/lib/reconcile.ts, hooks/register.ts and the docs at daf3006. reconcileOf carries epic through to the root it returns; an epic root gets the two comment lines in place of the live close and is not counted as a live close, so an epic-only report prints no confirm hint. In reconcileWith a root with the type:epic label is an epic with no second read; for tree reconcile <n>, an unlabelled root the report proposes is read once more with the parent field set and isEpicView decides, and a failed or unparseable read counts as an epic. On confirm an epic root runs no close, with or without --only, and prints the two lines after the left-open check; closes below the root run as before. Two existing tests in the MOD-362 describe of tests/reconcile.test.ts changed as the card names; one still tests a real root close. Guide and changelog texts are word for word. One Sonnet attempt; review 21 confirmed, none refuted. Gates: validate 0, node 2721, typecheck 0, engine 2652. hooks/register.ts 698,764 to 699,610 bytes.
