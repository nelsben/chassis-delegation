---
id: MOD-593
title: Spike: which of the instruction text the mod ships do current models no longer need, and what would each cut save
domain: mod
tier: frontier
tier_reason: A judgment audit with no checkable right answer whose findings drive harness changes
status: merged
judged: 42e0ec0e65a51889989821ac85b2edbdd067eb6b
patch: 5ae7eb8da129bf274e78d60f8834abc0c97e0fa5
issue: 900
fixes: []
scope: [docs/spikes/MOD-593-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
purpose: spike
findings: docs/spikes/MOD-593-findings.md
verdicts: [adopt, adapt, skip]
red_test: none
gate: findings
budget: 2-attempts
spend: 12
---
## Why

Issue #900. The mod puts instruction text in front of three readers: the brain (tool descriptions, the Delegation state section, reminders, advice on rows), the worker (the brief) and the reviewer (the review prompt). Much of it was written a line at a time after single incidents, for models older than the ones that read it now, and the brain pays for its share on every step. Nobody has read all of it in one pass and asked which sentences still earn their place.

## Questions

1. What instruction text does the mod put in front of a model? List every source as one table row: the reader (brain, worker or reviewer), the `path:line` range, its size in bytes, and how often it is sent (once per session, once per brain step, once per card, once per attempt, or only on an event, and which). Cover at least: the three templates in `hooks/templates/`; the description and every parameter description of each tool the mod registers; the Delegation state section the `prompt.compose` hook adds and each function that feeds it a line; every reminder in `hooks/lib/reminders.ts`; the `next=` advice and the notes the mod appends to tool results, verdict rows and hand-backs; the text a `tool.call` hook returns as a deny or as context. Name any source you found that this list misses.
2. Which sentences match a dated pattern? One table row per finding: `path:line`, a quote of at most 15 words, the pattern, why it is dated, your confidence (high, medium or low), the replacement text or the word delete, and the bytes saved. The patterns: (a) emphasis that shouts, or never, always and must stacked where a plain sentence with its reason would do; (b) one rule stated more than once to the same reader; (c) a fixed step-by-step process the reader would follow unprompted, or that a gate, the verifier or a hook already enforces; (d) a sentence added for one incident that reads as a general rule; (e) a name, option, command or count that the code no longer has (check each against the code and give the `path:line` that proves it); (f) two sentences that contradict each other; (g) mechanics the reader cannot act on; (h) text sent on every brain step that says the same thing when nothing has changed. Give the totals per reader and per pattern.
3. What must stay as it is? List the text that carries a boundary or a contract and should not be thinned (scope and forbid, the report, pause and amend lines, the allowlist, the spend ceiling, the review counts, and any other you find), each with the `path:line` and one sentence on what breaks without it.
4. What does the every-step text cost the brain? Give the size in bytes and an estimate in tokens of the Delegation state section and the reminders at three states: nothing running, one worker running, and two workers running with one verdict owed. Say which share of it is constant from step to step, and so sits in the cached prefix, and which share changes and breaks the cache from that point on. Cite the code that builds each part.
5. For the ten proposals with the largest saving or the highest risk: what evidence would show harm before the change ships? Name for each a ledger field to watch, an existing test that pins the text (give the `path:line`), or a replay of a named kind of card with and without the change.
6. Should the mod thin its instruction text: card the high-confidence findings now (adopt); card only the stale names and contradictions and hold the rest for a measured trial (adapt); or leave the text alone (skip)? (verdict)

## Before you start

- `hooks/templates/brief.md`, `hooks/templates/review.md` and `hooks/templates/debrief.md`, whole.
- `hooks/lib/reminders.ts`, whole.
- In `hooks/register.ts`: every `$.tool.register` call and the tool objects they name (search for `_TOOL`), the `prompt.compose` hook and what it calls, and every place that builds a `next=` word, a `note:` line, a deny text or a context line. The file is large: search it, do not read it whole.
- `docs/contracts.md`, for what the brief, report, amend, pause and review lines promise.
- The readers today: the brain is a top-tier model, a standard worker a mid-tier model, an economy worker and the reviewer a small model. A sentence the brain no longer needs may still earn its place in front of the small model: judge each sentence for the reader it is sent to, and say which reader you judged it for.
- If a skill named `claude-api` is available to you, its prompt-audit guide lists dated patterns; you may use its list beside the one in question 2. Do not apply any edit it proposes.

## Rules for this spike

- Change no file in the repo except the findings file. This card changes no instruction text: it proposes.
- Read only. Run no test and no gate but the findings gate. Make no network call. Install nothing.
- An answer is what you read in the repo, with its `path:line`. What you infer without a source is `⚠ Unverified:` followed by the reason. A claim that a model "no longer needs" a sentence is an inference unless a test, a ledger field or the code backs it: mark it so, and keep the confidence column honest.
- Quote at most 15 words of any sentence. Never write a home-folder or temp-folder path into the findings file.
- Do not propose removing or weakening a boundary (question 3's list). A proposal may reword one for plainness only if the rule it states is unchanged.
- `## Decisions this implies` names the build cards to cut, one line each, in the order to run them, each with the reader, the bytes it saves and its risk (low, medium or high). Group findings so that one card touches one reader's text.

## Done when

- docs/spikes/MOD-593-findings.md answers the six questions as the findings gate checks them, with question 6's verdict one of adopt, adapt or skip.
- No other file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - rendered composeSection, the tool objects and the reminder builders through tests/node/register.mjs from a scratch script, to get the byte counts
  - ran spike.ts findingsCheck on the findings file: ok, no problems

## Review

Brain review (Fable 5.2): read the findings whole. One file, no private path. The inventory, the keep list and the 33 findings are cited to the code; the reviewer re-added the byte sums and confirmed the contradictions (review.md:8 against :25, brief.md:36 against a card that bars network, the two forms of the review end line) and the stale or one-incident text (a person's name and a release-recipe item in the compaction text, the suite timing in the review template, the repo-relative docs path in the drive warning). Verdict adapt accepted. One correction from outside the spike: Q4's unverified chain (a changed Delegation state section rewrites the conversation's cache) does not hold in practice. A separate read of the brain's session records over twelve days found four mid-flow cache rewrites in about 4,500 brain steps, while the section changed on every spawn, hand-back and verdict. So card 5 (the measurement card) is not needed, and F17 saves bytes only. Cards 1 to 4 go to the owner for a yes; cards 6 to 10 stay held.
