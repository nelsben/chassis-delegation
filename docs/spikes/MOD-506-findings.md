# MOD-506 findings: should the verifier or the reviewer borrow from the Managed Agents outcomes feature

Read: the public page https://platform.claude.com/docs/en/managed-agents/define-outcomes (beta, header `managed-agents-2026-04-01`) and the two pages it links for events, https://platform.claude.com/docs/en/managed-agents/events-and-streaming and https://platform.claude.com/docs/en/managed-agents/reference. The events page says nothing about outcomes beyond what the first page says. Managed Agents as a worker host is off the list and not considered.

## Q1

What the page defines, in its own words:

- **Outcome.** "An outcome tells the session what the end result should look like and how to measure its quality." It is sent as a `user.define_outcome` event with a `description`, a `rubric` and an optional `max_iterations`; the agent starts work on receipt. Only one outcome is active at a time; outcomes can be chained by sending a new event after the terminal `span.outcome_evaluation_end`.
- **Rubric.** "A markdown document describing per-criterion scoring. The rubric is required." Passed as `{"type": "text", "content": ...}` or `{"type": "file", "file_id": ...}` (Files API). Criteria are "explicit, gradeable criteria", for example "The CSV contains a price column with numeric values" rather than "The data looks good"; "The grader scores each criterion independently, so vague criteria produce noisy evaluations." The sample rubric groups bullet criteria under `##` headings.
- **Who grades.** "The harness automatically provisions a grader" that "uses a separate context window to avoid being influenced by the main agent's implementation choices".
- **What it returns.** "an explanation summarizing which criteria passed or failed, or confirming that the artifact satisfies the rubric", handed back to the agent for the next iteration. On the end event this is the `explanation` string plus `usage` token counts.
- **Rounds.** `max_iterations`, "optional; default 3, max 20", set by the caller in the event. `iteration` is 0-indexed: 0 is the first evaluation, 1 the re-evaluation after the first revision.
- **Result states** on `span.outcome_evaluation_end`: `satisfied` (session goes idle), `needs_revision` (a new cycle), `max_iterations_reached` (one acknowledgment turn, no more evaluation), `failed` (the rubric does not apply to the deliverables, for example description and rubric contradict), `interrupted` (a `user.interrupt` arrived). Polling `GET /v1/sessions/{session_id}` shows `outcome_evaluations[].result` as `pending`, `running` or `evaluating` until one ends. The reference page lists `needs_revision` as the only non-terminal result (https://platform.claude.com/docs/en/managed-agents/reference).
- **Events.** `user.define_outcome` (echoed with `outcome_id` and `processed_at`), `span.outcome_evaluation_start` (`outcome_id`, `iteration`), `span.outcome_evaluation_ongoing` (a heartbeat; "the grader's internal reasoning is opaque"), `span.outcome_evaluation_end` (`outcome_evaluation_start_id`, `result`, `explanation`, `iteration`, `usage`), and `user.interrupt`.

⚠ Unverified: which model grades. The page names none; the `supportedModels` list is for the agent.
⚠ Unverified: the scoring scale. "per-criterion scoring" is the only phrase; no number, pass mark or weight is defined.
⚠ Unverified: whether the grader can run code or only reads the deliverables in `/mnt/session/outputs/`. The page says only that it evaluates "the artifact".
⚠ Unverified: whether a per-criterion result exists as data. The only output shown is the free-text `explanation`; no per-criterion field appears on any event.

## Q2

| Part of the feature | The mod's nearest part | Where | Match |
| --- | --- | --- | --- |
| `description` of the outcome | the card's Why and title, in the brief | docs/guide.md:97, docs/guide.md:110 | same idea |
| `rubric` (required, one criterion per bullet) | the card's Done when lines; the card tool refuses a card with none | docs/guide.md:110, hooks/lib/card.ts:228-229 | partly: nothing grades the lines one by one |
| rubric gradeability advice | the dry run's hedge-word hints, which never refuse | hooks/lib/dispatch.ts:355-365, docs/guide.md:128, docs/alignment.md:17-19 | partly |
| grader in a separate context window | the reviewer, read-only, in its own context | hooks/templates/review.md:3, hooks/templates/review.md:24 | partly: it runs only when `review` asks for it (default `on-frontier`) |
| grader returns `explanation` of what passed or failed | review rows labelled confirmed, refuted, misreported or unverifiable, one per claim of the hand-back | hooks/templates/review.md:12-16, hooks/lib/review.ts:109-121 | partly: rows follow the hand-back's claims, with a Done-when item only as an extra refuted row |
| `needs_revision`: feedback into the next iteration | a refuted review resumes the worker with the refuted rows quoted | hooks/lib/review.ts:378-382, hooks/lib/review.ts:391-401 | same idea |
| `max_iterations` (default 3, max 20) | the card's `budget: <n>-attempts`, default 3 | docs/guide.md:90, hooks/lib/configtable.ts:27, docs/configuration.md:97 | same idea |
| `satisfied` | a consistent verdict, then a review that refutes nothing: accept | docs/contracts.md:298, hooks/lib/review.ts:379 | same idea |
| `max_iterations_reached` | "check by hand — ... the budget is spent" | hooks/lib/review.ts:383-386 | same idea |
| `failed`: rubric contradicts the description | the dry-run warning that a forbid covers a path a Done-when line names | docs/guide.md:124 | partly: checked once at write time, not at grade time |
| `interrupted` / `user.interrupt` | none | none | nothing like it |
| `span.outcome_evaluation_*` events with `usage` | the review's ledger row with `usd`, `tokens` and its counts | .delegation/ledger.jsonl:1780 | partly |

## Q3

What the grader loop has that the mod lacks:

- **A rubric the harness grades every time.** The mod requires at least one Done-when line (hooks/lib/card.ts:229) but the verifier never reads them: it checks report claims against git (docs/contracts.md:282-298). Only a review does, and only when `review` is on for the worker's tier (docs/review-and-merge.md:8-13).
- **A mark per criterion.** The reviewer writes a row per hand-back claim (hooks/templates/review.md:12). A Done-when line gets a row only when the diff misses it (hooks/templates/review.md:20); a met line is not required to get one.
- **A `failed` result at grade time** for a rubric that does not fit the deliverables. The mod catches some of that at write time only (docs/guide.md:124).
- **The loop is the harness's own.** Each `needs_revision` starts the next iteration with no one in between. In the mod the brain sends the resume, or `autoEscalate` does (docs/contracts.md:352).

What the mod has that the grader loop lacks (as far as the page says):

- **Gates run by code**: each `gateMap` id runs at the sha and a red gate refutes (docs/contracts.md:294). The page does not say the grader runs anything (Unverified in Q1).
- **The scope check, the files check and the branch and sha checks** against read-only git (docs/contracts.md:288-297).
- **The report checked against git** before any reading of the diff, so a fabricated sha or file list never reaches a reviewer (docs/contracts.md:291).
- **A fresh tier after a refute**: a refute on `sha`, `gate` or `red` goes one tier up (docs/contracts.md:350-352). The page has the same agent revise.
- **A label for a wrong report over right work**: `misreported` sends nothing back (hooks/templates/review.md:15, hooks/templates/review.md:24). The page has criteria that pass or fail only.
- **A fixed stop rule inside an attempt** that hands back at two failed rounds so a stronger tier takes over (docs/guide.md:160).

## Q4

The 30 newest `"kind":"review"` rows by `at` (ledger lines 1641 to 1780 of `.delegation/ledger.jsonl` in the main checkout, MOD-445 to MOD-505; the file is not tracked, so the worktree has no copy). Counts:

| Kind of row | Rows | Share |
| --- | --- | --- |
| refuted lines each name one Done-when line of the card | 1 | 3 % |
| refutes something no Done-when line says | 2 | 7 % |
| no refute | 27 | 90 % |

- **Names one Done-when line.** MOD-464 attempt 1 (.delegation/ledger.jsonl:1725): the row quotes the card's Done-when "No row prints an attempt above its budget as a fraction", the first of five (docs/cards/MOD-464-attempt-past-budget-not-a-fraction.md:77). Only one row of this kind exists in the 30, so there is no second example.
- **Refutes something no Done-when line says.** MOD-504 attempt 2 (.delegation/ledger.jsonl:1774): it cites the brief rule "Never write a home-folder or temp-folder path" (docs/cards/MOD-504-spike-workflows-for-lanes.md:28), and the card's two Done-when lines (docs/cards/MOD-504-spike-workflows-for-lanes.md:54-55) say nothing of it. MOD-446 attempt 1 (.delegation/ledger.jsonl:1649): a malformed `partial` table row in the contracts doc, at the reviewed sha; the card's Done-when is one paragraph of seven clauses about reconcile output (docs/cards/MOD-446-reconcile-hints-reopened-partial.md:91), and none is about a docs table.
- **No refute.** MOD-445 attempt 1 (.delegation/ledger.jsonl:1641) and MOD-450 attempt 1 (.delegation/ledger.jsonl:1671). 9 of the 27 carry a `misreported` row, so a wrong report, not wrong work, was the only finding there.

What a grade per Done-when line would have changed: the one MOD-464 refute already named its line in prose and went to a resume (`next=resume`, .delegation/ledger.jsonl:1725), so the outcome would not move. The other two refutes sit outside any Done-when line and a per-line grade cannot reach them. The 27 clean rows would gain marks and change nothing. Earlier, 9 of 43 classed refutes were real defects in the work (docs/spikes/MOD-414-findings.md:107); the one that was a Done-when item missing from the diff (G-1) is the kind the template already refutes (docs/spikes/MOD-414-findings.md:63, hooks/templates/review.md:20).

⚠ Unverified: whether the reviewer read every Done-when line on the 27 clean rows. The ledger row holds counts only, so a skipped line cannot be seen; that is the one thing a mark per line would show.
⚠ Unverified: that MOD-446's refute names no clause. The ledger cuts the row at "…" (.delegation/ledger.jsonl:1649), so only its opening words are readable.

The window is quiet compared with the earlier audit: 3 of 30 rows refute here against 210 of 445 below the cutoff (docs/spikes/MOD-414-findings.md:107). Why is not recorded.

## Q5

| Idea | What it would change | Paths | Worth a card |
| --- | --- | --- | --- |
| (a) the reviewer answers one line per Done-when item with its own mark | one row per item (met, not met, unverifiable) beside the claim rows; the block's counts and the row parser take the new label | hooks/templates/review.md, hooks/lib/review.ts, docs/review-and-merge.md | no |
| (b) the card tool refuses a Done-when line that cannot be graded alone | a card with a hedged or multi-clause line is not written, where today the dry run prints a hint and writes it | hooks/lib/dispatch.ts, hooks/register.ts, hooks/lib/card.ts | no |
| (c) a card field for revise rounds in place of the fixed two-attempt budget | a number of rounds on the card | docs/guide.md | already done |
| (d) the verdict row names which Done-when lines failed, so a resume starts from them | the refuted lines in the verdict, and the resume built from them | hooks/lib/review.ts | already done |

- **(a) no.** Q4 shows one in 30 reviews where a Done-when line decided the refute, and that one was named already. The template already refutes an unmet Done-when item whether or not the hand-back mentions it (hooks/templates/review.md:20). A mark per line adds rows to every clean review (27 of 30, .delegation/ledger.jsonl:1641) at the reviewer's price. Its one gain, proof that every line was read, cannot be measured from the ledger (Q4).
- **(b) no.** Today's hints never refuse on purpose: the dry run prints them and the card is still written (docs/guide.md:119). No refute in the 30 rows or in the audit traces to a hedged line. Prose-form Done-when is rare: 12 of the 483 tracked cards with a Done when section hold no list (count run over docs/cards/*.md), 4 of them with 3 or more semicolons, MOD-446 among them (docs/cards/MOD-446-reconcile-hints-reopened-partial.md:91). The hedge list also fires on `better` and `improve` (hooks/lib/dispatch.ts:344-347); a refusal on that list would turn false hits into blocked cards.
- **(c) already done.** `budget: <n>-attempts` is a card field (docs/guide.md:90), a larger value in the brief is kept (docs/guide.md:139) and the default is 3 (docs/configuration.md:97); a refuted review resumes only while attempts are below it (hooks/lib/review.ts:381).
- **(d) already done.** The verdict row shows the refuted rows (hooks/lib/review.ts:115-121), the resume quotes them (hooks/lib/review.ts:391-401), and the next review opens from "Refuted before" and checks each (hooks/lib/review.ts:216-221). The verifier's own resume names the failed claim or gate (docs/contracts.md:299). The verifier does not read Done-when lines, so it has none to name.

⚠ Conflict: the card calls the budget a "fixed two-attempt budget". The repo has a per-card budget field with default 3 (docs/guide.md:90, docs/configuration.md:97). The two-round limit that is fixed is the stop rule inside one attempt (docs/guide.md:160), which hands back to a stronger tier by design, so I treat (c) as already done.

## Q6

Verdict: skip

Two of the four ideas are already in the mod (c, d). The other two (a, b) would change nothing in the 30 newest reviews (Q4) and add cost or blocked card writes (Q5). Both the alignment note and the dry-run hint already took the one idea the feature offers that fits: Done-when lines that can be graded one by one (docs/alignment.md:17-19, docs/guide.md:128). The record is this file; no code changes. Revisit (a) if a later audit finds reviews that skipped Done-when lines, which the ledger cannot show today.

## Decisions this implies

- none
