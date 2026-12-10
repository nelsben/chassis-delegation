---
id: MOD-620
title: The state section's first line after the posture says where the session's focus epic stands, from facts read at a turn end, behind planRoutine
domain: mod
tier: standard
tier_reason: The line, the read rules and every text are decided in the card and it builds on helpers the card before it added
status: merged
judged: d89c4431d463affdcf231f30aca1783dca558d5c
patch: c8fbb3dd453bed75577bfbfb4e06bdb93acb7ae8
issue: 950
fixes: []
scope: [hooks/lib/focus.ts, hooks/lib/compaction.ts, hooks/register.ts, tests/node/focus.node.mjs, tests/focus.test.ts, docs/guide.md, docs/configuration.md, CHANGELOG.md]
forbid: [tests/harness.ts, tests/compaction.test.ts, tests/compose.test.ts, tests/background.test.ts, tests/resources.test.ts, tests/hooks3-card.test.ts, tests/tree.test.ts, tests/entry.test.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/entries.ts, hooks/lib/work.ts, hooks/lib/tree.ts, hooks/lib/early.ts, hooks/lib/brainseat.ts, hooks/types/**, hooks/lib/version.ts, hooks/templates/**, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs (tests/node/focus.node.mjs: focusLine builds the example line from fixed facts; fails now because hooks/lib/focus.ts exports no focusLine)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

Issue #950, the second part of the focus epic (MOD-619, #948, built the record). A session that holds a focus still has to ask for the tree to learn where the epic stands, and nothing tells a session with no focus to pick one. This card adds the line and the reads behind it; composing the section must stay free of host commands.

## Decided

Read first: `hooks/lib/focus.ts` and, in `hooks/register.ts`, `focusWith` and `focusTouch` (the card before this one); `StateSnapshot`, `renderState` and `composeSection` in `hooks/lib/compaction.ts`; in `hooks/register.ts`, `snapshot`, `composeSnapshot`, `snapChanged`, the `prompt.compose` hook, the main assistant's branch of the `turn.complete` hook (the `else` of `if (e.agentId)`), `workData` and its `workCache`, `entryWith`, `appendRow`; `entriesOf` in `hooks/lib/entries.ts`; `WorkIssue` in `hooks/lib/work.ts`; `tests/compose.test.ts` (how a compose is shown to run no host command).

Everything below runs only when `earlyOn(cfg, 'planRoutine')` is true and the session id is not `''`. Where it is not, no file is read for the focus, no command runs and the section is what it is today.

1. **Pure additions to `hooks/lib/focus.ts`** (a type-only import of `WorkIssue` from `./work` is fine):

```ts
export const FOCUS_FACTS_MS = 30 * 60 * 1000
export const FOCUS_RETRY_MS = 5 * 60 * 1000
export type FocusFacts = { issue: number; done: number; total: number; word: 'stories' | 'items'; under: number[]; openQuestions: number; lastUpdateAt?: number; readAt: number }
export const focusCounts = (issues: readonly WorkIssue[], epic: number): { done: number; total: number; word: 'stories' | 'items'; under: number[] }
export const focusAge = (lastUpdateAt: number | undefined, at: number): string
export const focusLine = (focus: Focus, facts: FocusFacts | undefined, inFlight: number, others: readonly number[], at: number): string
export const noFocusLine = (others: readonly number[]): string
```

   - `focusCounts`: `under` is every issue whose chain of `parent` numbers reaches the epic (follow at most 16 steps and stop on a loop), the epic itself left out, in number order. Where at least one of them has the type `story`: `total` is the stories, `done` the closed ones, `word` is `stories`. Otherwise the epic's direct sub-issues are counted (`parent === epic`) and `word` is `items`; with none, `0 of 0 items`.
   - `focusAge`: `no update yet` when there is no time; `last update today` under 24 hours; `last update 1 day ago`; `last update <n> days ago` (whole days, rounded down).
   - `focusLine`: `- focus: #<n> <title>`, the title cut at 60 characters with `…` in place of what was cut. With facts, then ` · <done> of <total> <word> done · in flight: <k> · open questions: <q> · <focusAge>`. Without facts, nothing more. Then, when `others` is not empty, ` · other sessions: #15, #20`. The separator is ` · ` (U+00B7 with one space each side). The worked example: `- focus: #12 Checkout rework · 4 of 9 stories done · in flight: 2 · open questions: 1 · last update 3 days ago`.
   - `noFocusLine`: `- focus: none. At the first project message, pick one: the tree tool with focus: true`, then the same other-sessions tail.

2. **`hooks/lib/compaction.ts`.** `StateSnapshot` gains `focus?: string`, the finished line. In `composeSection`, when `s.focus` is set it is appended to the posture lines after every other posture line. That one step gives the three things wanted: it prints first after the posture, it counts in the reserve handed to `renderState` so the 40-line cap never drops it, and a section with a focus line is never `undefined`. `emptySnapshot`, `isEmptyState`, `renderState` and `compactBlock` do not change, and the block kept through a compaction does not carry the line.

3. **The facts**, held in memory in `hooks/register.ts`: one `FocusFacts | undefined`, a stale flag, the time of the last failed try and a flag while a read runs. `focusWith` (after a set or a clear) and `focusTouch` (after it wrote) set the stale flag and call `snapChanged()`. While you are in `focusWith`: its `focus: false` path calls `focusWrite` with no try/catch, so a write error leaves the hook as a throw. Wrap it as the set path is wrapped, with the same answer, `tree: the focus could not be written: <message>`, and add one engine test for it.

4. **The line at snapshot time.** In `snapshot($)`, read `<root>/.delegation/focus.json` with `readText` (a failure means no line) and take `ownFocus` and `otherFocuses`.
   - A focus: `s.focus = focusLine(own, facts, inFlight, others' issue numbers, now)`, where `facts` is the held facts when their `issue` is the focus's, else `undefined`. `inFlight` is 0 when there are no facts or no worker is running; otherwise the number of running workers of this repo whose card names, in `issue:`, the epic or a number in `facts.under`.
   - No focus: when the issue list held in memory for this repo (`workCache`) has at least one open issue of type `epic`, `s.focus = noFocusLine(…)`. Otherwise no line.
   - No host command runs here, ever.

5. **`focusRefresh($)`**, awaited in a try/catch (a failure is a `debug` line) at the end of the main assistant's branch of `turn.complete`. It returns at once when a read is running, or when the last failed try is younger than `FOCUS_RETRY_MS`. A read is due when this session has not read yet, when the stale flag is set, when the held facts are for another issue than the focus, or when the last good read is older than `FOCUS_FACTS_MS`. A read is:
   1. `await workData($, false)`: its own five-minute cache applies, so this is at most one `gh issue list`, the form the Work view already runs. It also sets `landRepo` and `sessionRoot`, which the allowlist reads, so it goes first. When `workCache` then holds no list for this repo, the read has failed.
   2. Only when this session has a focus: `gh issue view <n> --repo <owner/repo> --json number,state,comments` through `run` with `timeoutMs: 20000`, read with `entriesOf`. This is the entry tool's form: it is already allowed, and it is refused while a merge runs, which counts as a failed read. Lift the command and the parse out of `entryWith` into one inner function both use; `entryWith` keeps its signature and its texts.
   3. The epic's `state` reads as closed (compare without regard to case): write the file without this session's entry (`clearFocus`), drop the facts, send one row with `appendRow($, 'focus cleared: #<n> is closed')`, call `snapChanged()`, and stop. A write that fails here is a failed read (step 5): no row, the entry stays.
   4. Otherwise the facts become `{ issue, ...focusCounts(workCache.issues, issue), openQuestions, lastUpdateAt, readAt: now }`: `openQuestions` is the entries of kind `question` that are `open`; `lastUpdateAt` is `Date.parse` of the reader's `lastUpdate.at` when that is a finite number. Clear the stale flag and call `snapChanged()`.
   5. A failure in step 1 or 2 keeps the old facts and the stale flag, prints nothing and notes the time of the failed try.
   6. With no focus only step 1 runs, and it counts as the read.

6. **Docs.**
   - docs/guide.md: in the paragraph the card before this one added about the focus, what the line shows and when its facts are read (at a turn end; after the focus changes or the session's own entry, land, tree import or merge finish; otherwise at most every 30 minutes; never while the section is composed; a failed read keeps the old line); that a closed epic's focus is cleared with one row; that the list covers the newest 300 issues. Where the guide describes the "Delegation state" section (search `at most 40 lines`), one sentence: with `planRoutine`, the focus line comes first after the posture lines and is never the line dropped.
   - docs/configuration.md, the `planRoutine` gloss in the `early` row: add that the main assistant then sees the focus line each turn and that up to two read-only gh commands run at a turn end.
   - CHANGELOG.md: replace the entry that starts `- **A focus epic per session, the record**` with this one, word for word:

~~~
- **A focus epic per session** (where the repo file's `early` list names `planRoutine`). The tree tool with `focus: true`, or `/delegation focus <n>`, makes an epic the session's focus. The main assistant then sees one line each turn: the epic, how many of its stories are done, what is in flight, the open questions and the age of the last update, and the epics other sessions on the machine are on. (MOD-619, MOD-620, #948, #950)
~~~

## Tests

tests/node/focus.node.mjs (additions; the red test is the worked example of `focusLine`):

- `focusCounts`: stories two levels under the epic are counted and a story under another epic is not; the `items` form; `0 of 0 items`; a parent loop ends.
- `focusAge`: each of the four forms, with the 24-hour and 48-hour edges.
- `focusLine`: the worked example; the `items` form; `no update yet`; the other-sessions tail; the no-facts form; a title of 80 characters. `noFocusLine` with and without other sessions.
- `composeSection` (import it from `hooks/lib/compaction.ts`): with posture lines and `focus`, the focus line follows the last posture line; with 60 running workers and `focus`, the section has at most 40 lines and holds the focus line; with `focus` and no posture the result is not `undefined`; `composeSection(emptySnapshot())` is still `undefined`.

tests/focus.test.ts (engine, additions; made-up titles and a made-up root):

- A focus set, then a turn end of the main assistant: `w.runs` gains the `gh issue list` and the `gh issue view … --json number,state,comments` commands, and the next section's first line after the posture lines is the focus line with the counts from the canned answers.
- A compose after that adds nothing to `w.runs` (the pattern of tests/compose.test.ts).
- A second turn end right away: no new command. After `w.clock.advance` past 30 minutes: a new read. After an entry tool call: a new read at the next turn end.
- A failed `gh issue view`: the line is the one from before, no row was sent, and a turn end two minutes later runs no command.
- The epic reads as closed: the file no longer holds the session, the row `focus cleared: #12 is closed` was sent, the next section does not name `#12`.
- The file holds another session's entry: the line ends ` · other sessions: #15`.
- No focus, and the canned list has an open epic: after a turn end the section holds the none line. With no open epic in the list: no focus line.
- A worker's turn end (an `agentId` on the event) starts no read.
- Without `planRoutine`: a turn end adds nothing to `w.runs`, and the section has no line that starts `- focus:`.

Existing tests this change meets. They are in the forbid list and must pass untouched, which they do as long as nothing changes where `planRoutine` is not named and `focus` is not set:

- tests/compaction.test.ts: whole-line lists of the section, its first lines, `composeSection(emptySnapshot())` being `undefined`, and the `isEmptyState` cases.
- tests/compose.test.ts: a cached compose adds no `w.runs`.
- tests/background.test.ts: the compaction block's `nothing running, nothing owed.` text and that a subagent's prompt gets no section.
- tests/resources.test.ts and tests/hooks3-card.test.ts: the section's first lines.
- tests/entry.test.ts and tests/tree.test.ts: the entry and tree tools' texts and their one command each.
- tests/node/regsize.node.mjs: hooks/register.ts must stay under 720,000 bytes.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- choice: how a running worker's card issue is looked up at snapshot time (the card index the Work view uses), as long as no host command runs and no card file is read when no worker is running.
- choice: the names of the in-memory values of rule 3 and of the inner function lifted out of `entryWith`.
- choice: which steps of `focusRefresh` move into `hooks/lib/focus.ts`, as long as that file stays pure.

## Not in this card

- The reminder to write an update, the turn-end prompt to pick a focus, and anything else of the routine beyond this line.
- Writing an entry, and any write to GitHub.
- Any change to hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/entries.ts, hooks/lib/work.ts or tests/harness.ts.
- The block kept through a compaction.

## Done when

- `focusLine` builds exactly `- focus: #12 Checkout rework · 4 of 9 stories done · in flight: 2 · open questions: 1 · last update 3 days ago` from fixed facts, and the `items`, `no update yet`, other-sessions, no-facts and cut-title forms given under Decided.
- With `early` naming `planRoutine` and a focus set, the end of a turn of the main assistant runs the two gh commands named under Decided, and the next state section's first line after the posture lines is the focus line.
- Composing the state section runs no host command, with a focus set and facts read (`w.runs` is unchanged across the compose).
- A second turn end inside 30 minutes runs no gh command; one after 30 minutes does; one after this session's entry tool call does.
- A failed read keeps the line as it was and prints no row; the next read is not tried for 5 minutes.
- A focus whose epic reads as closed is removed from `.delegation/focus.json`, one row `focus cleared: #12 is closed` is sent, and the next section does not name it.
- Two sessions' entries in the file: each session's line ends with the other's epic under `other sessions:`.
- With no focus: the none line prints only when the issue list held in memory has an open epic; otherwise there is no focus line.
- Without `planRoutine` in `early`: a turn end runs no gh command, no file is read for the focus, and the state section is byte for byte what it is today (tests/compaction.test.ts, tests/compose.test.ts, tests/background.test.ts, tests/resources.test.ts and tests/hooks3-card.test.ts pass untouched).
- With 60 live lines and a focus line, the section holds the focus line and is at most 40 lines.
- docs/guide.md, docs/configuration.md and CHANGELOG.md carry the text described under Decided, and hooks/register.ts stays under its size ceiling.
- The hand-back lists every choice made under Left to you.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs (tests/node/focus.node.mjs: focusLine builds the example line from fixed facts; fails now because hooks/lib/focus.ts exports no focusLine)
- Red test: failed before the change (.delegation/MOD-620/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 3000 pass, 0 fail, 1612 skipped (engine tests: claude plugin test runs them) · 11 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2728 pass, 0 fail, Ran 2728 tests across 154 files. [173.66s] · 2.9 min · verify pass reused at merge
- Test files changed: 2 (tests/focus.test.ts, tests/node/focus.node.mjs); tests added: 15
- Worker ran:
  - no extra runs beyond the gates.
- Attempts: 2

## Review

Brain review (Fable 5.2): two commits. The first builds the card as written: the pure helpers in hooks/lib/focus.ts (counts over the parent chain, the age text, the line with the title cut at 60), the focus line as the last posture line of the state section, the read at the end of the main assistant's turn with the five-minute retry, and the try/catch on the clear path. The first review refuted one claim, and it was right: a failed list read with an older cached list counted as a good read, a case the card's rule did not name. The second commit fixes it (the read fails when the list read failed for this repo, and a throw from the list read is a failed read too) with one engine test. Worker choices that stand: a missing focus file reads as an empty record; the no-focus line needs the list to be of this repo and an open epic; the focus file is read at each turn end. Gates at d89c443: validate, node 3000 pass, typecheck, engine 2728 pass. Second review: 11 confirmed, 0 refuted. hooks/register.ts is 686,883 bytes of 720,000.
