---
id: MOD-559
title: Listings read a card whose status is accepted or set-aside as closed
domain: mod
tier: standard
tier_reason: One small rule applied in six readers with a test each; wide but not ambiguous
status: merged
judged: 0ce093a11bde1809fe7a56469ca789d31c784601
patch: 703948ec1bf1068da3b2ad3283f0c59d5477da87
issue: 831
fixes: []
scope: [hooks/lib/statusmap.ts, tests/node/statusmap.node.mjs, hooks/lib/blocked.ts, tests/node/blocked.node.mjs, tests/node/release.node.mjs, hooks/lib/land.ts, tests/node/land.node.mjs, hooks/lib/scopetree.ts, tests/node/scopetree.node.mjs, hooks/lib/tree.ts, tests/node/tree.node.mjs, hooks/lib/work.ts, tests/node/work.node.mjs, tests/node/workdetail.node.mjs, hooks/register.ts, tests/reconcile.test.ts, docs/contracts.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/lib/reconcile.ts, hooks/lib/attempts.ts, hooks/lib/landsweep.ts, hooks/lib/waiting.ts, hooks/lib/dispatch.ts, hooks/lib/mergecmd.ts, hooks/templates/**, docs/cards/**]
red_test: tests/node/statusmap.node.mjs: closedByHand is true for accepted and set-aside and false for merged, queued and no status
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

accept and setaside now write accepted or set-aside into the card file. The listings that ask whether a card is still open compare the status with merged only, so on a machine without the accept row such a card still shows as open, in flight or blocking. One shared test for both words, used by every reader, closes that.

## Decided

Read first: `hooks/lib/statusmap.ts`; `resolveBlockedBy` and `releasePlan` in `hooks/lib/blocked.ts`; `openCards` in `hooks/lib/land.ts`; `openSiblings` in `hooks/lib/scopetree.ts`; `treeOf` in `hooks/lib/tree.ts`; `isDone` and the timeline's `kind === 'accept'` line in `hooks/lib/work.ts`; in `hooks/register.ts`, `reconcileWith` (the loop that fills `inFlight` and `openParents`).

1. **One test for both words.** `hooks/lib/statusmap.ts` gains `export const closedByHand = (status?: string): boolean`, true when the status is `accepted` or `set-aside`, false for anything else and for no status. Every reader below calls it on the status it already has; no caller changes what status it hands in.
2. **`resolveBlockedBy` (`hooks/lib/blocked.ts`).** A blocker whose board card is closed by hand is not a blocker, like a merged one. Its note names how it ended, from the card's status: `note: blockedBy <id> already accepted; not a blocker` or `note: blockedBy <id> already set aside; not a blocker`. When the card's status is neither (the id is in `done`, or the card reads merged) the note is today's `already merged` line, unchanged.
3. **`releasePlan` (`hooks/lib/blocked.ts`).** `mergedIds` also holds the cards closed by hand, so such a card is gone as a blocker and is not an open sibling.
4. **`openCards` (`hooks/lib/land.ts`)** leaves out a card closed by hand.
5. **`openSiblings` (`hooks/lib/scopetree.ts`)** leaves out a card closed by hand.
6. **`treeOf` (`hooks/lib/tree.ts`).** A sub-issue whose card is closed by hand is `done`, whether or not the card's id is in `done`. The filter in `hooks/register.ts` that hands `treeOf` its cards does not change (it keeps such a card in, which is what lets the row read done).
7. **The Work view (`hooks/lib/work.ts`).** `isDone` is also true for a card closed by hand. In the timeline, an accept row whose `how` is `set-aside` is labelled `Set aside`; every other accept row stays `Accepted`.
8. **`reconcileWith` (`hooks/register.ts`).** The loop that skips a card whose status is merged or parked also skips one closed by hand, so it is not in flight and is not an open card under its parent. This is the only change in `hooks/register.ts` (one condition and the import).
9. **Not changed:** `hooks/lib/reconcile.ts` (it closes an issue only for a merged card), `cardReadsMerged`, the landing check, `checkStatus`, `doneTasks`, `MOD_STATUS_WORDS`.

## Docs and changelog (word for word)

`docs/contracts.md`, the status table under the paragraph that starts `**Card status.**`: two new rows directly after the `merged` row:

~~~
| `accepted` | refuses it | left out of the land overlap list; the tree shows its issue as done |
| `set-aside` | refuses it | the same as `accepted` |
~~~

`CHANGELOG.md`, under `## Unreleased`: a new heading `### Changed` after the `### Fixed` section, with this entry:

~~~
- **Listings read a card that was accepted or set aside as closed.** A card whose status is `accepted` or `set-aside` is left out of the land overlap list, the open siblings of a scope tree and the open cards under a parent; the tree and the Work view show it as done; and it no longer blocks a card that waits on it. The Work pane's timeline says `Set aside` for a set-aside row. (MOD-559, #831)
~~~

## Tests

All additions; no existing expectation changes.

- `tests/node/statusmap.node.mjs` (the red test is here): `closedByHand` is true for `accepted` and `set-aside`, false for `merged`, `queued` and undefined.
- `tests/node/blocked.node.mjs`: `resolveBlockedBy` with a board card whose status is `accepted` and whose id is not in `done`: no blocker, the `already accepted` note. The same with `set-aside`: the `already set aside` note.
- `tests/node/release.node.mjs`: `releasePlan` releases a blocked card that waits on the merged id and on a card whose status is `set-aside`. An overlapping sibling under the same parent whose status is `accepted` does not hold a released card back.
- `tests/node/land.node.mjs`: `openCards` leaves out a card with each status.
- `tests/node/scopetree.node.mjs`: `openSiblings` leaves out a card with each status.
- `tests/node/tree.node.mjs`: an open sub-issue whose card reads `accepted`, with an empty `done`, is a `done` row.
- `tests/node/work.node.mjs`: a card with each status is a done leaf (beside the existing merged-or-landed test).
- `tests/node/workdetail.node.mjs`: an accept row with `how: 'set-aside'` is labelled `Set aside`; one with `how: 'accepted'` is `Accepted`.
- `tests/reconcile.test.ts`: in the world of the `MOD-364: a sub-issue that cards name only as parent` tests, with the card that is queued there reading `set-aside` instead, the dry run has no `still open` line for that sub-issue.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Where in each test file the new test sits and which existing helpers it uses.
- What the reconcile dry run prints for the sub-issue in the new engine test, beyond having no `still open` line: assert what the code gives.

## Not in this card

- Releasing a card that is blocked on a card a person then accepts or sets aside: a person sets its status to `queued`.
- The landing check and the retire check: neither word is a landing.
- The upgrading notes: the release card writes them.

## Done when

- hooks/lib/statusmap.ts exports closedByHand(status), true for accepted and set-aside only, with its node test in tests/node/statusmap.node.mjs.
- hooks/lib/blocked.ts, hooks/lib/land.ts, hooks/lib/scopetree.ts, hooks/lib/tree.ts, hooks/lib/work.ts and the one reader in hooks/register.ts named under Decided treat a card whose status is accepted or set-aside as points 2 to 8 under Decided say, each with the node or engine test named under Tests.
- The two existing note lines of tests/node/blocked.node.mjs that end already merged; not a blocker stay as they are; hooks/lib/reconcile.ts is not changed.
- docs/contracts.md and CHANGELOG.md carry the texts under Docs and changelog word for word.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of hooks/register.ts in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/statusmap.node.mjs: closedByHand is true for accepted and set-aside and false for merged, queued and no status
- Red test: failed before the change (.delegation/MOD-559/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2801 pass, 0 fail, 1567 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2694 pass, 0 fail, Ran 2694 tests across 149 files. [113.61s] · 1.9 min · verify pass reused at merge
- Test files changed: 9 (tests/node/blocked.node.mjs, tests/node/land.node.mjs, tests/node/release.node.mjs, tests/node/scopetree.node.mjs, tests/node/statusmap.node.mjs, tests/node/tree.node.mjs, tests/node/work.node.mjs, tests/node/workdetail.node.mjs, +1 more); tests added: 10
- Worker ran:
  - `grep -c "MOD-559"` on the engine suite output -> 1 match, the new reconcile test line

## Review

Brain review (Fable 5.2): one Sonnet attempt ($0.65), review 15 confirmed, 0 refuted, 2 unverifiable (how many engine runs; a grep count on the suite output). Diff read in full: one shared test `closedByHand` in hooks/lib/statusmap.ts, called by resolveBlockedBy, releasePlan, openCards, openSiblings, treeOf, the Work view's isDone and the reconcile pass's open-card skip; timeline label `Set aside`. hooks/register.ts 707,130 to 707,170 bytes. Gates at 0ce093a: validate 0, node 2801, typecheck 0, engine 2694. Tests are additions only. Not in this card: a card blocked on a card later accepted or set aside is not released automatically.
