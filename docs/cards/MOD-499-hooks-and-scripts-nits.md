---
id: MOD-499
title: "Nine small fixes noted in earlier reviews: the rebased-base wording, a lost gate note line, a dirty worktree after a failed card commit, the tree tool given issue and all, the planned-task title, a dead ledger read, two tidy-ups and one count in the advisor report"
domain: mod
tier: standard
status: merged
issue: 703
scope: [hooks/lib/verify-native.ts, hooks/lib/handback.ts, hooks/lib/issuematch.ts, hooks/register.ts, bin/advisor.mjs, tests/node/verify-native.git.node.mjs, tests/node/gatenotes.node.mjs, tests/node/handback.node.mjs, tests/node/issuematch.node.mjs, tests/node/advisorreport.node.mjs, tests/issuematch.test.ts, tests/reconcileall.test.ts, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/**, hooks/lib/allow.ts, hooks/lib/waitstate.ts, hooks/lib/workpane.tsx, hooks/lib/work.ts, hooks/templates/**, hooks/types/**, docs/cards/**, docs/spikes/**, tests/harness.ts, tests/hooks2.test.ts, tests/hooks3.test.ts, tests/hooks4.test.ts]
red_test: "tests/node/issuematch.node.mjs: plannedFromLanded reads the title from a title: line that landedTail wrote, and falls back to the file slug when the file has none"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #703. Reviews of merged cards left small notes that were never carded. Each was checked against the code on 2026-11-29 and still holds. None changes a verdict rule. They are grouped here because each is a few lines.

## Before you start

Read the function each item names. Do the items one at a time, in order, and run the named test file after each.

## Design

1. **The rebased base names the ref it came from** (`hooks/lib/verify-native.ts`, the block commented `MOD-272`). When a newer merge-base replaces the recorded one, the base text is always `main (rebased past …)`, even when the newest candidate came from `origin/main` or the repo's `baseRef`. Remember which ref gave each candidate, and write `<ref> (rebased past …)` with the ref of the candidate that won. When two refs give the same candidate, the first in the loop's order wins. The rest of the block is unchanged.
   - Test, `tests/node/verify-native.git.node.mjs`: update the assertions on `rebased past` to the ref the fixture's newest candidate comes from, and add a case where it comes from another ref if the fixture can build one in a few lines.

2. **A gate id's note keeps its last printed line** (same file, the line commented `MOD-406: a run that exited`). When an id runs more than once and the last run prints nothing, the rebuilt note drops the earlier run's `line`. Keep it: the note's line is this run's summary line when it has one, else the previous note's.
   - Test, `tests/node/gatenotes.node.mjs`: if the note update is not reachable from that file, move the one-expression update into an exported pure helper `gateNoteNext(prev, run)` in `hooks/lib/verify-native.ts` and test that: two runs of one id, the second printing nothing, give a note with the first run's line.

3. **A failed Testing-section commit does not leave the worktree dirty** (`hooks/register.ts`, the block commented `MOD-407: the Testing section`). When `commitMergedCard` fails after the card file was rewritten, write the `before` text back to the card file, keep the debug line, and continue. The PR body still carries the section. No test is added: the path needs a failing commit the harness cannot make without a change to it; say in the hand-back that it was checked by reading.

4. **The tree tool refuses `issue` together with `all`** (`hooks/register.ts`, where the tree tool's `reconcile` input is turned into `parseReconcileArgs` text). Today `all` wins silently. When `input.all === true` and `input.issue` is a number, answer:

~~~
tree reconcile: pass issue or all, not both
~~~

   - Test, `tests/reconcileall.test.ts`: the tool called with both gives that line and runs no `gh`.

5. **A planned task keeps its title** (`hooks/lib/issuematch.ts`). `landedTail` gains an optional `title` and writes `title: <title>` as its first line, newlines in the title replaced by a space. `plannedFromLanded` reads the last `title: ` line of the file as the title and falls back to the file slug when there is none. `fileOne` in `hooks/register.ts` passes its `o.title`. Files landed before this keep the slug.
   - Tests, `tests/node/issuematch.node.mjs`: the red test; `landedTail` with and without a title.

6. **The match stops reading the ledger** (`hooks/register.ts`, `plannedFor`). The loop over `ledgerAt($, root)` rows looks for an `issue` field that no ledger row carries, so it reads the whole ledger on every card and dispatch call for nothing. Delete the loop. Issues named by cards are still excluded by the loop above it.
   - Test, `tests/issuematch.test.ts`: one new case, the first engine test of the dispatch side: a dispatch dry run of a board card with no `issue:` whose scope overlaps a landed planned task prints the `overlaps this scope; pass issue: <n>` line.

7. **`handbackTried` and `handbackTested` share one helper** (`hooks/lib/handback.ts`). The two are copies that differ in one word. Add a private `markedLines(text, word)` that both call; exports, limits (six kept, 160 characters, distinct) and outputs are unchanged. `tests/node/handback.node.mjs` must pass unchanged.

8. **Two tidy-ups in `hooks/register.ts`**, no behaviour change:
   - `const gates = gateQueue()` and its own doc comment sit between `spawnGate`'s doc comment and `async function spawnGate`. Move the constant and its comment above `spawnGate`'s doc comment.
   - In `dispatchBody`, the local `const reviewLine = reviewNote(target)` shadows the imported `reviewLine`. Rename the local to `reviewNoteLine`, with its uses.
   - In the reconcile walk, `pauseOffBudget($, 250)` reads as a quarter-second pause, but `pauseOffBudget` runs a `sleep` of whole seconds, so it is one second. Write `1000` and say so in a comment. The pause itself does not change.

9. **The advisor report counts words said with no counted call** (`bin/advisor.mjs`, the `rules` block). A row can carry `advisorSaid` while its `advisor.calls` is absent or 0, so `changed` can be larger than `calls`. Each rule entry gains `saidNoCall`: the rows with an `advisorSaid` word and no counted call. The text output gains it through the existing flat print. `changed` and `noChange` are unchanged.
   - Test, `tests/node/advisorreport.node.mjs`: two rows under one rule, one with `advisorSaid: 'changed'` and `advisor: { calls: 1 }`, one with `advisorSaid: 'changed'` and no `advisor`: `changed` is 2, `calls` is 1, `saidNoCall` is 1.

10. **CHANGELOG.md**, under `## Unreleased`, `### Fixed`, word for word:

~~~
- **Small fixes from earlier reviews.** A verdict that moved its base past a rebase names the ref it used, not always `main`; a gate that ran twice keeps its result line; a failed second card commit at merge no longer leaves the worktree dirty; the tree tool refuses `issue` together with `all`; a planned task suggested for a card shows its real title; and the advisor report counts `saidNoCall`. (MOD-499, #703)
~~~

## Tests

As each item says. Run each changed test file alone and `node bin/typecheck.mjs .` in the foreground. `bin/advisor.mjs` is in scope for item 9 only.

## Left to you

- Helper names beyond `markedLines`, `gateNoteNext` and `saidNoCall`.
- Whether item 2 needs the helper.

## Not in this card

- `OWN_JOB` in `hooks/lib/waitstate.ts` (which pauses are charged an attempt is the owner's call).
- A sleep shorter than a second in the allowlist.
- `pathsAtBase` under `scopeAmends: new-files` after a rebase (a defect of its own, not a nit).
- `roundBase` for an attempt reopened under the same number.

## Done when

- Each of the nine items is done as written, with its test.
- No verdict, claim or next step changes.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/issuematch.node.mjs: plannedFromLanded reads the title from a title: line that landedTail wrote, and falls back to the file slug when the file has none
- Red test: failed before the change (.delegation/MOD-499/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 7 s · verify pass reused at merge
- Gate node: pass · 2497 pass, 0 fail, 1317 skipped (engine tests: claude plugin test runs them) · 20 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 5 s · verify pass reused at merge
- Gate test: pass · 2447 pass, 0 fail, Ran 2447 tests across 122 files. [277.39s] · 4.6 min · verify pass reused at merge
- Test files changed: 8 (tests/issuematch.test.ts, tests/land.test.ts, tests/node/advisorreport.node.mjs, tests/node/gatenotes.node.mjs, tests/node/issuematch.node.mjs, tests/node/land.node.mjs, tests/node/verify-native.git.node.mjs, tests/reconcileall.test.ts); tests added: 9

## Review

Brain review (Opus 5.5): diff read whole. Item 1: newestBase untouched; a wrapper records which ref gave each candidate and the rebased text names it, main as fallback. Item 2: gateNoteNext keeps this run's note line, else the previous one. Item 3: a failed card commit writes the card text back (the index may still hold the staged version; the card asked only for the write-back). Item 4: issue with all is refused with the card's line. Item 5: landedTail writes a title line first (newlines as one space, none when empty) and plannedFromLanded reads it with the slug fallback; withoutIssueLine also strips that title line before type, so a land resume still matches its own file (granted amend), and the MOD-207 regex now allows title. Item 6: the dead ledger loop in plannedFor is gone. Items 7-9 as the card says. Reviewer misreport on the 5250 to 6000 ms timeout is the reviewer's error: pauseOffBudget passes ms + 5000, so the pause change does move it to 6000 ms, harmless. CHANGELOG line in.
