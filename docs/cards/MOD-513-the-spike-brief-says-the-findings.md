---
id: MOD-513
title: The spike brief says the findings gate checks its form exactly: every question section, the verdict question too, cites a URL or path:line of its own, and every flag has its colon right after the word
domain: mod
tier: economy
tier_reason: One fixed sentence in a template, its copy in the test harness, one assertion and a changelog line
status: merged
issue: 732
fixes: []
scope: [hooks/templates/brief.md, tests/harness.ts, tests/node/spikecard.node.mjs, CHANGELOG.md]
forbid: [hooks/lib/**, hooks/register.ts, hooks/lib/version.ts, README.md, docs/**, .claude-plugin/**, bin/**]
red_test: tests/node/spikecard.node.mjs: the real template rendered for a spike card contains 'The findings gate checks this form exactly'
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 3
---
## Why

Issue #732. Spike workers keep failing the findings gate on form, not content. MOD-505's first attempt left its verdict question uncited and wrote six flags as `⚠ Unverified that ...`. The brief's findings-format line describes the form but never says the gate checks it exactly, or that each question section needs a citation of its own. MOD-506's card spelled that out in one sentence and passed on its first attempt; this puts the sentence in the template so every spike gets it.

## Done when

- In hooks/templates/brief.md, inside the {{#spike}} section, the line that begins '- The gate `findings` is built in:' reads, word for word: '- The gate `findings` is built in: the verifier checks the file at your sha against the card's questions, the sources and this format. The findings gate checks this form exactly: every `## Q` section that has no `Unanswered:` line, the verdict question too, carries at least one URL or `path:line` of its own, and every flag is `⚠ Unverified: ` or `⚠ Conflict: `, with the colon right after the word. There is no red test: report red=none.' No other template line changes.
- tests/harness.ts carries the same line word for word in place of its current copy of that line (line 168 today), and nothing else in tests/harness.ts changes.
- tests/node/spikecard.node.mjs, in the test 'the real template: spike rules for a spike, none for a build card, no marker left either way', asserts the spike text contains 'The findings gate checks this form exactly' and the build-card text does not; and the harness test asserts the harness holds the same sentence.
- CHANGELOG.md, under ## Unreleased, ### Changed (add the heading after ### Added if it is missing), has word for word: '- **A spike brief says the findings gate checks its form exactly.** Every question section, the verdict question too, needs a citation of its own, and every flag has its colon right after the word. (#732)'
- Run tests/node/spikecard.node.mjs and tests/node/templates.node.mjs alone, then node tests/node/run.mjs and node bin/typecheck.mjs ., all in the foreground; the verifier runs the engine suite.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/spikecard.node.mjs: the real template rendered for a spike card contains 'The findings gate checks this form exactly'
- Red test: failed before the change (.delegation/MOD-513/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 2514 pass, 0 fail, 1322 skipped (engine tests: claude plugin test runs them) · 11 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 3 s · verify pass reused at merge
- Gate test: pass · 2452 pass, 0 fail, Ran 2452 tests across 133 files. [113.41s] · 1.9 min · verify pass reused at merge
- Test files changed: 2 (tests/harness.ts, tests/node/spikecard.node.mjs)
- Attempts: 2

## Review

Brain review (Opus 5.5): diff read whole. The spike section's gate line in hooks/templates/brief.md now says the findings gate checks the form exactly (every `## Q` section without an `Unanswered:` line, the verdict question too, cites a URL or path:line of its own; every flag is `⚠ Unverified: ` or `⚠ Conflict: ` with the colon right after the word), word for word; tests/harness.ts carries the same line; spikecard.node.mjs asserts the sentence in a spike brief, its absence from a build brief, and its presence in the harness. Attempt 1's review rightly refuted a second `### Changed` heading under Unreleased (MOD-490 had already added one; the brain's own diff read missed it because the hunk context stopped short); attempt 2 moved the bullet under the existing heading. Review: 9 confirmed, 0 refuted.
