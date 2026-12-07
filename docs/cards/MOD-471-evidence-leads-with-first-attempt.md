---
id: MOD-471
title: "The evidence page and the README lead with consistent-on-first-attempt, not with tasks that took one attempt, and the page gains this repo's own weekly scorecard"
domain: mod
tier: economy
tier_reason: Docs only; every sentence is given word for word and the one table is a command's output pasted as printed
status: merged
issue: 670
scope: [docs/evidence.md, README.md, CHANGELOG.md]
forbid: [hooks/**, bin/**, tests/**, docs/evidence/**, docs/upgrading.md, docs/guide.md, docs/internals.md, .claude-plugin/**, docs/cards/**, docs/spikes/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

Issue #670. `docs/evidence.md` leads with "88% settled in one attempt". That number counts every task that took one attempt whatever its verdict, so a task that came back refuted once and was dropped is in it. A reader takes it for a pass rate. The honest first number is already in `docs/evidence/summary.json`: 350 of the 680 tasks whose first attempt was judged came back consistent, 51%. The README repeats the 88% line.

The page also stops at 20 October. This repo has run cards every week since, and the scorecard (`bin/evidence.mjs --scorecard`) shows the same measure week by week.

## Before you start

Read these:
- `docs/evidence.md`, whole.
- `README.md`, section `## Evidence`.
- `docs/evidence/summary.json`: the keys `firstAttempt` and `attempts`. You change no number from this file; you only quote two that are already in it.

## Design

1. **`docs/evidence.md`, the lead list.** The second bullet becomes, word for word:

~~~
- **51% were consistent on the first attempt** (350 of the 680 tasks whose first attempt was judged); 276 tasks were accepted and landed.
~~~

   The other three bullets stay.

2. **`docs/evidence.md`, section `## Attempts to settle`.** The table and the image line stay. The lesson line under the table becomes, word for word:

~~~
**Lesson: 88% of tasks took one attempt, whatever its verdict. That is how often the work stopped after one attempt, not a pass rate: 51% of first attempts came back consistent (350 of 680). The attempt budget (default 3) caps the rest.**
~~~

3. **`docs/evidence.md`, a new section** directly above `## Cost and time per tier`. Its text, word for word, with the fenced block filled as item 4 says:

~~~
## This repo, week by week

The six-repo numbers above stop on 20 October. This is the mod's own repo, every week it has run cards, from `node bin/evidence.mjs --scorecard` over its ledger on <YYYY-MM-DD>. A card is counted in the week of its first verdict.

```
<the scorecard lines, as printed>
```

`1st try` is the cards that were consistent on the first attempt with no rework; `strict` is the same without a re-verify rescue; `rework` is the cards that needed a second attempt; `usd` is the week's worker spend. The other columns are described in [the guide](guide.md). The lines under the weeks give the same figures per model.

**Lesson: read the first-attempt column, not the attempt count. A week where it drops is the week to read the verdicts.**
~~~

4. **The scorecard lines.** The ledger is not in your worktree: it is ignored by git and lives in the main checkout. Find it and print the scorecard:

~~~
git rev-parse --path-format=absolute --git-common-dir
node bin/evidence.mjs --scorecard <the folder above that .git>/.delegation/ledger.jsonl
~~~

   - Paste the output from its first line (`scorecard, ISO weeks in UTC`) to the last model line. Stop before the blank line that precedes the line starting `brain`. Paste it as printed: do not reflow, round or reorder it.
   - `<YYYY-MM-DD>` is the day you ran it.
   - Write no path from your machine into any file. The page says "its ledger".

5. **`README.md`, section `## Evidence`.** The line `- 88% of tasks needed one attempt (any final verdict).` becomes, word for word:

~~~
- 51% of tasks were consistent on the first attempt (350 of 680); 88% took one attempt, whatever the verdict.
~~~

6. **CHANGELOG.md**, under `## Unreleased` (add the heading above the newest version if it is not there), `### Changed`, word for word:

~~~
- **The evidence page leads with consistent on the first attempt (51%), not with tasks that took one attempt (88%), and shows this repo's own weekly scorecard.** (MOD-471, #670)
~~~

## Tests

None: no code changes. In your report, under the files you changed, paste the scorecard lines again exactly as you put them in the page, so the brain can compare them with its own run.

## Left to you

Nothing.

## Not in this card

- `docs/evidence/summary.json`, the charts and `bin/evidence.mjs`.
- New numbers for the six-repo window, and any number from another repo.
- The brain, calls and context blocks of the scorecard.

## Done when

- The lead list, the lesson under `## Attempts to settle` and the README line read as given.
- The new section holds the scorecard's week and model lines as printed, with the day of the run.
- "88%" appears in `docs/evidence.md` only in the attempts table, the new lesson and, where the scorecard prints it, inside the pasted scorecard block (printed data, kept as printed); in `README.md` only in the new line.
- The CHANGELOG line is in.
- The validate and node gates pass.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2676 pass, 0 fail, 1503 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Test files changed: none

## Review

Brain review (Fable 5.2): read every changed line at f6e7014. The lead bullet, the lesson under Attempts to settle, the README line and the changelog entry are word for word as the card gives them. The new section sits directly above Cost and time per tier; its pasted scorecard block matches my own run of the scorecard over the same ledger on the same day, line for line, and stops before the brain block; no path from a machine is in the page. One sentence of the card was corrected after dispatch (the scorecard covers every week this repo has run cards, not only the weeks since 20 October) and the worker used the corrected words. The first review refuted the card's own Done-when line on where 88% may appear, because the printed scorecard holds an 88% for one week; I corrected the line in the card and brief to allow printed data inside the pasted block, re-verified at the same sha, and the second review refuted nothing (15 confirmed, 2 unverifiable; the two are the scorecard match, which I checked myself). One Haiku attempt. Gates: validate 0, node 2676.
