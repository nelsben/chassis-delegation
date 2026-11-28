---
id: MOD-426
title: "Verdict text diet: a verdict's spawn block is kept once in the store (not three times) and dropped when its reviewer starts, a verdict line that lists paths names 20 and counts the rest, and no verdict line runs past 2,000 characters"
domain: mod
tier: standard
status: merged
issue: 609
scope: [hooks/lib/verdicttext.ts, hooks/lib/retention.ts, hooks/lib/verify-native.ts, hooks/register.ts, CHANGELOG.md, tests/node/*.mjs, tests/*.test.ts]
forbid: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, docs/upgrading.md, hooks/templates/**, hooks/lib/review.ts, hooks/lib/norepo.ts, bin/**, docs/cards/**]
red_test: "node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs tests/node/verdicttext.node.mjs"
gate: validate, node, test
budget: 2-attempts
spend: 10
---
## Why

Every repo and session on a machine shares one plugin store, and the host refuses writes once its JSON text passes 4 MiB. With review on, a store measured at 97% of that cap held nothing older than a day and a half. Two things filled it:

- A consistent verdict that asks for a review carries the reviewer's spawn block: the whole reviewer prompt, with the worker's hand-back (up to 40,000 characters) inside it. That block is stored three times per attempt: in the spawn record's `verdictBlock`, in its `verdictLine`, and in the `postedRow` value. In the measured store these copies were about 1.5 MB of 3.8 MB, and they stay after the reviewer has run, when nobody can use them.
- A few verdict lines list every path that changed during a run. One such line was 116,658 characters. These lines were another 0.57 MB, and the brain reads each of them too.

## Before you start

- hooks/register.ts, `finalize` (search for `const spawnText = respawn ?? reviewBlock`): `full` and `line` are built there, both with `spawnText` inside, and stored as `verdictBlock` and `verdictLine`.
- hooks/register.ts, `renderedOf` and `hasVerdictText`: the only readers of `verdictBlock` and `verdictLine`.
- hooks/register.ts, every `K.postedRow(` call: two sites store a row that may hold the spawn block (in `verdictFromLedger` and in the hand-back handler, the line that joins `row` and `ready`), one reads it (`postedOf`), one stores a review line with no spawn block, four store an empty string.
- hooks/register.ts, `decideReview`: `worker` there is the reviewed worker's spawn record, when it is known.
- hooks/register.ts, the five places that take `verdictBlock`, `verdictLine` and `verdictSummary` off a record by destructuring (search for `verdictSummary: _vs`).
- hooks/lib/retention.ts, `slimSpawns`: it replaces a day-old posted verdict's block and line with `verdictSummary`.
- The lines that list paths: `bothLines` in hooks/register.ts, the two `changed during the run` lines in hooks/register.ts (search for `foreignLine`), and the same two lines in hooks/lib/verify-native.ts.

## Design

### Part 1: the spawn block is stored once

A new pure file, hooks/lib/verdicttext.ts, with no imports from register.ts:

~~~
export const SPAWN_SLOT = '[[spawn-block v=1]]'
export const SPAWN_GONE = 'spawn block: not kept (its reviewer has started)'

// text with the first copy of spawnText replaced by SPAWN_SLOT.
// Returns text unchanged when spawnText is undefined or empty, when text does not hold it,
// or when text already holds SPAWN_SLOT.
export function packSpawn(text: string, spawnText: string | undefined): string

// The inverse, for the first SPAWN_SLOT in text only.
// held undefined: text unchanged. held '': the slot becomes SPAWN_GONE. Otherwise the slot becomes held.
export function unpackSpawn(text: string, held: string | undefined): string

// Both texts packed. verdictSpawn is present (and equal to spawnText) only when at least one of the two changed.
// When either text already holds SPAWN_SLOT, neither is packed and verdictSpawn is absent.
export function packVerdict(full: string, line: string, spawnText: string | undefined): { verdictBlock: string; verdictLine: string; verdictSpawn?: string }
~~~

Find and replace with `indexOf` and `slice`. Never use `String.prototype.replace` with a string as the replacement: a spawn block may hold `$&` or `$1`, which `replace` would expand.

In hooks/register.ts:

1. `SpawnRecord` gains `verdictSpawn?: string`. A non-empty string is the spawn block of the stored verdict. An empty string means the block was given and its reviewer has started. Absent means the stored verdict has no packed block (every record written before this card).
2. In `finalize`, the record is stored with the three fields from `packVerdict(full, line, spawnText)`. The record written must not carry a `verdictSpawn` from an earlier verdict: take it off `latestClean` first. Everything else in `finalize` keeps using the unpacked `full` and `line` (the row shown, `setLastVerdict`, the return value).
3. Each other place that writes `verdictBlock` to a spawn record (four today) writes a record without `verdictSpawn`.
4. `renderedOf(s)` returns `unpackSpawn` of the block (or summary) and of the line, with `s.verdictSpawn`. Its result for a record written before this card is the same as today.
5. The two sites that store a row that may hold the spawn block store `packSpawn(row, held)`, where `held` is the `verdictSpawn` of the spawn record read from the store at that moment (not the copy the function was handed), used only when it is a non-empty string.
6. `postedOf` returns `unpackSpawn(sent, held ?? '')`, with `held` read from the store the same way. A row with no slot comes back unchanged.
7. In `decideReview`, after the reviewer's own record is stored: when `worker` is known, read its record from the store again, and when its `verdictSpawn` is a non-empty string and its `verdictAttempt` equals `marker.attempt`, store it with `verdictSpawn: ''`. A failure here is debug-logged and never stops the reviewer.
8. The five destructuring sites also take `verdictSpawn` off the record.

In hooks/lib/retention.ts, `slimSpawns` also takes `verdictSpawn` off the record it rewrites. Its `verdictSummary` is the first line of the block, as today (the slot is never on the first line).

### Part 2: long lines

In hooks/lib/verdicttext.ts:

~~~
export const LIST_MAX = 20
export const LINE_MAX = 2000

// Up to max items: items.join(', '). More: the first max joined the same way, then ' (+N more)', N in plain digits.
export function listed(items: readonly string[], max = LIST_MAX): string

// A line of at most max characters is returned unchanged.
// A longer one is cut at the last ', ' or '; ' that ends at or before max (at max itself when there is none
// in the second half of the first max characters), then ' … (+N characters cut)' is added, N being the characters removed.
// A string that holds newlines is capped line by line.
export function capLine(line: string, max = LINE_MAX): string
~~~

- `bothLines` and the four `changed during the run` lines (two in hooks/register.ts, two in hooks/lib/verify-native.ts) use `listed(paths)` in place of `paths.join(', ')`. Nothing else about those lines changes, so a list of 20 or fewer reads exactly as today.
- In `finalize`, every element of the verifier's `lines` goes through `capLine` once, before the lines are used for anything (the verdict rows, the quiet line, the ledger row if the same array feeds it). The spawn block is not one of these lines and is never capped here.
- Lines that say why a claim failed (`out of scope:`, `forbidden:`) keep their full lists; only the 2,000-character cap applies to them.

Not in this card: the stored path lists themselves (the `foreign`, `both` and `writes` families) and the reviewer prompt's own size.

## Tests

- tests/node/verdicttext.node.mjs (new), at least: packSpawn then unpackSpawn gives the text back; a spawn text holding `$&` and `$1` round-trips unchanged; no spawn text leaves the text unchanged; a text that already holds SPAWN_SLOT is not packed and packVerdict gives no verdictSpawn; held `''` gives SPAWN_GONE in place of the slot; held undefined leaves the text unchanged; packVerdict's two texts are each shorter than the originals by the spawn text's length minus the slot's; `listed` with 20 items equals `join(', ')`, with 21 ends in ` (+1 more)`, with 5,000 ends in ` (+4980 more)`; `capLine` leaves a 2,000-character line alone, cuts a longer path list at a `, ` boundary and states the count removed, and caps each line of a two-line string on its own; `slimSpawns` drops `verdictSpawn`.
- One engine test in tests/hooks4.test.ts, beside the review tests: with review on, after a consistent verdict the stored spawn record's `verdictBlock` and `verdictLine` and the stored `postedRow` value hold no `[[review-of`, the record's `verdictSpawn` holds it, and the verdict tool's answer for the task still holds the whole spawn block; after the reviewer spawns, the record's `verdictSpawn` is `''`.
- One engine test in tests/norepo.test.ts, beside the existing `changed during the run` tests: 25 foreign paths give a line that names 20 and ends in ` (+5 more)`.
- Run your one new test file in the foreground while you work. Leave the full engine suite to the verifier.

## Left to you

- Where exactly in `finalize` the `capLine` pass sits, within the rule above.
- How `held` is read at the two row-storing sites and in `postedOf` (a small helper is fine).
- Test names and fixtures.

## Done when

- A consistent verdict with a reviewer spawn block stores that block once (in `verdictSpawn`), and the verdict tool's answer and the posted row read exactly as before this card.
- Once the reviewer has started, the worker record's `verdictSpawn` is `''`.
- Records written before this card render as before.
- The five path-list lines name at most 20 paths and count the rest; no verdict line is longer than 2,000 characters plus the cut note.
- CHANGELOG.md has one bullet under `## Unreleased` / `### Changed` (add the headings above the newest release section if they are not there), ending `(MOD-426, #609)` with this card's issue number.
- The validate, node and test gates are green.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs tests/node/verdicttext.node.mjs
- Red test: failed before the change (.delegation/MOD-426/red-2.txt)
- Gate validate: pass · ✔ Validation passed with warnings · 37 s · verify pass reused at merge
- Gate node: pass · 2249 pass, 0 fail, 1239 skipped (engine tests: claude plugin test runs them) · 17 s · verify pass reused at merge
- Gate test: pass · 2363 pass, 0 fail, Ran 2363 tests across 111 files. [198.77s] · 3.3 min · verify pass reused at merge
- Test files changed: 3 (tests/hooks4.test.ts, tests/node/verdicttext.node.mjs, tests/norepo.test.ts); tests added: 13
- Attempts: 2

## Review

Brain review (Fable 5.2): read the diff at 7e97b19 (8 files). hooks/lib/verdicttext.ts holds the slot and gone-note constants, packSpawn, unpackSpawn, packVerdict, listed (20 names, then a count) and capLine (2,000 characters, cut at a list break past the half, then the cut note). In hooks/register.ts the verdict record keeps the reviewer's spawn block once in verdictSpawn and the block and line hold the slot; renderedOf and postedOf unpack on read, the two posted-row writers pack, decideReview empties verdictSpawn when that attempt's reviewer starts, and every other writer of verdictBlock drops the field. Records written before this card read as before (unpack is a no-op without the field). The five path-list lines use listed; the lines are capped once before anything reads them. Two lines added after the cap (the review-not-run note and the advisor cue) are short lines the mod writes itself, so they are left as they are. retention's slimSpawns drops verdictSpawn with the text. Tests: 11 node tests, one engine test in hooks4, one in norepo. Attempt 1 was refuted on the red evidence only (a load error, not a failing assertion); attempt 2 redid it with the functions stubbed (6 of 11 fail on assertions) and changed no file. Verifier gates green (validate, node 2,249, engine 2,363). Reviewer on attempt 2: 10 confirmed, 0 refuted, 1 unverifiable (the two late lines above).
