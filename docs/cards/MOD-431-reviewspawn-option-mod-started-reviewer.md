---
id: MOD-431
title: "A reviewSpawn option: set to mod on Claude Code 2.1.332 or later, the verdict row carries one line in place of the reviewer's spawn block, and the verdict tool starts the reviewer itself, waits for it and answers with the worker's row and the review's row; the default, an older engine and a refused spawn all keep today's spawn block"
domain: mod
tier: standard
status: merged
issue: 618
scope: [hooks/register.ts, hooks/lib/reviewspawn.ts, hooks/lib/repoconfig.ts, hooks/lib/config*.ts, .claude-plugin/plugin.json, docs/configuration.md, docs/guide.md, CHANGELOG.md, tests/node/*.mjs, tests/*.test.ts]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, hooks/templates/**, hooks/lib/review.ts, hooks/lib/verdicttext.ts, hooks/lib/verdicttool.ts, bin/**, docs/cards/**, docs/spikes/**]
red_test: "node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs tests/node/reviewspawn.node.mjs"
gate: validate, node, test
budget: 4-attempts
spend: 10
---
## Why

With review on, a consistent verdict returns the reviewer's Agent call as a spawn block of about 9,000 characters. The brain reads it in the verdict row, reads it again in the verdict tool's answer, and writes it out a third time as the Agent call. That is the largest fixed cost of a reviewed card on the brain's side (spike #615, docs/spikes/MOD-430-findings.md).

The reviewer has been started by the brain because, on older engines, the engine stepped a mod's own hooks past an agent that mod started: no guard, no effort, cost only at the end. A live probe on Claude Code 2.1.332 shows this no longer holds. For an agent a mod starts with `$.agent.spawn`:

- the mod's own `tool.call` hook on `Agent` fires first, with a `tool_use_id` of the form `toolu_plugin_…`, and its result is the background launch (`status: async_launched`, the `agentId`);
- the mod's own `agent.spawn` hook hears the spawn (same `tool_use_id`), and a model and description it rewrites through `next` take;
- the mod's `tool.call` hook sees each of the agent's calls and its `{ deny }` stops a Bash write;
- `turn.step` carries the agent's effort, and `turn.complete` carries its answer and usage.

So a reviewer the mod starts goes through `decideReview`, `reviewerGuard`, the effort setting and `finalizeReview` exactly as one the brain starts in the background. Only the start changes.

## Before you start

Read these, in hooks/register.ts:

- `finalize`: the part from the comment `MOD-21: the reviewer's spawn block rides under the row` to the `storeSet` that calls `packVerdict` (how `reviewBlock` becomes `spawnText`, and where `full`, `line` and the stored record are built).
- `runVerdict`, `verdictNow`, `postedOf`, `pauseOffBudget`, `heldSpawn`.
- `decideReview` (it clears the worker's kept `verdictSpawn` once the reviewer has started: MOD-426), and the `agent.spawn` hook that calls it for a prompt that opens with the review marker.
- The `turn.complete` hook: how a background reviewer's hand-back is finalized and its row stored under `K.postedRow`.
- `spawnSelf` and the comment above it.

And how the `review` option is declared in hooks/lib/repoconfig.ts (`REVIEW_MODES`, `REPO_KEYS`, the `case 'review':` parse, the `pick`), hooks/lib/configtable.ts, .claude-plugin/plugin.json and docs/configuration.md: `reviewSpawn` is declared the same way in each.

## Design

### 1. The option

`reviewSpawn`: `brain` (the default) or `mod`. A repo file key and a /config option, declared in every place `review` is. In /config `brain` is the manifest default and reads as unset, so the repo file's value shows through (as `off` does for `review`). A wrong value is ignored with the error `reviewSpawn<where>: needs brain or mod (ignored)`. In plugin.json add the userConfig entry only; the version does not change.

### 2. A new pure file, hooks/lib/reviewspawn.ts (no `$`)

~~~
REVIEW_SPAWN_MIN = '2.1.332'
engineAtLeast(version, min)      true when the leading major.minor.patch of version is at or above min's.
                                 '2.1.332' yes; '2.1.400' yes; '2.2.0' yes; '2.1.332-dev.20261128.t1.sha1' yes;
                                 '2.1.331' no; '2.1.99' no; '', 'abc', undefined no.
reviewByModOn(mode, version)     mode === 'mod' && engineAtLeast(version, REVIEW_SPAWN_MIN)
olderEngineNote(version)         `note: reviewSpawn=mod needs Claude Code 2.1.332 or later (this is <version or 'unknown'>); the brain makes the reviewer's call`
reviewByModLine(task)            `review: call the verdict tool with task=<task>: the mod starts the reviewer and returns its row (reviewSpawn=mod)`
callOfBlock(block)               the SpawnCall inside a spawn block (the JSON between the json fence lines), or undefined when
                                 there is no fence, the JSON does not parse, or prompt, model, description or subagent_type is not a non-empty string
withoutStandIn(text, task)       text with the line reviewByModLine(task) removed (and the line break before it); unchanged when absent
withoutBlock(text, block)        text with the first copy of block removed (and the line break before it); unchanged when absent
modReviewAnswer(o)               o = { text, task, block?, reviewRow }: withoutBlock(withoutStandIn(text, task), block) + '\n' + reviewRow
reviewStillRunning(label, s)     `<label>: review still running after <s>s; call verdict again`
reviewerStopped(label, sha)      `<label>: the reviewer stopped without handing back; dispatch verify=<sha or 'none'> runs a fresh review`
spawnFailedAnswer(o)             o = { text, task, block, reason }: withoutStandIn(text, task), then the block on a new line unless the
                                 text already holds it, then the line
                                 `review: the mod could not start the reviewer (<first line of reason, cut at 200 characters>); make the Agent call above`
~~~

### 3. Is the mod's start in force? (register.ts)

One helper, `reviewByMod($)`: `reviewByModOn(cfg.reviewSpawn, version)`, where the version is `(await $.session.version()).version`, read once per load and kept in a module variable; a throw or a missing method counts as an unknown version (so: no). When the option is `mod` and the engine is older, `olderEngineNote` goes to the debug log once per load, and is added once per load to the `lines` of the first verdict whose advice is a review.

### 4. The verdict row (in `finalize`)

When the advice is a review, `reviewBlock` is set and `reviewByMod($)` is true:

- `full` and `line` are built with `reviewByModLine(spawn.task)` where the block stands today.
- The record is stored with `verdictBlock: full`, `verdictLine: line` and `verdictSpawn: reviewBlock` set directly (not through `packVerdict`, which would find no copy of the block in the texts and keep nothing). So the block is still held on the worker's spawn record, `heldSpawn` still returns it, and `decideReview` still clears it when the reviewer starts.

Everything else in `finalize` is unchanged. With the option at `brain`, or on an older engine, nothing in `finalize` changes at all.

### 5. The verdict tool (in `runVerdict`)

At the point where `verdictNow` has answered `judged`: when the text matches `next=review` and `reviewByMod($)` is true, try the mod's start before answering. Put it in one function (suggested name `reviewViaMod`); when it returns undefined, the tool answers as it does today.

a. Find the worker's spawn record for the task's latest attempt (as `verdictNow` does) and its held block (`heldSpawn`).

b. A held block whose `callOfBlock` parses and whose prompt opens with the review marker (`parseReviewMarker`): start the reviewer with `$.agent.spawn({ prompt, description, subagentType: call.subagent_type, model: call.model })`, inside try/catch. Do not use `spawnSelf` and do not add the prompt to `selfDecided`: the mod's own `agent.spawn` hook must hear this spawn and run `decideReview` for it, as it does for the brain's call. A `{ deny }` or a throw: the tool's answer is `spawnFailedAnswer` (today's block, so the brain can make the call), with the usual drained lines. Keep a module-level set of the labels a start is in flight for, so a second verdict call for the same task made at the same time does not start a second reviewer: it goes to step c.

c. No start by this call (no held block: it is cleared once a reviewer has started): look for this attempt's review, the newest review attempt record of the task and subtask for the worker's attempt that names an agent, pending or judged (a finished review's record is no longer pending, and its row is still the answer). None: return undefined.

d. Wait for the review, in `pauseOffBudget(pollStep(waited))` steps, within what is left of the call's `waitSeconds`. The reviewer's agent id is the one `$.agent.spawn` answered with, else the review record's. What each poll does is decided by the pure function `reviewWaitStep` in hooks/lib/reviewspawn.ts. The review is in when the reviewer's spawn record (`spawnByAgent` of the agent id) holds its verdict (`verdictAttempt === attempt` and `hasVerdictText`); its row is what `postedOf` returns for that record. The answer is then `modReviewAnswer` (the worker's row with neither stand-in nor block, then the review's row), with the usual drained lines. Do not change how the reviewer's hand-back is finalized or posted in the `turn.complete` hook; the row may also land in the conversation there, as it does today.

e. Time used up: the worker's row (no stand-in, no block), then `reviewStillRunning`. A later verdict call finds the review through step c.

f. The reviewer's agent is not running per `$.agent.list()` on three polls in a row and its spawn record still holds no verdict: the worker's row, then `reviewerStopped` with the attempt's sha.

### 6. Smaller things

- The dashboard line that reads `review: <mode> · reviewer …` gains ` · started by the mod` when `reviewByMod` is in force.
- The comment above `spawnSelf` says the engine steps the mod's own hooks past an agent it spawns. Correct it: that is true of older engines; from 2.1.332 the mod's own hooks hear and see such an agent (name this card), and `spawnSelf` is unchanged.
- docs/configuration.md: a `reviewSpawn` row beside `review`. docs/guide.md: two or three sentences in the review section saying what `mod` does, that it needs Claude Code 2.1.332 or later, and that an older engine or a refused start falls back to the spawn block.
- CHANGELOG.md: one bullet under `### Added` in `## Unreleased` (create that heading above `## 0.9.74` if it is not there), ending `(MOD-431, #618)`.

## Tests

- tests/node/reviewspawn.node.mjs (the red test): every function of hooks/lib/reviewspawn.ts, with the cases listed in section 2, plus: `callOfBlock` round-trips a block made by `reviewPlan` (hooks/lib/review.ts); `withoutBlock` and `withoutStandIn` leave a text that holds neither unchanged; `modReviewAnswer` on a text holding the stand-in, on one holding the block, and on one holding neither; `spawnFailedAnswer` does not add a second copy of a block the text already holds.
- The option's parse (tests/options.test.ts or the node tests, wherever `review` is covered): `mod` is taken, `brain` in /config reads as unset, a wrong value gives the error line.
- Engine tests (tests/*.test.ts), for the paths the kit can stage:
  - Default option: a consistent verdict with review on still carries the spawn block (an existing test may already hold this; do not weaken it).
  - `reviewSpawn: mod` on an engine below the floor: the row carries the spawn block and, once, the older-engine note.
  - `reviewSpawn: mod` on an engine at the floor: the stored row carries the stand-in line and no block, and `heldSpawn` still holds the block. Then the verdict tool: a refused start answers with the block and the could-not-start line.
- Run one test file at a time in the foreground; the verifier runs the suites.

## Left to you

- How the engine's version is staged in an engine test (a hook on the `session.version` call, as the store-write tests stage `store.set`, is the likely way). If the kit cannot stage it, say so in the hand-back, keep the below-the-floor engine test, and cover the rest in the node tests by keeping the decision logic in the pure file.
- Whether the kit's `$.agent.spawn` runs the mod's own `agent.spawn` hook. If it does, add an engine test of the whole path (start, the reviewer's hand-back, the tool's two-row answer). If it does not, say so in the hand-back; that path is then proven live after the merge.
- The exact read for "this attempt's review in flight" in step c, and helper names.
- Where in the row's `lines` the once-per-load note sits.

## Done when

- With no `reviewSpawn` set, and with `reviewSpawn: brain`, every verdict row, verdict tool answer and stored record is the same as before this card.
- With `reviewSpawn: mod` on an engine below 2.1.332, or one whose version cannot be read, the same holds, plus the one note per load.
- With `reviewSpawn: mod` on 2.1.332 or later: a consistent verdict with a review due carries the stand-in line and no spawn block; the block is still held on the worker's spawn record; the verdict tool starts the reviewer through `$.agent.spawn`, waits, and answers with the worker's row and the review's row; a refused start answers with the block; a wait that runs out says the review is still running, and the next verdict call waits on the same review without starting another.
- hooks/lib/reviewspawn.ts holds the functions of section 2 and imports no `$`.
- The option is declared in every place `review` is, and documented in docs/configuration.md and docs/guide.md; the CHANGELOG bullet is there.
- The comment above `spawnSelf` is corrected.
- The validate, node and test gates are green.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs tests/node/reviewspawn.node.mjs
- Red test: failed before the change (.delegation/MOD-431/red-1.txt)
- Gate validate: pass · ✔ Validation passed with warnings · 5 s · verify pass reused at merge
- Gate node: pass · 2334 pass, 0 fail, 1246 skipped (engine tests: claude plugin test runs them) · 13 s · verify pass reused at merge
- Gate test: pass · 2370 pass, 0 fail, Ran 2370 tests across 111 files. [201.75s] · 3.4 min · verify pass reused at merge
- Test files changed: 4 (tests/configcmd.test.ts, tests/node/reviewspawn.node.mjs, tests/node/spawn.node.mjs, tests/options.test.ts); tests added: 59
- Worker ran:
  - `claude plugin validate .`: passed with warnings (README install-line and marketplace placeholders, not from this change).
  - full node suite: 2334 pass, 0 fail, 1246 skipped (engine).
  - `claude plugin test .`: a first full run gave 2368 pass, 2 fail: MOD-133 (tests/ration.test.ts) and MOD-291 (tests/rebase.test.ts), both 20 s harness timeouts. 
- Attempts: 4

## Review

Brain review (Fable 5.2): read the diff across all three commits (5df8e64, 5cf7fb2, 2080dd2). The option is declared in the manifest, the repo file parser, the config table and the docs, with default brain; the pure helpers live in hooks/lib/reviewspawn.ts. Two things went wrong on the way and are fixed. Attempt 1 read the option from the config object without declaring or mapping it there, so the feature was inert and one engine test failed; 5cf7fb2 maps it. The wait loop as the card first described it looked only for a pending review record, and a finished review's record is no longer pending, so the tool would never have answered with the review's row; that was the lead's design error in the card, found on the diff read and by the first reviewer, and 2080dd2 fixes it (the review is found by the agent its record names, pending or judged, and each poll is decided by the pure reviewWaitStep). Known limit: the engine suite proves the older-engine note, the stand-in line, the kept spawn block, a refused start and a start; it does not prove the whole mod-started path (the mod's own spawn hook recording the reviewer, the hand-back, the two-row answer), because the test kit models an engine older than 2.1.332. That needs a live run in a session on this build with reviewSpawn set to mod. Nits left: the stand-in line names the task and not a non-main subtask; a reviewer whose record has been pruned reads as stopped after three polls. Verifier gates green at 2080dd2: validate, node 2334 pass, engine 2370 pass. Reviewer at 2080dd2: 19 confirmed, 0 refuted, 3 unverifiable (the worker's own earlier runs), 1 misreported (the hand-back credits a guard to the brief; the code is right).
