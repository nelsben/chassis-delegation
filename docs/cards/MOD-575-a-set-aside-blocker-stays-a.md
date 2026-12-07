---
id: MOD-575
title: A set-aside blocker stays a blocker; accept releases the cards waiting on the id
domain: mod
tier: standard
tier_reason: two pure rule changes plus a release call from accept across register.ts and four test files
status: merged
judged: f410e0d3dc0134ed4dbc824bd6e48d0feee110cd
patch: b4d2b967339c0a32b64b8779fab1c1fb31ab94e6
issue: 862
fixes: [MOD-559]
scope: [hooks/lib/land.ts, hooks/lib/blocked.ts, hooks/register.ts, docs/guide.md, docs/contracts.md, CHANGELOG.md, tests/node/blocked.node.mjs, tests/node/release.node.mjs, tests/node/land.node.mjs, tests/setaside.test.ts]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

Since MOD-559 a set-aside card counts as done for the blocked check, so a card waiting on work that will not land is released. The design session ruled (log entry 54, agreed with the lead's lean): accept releases as a merge does, setaside leaves the waiting cards blocked and names them.

## Decided

Read first: `doneTasks` and `openCards` in `hooks/lib/land.ts`; `resolveBlockedBy`, `releasePlan` and `rewriteBlocked` in `hooks/lib/blocked.ts`; `closedByHand` in `hooks/lib/statusmap.ts`; in `hooks/register.ts`, `acceptOne`, `endIds`, `setAsideTask`, `acceptTask`, `releaseBlocked` and its one caller in the merge finish, and the card tool's block that reads `done` and calls `openSiblings` and `resolveBlockedBy` (search `MOD-328: the board (id, status, issue) and the done set`).

The rule: a card that was set aside is not done. Its work is not on the default branch, so a card that waits on it stays blocked. A card that was accepted is done, as a merged one is. The listings (land overlap, open siblings, open cards, the tree, the Work view) keep reading both as closed, as MOD-559 made them.

1. **`doneTasks(rows, setAside = true)`** in `hooks/lib/land.ts` gains a second parameter. With `false`, a row counts only when its `kind` or `how` is `accepted` or `merged`; an accept row whose `how` is `set-aside` does not. Every existing caller keeps the default except the two of point 2.
2. **The blocked checks read the narrow set.** In `releaseBlocked` (the done set it passes to `releasePlan`) and in the card tool (the set passed to `resolveBlockedBy`), the done set is `doneTasks(rows, false)`. The card tool's call of `openSiblings` keeps the wide set: read the ledger once and build both sets from the same rows.
3. **`resolveBlockedBy`.** A blocker whose card status is `set-aside` is a blocker: it is not dropped and gets no note. The drop test becomes `done.has(id) || card?.status === 'merged' || card?.status === 'accepted'`, and the note's word is `accepted` for an accepted card and `merged` otherwise (the `set aside` word goes).
4. **`releasePlan`.** A blocker whose card status is `set-aside` is not gone: `mergedIds` holds the cards whose status is `merged` or `accepted`. The sibling test that holds a released card back keeps leaving out a sibling closed by hand: in the `open` filter add `!closedByHand(s.status)`, so an overlapping set-aside or accepted sibling does not hold a card back (what it does today).
5. **`accept` releases.** In `endIds`, when `how` is `accepted` and `acceptOne` returned `changed: true`, the blocked cards waiting on that task are released exactly as `merge --finish` releases them: call `releaseBlocked` with the session's card folder (`cardDirPath(root, cfg.cardDir)`, `root` the session root with no trailing slash; `loadRepoConfig` has run in `acceptOne`), the session root and the task id with no subtask. Its lines follow that id's line, before the commit line. `releaseBlocked` gains a last parameter `word = 'merged'`, used in its release line: `released: <id> (its last blocker <blocker> <word>): dispatch task=<id>`; `accept` passes `accepted`. The merge finish call does not change and its lines stay to the character.
6. **`setaside` names the cards it leaves blocked.** In `endIds`, when `how` is `set-aside` and `acceptOne` returned `changed: true`, read the session's card folder (as point 5) and, when one or more cards have status `blocked` and name the task in `blocked_by`, add one line after that id's line: `still blocked by <id> (set aside): <ids>`, `<ids>` comma-and-space separated in id order (`idNumber` order, as `releasePlan` sorts). No card file is changed. No such card: no line. A read that throws: no line.
7. **`accept --owed`** does not release and its answer does not change.
8. **Bytes.** `hooks/register.ts` is 706,852 bytes, ceiling 720,000: aim for under 1,000 added bytes there. Put the line of point 6 in a pure function in `hooks/lib/blocked.ts` (it takes the board cards and the id, returns the line or undefined).

## Docs and changelog (word for word)

`docs/guide.md`, the `/delegation accept <id> [<id> ...] [note]` row: directly after the sentence `Dispatch refuses a card with either status until a person sets it back to \`queued\`.` add:

~~~
`accept` also releases the blocked cards that wait on the id, as `merge --finish` does (`released: <id> (its last blocker <id> accepted)`). `setaside` leaves them blocked, since the work is not on the default branch, and names them (`still blocked by <id> (set aside): <ids>`).
~~~

`docs/contracts.md`: in the sentence `a blocker already merged is dropped with \`note: blockedBy <id> already merged; not a blocker\`.`, the words `a blocker already merged is dropped` become `a blocker already merged or accepted is dropped (a set-aside blocker stays)`; the rest of the sentence stays.

`CHANGELOG.md`, under `## Unreleased`:

- In the MOD-559 entry, `and it no longer blocks a card that waits on it` becomes `and an accepted one no longer blocks a card that waits on it`.
- Under `### Added`, after the entries that are there:

~~~
- **`accept` releases the blocked cards that wait on the id; `setaside` names them.** An accepted card releases what waits on it, as a merge does. A set-aside card is not done: the cards that wait on it stay blocked, the command names them, and the card tool no longer drops a set-aside blocker. (MOD-575, #862)
~~~

## Tests

- `tests/node/blocked.node.mjs` (the red test is here):
  - The test `MOD-559: a blocker whose card is accepted or set-aside (not in done) is dropped with a note that says how it ended` changes: its title becomes `MOD-559: a blocker whose card is accepted is dropped with a note; a set-aside one stays a blocker`; the `OPS-12` half stays; the `OPS-13` half now expects `b.text` to contain `\nstatus: blocked\n` and `blocked_by` naming `OPS-13`, and `b.notes` to equal `[]`. This is the first of the two existing expectations this card changes by name.
  - New: the pure function of point 8: two blocked cards naming `T-4` in id order (`T-10` after `T-9`), one queued card naming it (left out), one blocked card naming another id (left out) gives `still blocked by T-4 (set aside): T-9, T-10`; none gives undefined.
- `tests/node/release.node.mjs`:
  - The test `MOD-559: a card waiting on the merged id and on a set-aside card is released` becomes `MOD-575: a card waiting on the merged id and on a set-aside card stays blocked by it`, expecting `[{ id: 'OPS-2', action: 'still', blockers: ['OPS-3'] }]`. This is the second existing expectation this card changes by name.
  - New: the same world with `OPS-3` status `accepted` is released.
  - New: an overlapping set-aside sibling under the same parent does not hold a released card back (as the accepted-sibling test beside it).
  - The test `MOD-559: an overlapping accepted sibling under the same parent does not hold a released card back` passes unchanged.
- `tests/node/land.node.mjs`: additions only: `doneTasks(rows, false)` of an accept row with `how: 'set-aside'`, one with `how: 'accepted'` and a `merged` row holds the two others; the existing `doneTasks counts an accept row whose how is set-aside` passes unchanged.
- `tests/setaside.test.ts` (engine), additions only, using the file's own helpers and card text pattern:
  - `accept T-4 ok` with a second card `T-5` in the card folder reading `status: blocked` and `blocked_by: [T-4]`: the answer holds the line `released: T-5 (its last blocker T-4 accepted): dispatch task=T-5` directly after T-4's line, and T-5's card file reads `status: queued` with no `blocked_by` line.
  - `setaside T-4 superseded` with the same T-5: the answer holds `still blocked by T-4 (set aside): T-5` directly after T-4's line, and T-5's card file is unchanged.
  - `accept --owed` in a world with such a T-5: T-5's card file is unchanged.
- Every other test is expected to pass unchanged, the merge-finish release tests among them. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The name of the pure function of point 8 (grep `hooks/lib` and `hooks/register.ts` for it first).
- How `endIds` reads the board for point 6 (`indexedCards`, as `releaseBlocked` does, is the expected route).
- Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- Releasing blocked cards from `accept` for an id in another repo's card folder.
- The commit line naming the released card files: it names only the cards the command ended, as today.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- doneTasks(rows, false) leaves out set-aside rows; releaseBlocked and the card tool's blockedBy check use it
- resolveBlockedBy and releasePlan keep a set-aside blocker as a blocker; an overlapping set-aside or accepted sibling still does not hold a released card back
- accept releases the blocked cards waiting on the id with the word accepted; setaside prints `still blocked by <id> (set aside): <ids>`; accept --owed and merge --finish answers unchanged
- guide.md, contracts.md and CHANGELOG carry the card's words

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-575/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 15 s
- Gate node: pass · 2824 pass, 0 fail, 1561 skipped (engine tests: claude plugin test runs them) · 31 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 11 s
- Gate test: pass · 2677 pass, 0 fail, Ran 2677 tests across 150 files. [141.11s] · 3.4 min
- Test files changed: 4 (tests/node/blocked.node.mjs, tests/node/land.node.mjs, tests/node/release.node.mjs, tests/setaside.test.ts); tests added: 9
- Worker ran:
  - node suite, typecheck and the whole engine suite (in the foreground) -> all green
  - the `accept T-4 ok` answer in test (12) -> line 1 is the release line and line 2 is the commit line

## Review

Brain review (Opus 5.5): the diff matches the card. doneTasks gains setAside (default true); releaseBlocked and the card tool's blockedBy set read the narrow set, openSiblings keeps the wide one from the same rows. resolveBlockedBy drops only merged or accepted blockers; releasePlan's mergedIds is merged or accepted and its sibling filter leaves closed-by-hand siblings out. accept releases with the word accepted; setaside names the still-blocked cards through the pure stillBlockedLine; an unreadable card folder adds no line. Merge-finish lines unchanged. register.ts 706,852 to 707,664. Review 19 confirmed, 4 unverifiable, 1 misreported (the hand-back counted the answer's lines from the release line, not the id line; the test itself asserts the right order). Hygiene scan clean.
