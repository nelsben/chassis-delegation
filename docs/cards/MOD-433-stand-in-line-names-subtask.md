---
id: MOD-433
title: "reviewSpawn=mod: the stand-in line names subtask=<subtask> when the subtask is not main, and the helpers that strip it match the same text"
domain: mod
tier: standard
status: merged
issue: 621
scope: [hooks/lib/reviewspawn.ts, hooks/register.ts, tests/node/*.mjs]
forbid: [hooks/lib/review.ts, hooks/lib/dispatch.ts, hooks/lib/verdicttext.ts, hooks/lib/verdicttool.ts, hooks/lib/repoconfig.ts, hooks/templates/**, bin/**, docs/**, CHANGELOG.md, .claude-plugin/**, tests/harness.ts, tests/*.test.ts]
red_test: "tests/node/reviewspawn.node.mjs: reviewByModLine('MOD-9', 'b') is the line with task=MOD-9 subtask=b"
gate: validate, node, test
budget: 2-attempts
spend: 8
---
## Why

With `reviewSpawn` set to `mod`, a consistent verdict's row carries a stand-in line in place of the reviewer's spawn block: `review: call the verdict tool with task=<task>: the mod starts the reviewer and returns its row (reviewSpawn=mod)`. The line never names the subtask. For a card split into subtasks, a brain that follows the line on a subtask other than `main` calls the verdict tool for `main` and never starts that subtask's reviewer (#621).

## Before you start

Read hooks/lib/reviewspawn.ts whole (it is short) and tests/node/reviewspawn.node.mjs. In hooks/register.ts, the only places that matter are the call to `reviewByModLine` in `finalizeOnce` (search `MOD-431: the stand-in line rides`) and the function `reviewViaMod` (search `async function reviewViaMod`), which calls `spawnFailedAnswer` twice and `modReviewAnswer` once.

## Design

1. In hooks/lib/reviewspawn.ts, `reviewByModLine` takes a second, optional parameter `subtask?: string`. When it is undefined, empty or `main`, the line is exactly today's. Otherwise `task=<task>` becomes `task=<task> subtask=<subtask>`; nothing else in the line changes. Write it as:

~~~
review: call the verdict tool with task=MOD-9 subtask=b: the mod starts the reviewer and returns its row (reviewSpawn=mod)
~~~

2. `withoutStandIn(text, task, subtask?)` passes `subtask` to `reviewByModLine`, so it removes the line it would have written.
3. `modReviewAnswer` and `spawnFailedAnswer` each take an optional `subtask?: string` in their option object and pass it to `withoutStandIn`.
4. In hooks/register.ts:
   - `finalizeOnce`: `reviewByModLine(spawn.task)` becomes `reviewByModLine(spawn.task, spawn.subtask)`.
   - `reviewViaMod`: both `spawnFailedAnswer({ text, task, block, reason: … })` calls and the `modReviewAnswer({ text, task, … })` call also pass `subtask` (the function's own parameter).
   - Change nothing else in register.ts.
5. Every existing test stays as it is and passes: the one-argument forms are unchanged.

## Tests

Node only, in tests/node/reviewspawn.node.mjs (red first):

- `reviewByModLine('MOD-9', 'b')` is the line above, word for word.
- `reviewByModLine('MOD-9', 'main')` and `reviewByModLine('MOD-9', '')` equal `reviewByModLine('MOD-9')`.
- `withoutStandIn` removes the subtask line when given the same subtask, and leaves a text holding the subtask line unchanged when called without the subtask.
- `modReviewAnswer` with `subtask: 'b'` on a text that holds the subtask line returns the text without that line, then the review row.
- `spawnFailedAnswer` with `subtask: 'b'` on a text that holds the subtask line returns no stand-in line, the block, then the could-not-start line.

Name each new test starting `MOD-433 `. No engine test is added; the engine suite runs at the gate unchanged.

## Left to you

How the optional parameter is threaded through the helpers, as long as the one-argument forms give today's text.

## Done when

- The five node tests above exist and pass; they failed before the change.
- The register.ts change is the four call-site edits in Design 4 and nothing else.
- validate, node and test gates are green.

## Testing

- Planned: tests/node/reviewspawn.node.mjs: reviewByModLine('MOD-9', 'b') is the line with task=MOD-9 subtask=b
- Red test: failed before the change (.delegation/MOD-433/red-1.txt)
- Gate validate: pass · ✔ Validation passed with warnings · 5 s · verify pass reused at merge
- Gate node: pass · 2339 pass, 0 fail, 1246 skipped (engine tests: claude plugin test runs them) · 15 s · verify pass reused at merge
- Gate test: pass · 2370 pass, 0 fail, Ran 2370 tests across 111 files. [190.14s] · 3.2 min · verify pass reused at merge
- Test files changed: 1 (tests/node/reviewspawn.node.mjs); tests added: 5
- Worker ran:
  - the full gate was run once, and the engine suite was not rerun after the commit.

## Review

Brain review (Opus 5.5): read the diff at 8e75a6c. The stand-in line adds subtask=<subtask> when the subtask is not main (none, empty and main give the old line); withoutStandIn, modReviewAnswer and spawnFailedAnswer take the same optional subtask, so they strip the line they wrote. register.ts changes only at the four call sites. Five MOD-433 node tests; four failed before the change, and the main/empty equality held before by construction (a test that pins unchanged behaviour cannot fail first; the card's wording overstated this). Verifier gates green: validate, node 2339, engine 2370. This card was also the first live run of reviewSpawn=mod: the verdict row carried the stand-in line, and one verdict call started the reviewer through the mod and answered with the worker's row and the review's row. Reviewer: 9 confirmed, 0 refuted, 2 unverifiable (the worker's own run history, and whether the branch was pushed).
