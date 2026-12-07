---
id: MOD-538
title: The brief's red-file rule at a resume says what the verifier does, and the reviewer does not refute a reused red file
domain: mod
tier: economy
tier_reason: Two template sentences and one text test; no logic changes
status: merged
issue: 771
scope: [hooks/templates/brief.md, hooks/templates/review.md, tests/node/redrule.node.mjs, tests/node/templates.node.mjs, CHANGELOG.md]
forbid: [hooks/register.ts, hooks/lib/**, hooks/types/**, README.md, docs/**, .claude-plugin/**, bin/**, tests/harness.ts, tests/node/regsize.node.mjs]
red_test: tests/node/redrule.node.mjs: hooks/templates/brief.md no longer says a resume or respawn writes a NEW file with the next number
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 3
---
## Why

The brief tells a worker that every resume writes a new numbered red file, but the verifier holds an earlier attempt's red file again (one proof of red per task). The reviewer reads the brief, so it refutes a resume that reused a held red file, and the work goes back for evidence that cannot be made honestly at that point. Seen on one card: two reviews in a row refuted only the red file's number.

## Decided

- **The brief.** In `hooks/templates/brief.md`, on the Red evidence line, the sentence
  `A resume or respawn writes a NEW file with the next number (a byte-identical one is refuted).`
  is replaced by exactly:
  `A resume or respawn that leaves the red test as it was reports the earlier red file again (one proof of red per task); write a new file with the next number only when the red test changed or the earlier file was refused (a byte-identical copy of a refused file is refuted).`
- **The review.** In `hooks/templates/review.md`, at the end of the bullet that starts `- Take every factual claim the hand-back makes`, this sentence is added, exactly:
  `A hand-back that reports an earlier attempt's red file is not a fault: the mod judged the red evidence, and one proof of red holds for the task.`
- That is what the verifier already does (`hooks/lib/verify-native.ts`: a file an earlier attempt passed the check with is held again; a byte-identical copy of a file that did not pass is refused). The verifier does not change.

## Left to you

- The shape of the node test, within "reads the two files' text only".

## Not in this card

- No change to the verifier, to the reviewer's row labels, or to any other line of either template.
- No change to `docs/`: if a document quotes the old sentence, name the file in the hand-back and leave it.

## Changelog

Under `### Fixed` in `## Unreleased`:

`- **A resume is no longer sent back for reusing its red file.** The brief told a worker to write a new numbered red file at every resume, while the verifier holds an earlier attempt's file again; the reviewer followed the brief and refuted the hand-back. The brief now says what the verifier does, and the reviewer is told a reused red file is not a fault. Nothing needs changing. (MOD-538, #771)`

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 90 seconds).

## Done when

- The red test passes. `tests/node/redrule.node.mjs` reads the text of the two template files only: `hooks/templates/brief.md` does not hold the text `writes a NEW file with the next number`, and holds the sentence given under Decided for the brief, word for word; `hooks/templates/review.md` holds the sentence given under Decided for the review, word for word.
- In `hooks/templates/brief.md` only the Red evidence line changes, and in it only the one sentence about a resume or respawn. In `hooks/templates/review.md` exactly one sentence is added. No placeholder (`{{...}}`) is added, removed or renamed in either file.
- `CHANGELOG.md` gains the one line given under Changelog below, under `### Fixed` in `## Unreleased`. No other line of that file changes.
- Two files under `tests/` change: the new node test file, and `tests/node/templates.node.mjs`, where the test named `GH-20` pinned the old sentence (granted by amend after the first attempt). In that test only the wanted string `'NEW file'` changes, to `'one proof of red per task'`, and the test's name says `one proof of red per task` where it said `a NEW file per attempt`. Its other wanted strings stay.
- No existing test is deleted, weakened or inverted except the one string of the `GH-20` test named above.
- The verifier's rule is not changed: no file under `hooks/lib/` and not `hooks/register.ts`.

## Testing

- Planned: tests/node/redrule.node.mjs: hooks/templates/brief.md no longer says a resume or respawn writes a NEW file with the next number
- Red test: failed before the change (.delegation/MOD-538/red-2.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2530 pass, 0 fail, 1290 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2403 pass, 0 fail, Ran 2403 tests across 131 files. [90.26s] · 1.5 min · verify pass reused at merge
- Test files changed: 2 (tests/node/redrule.node.mjs, tests/node/templates.node.mjs); tests added: 3
- Attempts: 2

## Review

Brain review (Fable 5.2): read the diff at 865320b. Five files. The brief's red-evidence sentence and the review template's added sentence are the card's text word for word; one changelog line under Fixed; a new node test of the two sentences. Attempt 1 handed back gate=fail because an existing test (GH-20 in tests/node/templates.node.mjs) pinned the old words `NEW file`; the card had said to stop and ask in that case, the amend was granted, and attempt 2 changed that one wanted string and the test's name. The review confirmed all 12 rows. Gates green: validate, node 2530, typecheck, engine 2403. An older merged card under docs/cards still quotes the old sentence; it is a record of that card and is left as it is.
