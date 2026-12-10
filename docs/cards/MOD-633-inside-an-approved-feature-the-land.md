---
id: MOD-633
title: Inside an approved feature the land tool files a story, task, bug or spike without confirm and adds it to the plan file; paths outside are refused
domain: mod
tier: standard
tier_reason: every rule, line and test decided in the card; one pure helper and one land handler branch
status: merged
judged: 9cbc5e92fe230052502e7eac52687200313f13f4
patch: 8169089448e9587f79c5ccd625ccb8381b6e5f2d
issue: 977
fixes: []
scope: [hooks/lib/planorder.ts, hooks/register.ts, tests/node/planorder.node.mjs, tests/planland.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/planstate.ts, hooks/lib/plancheck.ts, hooks/lib/landtree.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

Inside a feature the owner has approved, every new story, task, bug or spike still needs a separate yes before the land tool files it, though the approval already covers the feature's paths. This card adds the one case that files without `confirm`. It also refuses work that reaches outside an approved feature.

## Decided

### The pure part: `hooks/lib/planorder.ts` (add to the MOD-632 file)

Export `planParent(plans, parent, type, paths, approved)`. Its types:

- `plans: readonly { file: string; source: string }[]`
- `parent: number`
- `type: string`
- `paths: readonly string[]`
- `approved: (n: TreeNode, file: string) => boolean`
- it returns `PlanParent | undefined`, where
  `type PlanParent = { kind: 'file'; file: string; idx: number[]; owner: TreeNode; parent: TreeNode } | { kind: 'refuse'; line: string }`

Its rules:

- **Which item.** Go through the files in the order given. Skip a file that does not parse with `parseTreePlan`, or is not version 2. Use the first item, in file order, whose `issue` equals `parent`. If no file holds one, return `undefined`. `idx` is that item's index path from the top `items` list, the same form `setIssueAt` takes.
- **The owner.** Take the chain of the item and the items above it. The owner is the nearest feature in that chain, or the nearest epic when the chain holds no feature. This is the same rule as MOD-629's `planHold`. If there is no owner, or `approved(owner, file)` is false, return `undefined`.
- **The type.** If `type` is not story, task, bug or spike, return `undefined`. Also return `undefined` if `orderError(item.type, type)` from `./landtree` gives an error.
- **The paths.**
  - The owner has no paths: every path is inside.
  - Otherwise, each of `paths` must pass `contained(p, owner.paths)` from `./scopetree`.
  - The first path that does not pass returns `{ kind: 'refuse', line }`, where `line` is:
    `land refused: <path> sits outside the approved <owner type> "<owner title>"<' (#n)' when the owner has an issue> in <file>; widen its paths and ask the owner to approve it again (/delegation plan approve <file><' <key>' when the owner has one>)`
- **Otherwise**, return `{ kind: 'file', file, idx, owner, parent: item }`.

Also export `addChildAt(raw: unknown, idx: readonly number[], child: Record<string, unknown>): boolean`. It walks `idx` the way `setIssueAt` does and appends `child` to that node's `children`, creating the list if it is missing. It returns false when the path does not lead to an object.

Import only from `./landtree` and `./scopetree`.

### The land tool: `landWith` in `hooks/register.ts`

- **Where the check sits.** Add the check right after the parse-error return, when `a.parent` is defined. It is the same in a strict and a loose repo.
  - Read the plans with a new `planParentOf($, root, parent, type, paths)`. It lists `.delegation/plans` the way `planHoldOf` does: `.json` only, sorted by name, the file as `.delegation/plans/<name>`, and a missing folder means no plans.
  - For each file, read its records with `approvalRecordsOf`, the existing helper.
  - Pass `(n, file) => approvalOf(n, records.get(file)?.(n)) === 'approved'`. An item that changed since approval, or whose approval is not recorded here, is therefore not approved for this purpose.
- **A refusal** returns its `line` at once. Nothing is written, no landed file is written and gh is not run. This holds with or without `confirm`, and with `dryRun` too.
- **A `file` result with no `dryRun`:** the call goes on as if `confirm: true` were given. Every place in `landWith` that reads `a.confirm === true` reads the combined value. With `dryRun`, it stays a dry run as today.
- **After a create through the auto path:**
  1. Read the plan file again.
  2. If `filedIn(source)` already holds the new issue number, add nothing.
  3. Otherwise:
     - parse the file as JSON;
     - call `addChildAt(raw, idx, { type, title, paths, issue })`, using the title that was filed and the paths as given;
     - write the file the way tree import writes it after `setIssueAt` (`JSON.stringify(raw, null, 2)` and a newline).
  4. Add two lines to the result, just before its last line:
     - `filed without confirm: inside the approved <owner type> "<owner title>" (<file>)`;
     - on a good write, `added to the plan <file> under "<parent title>"`; on a failed write, `plan <file> not updated: <error>`.

  The issue stays filed either way.
- **Reuse.** The landed file's already-filed path (an earlier landing reused) adds nothing to the plan beyond what step 2 allows.
- **Unchanged cases:**
  - no `parent`;
  - a parent that no version 2 plan holds;
  - a parent whose owner is not approved;
  - a type that is not story, task, bug or spike, or does not rank below its parent.

  These behave exactly as today: a preview without `confirm`, a filing with it.

### Tests

- **`tests/node/planorder.node.mjs`.** Add a `MOD-633` describe with these cases:
  - a task under an approved feature's story, inside: `file`;
  - the same, outside: `refuse`, with the full line;
  - an owner not approved: `undefined`;
  - no file holds the parent: `undefined`;
  - an epic as owner when there is no feature;
  - a feature with no paths: `file`;
  - type `feature` under a feature: `undefined`;
  - type `story` under a story: `undefined`;
  - a version 1 file skipped;
  - `addChildAt` with and without an existing `children` list.
- **`tests/planland.test.ts` (new engine file).** Use the gh fake shape of `tests/land.test.ts`.
  - **The setup:** a version 2 plan with an epic, a feature (`key: "save"`, `paths: ["src/save/**"]`, `issue: 10`) and a story (`issue: 11`).
  - **The approval:** an `approved` field whose sum is `approvalSum` of the feature, plus the store record at `approvalKey(<abs file>, "save")`. Import both from `hooks/lib/planstate`.
  - **The cases:**
    - land `task` with `parent: 11`, `paths: ["src/save/format.ts"]`, no `confirm`: one `gh issue create` runs; the result has the `filed without confirm` and `added to the plan` lines; the plan file's story holds the new item with its issue.
    - The same with `paths: ["src/load/x.ts"]`: refused with the line; no gh run; no landed file.
    - The same with the store record removed (approval not recorded here): no gh run; the preview line `nothing filed: call land again with confirm: true` as today.
    - The same with `dryRun: true`: no gh run; the plan file unchanged.
    - No plan folder: the existing preview, as today.
- **Before you start,** grep `tests/` for tests that assert land without `confirm` runs no gh, and for whole-value pins of land's result. They stay unchanged and must still pass, because their fixtures have no version 2 plan. Name any you touch in the report.

### Docs and changelog

- **`docs/guide.md`:**
  - in the land paragraph (the one that says "Land files nothing without your yes"), add a few sentences after "This is the same in a strict and a loose repo." They cover the approved-feature case, the paths rule and its refusal, that the item is added to the plan file, and that dry run stays a dry run;
  - the `file this` table row gains "or, inside an approved feature, at once".
- **`CHANGELOG.md`:** the last bullet under `## Unreleased` / `### Changed`, word for word:

~~~
- Inside a feature the owner has approved, the land tool files a story, task, bug or spike without asking, when its paths sit inside the feature's, and adds it to the plan file. Work that reaches outside is refused until the owner approves a wider scope. (MOD-633, #977)
~~~

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

The red run: add the `MOD-633` node cases first, and run the node suite before `planParent` exists. Save that output as the red evidence.

## Left to you

- choice: the name of the combined confirm value in `landWith`.
- choice: the guide's wording.

## Not in this card

- Posting the approval or a scope change on an issue: that is 3.7-A, after the entry tool writes.
- The land command typed by the person (`/delegation land …`): it goes through the same `landWith`, so it gets the same rule. Do not add anything for it separately.
- Any change to `planstate.ts`, `landtree.ts`, `plancheck.ts` or `planHoldOf`.

## Done when

- hooks/lib/planorder.ts exports planParent and addChildAt with the card's rules, importing only ./landtree and ./scopetree
- land with a parent inside an approved, unchanged feature and paths inside files without confirm, prints the two lines and adds the item to the plan file
- paths outside an approved feature are refused with the card's line, with or without confirm or dryRun, and nothing is written or run
- every other land call behaves as before
- planstate.ts, landtree.ts, plancheck.ts and planHoldOf are unchanged
- the node and engine tests the card lists pass; docs/guide.md and CHANGELOG.md have the card's text
- validate, node, typecheck and the engine suite pass

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-633/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 3101 pass, 0 fail, 1642 skipped (engine tests: claude plugin test runs them) · 12 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 3 s · verify pass reused at merge
- Gate test: pass · 2758 pass, 0 fail, Ran 2758 tests across 158 files. [152.74s] · 2.5 min · verify pass reused at merge
- Test files changed: 2 (tests/node/planorder.node.mjs, tests/planland.test.ts); tests added: 14
- Worker ran:
  - red run of the node suite before `planParent` existed -> 9 MOD-633 failures, saved in `.delegation/MOD-633/red-1.txt
  - `node bin/typecheck.mjs .` -> exit 0
  - `claude plugin validate` -> passed

## Review

Brain review (Opus 5.5): diff read in full. The refusal returns before any write, gh call or landed file for confirm, no confirm and dryRun alike; the combined `confirmed` value is used at the filing, preview and reuse sites; the plan write re-reads the file and skips an issue filedIn already holds. Nit carried (reviewer note): when the plan already holds the issue, the result still says "added to the plan" though nothing was written. Hygiene scan clean. Accept.
