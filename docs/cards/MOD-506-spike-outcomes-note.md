---
id: MOD-506
title: "Spike: a short note on whether the verifier or the reviewer should borrow from the Managed Agents outcomes feature"
domain: mod
tier: standard
status: merged
issue: 676
purpose: spike
findings: docs/spikes/MOD-506-findings.md
verdicts: [adopt, adapt, skip]
scope: [docs/spikes/MOD-506-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
red_test: none
gate: findings
budget: 2-attempts
spend: 10
---
## Why

Issue #676. The Managed Agents outcomes feature lets a caller state what done looks like, with a rubric of criteria that can each be graded alone. A grader in a separate context scores the work against the rubric and tells the agent what failed, and the agent revises up to a set number of rounds.

The mod already has the same parts under other names: a card's `## Done when` lines, a verifier that checks the report against Git and runs the gates, a read-only reviewer in its own context, and a two-attempt budget. `docs/alignment.md` cites the feature for one idea already taken (Done-when lines that can be graded one by one). Nobody has laid the two side by side to see whether anything else is worth taking.

This is a short note, not a design. It does not consider Managed Agents as a host for workers: that is off the list. Keep the findings file under about 150 lines.

## Before you start

- The public page, cited by URL: https://platform.claude.com/docs/en/managed-agents/define-outcomes, and any page it links for the grader, the rubric or the outcome events. Quote field and event names as the page spells them.
- `docs/alignment.md`: the rows that cite the page.
- `hooks/templates/review.md`, whole, and in `hooks/lib/review.ts`: `parseReviewBlock` and `renderReview` (what a review row counts: confirmed, refuted, unverifiable, misreported).
- `docs/contracts.md`: "How a report is verified" and "Escalation and resume".
- `docs/guide.md`: the dry-run warnings on Done-when lines (search `done-when line`).
- `docs/spikes/MOD-414-findings.md`: what share of the reviewer's refutes were real defects.
- The 30 newest rows with `"kind":"review"` in `.delegation/ledger.jsonl`, for question 4.

## Questions

1. What does the outcomes feature define? From the public page: the outcome, the rubric and how its criteria are written, who grades and in what context, what the grader returns, how many rounds run and who sets that, the result states, and the events that carry it. Mark what the page does not say (which model grades, the scoring scale) `⚠ Unverified:`.
2. How do its parts map onto the mod's? One table, a row per part of the feature: the mod's nearest part (a card section, the verifier, the reviewer, the budget, a verdict word), where it is (`path:line`), and one of: same idea, partly, or nothing like it.
3. What does each side do that the other does not? Two short lists: what the grader loop has that the mod lacks (a rubric written before the work, a grade per criterion, feedback into the same loop), and what the mod has that the grader loop lacks (gates run by code, the scope check, the report checked against Git, a fresh tier after a refute).
4. Would a grade per Done-when line have changed real outcomes? In the 30 newest review rows of the ledger, count those whose refuted lines each name one Done-when line of their card, those that refute something no Done-when line says, and those with no refute. Give the three counts and two examples of each kind by task id.
5. What could be borrowed, and is each worth a card? At least these four, each with what it would change, its paths and one of yes, no or already done: (a) the reviewer answers one line per Done-when item with its own mark; (b) the card tool refuses, not only warns on, a Done-when line that cannot be graded alone; (c) a card field for the number of revise rounds in place of the fixed two-attempt budget; (d) the verdict row names which Done-when lines failed, so a resume starts from them.
6. Should the mod borrow from the outcomes feature: cut the cards question 5 marks yes (adopt); take exactly one small change and leave the rest (adapt); or record the comparison and change nothing (skip)? (verdict)

## Rules for this spike

- Read and cite only. Change no file except the findings file. Make no network call except web search and web fetch.
- What you see on the public page or in the repo is an answer with a URL or a `path:line`. What you infer without a source is `⚠ Unverified:` followed by the reason. The findings gate checks this form exactly: every `## Q` section, the verdict question too, carries at least one URL or `path:line`, and every flag is `⚠ Unverified: ` or `⚠ Conflict: `, with the colon right after the word.
- `## Decisions this implies` names the build cards to cut, one line each with its paths, or says none.

## Done when

- docs/spikes/MOD-506-findings.md answers the six questions as the findings gate checks them, with question 6's verdict one of adopt, adapt or skip.
- No other file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - ran the repo's own `findingsCheck` (hooks/lib/spike.ts) on the file against the brief's six questions and verdicts adopt, adapt and skip -> ok, 6 answered, 71 c
  - could not run the `findings` gate through the verifier (it runs at your sha).

## Review

Brain review (Opus 5.5): findings read at 3aa8b60. Verdict skip. The outcomes feature (a markdown rubric, a grader in its own context, up to max_iterations revise rounds) maps onto parts the mod already has: Done-when lines, the verifier, a read-only reviewer and the budget field. Of the 30 newest review rows (ledger lines 1641-1780), 3 refute something and only one names a Done-when line; the brain re-counted these from the ledger, which the reviewer could not reach (30 review rows, 3 with refuted above 0; lines 1641, 1649, 1725 and 1774 match the cited tasks and attempts). So a grade per Done-when line would have changed no outcome. Q5's four borrow options are each no or already done, with code cites the reviewer confirmed. The Conflict flag is right: the card's "fixed two-attempt budget" premise is wrong, since budget is a per-card field with a default of 3. Ledger cites point at the untracked local ledger, which is acceptable for a note. Review: 19 confirmed, 0 refuted. Decisions: none.
