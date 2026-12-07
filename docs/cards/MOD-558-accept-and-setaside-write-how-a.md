---
id: MOD-558
title: accept and setaside write how a card ended into the card file's status line and print the line that commits it
domain: mod
tier: standard
tier_reason: Changes two commands, a status list and two pure functions across the main file and two libraries; not a mechanical card
status: merged
judged: 6a462604f3a12ce8e456d550fd363a25293dddfa
patch: 87a1f0a286ec2ec3637a3743c2d07f9b065a388c
issue: 829
fixes: []
scope: [hooks/lib/waiting.ts, tests/node/waiting.node.mjs, hooks/lib/statusmap.ts, tests/node/statusmap.node.mjs, hooks/register.ts, tests/setaside.test.ts, tests/dispatch.test.ts, tests/hooks2-spend.test.ts, tests/hooks4-store.test.ts, tests/landsweep.test.ts, tests/pathlog.test.ts, tests/hooks2-queue.test.ts, docs/guide.md, docs/contracts.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/lib/dispatch.ts, hooks/lib/landsweep.ts, hooks/lib/attempts.ts, hooks/lib/land.ts, hooks/lib/work.ts, hooks/lib/mergecmd.ts, hooks/templates/**, docs/cards/**]
red_test: tests/node/waiting.node.mjs: a queued card's text reads status accepted after the close-by-hand rewrite
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

The two endings that are not a merge (accepted by hand, set aside) are written only to this machine's ledger, where a second machine or a reader of the repo cannot see them. A card closed that way still reads queued or claimed and can be dispatched again. Writing the ending into the card file, with a printed commit line, makes it visible and makes dispatch refuse the card.

## Decided

Read first: `acceptOne`, `acceptTask`, `setAsideTask`, `isIgnored` and `cardsInTree` in `hooks/register.ts`; `hooks/lib/waiting.ts` (all of it); `hooks/lib/statusmap.ts` (all of it); `checkStatus` in `hooks/lib/dispatch.ts`.

1. **Two new status words.** `MOD_STATUS_WORDS` in `hooks/lib/statusmap.ts` gains `'accepted'` and `'set-aside'` directly after `'landed'` (nine words; correct the comment that says seven). Nothing else in that file changes. What follows from the list with no other code: `statusRead` reads `Accepted (by hand)` as `accepted`; `statusMapOf` refuses either word as a key with its existing error line; `unknownStatusNote` no longer counts either; `checkStatus` already refuses a card with either status (`<ID> is status accepted; /dispatch takes a queued or claimed card`), so `hooks/lib/dispatch.ts` does not change.
2. **The card text (pure, in `hooks/lib/waiting.ts`).** A function takes a card's text and the word (`accepted` or `set-aside`) and returns the new text, or undefined when the card is left alone. It rewrites only a card with front matter (first line `---` and a closing `---`) whose `status:` line in the front matter has a value that `firstWord` reads as `queued`, `claimed` or `blocked`: that one line becomes `status: <word>` and every other character of the file stays. Undefined for any other status (merged, landed, parked, template, accepted, set-aside, a word of the repo's own), for no `status:` line and for no front matter.
3. **When the card file is written.** In `acceptOne`, only after the accept row was appended (the store path and the ledger path alike), and never when the call comes from `accept --owed`. Look for the task's card in the session's own card folder: `cardsInTree($, cardDirPath(root, cfg.cardDir), <task id>)`, `root` being the session root with no trailing slash. When exactly one card is found and point 2 gives a text, write that text to the file. In every other case (no folder, no card, more than one card, undefined from point 2, a read or a write that throws) nothing is written and nothing is said.
4. **The id's line.** When the card was written, the id's line gains the suffix `; card <rel> now reads <word>`, `<rel>` being the card file's path relative to the session root (for example `docs/cards/T-4-the-thing.md`). No suffix otherwise: every line of `accept` and `setaside` for a task with no rewritten card stays as it is today, to the character.
5. **The commit line.** For each written card ask `isIgnored($, root, rel)`. After the lines of all the ids, when at least one written card is not git-ignored, the command's answer ends with one more line, built by a pure function in `hooks/lib/waiting.ts`:

   ~~~
   commit: git -C <root> add -- <rel> [<rel> ...] && git -C <root> commit -m 'cards: <id> [<id> ...] <word>' -- <rel> [<rel> ...]
   ~~~

   It names the written cards that are not git-ignored, in the order the ids were given; `<id>` is the task id with no subtask. A git-ignored card is written in place, keeps its suffix and gets no commit line. The mod runs neither `git add` nor `git commit`.
6. **`accept --owed`** does not touch card files and its answer does not change. One parameter of `acceptOne` may carry both "do not read the ledger" and "do not write the card".
7. **Bytes.** `hooks/register.ts` is close to its size ceiling: keep what is added there small (the two pure functions carry the logic; aim for under 1,200 added bytes).

## Docs and changelog (word for word)

`docs/guide.md`, the `/delegation accept <id> [<id> ...] [note]` row: directly after the sentence that ends `in this machine's ledger.` add:

~~~
Each also writes how the card ended into the card file: the status line of the id's card in this checkout's card folder becomes `accepted` or `set-aside` when it read queued, claimed or blocked, the id's line says so, and the answer ends with one `git` line that commits the changed card files (none when the card is git-ignored). The mod runs no commit. `accept --owed` leaves card files alone. Dispatch refuses a card with either status until a person sets it back to `queued`.
~~~

`docs/contracts.md`, the paragraph that starts `**Card status.**`: add at its end:

~~~
`accepted` and `set-aside` are the mod's own words, written by `/delegation accept` and `/delegation setaside`; `statusMap` cannot map them, and dispatch refuses a card that carries one.
~~~

`CHANGELOG.md`, under `## Unreleased`, `### Added`, after the entries that are there:

~~~
- **`accept` and `setaside` write how a card ended into the card file.** The card's status line becomes `accepted` or `set-aside`, and the command prints one `git` line that commits the changed card files; the mod does not commit. Dispatch refuses a card with either status until a person sets it back to `queued`. `statusMap` can no longer map either word. (MOD-558, #829)
~~~

## Tests

- `tests/node/waiting.node.mjs` (the red test is here). The card-text function: a `queued` card reads `status: accepted` and differs from the input in that one line only; `claimed` and `blocked` likewise with `set-aside`; `status: Queued (waiting)` is rewritten; undefined for `merged`, `parked`, `accepted`, `set-aside`, a word of the repo's own (`done`), no status line, no front matter. The commit-line builder: one card; two cards (both rels and both ids, in order).
- `tests/node/statusmap.node.mjs`: `statusMapOf` refuses the keys `accepted` and `set-aside` with the existing error line; `statusRead('Accepted (by hand)', {})` is `accepted` and `statusRead('set-aside', {})` is `set-aside`; `unknownStatusNote(['accepted', 'set-aside'])` is undefined. Additions only.
- `tests/dispatch.test.ts`: `checkStatus` of a card whose status is `accepted`, and of one whose status is `set-aside`, gives the line that names the status. Additions only.
- `tests/setaside.test.ts` (engine). The shared harness answers an unanswered command with exit 0, and `check-ignore` exit 0 means ignored; a test that wants the commit line answers `git -C <ROOT> check-ignore -q -- <rel>` with exit 1 (shown in `tests/merge.test.ts` and `tests/pathlog.test.ts`).
  - The existing case (2) keeps its world: its expected line gains the suffix of point 4, and it also checks that the card file reads `status: set-aside`. This is the one existing expectation this card changes by name.
  - New: `accept T-4 ok` with the card not ignored: the card file reads `status: accepted`; the answer is two lines, the id's line with the suffix and the commit line of point 5, both compared whole; no `git add` and no `git commit` is among the commands run.
  - New: the ledger path (`T-1` with no store record) with a card of that id reading `status: claimed` in the card folder, not ignored: `setaside T-1 not wanted` writes `status: set-aside`, and the answer is the id's line with the suffix and the commit line.
  - New: a card that reads `status: merged`: `accept` writes its row, the card file is unchanged, the answer is the one line of today.
  - New: `accept --owed` with an owed row whose record is in the store and a `queued` card: the row is retired (`retired 1 owed row`), and the card file is unchanged.
- Other existing tests of `accept` (`tests/hooks2-spend.test.ts`, `tests/hooks4-store.test.ts`, `tests/landsweep.test.ts`, `tests/pathlog.test.ts`, `tests/hooks2-queue.test.ts`) are expected to pass unchanged. If one fails only because its world holds a card and its expected answer or its list of commands now differs by the suffix, the commit line or the one `check-ignore` call, change that one expected value and name the test in the hand-back. Anything else that fails there: stop, commit what you have and say what failed in the report.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The names of the two pure functions in `hooks/lib/waiting.ts` (grep `hooks/lib` and `hooks/register.ts` for the name first).
- How `acceptOne` hands the written card back to `acceptTask` and `setAsideTask` for the commit line.

## Not in this card

- The listings (the Work view, the tree, the land plan, the blocked-card release) reading `accepted` and `set-aside` as closed: the next card.
- `cardReadsMerged`, the retire check and the landing check: neither word reads as landed.
- A card in another repo's card folder or on a `.delegation/cards/<folder>` board: left alone.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- hooks/lib/statusmap.ts: MOD_STATUS_WORDS holds nine words, with accepted and set-aside directly after landed; hooks/lib/dispatch.ts is not changed, and tests/dispatch.test.ts shows checkStatus refusing a card with either status with a line that names the status.
- hooks/lib/waiting.ts has the pure card-text function and the pure commit-line builder of points 2 and 5 under Decided, with the node tests named under Tests in tests/node/waiting.node.mjs and tests/node/statusmap.node.mjs.
- hooks/register.ts: /delegation accept <id> and /delegation setaside <id> write the card file and answer as points 3 to 5 under Decided say, on the store path and on the ledger path; accept --owed leaves card files alone and its answer is unchanged; the mod runs no git add and no git commit.
- tests/setaside.test.ts holds the engine cases named under Tests, and its existing case (2) expects the new suffix.
- docs/guide.md, docs/contracts.md and CHANGELOG.md carry the texts under Docs and changelog word for word.
- No existing test is deleted, weakened or inverted except the ones this card names: case (2) of tests/setaside.test.ts, and an existing accept test whose expected value changes only by the new suffix, the commit line or the one check-ignore call, each named in the hand-back.
- The hand-back states the size of hooks/register.ts in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/waiting.node.mjs: a queued card's text reads status accepted after the close-by-hand rewrite
- Red test: failed before the change (.delegation/MOD-558/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2792 pass, 0 fail, 1566 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2693 pass, 0 fail, Ran 2693 tests across 149 files. [115.76s] · 1.9 min · verify pass reused at merge
- Test files changed: 4 (tests/dispatch.test.ts, tests/node/statusmap.node.mjs, tests/node/waiting.node.mjs, tests/setaside.test.ts); tests added: 15
- Worker ran:
  - `node bin/typecheck.mjs .` -> exit 0
  - `claude plugin validate .` -> passed
  - the engine suite was run twice. The first run had one failure, my own case (9) as first written, which I fixed. The second was fully green.

## Review

Brain review (Fable 5.2): one Sonnet attempt ($0.68), reviewer 18 confirmed, 2 unverifiable, none refuted. Read the whole source diff. `cardEnded` rewrites only a front matter status line that reads queued, claimed or blocked and keeps the line ending; `commitLine` is pure; `acceptOne` writes the card after the ledger row and not for `accept --owed`; `endIds` asks the ignore check per written card and adds the one commit line; no git add or commit is run. Gates at 6a46260: validate 0, node 2792, typecheck 0, engine 2693. hooks/register.ts 705,879 to 707,130 bytes. Not shown: the store-path claim that a merged card's attempt is retired at spawn before accept can reach it. Known limit, for a later card: the printed commit line does not quote a root or card path that holds a space.
