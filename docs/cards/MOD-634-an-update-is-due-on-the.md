---
id: MOD-634
title: An update is due on the focus epic, and the entry tool drafts its facts
domain: mod
tier: standard
tier_reason: every rule, text and test change decided in the card; one pure function and two handlers
status: merged
judged: 69113fac84adadb3ca5728b31fe73a31bd5d17d7
patch: 0a46d2c59a16c920b091e2fb8cb62f25e089d7e3
issue: 978
fixes: []
scope: [hooks/lib/focus.ts, hooks/lib/entries.ts, hooks/register.ts, tests/node/focus.node.mjs, tests/node/entries.node.mjs, tests/focus.test.ts, tests/entry.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/planstate.ts, hooks/lib/planorder.ts, hooks/lib/plancheck.ts, hooks/lib/landtree.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

An epic's status update is written when someone remembers. Nothing says one is due, and writing one means gathering the facts by hand. This card makes the focus line say when an update is due, and lets the entry tool gather the facts for one. Everything here is behind `planRoutine`.

## Decided

### The pure part: `hooks/lib/focus.ts`

- Export `UPDATE_DUE_LANDED = 5` and `UPDATE_DUE_DAYS = 3`.
- Export `updateDue(rows, cardIssue, mine, since)`, where:
  - `rows: readonly Record<string, unknown>[]` are ledger rows in file order;
  - `cardIssue: ReadonlyMap<string, number>` maps a card id to its issue number;
  - `mine: ReadonlySet<number>` is the focus epic and every issue under it;
  - `since: number` is a time in milliseconds.
- It returns `{ landed: string[]; days: number; due: boolean }`.
- **Which rows count.** A row counts when its `task` is a string, `cardIssue` maps that task to a number in `mine`, and its `at` is a finite number greater than `since`. Every other row is skipped.
- **Landed.** A counted row whose `kind` is `merged`, or whose `kind` is `accept` with `how` equal to `merged` or `accepted`. A row with `how: "set-aside"` is not landed. `landed` holds each task once, in the order its first landed row appears.
- **Days.** `days` is the number of distinct UTC dates among the counted rows. Take a row's date as `new Date(at).toISOString().slice(0, 10)`.
- **Due.** `due` is `landed.length >= UPDATE_DUE_LANDED || days >= UPDATE_DUE_DAYS`.
- `FocusFacts` gains an optional `due?: true`.
- **The line.** In `focusLine`, when `facts.due` is true, the last part before the other sessions reads `update due` in place of `focusAge(...)`. Every other line is unchanged.

### The focus read: `focusRefresh` in `hooks/register.ts`

- Where it builds `focusFacts` for an open epic (about line 5469), it also works out `due`:
  - `mine` is `own.issue` plus the `under` list from `focusCounts`;
  - `cardIssue` comes from `indexedCards`, using `issueRef(c.fields.issue, landRepo)` as `focusSnapshotLine` does; a card with no issue is left out;
  - `rows` come from `(await ledgerOf($)).rows`;
  - `since` is the last Update entry's time (`lastUpdateAt`). With no Update entry, `since` is `0`, so every row counts. The focus record keeps no time of when it was set, because its `at` moves at every use.
- Set `due: true` on the facts when `updateDue(...).due` is true; leave the field out otherwise.
- A failure while reading the cards is a failed read, like the gh read: it keeps the old facts and tries again after `FOCUS_RETRY_MS`. The ledger is read with `ledgerOf`, as everywhere else: a missing or unreadable ledger gives no rows.

### The entry tool: `ENTRY_TOOL` in `hooks/lib/entries.ts` and `entryWith` in `hooks/register.ts`

- The input schema gains two properties:
  - `draft: { type: 'boolean', description: 'true, with kind update: print the facts for an update; posts nothing' }`;
  - `kind: { type: 'string', enum: ['update'], description: 'With draft: the kind of entry to draft' }`.
- `required` becomes `['issue']`.
- Add one sentence to the end of the description: `With draft: true and kind update, it prints the facts for an Update entry on the issue and posts nothing.`
- **`entryWith` checks, in this order:**
  1. `list` is not `true` and `draft` is not `true`: return `entry: pass list: true, or draft: true with kind update`.
  2. `list` is `true` and `draft` is `true`: return `entry: pass list: true or draft: true, not both`.
  3. With `draft: true`, `kind` is not `update`: return `entry: draft needs kind: update`.
  4. With `draft: true`, the repo file does not name `planRoutine`: return `entry: draft needs "planRoutine" in the repo file's early list`.
  5. The issue number check, as today.
- `list: true` behaves exactly as today.
- **The draft.** It runs no gh command that writes. It reads:
  - the issue's entries with `entryRead`, as `list` does (a failure returns its `fail` text);
  - the issue list the focus read uses: call `workData($, false)` and use `workCache.issues`; if that list is missing or is for another repo, return `entry: the issue list could not be read`;
  - `under` from `focusCounts(workCache.issues, issue)`;
  - the cards from `indexedCards`, and the ledger rows from `ledgerOf`.
- `since` is the entry read's `lastUpdate` time, or `0` when there is none, as in the focus read.
- **The output.** These six parts in this order, each starting with the label shown. Then the closing line.
  1. `landed since the last update (<n>):`, then one line per landed card, `- <id> <title>`; the title is the card's title, or nothing when the card file is gone. At most 20 lines; past 20, one more line `- and <k> more`.
  2. `in flight (<n>):` with the card ids, comma separated, or `none`. A card is in flight when a live worker runs it and its issue is the epic or under it, counted the way `focusSnapshotLine` counts.
  3. `queued (<n>): <ids or none> · blocked (<n>): <ids or none>`. Queued means `status: queued` and not in flight. Blocked means `status: blocked`. Only cards whose issue is the epic or under it count.
  4. `decisions since the last update (<n>):`, then `- <title>` for each of `decisionsSinceUpdate`.
  5. `open questions (<n>):`, then `- <title>` for each question entry that is open.
  6. `worker spend since the last update: $<d.dd>`. This is the sum of `usd` on rows whose `kind` is `spawn` or `review`, for cards whose issue is the epic or under it, whose time (`verdictAt` when it is a number, else `at`) is greater than `since`.
  - Closing line: `add what this means, then call entry with kind update`.
- Entry and card titles are printed as they are; they are data.

### The guide and the changelog

- **`docs/guide.md`.** Add to the focus paragraph (the one that starts "A session can take one open epic as its focus"):
  - when the line reads `update due`, with the two thresholds;
  - that `since` is the last Update entry, or all of the ledger when there is none;
  - one sentence on `entry` with `draft: true` and `kind: "update"`, naming the six parts.
- **`CHANGELOG.md`.** Under `## Unreleased`, `### Added`, put this bullet directly after the bullet that starts `- **A focus epic per session**`:

~~~
- **Updates** (where `planRoutine` is named). The focus line says when an update is due on the epic: after five landed cards or work on three days since the last Update entry. `entry` with `draft: true` and `kind: "update"` returns the facts for one: what landed, what is in flight, what is queued and blocked, the decisions, the open questions and the worker spend. It posts nothing. (MOD-634, #978)
~~~

### Tests

- **`tests/node/focus.node.mjs`** (the red test). For `updateDue`:
  - four landed cards on two days: not due;
  - five landed cards: due;
  - work on three days with no card landed: due;
  - rows at or before `since`, rows for a card outside `mine`, and an `accept` row with `how: "set-aside"` do not count;
  - a task with both a `merged` and an `accept` row is landed once.
  - For `focusLine`: with `due: true` the line ends `· update due`; followed by `· other sessions: #15` when others are given.
- **`tests/focus.test.ts`** (engine). Seed five landed cards under the focus epic. The focus line ends `update due`. Then make the gh fake return an Update entry newer than those rows and force a new read: the line shows an age again.
- **`tests/entry.test.ts`** (engine):
  - `draft: true` with `kind: "update"` returns the six labels in order and the closing line;
  - it runs no gh command other than the read forms already allowed;
  - each of the four new refusal texts.
- **Existing tests this card changes:**
  - `tests/entry.test.ts` lines 31 and 32 pin `entry: pass list: true (the tool only lists entries)`. Change both to the new text from check 1.
  - `tests/node/entries.node.mjs` line 127 pins `required` as `['issue', 'list']`. Change it to `['issue']`.
  - The whole-line focus expectations in `tests/node/focus.node.mjs` (lines 100 to 104) and `tests/focus.test.ts` (the `LINE` constant near line 138) must still pass unchanged. If a fixture there turns out to be due, change the fixture's rows, not the expected line, and say so in the hand-back.

## Left to the worker

- How the draft text is joined, beyond the labels and order above.
- Where the shared reading of cards, ledger and issue list sits in `register.ts`, and whether the focus read and the draft share a helper.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Done when

- hooks/lib/focus.ts exports updateDue, UPDATE_DUE_LANDED (5) and UPDATE_DUE_DAYS (3) with the rules in Decided, and focusLine ends `update due` in place of the age when facts.due is true
- The focus read sets due on the facts from the ledger rows of cards under the focus epic since the last Update entry (all rows when there is none)
- entry with draft true and kind update posts nothing and returns the six labelled parts in the order in Decided and the closing line; the four refusal texts in Decided are returned as written
- The guide's focus paragraph and the CHANGELOG bullet in Decided are written
- The existing tests named in Decided are changed as stated and no other existing expectation changes
- The gates pass

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-634/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s
- Gate node: pass · 3094 pass, 0 fail, 1643 skipped (engine tests: claude plugin test runs them) · 16 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 6 s
- Gate test: pass · 2759 pass, 0 fail, Ran 2759 tests across 157 files. [227.31s] · 3.8 min
- Test files changed: 4 (tests/entry.test.ts, tests/focus.test.ts, tests/node/entries.node.mjs, tests/node/focus.node.mjs); tests added: 8

## Review

Brain review (Opus 5.5): updateDue and the focus line read in full and match the card. The first review refuted one claim: an unreadable ledger was not treated as a failed read. The cause was the card's own clause, because ledgerOf is shared and never throws. The card and brief were narrowed (a cards read failure is a failed read; the ledger reads as no rows), the attempt was re-verified at the same sha, and the second review found 22 confirmed and none refuted. Card-text note: the Tests bullet listed the set-aside accept row among rows that do not count. Decided makes it count toward days but not as landed, and the code follows Decided. Hygiene scan clean. Accept.
