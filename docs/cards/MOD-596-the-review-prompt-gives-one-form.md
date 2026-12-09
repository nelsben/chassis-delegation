---
id: MOD-596
title: The review prompt gives one form of its end line, allows merge-base, and drops this repo's suite timing
domain: mod
tier: standard
tier_reason: Touches the review contract line that the mod parses and matches to a hand-back
status: merged
judged: 9b093a0c2a7a9921ba620bfce299abc4e19ec071
patch: 0c9f19632a07b32600959019044110a155df1601
issue: 904
fixes: []
spike: MOD-593
scope: [hooks/templates/review.md, hooks/lib/review.ts, tests/node/templates.node.mjs, tests/node/reviewlabel.node.mjs, tests/harness.ts, CHANGELOG.md, docs/contracts.md, docs/internals.md, docs/guide.md]
forbid: [hooks/register.ts, hooks/templates/brief.md, hooks/templates/debrief.md, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

Issue #904, from the prompt audit (docs/spikes/MOD-593-findings.md, findings F25, F26 and F27). The review prompt goes to a small model and contradicts itself twice. Step 3 tells the reviewer to run `git merge-base`, and the read-only command list leaves it out. The End section says the last line is "exactly" a form with no attempt or sha, and a paragraph the mod appends (`reviewKeys` in hooks/lib/review.ts) then asks for both. It also says "about 2 minutes under a lock", which is this repo's own suite, in a template every repo gets.

## Tests

These pin text this card changes; they fail until you bring them in line:

- `tests/node/templates.node.mjs`: two assertions pin the template's last line whole (one with `.at(-1)`, one with `endsWith`).
- `tests/node/reviewlabel.node.mjs`: the test named `reviewKeys ends the appended line with misreported=N`.
- `tests/harness.ts`: the `REVIEW_TEMPLATE` stand-in ends with an end line that has no `attempt=`; engine tests that render a review prompt go through it.

The tests must cover:

- the prompt built from the shipped template for a hand-back with a sha: the end line appears once, with the attempt and the sha filled in, and the paragraph that starts `In that last line, write attempt=` is absent;
- the two cases named in Done when (no sha; a template whose end line carries no `attempt=`): what the prompt asks for, and that no `{{` is left in it;
- `parseReviewBlock` on an end line with attempt and sha and on one without: same results as today.

Put the logic tests in the node suite; add an engine test only if a behaviour cannot be reached from there.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

The design is yours. In your hand-back, list each design choice you made as a line that starts `choice:`.

## Not in this card

- Any other finding of the audit (the reviewer wording findings, the per-step text, the tool descriptions).
- The brief and debrief templates.
- The review line's grammar, the counts, or how a review is judged.

## Done when

- In hooks/templates/review.md the read-only rule reads exactly: `- Run only read-only commands: git diff, show, log, status and merge-base, cat, grep, ls.`
- In hooks/templates/review.md the words `(about 2 minutes under a lock)` are gone, with the single space before them; the rest of that sentence is unchanged.
- The last line of hooks/templates/review.md is exactly `[[review v=1 task={{id}} attempt={{attempt}} sha={{sha}} confirmed=N refuted=N unverifiable=N misreported=N]]`, and for a review rendered from that template the mod no longer appends the paragraph that starts `In that last line, write attempt=`.
- Every review prompt the mod sends still asks, once, for an end line the mod can match to its hand-back. Two cases need a rule and a test each, and how you meet them is yours: a hand-back with no sha (today `reviewKeys` appends nothing for it), and a review template that does not carry `attempt=` in its end line (find out whether a repo can supply its own review template; the stand-in in tests/harness.ts is one such template). In neither case may the prompt show an unfilled `{{...}}` key or ask for the keys twice.
- `parseReviewBlock`, the review counts and the way a review is matched to its hand-back do not change: an end line with attempt and sha and one without both parse as they do today.
- tests/harness.ts changes only inside the `REVIEW_TEMPLATE` stand-in, and only if a test needs it.
- CHANGELOG.md has, under `## Unreleased` (add the heading above the newest version if it is not there) and `### Fixed`, an entry in your words that says the review prompt now gives one form of its end line, lists merge-base among the commands a reviewer may run, and no longer cites one repo's suite timing.
- Any sentence in docs/contracts.md, docs/internals.md or docs/guide.md that describes the appended paragraph or quotes the old end-line form is brought in line; if none does, say so in the hand-back.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-596/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2891 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2704 pass, 0 fail, Ran 2704 tests across 152 files. [107.58s] · 1.8 min · verify pass reused at merge
- Test files changed: 3 (tests/harness.ts, tests/node/reviewlabel.node.mjs, tests/node/templates.node.mjs); tests added: 7
- Worker ran:
  - ran `claude plugin validate`, the node suite, typecheck and the full engine suite -> all green
  - swapped the old template back in for the red run only -> 7 failures, saved in red-1.txt

## Review

Brain review (Fable 5.2): accepted on attempt 1. The template's last line now carries attempt and sha, the read-only rule names merge-base, and the suite-timing parenthesis is gone. One code path builds the review prompt (reviewPlan), and it now goes through reviewText: the shipped template gives the end line once, a hand-back with no sha drops the sha key, and a template whose last line is not a bare review line keeps the appended paragraph. parseReviewBlock is untouched. Reviewer: 14 confirmed, 1 misreported (the hand-back named the wrong test file for two assertions; no effect on the work). Nit, not sent back: the test stand-in's end line now carries the keys and, because it is not a bare review line, also gets the appended paragraph, so engine tests see the keys twice. Shipped prompts do not: templates load only from the plugin's own folder. Thin-trial card 1: four choice lines, no fixes sent back.
