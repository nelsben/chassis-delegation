---
id: MOD-622
title: A review hand-back with refuted rows and no review line is handled as a refuting review, counts read from its rows
domain: mod
tier: standard
tier_reason: Two small lib edits with the rule, the names and the texts decided in the card
status: merged
judged: ba19f7a749801dc695fab1437a0fc5653794554c
patch: dc0b8acf85f3f3d7753dc65c413d157536085bb5
issue: 955
fixes: []
scope: [hooks/lib/review.ts, hooks/lib/finalizereview.ts, tests/node/reviewlabel.node.mjs, tests/hooks4-review.test.ts, docs/review-and-merge.md]
forbid: [hooks/register.ts, tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, tests/review.test.ts, tests/node/recheck.node.mjs]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

A reviewer that lists a refuted row but leaves out the closing review line is recorded as `no review block` with `next=accept`, so the merge step accepts an attempt its reviewer refuted. This happened once on a build card, and the refuted row was a real defect. The rule that a review never blocks on its own failure was meant for a reviewer that wrote nothing usable.

## Decided

1. `hooks/lib/review.ts` gains one exported pure function, `rowCounts(text: string, task: string): ReviewCounts | undefined`. It reads `reviewRows(text)`. With no row labelled `refuted` it returns undefined. Otherwise it returns `{ task, confirmed, refuted, unverifiable }`, each the number of rows with that label, plus `misreported` only when that number is above 0. It never sets `attempt` or `sha`.
2. `hooks/lib/finalizereview.ts`, where the counts are read today (`const counts = parseReviewBlock(text, spawn.task)`): the block is tried first and `rowCounts(text, spawn.task)` only when the block gives nothing. Everything after that line uses the counts as it does now (the refuted rows, the misreported rows, the advice, the stored `review`, `refutedLines`, the advisor cue, the friction note, the ledger row). Nothing else in the function changes.
3. When the counts came from the rows, one line is added to the lines under the row, after the refuted and misreported rows and any lesson note, and before the advisor cue line. Word for word: `no review line: the counts are read from the reviewer's rows`. It shows in the full form and under the one-line form.
4. `reviewAdvice`, `reviewClause`, `parseReviewBlock`, `matchReview` and `shownRefuted` do not change (a call with no counts still answers accept). Fix the comment above `reviewAdvice` so it says a hand-back with no usable block and no refuted row is accepted.
5. `docs/review-and-merge.md`, the table of the last review block: the last row's first cell becomes `missing, malformed, other task, and no refuted: row`. Add one row under it: first cell `missing, malformed, other task, with at least one refuted: row`; second cell: as `refuted>0`, the counts read from the rows; third cell: the three-count clause, the rows quoted, then the line of rule 3 in backticks. The sentence under the table (`A failed review never blocks.`) becomes: `A failed review never blocks, unless it holds a refuted row: then the rows are the review.` and the rest of that paragraph stays.

## Tests

- Node, in `tests/node/reviewlabel.node.mjs`, for `rowCounts`: no rows gives undefined; confirmed rows only gives undefined; one refuted row among confirmed, unverifiable and misreported rows gives each count; no misreported row leaves the key off; a bulleted or bold-labelled refuted row counts (the forms `reviewRows` already reads).
- Engine, in `tests/hooks4-review.test.ts`, beside the `no review block` tests:
  - a hand-back with one `confirmed:` row and one `refuted:` row and no review line: the row carries `next=resume agent=agent-4`, the refuted row, and the line of rule 3; it does not carry `next=accept` or `no review block`; the stored review record holds `refuted: 1`.
  - the same with the budget spent answers `check by hand` (if the file has a helper for a spent budget; if not, leave this one out and say so).
  - the existing test `a malformed review block is no block` feeds a `refuted:` row, so it changes: keep one test with a malformed block and no refuted row (still `next=accept`, `review: no review block`), and make the malformed block with a refuted row expect the resume and the line of rule 3.
  - the existing test `no review block: next=accept …` (a `confirmed:` row only) must pass unchanged.
- `tests/review.test.ts` and `tests/node/recheck.node.mjs` are not in scope and must pass unchanged. If another test fails because it feeds a reviewer hand-back with a `refuted:` row and no well-formed line, do not change the rule: ask for the file with an amend line.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- choice: the names of local variables in `finalizereview.ts`.
- choice: the wording of the docs table's second and third cells, within rule 5.

## Not in this card

- No CHANGELOG entry (the release card writes it).
- No change to the reviewer's template or prompt.
- No change to `hooks/register.ts`: a review found outside its spawn record (`orphanReview`) still needs a review line.

## Done when

- With no well-formed review line for the task and at least one `refuted:` row in the hand-back, the review's counts are read from the rows and the row, the stored record and the ledger row are those of a refuting review (resume the worker while the budget lasts, else check by hand; the refuted rows shown under the row).
- In that case one line, word for word `no review line: the counts are read from the reviewer's rows`, shows under the row after the refuted and misreported rows and before any advisor cue line, in both the full and the one-line form.
- With no well-formed review line and no `refuted:` row, nothing changes: `review: no review block` and `next=accept`.
- A hand-back with a well-formed review line is handled exactly as before; its rows never change its counts.
- docs/review-and-merge.md says the new rule in the table of the last review block and in the sentence under it.
- validate, the node suite, the typecheck and the engine suite pass.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-622/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 27 s · verify pass reused at merge
- Gate node: pass · 3004 pass, 0 fail, 1615 skipped (engine tests: claude plugin test runs them) · 34 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 21 s · verify pass reused at merge
- Gate test: pass · 2731 pass, 0 fail, Ran 2731 tests across 154 files. [174.80s] · 5.9 min · verify pass reused at merge
- Test files changed: 2 (tests/hooks4-review.test.ts, tests/node/reviewlabel.node.mjs); tests added: 8
- Attempts: 2

## Review

Brain review (Fable 5.2): built as the card says. `rowCounts` in hooks/lib/review.ts gives counts from the rows only when a row is refuted; `finalizeReview` tries the review line first and falls back to the rows, and adds the line `no review line: the counts are read from the reviewer's rows` under the row, before any advisor cue. A hand-back with no usable line and no refuted row is still `no review block` and accept. The old malformed-block test fed a refuted row, so it was split: without a refuted row it stays accept, with one it now resumes the worker. The worker's report named `sha=HEAD`, which the verifier refused; a verify on the branch head judged the work (attempt 2). Gates at ba19f7a: validate, node 3004 pass, typecheck, engine 2731 pass. Review: 12 confirmed, 0 refuted. No changelog entry by design; the release card writes it.
