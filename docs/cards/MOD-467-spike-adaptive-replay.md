---
id: MOD-467
title: "Spike: replayed over this repo's ledger, would the adaptive pick rule have helped, per class and with numbers, and is the apply card worth building"
domain: mod
tier: standard
status: merged
issue: 666
purpose: spike
findings: docs/spikes/MOD-467-findings.md
verdicts: [adopt, adapt, skip]
scope: [docs/spikes/MOD-467-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
red_test: none
gate: findings
budget: 2-attempts
spend: 10
---
## Why

Issue #666. Since MOD-274 a share of first attempts runs one step below the default pair (this repo sets `explore` to 0.3), and since MOD-275 the `card` tool suggests a cheaper pair for a class once the ledger shows it passes as often and costs less. `adaptive: apply`, where the mod would take the cheaper pair on its own, is reserved and not built.

Building it is a harness change with a cost: a tighter cost test, a week of logged would-have-applied picks, and the owner's yes. This spike says whether that is worth doing now. It replays the rule over the real ledger and answers per class, with numbers.

## Before you start

- `hooks/lib/adaptive.ts`, whole. Know the four tests in `suggest` (at least `MIN_CARDS` cards, the Wilson lower bound against the default rate less `RATE_TOLERANCE`, no failure in the last `RECENT`, the cost gap against one standard error) and what `eligible` leaves out. `statsOf` is not exported: read it so you can repeat its arithmetic.
- `hooks/lib/choice.ts`: `CardOutcome` and `cardOutcomes` (what counts as confirmed, counted and explored, and where a card's usd comes from).
- `hooks/lib/classof.ts` and the `explore` and `adaptive` rows of `docs/configuration.md`.
- `tests/node/adaptive-replay.mjs`, whole, and its two arguments.
- `tests/node/adaptivesim.mjs` and `tests/node/adaptive.node.mjs`, for what the simulation already claims.
- The ledger. It is not in your worktree: it is ignored by git and lives in the main checkout. Find it this way, and call it "this repo's ledger" in the findings:

~~~
git rev-parse --path-format=absolute --git-common-dir
~~~

  The folder above the `.git` this prints holds `.delegation/ledger.jsonl`. Pass that path to the replay as its first argument. Leave the second argument out (the card folder of your worktree is right).

## Questions

1. What does the replay print today? Run `node --no-warnings --import ./tests/node/register.mjs tests/node/adaptive-replay.mjs <ledger>` and give its output word for word, with the date of the run and the first and last `at` in the ledger. How many cards with a pair carry no class, and why?
2. What does each pair look like, per class? One table per class, one row per pair (alias and effort, with its tier): cards, counted, confirmed, rate, the 90% Wilson lower bound, usd per confirmed card and its standard error, how many are exploratory, failures in the last `RECENT`, and which pair is the default. Compute it with a read-only inline node command that imports `cardOutcomes` and `wilsonLower` and repeats `statsOf`'s arithmetic. Give the command in the findings.
3. Which test of the rule does each explored pair pass or fail, per class? For a pair that passes all four: since the card on which it first qualified, how many later eligible cards of that class ran on the default pair, what would they have cost at the candidate's usd per confirmed card, and how many more failed first attempts does the rate gap predict? For a pair that fails: which test, by how much, and how many more explored cards it needs. At this repo's rate of eligible cards per week and its `explore` share, how many weeks is that?
4. Does the answer to question 3 change when the cost test asks for a gap of two standard errors and not one? Say which pairs drop out.
5. How much is there to save at all? Over the last four full weeks in the ledger: the worker usd of cards that were eligible to explore, the worker usd of all cards, and the share of the first in the second. If every class took its cheapest qualifying pair, what is the most that could have been saved a week, in dollars and as a share of all worker usd?
6. Is the class still too coarse? For each class with 20 or more cards, give the spread inside it that the class hides, the first-attempt confirmed rate and usd per confirmed card, split in two halves at the median by the number of entries in the card's `scope:` line (read from the card files in your worktree; leave out a card with no file and say how many). A class whose halves differ by more than its pairs do is too coarse for an automatic pick; say which are.
7. Is the adaptive apply card worth building now? Adopt: build it as designed, and name the classes it would act on. Adapt: build it only after named changes or more data, and say what the bar is and on what date the replay should be run again. Skip: do not build it, and say what should happen to the reserved word `apply` and to this repo's raised `explore` share. (verdict)

## Rules for this spike

- Read and cite only. Change no file except the findings file. Run only the replay script and read-only inline node commands (`node --no-warnings --import ./tests/node/register.mjs --input-type=module -e '…'`); write no script file, no temp file and no copy of the ledger.
- The findings file is public. Give counts, rates and dollars per class and per pair only. Name no task id, no card title, no session id and no path outside the repo. Do not paste a ledger row.
- A number you computed is an answer with its command. What you infer without a number is `⚠ Unverified:` followed by the reason.
- A class with fewer than 20 cards on every explored pair is an answer too: say so with the counts, and do not stretch it.
- `## Decisions this implies` names the cards to cut or to drop, one line each, in the order to run them. If the verdict is adapt, it gives the date for the next replay.

## Done when

- docs/spikes/MOD-467-findings.md answers the seven questions as the findings gate checks them, with question 7's verdict one of adopt, adapt or skip.
- No other file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - findings gate check (`findingsCheck` over the brief's questions, verdicts adopt, adapt, skip, no source limit) -> ok, 7 questions answered, 26 citations, 3 flag
  - replay with the main checkout's card folder as the second argument -> same output except feature/wide, 78 cards and 8 exploratory
  - read-only inline node commands for the Q2 to Q6 numbers, with the commands given in the findings -> the figures in the file
  - could not run claude plugin validate, the node suite or the engine suite (no source, test or config file changed, and the brief's gate for this spike is the bui

## Review

Brain review (Opus 5.5): findings read. Verdict adapt is supported. The main finding is a real defect, confirmed by the reviewer in the code: eligible in hooks/lib/adaptive.ts filters on the tier the first row ran on, so a tier-down exploratory card (economy) is out of the evidence, against docs/configuration.md. Even counted back in, no pair qualifies: a pair capped at 30 explored cards has a Wilson lower bound of 0.917 under the 0.95 bar, so the rate test cannot pass under today's exploration cap; that is a design call for the owner. The savings ceiling ($12.30 a week) rests on unverified haiku usd figures. Misreports accepted as slips: three citation line numbers are off by a few lines, one Q5 composition sentence does not add up, the Q6 wide-class claim is overstated on first-attempt rate, and one test-coverage sentence misses an all-economy test (which passes for the same reason the bug hides). Decision 5, folding the untracked card files into the tracked cards, is declined: those files are private and stay out of this repo.
