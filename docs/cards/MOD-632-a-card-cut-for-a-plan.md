---
id: MOD-632
title: A card cut for a plan item with an after list is written blocked on the cards of the items it waits for, and refused when one has no card yet
domain: mod
tier: standard
tier_reason: every rule and line decided in the card; one pure file, one deps member, one shared read
status: merged
judged: 3c649b2e88b1b25ec5b669ff4eb5ed81ba15d5a3
patch: 33049cb7aaf3a9b95c4f3ae563770505e25b0efc
issue: 974
fixes: []
scope: [hooks/lib/planorder.ts, hooks/lib/cardrun.ts, hooks/register.ts, tests/node/planorder.node.mjs, tests/planorder.test.ts, tests/node/release.node.mjs, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/planstate.ts, hooks/lib/plancheck.ts, hooks/lib/landtree.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

A version 2 plan file can say that a task waits for another (`after`). A card cut for that task's issue does not know it, so it can be dispatched before the work it depends on. The card tool should work the blockers out from the plan and write the card blocked, just as it does for `blockedBy`.

## Decided

### The pure part: `hooks/lib/planorder.ts` (new file)

Export `planWaits(plans: readonly { file: string; source: string }[], issue: number): PlanWaits | undefined`, with:

- `type PlanWaits = { file: string; title: string; waits: PlanWait[]; notes: string[] }`
- `type PlanWait = { key: string; title: string; issue?: number }`

The rules:

- **Which file.** Go through the files in the order given. Skip any that does not parse with `parseTreePlan` or is not version 2. Use the first item, in file order, whose `issue` equals `issue`. If no file holds such an item, return `undefined`.
- **The keys it waits on.** Take the item's own `after` keys. If the item is a task, bug or spike, add the `after` keys of every story above it, so a story's `after` applies to every task under it. Keep the first sighting of each key and keep the order.
- **What each key stands for.** Look each key up among the items of the same file.
  - A key that names a task, bug or spike stands for that item.
  - A key that names a story stands for every task, bug and spike under that story, at any depth, in file order.
  - A key that names an epic or feature stands for nothing. Add the note `note: after "<key>" names a <type>; only stories, tasks, bugs and spikes order cards`.
  - A key that names no item stands for nothing and adds no note; the plan check already reports it.
  - Drop the item itself if a key leads back to it.
  - Drop any item already in `waits`, matching by key, or by title when the item has no key.
- **Each wait** carries the item's `key` (or `""` when it has none), its `title` and its `issue` when the file holds one.
- `file` is the file as given and `title` is the item's own title.

Import only from `./landtree`. The file stores nothing and reads nothing.

### The card tool: `hooks/lib/cardrun.ts`

- Add a deps member to `CardDeps`:

  ```ts
  planWaits: (root: string, issue: number) => Promise<{ file: string; title: string; waits: (PlanWait & { closed: boolean })[]; notes: string[] } | undefined>
  ```

- In `runCardBody`, read `input.issue` as `Number(input.issue)`. When it is a whole number of 1 or more and `target` is undefined, call `d.planWaits(root, issue)`. Do this before the board is read, and skip it for a card whose `repo` input is `none`.
- Judge each wait in order. The first refusal wins, and when a refusal is returned nothing is written.
  1. **It has no issue:** return `card refused: this item waits on "<title>", which is not filed yet; file the plan first (/delegation tree import <file> --dry-run)`.
  2. **`closed` is true:** it is not a blocker.
  3. **A card on the board names its issue:** add `#<issue>` to the blockers. If that card is merged or accepted, `resolveBlockedBy` turns it into the existing `note: blockedBy <id> already merged; not a blocker` line.
  4. **Otherwise:** return `card refused: this item waits on #<issue> "<title>", which has no card yet; cut that card first`.
- **Merging with `blockedBy`.**
  - The issues from step 3 are added after the caller's own `blockedBy` entries; they do not replace them.
  - If the caller already named the same issue, or the id of the card that names it, it appears once.
  - The merged list goes to `cardsFromFields` as `blockedBy`.
- **The board.** It is read when the card has a parent, names `blockedBy`, or gets at least one plan blocker. Widen the existing `if (hasParent || input.blockedBy !== undefined)` condition. This needs the list of issues that have a card, so read the board before step 3. Do it by moving the board read ahead of the plan step, still under the widened condition.
- **Output lines.**
  - `d.planWaits`'s `notes` are added to the output lines.
  - For each plan blocker: `note: the plan <file> orders this item after #<issue> "<title>"`.
  - Both go out the way the card's other `notes` do.

### `hooks/register.ts`

- **`planWaitsOf($, root, issue)`**, its own reader.
  - It lists `.delegation/plans` the way `planHoldOf` does: `.json` files only, sorted by name, missing folder gives `undefined`, `file` as `.delegation/plans/<name>`.
  - It calls `planWaits`.
  - For each wait with an issue, it reads that issue's state.
  - Do not change `planHoldOf`: the next card changes it, and the two are kept apart to avoid a clash.
- **The state read is the one the planned-task match already makes.**
  - Move the per-number read in `plannedFor` into one helper, `issueStateOf($, root, ownerRepo, n, at)`, and call it from both places.
  - The helper uses the same cache (`issueStates`, `cachedState`, `rememberState`), the same `gh issue view <n> --repo <ownerRepo> --json number,title,state,labels,body,subIssues` argv, the same 15000 ms timeout, and the same `landRepo = ownerRepo` setting before the read.
  - `plannedFor`'s behaviour does not change.
  - `closed` is true only when the state read is `CLOSED`. A failed read, or no `ownerRepo`, counts as open.
- Add `planWaits: (root, issue) => planWaitsOf($, root, issue)` to `cardDeps`.
- Dispatch does not check the plan's order. A card written by hand is not judged by it.

### Tests

- **`tests/node/planorder.node.mjs` (new)**, under `MOD-632`:
  - a task's own `after`;
  - a story's `after` reaching its task;
  - a key naming a story standing for that story's tasks;
  - a key naming a feature giving the note;
  - an unknown key giving nothing;
  - a key leading back to the item itself being dropped;
  - a version 1 file and a file that does not parse being skipped;
  - an issue no file holds giving `undefined`;
  - two files holding the issue, where the first by order wins.
- **`tests/planorder.test.ts` (new engine file)**, using the gh fake shape of `tests/issuematch.test.ts`. The plan has a task `write-on-quit` with `after: ["save-format"]`, both filed (issues 21 and 20).
  - A card on the board for issue 20 with `status: queued`: the card tool with `issue: 21` writes a card with `status: blocked` and `blocked_by:` naming that card's id, and the output has the `orders this item after #20` note.
  - The board card for issue 20 is `status: merged`: the card is written `status: queued`, and the output has the existing `already merged; not a blocker` note.
  - No card for issue 20, and its view says `OPEN`: refused with the `has no card yet` line, and no card file is written.
  - No card for issue 20, and its view says `CLOSED`: written queued.
  - `save-format` holds no issue in the file: refused with the `not filed yet` line.
  - The caller passes `blockedBy: ["#20"]` too: the card names the blocker once.
- **Release:** in `tests/node/release.node.mjs`, add a `MOD-632` test. A card whose `blocked_by` came from the plan is released by `releasePlan` when its blocker merges. It is the existing release shape; only the title says where the blocker came from.
- **Before you start,** grep `tests/` for whole-value pins of `CardDeps` members and of `plannedFor`'s gh calls (counts of `issue view` runs). A test that counts views must still pass unchanged. Name any you touch in the report.

### Docs and changelog

- `docs/guide.md`: one paragraph after the paragraph on parent scope and blocked siblings (the one that ends with `[Parent scope](contracts.md)`). It says:
  - a card cut for a plan item with `after` is written blocked on the cards of the items it waits for;
  - a closed item and a merged card do not block;
  - an item with no card, or not filed, refuses the card with the line;
  - a story's `after` covers its tasks;
  - the order is read only when the card is cut.
- `CHANGELOG.md`: the FIRST bullet under `## Unreleased` / `### Added` (directly after the heading's blank line; another card running beside this one adds the last bullet), word for word:

~~~
- **A plan's order reaches its cards.** A card cut for a plan item that has an `after` list is written blocked on the cards of the items it waits for, and is released when they merge. (MOD-632, #974)
~~~

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

The red run: write `tests/node/planorder.node.mjs` first and run the node suite before `hooks/lib/planorder.ts` exists. Save that output as the red evidence.

## Left to you

- choice: the name and the exact signature of the state-read helper, within "one helper, both callers, behaviour unchanged".
- choice: the guide paragraph's wording.

## Not in this card

- Starting ready work in plan order. That needs the mod to start workers.
- Dispatch checking the plan's order.
- Any change to `planHoldOf`, `planstate.ts` or the plan check.

## Done when

- hooks/lib/planorder.ts exports planWaits with the card's rules; it imports only ./landtree
- The card tool, for a card naming an issue that is a version 2 plan item with after, writes it blocked on the cards of open waited-on items, skips closed items and merged cards, and refuses an item with no card or not filed with the card's lines
- A caller's blockedBy is kept and a blocker appears once
- plannedFor and the new reader share one issue-state helper; plannedFor behaves as before
- planHoldOf, planstate.ts and the plan check are unchanged
- The node, engine and release tests the card lists pass; docs/guide.md has the paragraph; CHANGELOG.md has the entry first under Added
- validate, node, typecheck and the engine suite pass

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-632/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 18 s
- Gate node: pass · 3081 pass, 0 fail, 1628 skipped (engine tests: claude plugin test runs them) · 35 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 14 s
- Gate test: pass · 2744 pass, 0 fail, Ran 2744 tests across 157 files. [146.80s] · 4 min
- Test files changed: 3 (tests/node/planorder.node.mjs, tests/node/release.node.mjs, tests/planorder.test.ts); tests added: 17

## Review

Brain review (Opus 5.5): the diff matches the card. planWaits is pure and imports only ./landtree. The card tool judges each wait in order (not filed, closed, a card on the board, no card), adds the plan's issues after the caller's blockedBy without repeating one, and lets resolveBlockedBy handle merged blockers and their note. The board read is widened. issueStateOf now holds the cached gh read that plannedFor used, and its argv and cache are unchanged. planHoldOf, planstate.ts and the plan check are untouched. The hygiene scan found nothing. Review: 17 confirmed, 2 misreported (the worker's own test-count statements; no test needed a change). Edge left for later: if two board cards name the same waited-on issue, resolveBlockedBy refuses with its existing two-cards error.
