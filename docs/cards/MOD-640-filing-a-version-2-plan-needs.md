---
id: MOD-640
title: Filing a version 2 plan needs approval, and posts it
domain: mod
tier: standard
tier_reason: the rules and texts are decided in the card and the change extends the existing import loop
status: merged
judged: 32a7c6ae404fe2c9ac1fae4743e02d8f3d492f15
patch: e2e41899f4591fc215dc26e4aff5bfbc6dff152f
issue: 987
fixes: []
scope: [hooks/register.ts, hooks/lib/landtree.ts, tests/node/landtree.node.mjs, hooks/lib/planstate.ts, tests/node/planstate.node.mjs, hooks/lib/entries.ts, tests/node/entries.node.mjs, tests/landtree.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/planorder.ts, hooks/lib/plancheck.ts, hooks/lib/repoview.ts, hooks/lib/redact.ts, hooks/lib/findings.ts, hooks/lib/postrule.ts, hooks/lib/mergecmd.ts, hooks/lib/reminders.ts, tests/entry.test.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

The owner's approval of a plan (MOD-630, `/delegation plan approve`) sits in a local file and the mod's store. The plan file is not the record, and a filed epic says nowhere that a person agreed to it. This card makes tree import of a version 2 plan file only file what is approved, and post each approval, decision and open question on GitHub as an entry, through the posting path the entry tool got in MOD-639. A version 1 file is filed as today.

## Decided

### Which items a filing run of a version 2 file files

- Each epic and feature reads its approval as today: `approvalOf(n, record)` from `hooks/lib/planstate.ts`, with the store records `approvalRecordsOf($, path, src)` reads in `hooks/register.ts`. Only `approved` counts as approved; `not approved`, `approval not recorded here` and `changed since approval` do not.
- **An epic or feature** is filed only when it is approved.
- **A story, task, bug or spike** is filed only when its nearest feature above it in the file is approved, or, with no feature above it, its nearest epic. One with no epic or feature above it in the file (it sits under the file's `parent`, or at the top) is filed as today.
- **An item that waits**: not filed, and nothing under it is filed or visited. The run prints one line for it, `` `not filed: "${title}" waits for approval` ``, and no line for the items under it.
- **An epic or feature that is already filed** (it has `issue`) and reads `changed since approval`: nothing under it is filed or visited, it is not closed, and the run prints `` `"${title}" changed since approval: record a Scope change entry on #${issue} and ask the owner to approve it again` ``. Any other already-filed item is reused as today.
- Put this rule in a pure function in `hooks/lib/planstate.ts` that takes the parsed items and an approval reader and says, for each item, file, wait or changed; `treeImportWith` and the preview both use it. A strict and a loose repo are the same.
- **The preview** (a dry run, or a run without `confirm`) of a version 2 file prints the same `not filed:` and `changed since approval:` lines, after the plan-check lines and before its last line.
- **The last line** of a run that reaches the end, `tree import: done; filed <c>, already filed <r>`, gains `` `, waiting for approval ${w}` `` when `w` (the items not filed because they or an item above them wait, or sit under a changed item) is more than 0.

### The approval entry

- After an approved epic or feature is filed in the run, and before its children are visited, the run posts a Decision entry on its issue. The same goes for an approved epic or feature already filed whose `approved` has no `entry`.
- The text is built with MOD-639's `entryText`: kind `decision`, title `` `approved by the owner on ${approved.on}` ``, and a body of these lines: `` `Approval: ${approved.sum}` ``; `` `Outcome: ${outcome}` `` when there is one; `Acceptance:` and one line per acceptance line, `` `- ${line} [check: ${check}]` ``, when there are any.
- **An item filed earlier** (reused) whose `approved` has no `entry`: the run first reads the issue's entries with `entryRead` (one `gh issue view … --json number,state,comments`). Among the counted Decision entries whose title, lower-cased, starts with `approved by the owner` or `scope change approved by the owner`:
  - one whose body carries `Approval: <the same sum>`: the approval was posted before. Its url is written back into the plan file, and nothing is posted;
  - otherwise, when there is one: this is a new approval after a change. The title is `` `scope change approved by the owner on ${approved.on}` ``, and `answersUrl` is the url of the newest open `scope-change` entry on the issue, when there is one;
  - otherwise the title is `approved by the owner on …` as above.
- To tell the first case, `entriesOf` in `hooks/lib/entries.ts` gains `approval?: string` on an `Entry`: the 12 hex digits of the first body line after the first line that reads exactly `Approval: <12 hex>`. Nothing else in `entriesOf` changes.
- An item filed in this run makes no read and posts `approved by the owner on …`.
- The url of the posted entry is written into the plan file as `approved.entry`, with the same write as the issue number (`JSON.stringify(raw, null, 2)` and a newline). A write that fails stops the run with `` `tree import: the approval of #${num} was posted at ${url} but ${path} was not updated: ${String(err)}; add "entry": "${url}" to ${at}.approved before running again` ``.
- `/delegation plan approve` (MOD-630's `setApprovedAt`) writes `approved` whole, so an approval given again has no `entry` and the next run posts it.

### The posting path

- Move the posting steps of MOD-639's writing path (now `entryRecord` in `hooks/register.ts`, called from `entryWith`) into one function in `hooks/register.ts` that the entry tool and tree import both call: the redaction for a post to the repo itself, the surviving-word test on a repo that is not private, the kept design and discovery, the body file under `.delegation/status/`, the one `gh issue comment` and the url. The entry tool's own input checks, including the refusal of the two reserved first lines, stay in the entry tool only: tree import is the one caller that writes those two lines. The entry tool's results do not change; its tests pass unchanged.
- Tree import reads the visibility once per run with `repoVisibility` before its first post (the read is cached). MOD-636's rule already refuses the filing run on a repo that is not private while the redaction list is empty, so a post never meets that case.
- The url of a post is the last line of gh's stdout that starts with `https://`. A post whose gh prints none stops the run with `` `tree import: an entry was posted on #${n} but gh printed no url; nothing more is filed` ``.
- **A refused or failed approval post** stops the run: nothing under that item is filed, and the last line is the reason, `` `tree import: the approval entry was not posted on #${n}: ${reason}` `` (`reason` is the refusal, or `gh said: …`). Running again after the fix posts it.
- **The pause.** Before each post, when anything was written to GitHub earlier in the run, the run pauses as it does before a create (`pauseOffBudget($, 1000)`). A post does not count toward the batch of creates, but an item and its approval entry are one unit: when the batch is full, the run stops before filing the next item, never between an item and its entry.

### Decisions and open questions

- Only for a version 2 file, and only in a run that reaches the end (the `done` case), whether or not items wait for approval.
- **The target** is the first top-level item whose type is `epic`; with no top-level epic, the file's `parent`; with neither, one line, `decisions and questions not posted: the plan has no top epic`, and none is posted. When that epic has no issue number (it waits for approval), one line, `decisions and questions not posted: the top epic is not filed`, and none is posted.
- Each entry of `decisions` with no `entry` is posted as kind `decision`; each entry of `open_questions` with no `entry` as kind `question`, with `blocks: true` where it blocks. The title is the text when it is at most 120 characters, else its first 119 characters and `…`. The body of a decision is its `why`, preceded by the whole text and a blank line when the title was cut; the body of a question is the whole text when the title was cut, else none.
- Each one's url is written back right after its post, as `entry` on that list entry, with the same write and the same stop line as above (naming `decisions[<i>]` or `open_questions[<i>]`).
- A post refused by the surviving-word test prints `` `decision ${i + 1} not posted: ${reason}` `` (or `question …`) and the run goes on to the next; a post whose gh fails stops the run with `gh said: …` on the line.
- The run prints one line per post, `` `posted on #${n}: ${first line}` ``, in the order posted.

### The plan file: `hooks/lib/landtree.ts`

- `approved` may carry `entry`, a text that starts with `https://`. The parsed node keeps it: `approved?: { on: string; sum: string; entry?: string }`. A bad `entry` gives the existing `approved` error text, which does not change.
- `decisions[i]` and `open_questions[i]` may carry `entry` with the same form. `pairs` takes the list of allowed names, and the parsed lists keep `entry` when present. The existing error texts do not change.
- `approvalSum` (in `planstate.ts`) does not read `approved`, so `entry` never changes a sum.
- Add the setters the writes need, beside `setIssueAt` and `setApprovedAt`: one that puts `entry` on an item's `approved`, and one that puts `entry` on `decisions[i]` or `open_questions[i]`.

### Docs and changelog

- **`docs/guide.md`.** In the tree import part (about line 483, after the strict and loose paragraph): a version 2 file files an epic or feature only when approved, and work only under an approved feature or epic; the `not filed:` and `changed since approval:` lines; the approval entry and its first line; the decisions and open questions posted on the top epic; the urls written back as `entry`, so a second run posts none twice. In the version 2 field tables (about lines 385 to 400), add `entry` to `approved` (written by the mod), to `decisions` and to `open_questions`. In the `/delegation plan approve` paragraph (about line 350), one sentence: tree import files only approved items and posts each approval on its issue.
- **`CHANGELOG.md`.** Under `## Unreleased`, `### Changed`, after the bullets already there:

~~~
- **Filing a version 2 plan needs approval, and posts it.** Tree import files an epic or a feature only once the owner has approved it, and posts the approval on its issue as a Decision entry. The plan's decisions and open questions are posted on the epic as entries. An item changed after its approval is not filed under until it is approved again. (MOD-640, #987)
~~~

### Tests

- **`tests/node/planstate.node.mjs`**, the gate function: an approved epic with a task under it files both; an epic that is not approved waits and its children are not listed; an approved epic with a feature that is not approved files the epic and a story directly under it, and holds the feature and what is under it; a filed epic that changed since approval reads changed; a task with no epic or feature above it is filed; `approval not recorded here` waits.
- **`tests/node/landtree.node.mjs`**: `approved` with an `entry` parses and keeps it; `decisions` and `open_questions` with `entry` parse and keep it; a bad `entry` gives the existing error texts; the two new setters put `entry` where it goes.
- **`tests/node/entries.node.mjs`**: `entriesOf` reads `approval` from a body line `Approval: abcdef012345`, and leaves it out with no such line.
- **`tests/landtree.test.ts`**, a new `describe('MOD-640: …')`. Seed an approval as `tests/planland.test.ts` does (lines 18 to 37: `approvalSum` of the parsed item for the file's `approved.sum`, and `{ store: { [approvalKey(<abs file>, <key>)]: { sum, on } } }`). Extend the test file's `sim` so that `gh issue comment` prints `https://github.com/o/r/issues/<n>#issuecomment-<k>` (k counting up from 900) and `gh issue view <n> … --json number,state,comments` answers the comments posted so far on that issue, each with `authorAssociation: 'OWNER'`, `isMinimized: false`, its `createdAt` and its url.
  - **Red test:** a version 2 file whose epic is not approved, filing run: no `gh issue create`, and the output holds `not filed: "Alpha" waits for approval`.
  - The epic approved: it is filed, one `gh issue comment` on it whose body file's first line is `Decision · approved by the owner on 2026-12-10` and holds `Approval: <sum>`, and the saved plan file has `items[0].approved.entry` set to that url.
  - A second run posts no second approval and no comment at all.
  - Two decisions and one blocking question in the file: three more comments on the epic after the last item, the question's body file holding `Blocks: yes`; the saved file has `entry` on all three; a second run posts none.
  - An approved feature, filed, whose `paths` are then widened in the file: the run files nothing under it and prints the `changed since approval:` line.
  - A reused approved epic with no `entry`, whose issue already holds a counted `Decision · approved by the owner on …` comment with the same `Approval:` sum: no comment is posted and its url is written back.
  - The preview of a file with an epic that is not approved prints the `not filed:` line before `nothing filed: dry run`.

### Existing tests this card changes

A version 2 filing run now needs approval, and posts entries. Change only these, and say so in the hand-back:

1. `tests/landtree.test.ts` near line 106 (`MOD-625: a version 2 file is filed…`), near line 130 (`MOD-627: a version 2 epic body…`) and near line 348 (`MOD-626 … a loose repo: a filing run prints the block and files the items`): seed the approval of the epic so that the items are filed as before. In the first, the assertion `expect(saved.decisions).toEqual(v2.decisions)` (near line 127) becomes: the saved decisions equal the file's with an `entry` url added to each.
2. The `sim` change above. Its other answers stay as they are.
3. Version 1 tests in `tests/landtree.test.ts` and every test in `tests/entry.test.ts` pass unchanged.

If an assertion of another kind fails, say which and why in the hand-back. `tests/harness.ts` is not changed.

## Left to the worker

- The order of the write-backs within a run, as long as a run that stops half-way posts nothing twice when run again.
- The name and signature of the shared posting function and of the gate function, and their files within the scope.
- The names of the `describe` blocks and of any test helper.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Done when

- see the body

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-640/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 5 s · verify pass reused at merge
- Gate node: pass · 3139 pass, 0 fail, 1689 skipped (engine tests: claude plugin test runs them) · 14 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 3 s · verify pass reused at merge
- Gate test: pass · 2805 pass, 0 fail, Ran 2805 tests across 158 files. [168.94s] · 2.8 min · verify pass reused at merge
- Test files changed: 4 (tests/landtree.test.ts, tests/node/entries.node.mjs, tests/node/landtree.node.mjs, tests/node/planstate.node.mjs); tests added: 26
- Worker ran:
  - `node bin/typecheck.mjs .` and `claude plugin validate` -> pass
  - the whole engine suite twice in the foreground -> 2805 pass, 0 fail on the second run

## Review

Brain review (Opus 5.5): read the register.ts and planstate.ts diff in full. approvalGates (pure, planstate.ts) files a container only when approved and work only under the nearest approved feature, else epic; a changed filed container and a waiting item skip their subtree, and waiting counts them. Preview and run print the same not filed / changed since approval lines. entryPost is the shared posting path; the entry tool's texts are unchanged. An approved epic or feature gets its approval entry after filing or reuse; a reused item reads the issue once, reuses an entry with the same sum or posts a scope change answering the newest open one. The url is written back, with a stop line if the save fails. Decisions and questions go on the top epic (else parent) only in a run that reaches the end. Worker choices (per-run body file counter, reused unapproved containers hold their unfiled children, not-posted lines only when something is unposted) fit the card. The extra MOD-626 strict-test seed is disclosed and its assertion unchanged. Reviewer 22 confirmed, 1 unverifiable (the first engine run), 0 refuted. Nit, not held: an unused `shown` map in treeImportWith. register.ts 715,303 bytes. Hygiene scan clean.
