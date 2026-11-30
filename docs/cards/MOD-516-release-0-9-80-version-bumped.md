---
id: MOD-516
title: Release 0.9.80: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.80 section, and upgrading.md gains the 0.9.79 to 0.9.80 section
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/retention.ts, hooks/lib/storeloss.ts, hooks/templates/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Hold

Blocked by MOD-514 and MOD-515, the two fixes this release exists for. Before dispatch the brain checks the date in `## Done when` (the release day, `YYYY-MM-DD`) and that the paragraph below still matches the CHANGELOG's `## Unreleased` section, and that 0.9.79 is the version in the files.

## Why

The store record-loss fix (MOD-514, MOD-515) helps only once sessions run it, and the release that was to be 0.9.80 (now MOD-474, renumbered 0.9.81) is held behind the 12-09 to 12-13 reads. This patch release ships the two fixes with everything already merged under Unreleased.

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.79, MIT.) all say 0.9.80, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.80 — 2026-11-30 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.79 to 0.9.80 directly above the section headed ### From 0.9.78 to 0.9.79, in the same shape, with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Upgrading paragraph

~~~
No action needed; reload each window once so it runs 0.9.80. A store over 3.5 MiB no longer loses the records of a task judged moments ago: a task whose newest record is under 24 hours old keeps its records through any session's prune, and an attempt that never got a verdict holds its task for 24 hours, not 7 days. A reviewer block rebuilt after a lost store record carries the gate results. The ledger records `wouldApply`, the pair the adaptive rule would have picked, and a cheaper pair is suggested only on a clear cost gap. Under `scopeAmends: new-files` a file another card merged before the worker rebased counts as existing, so its amend is held. A spike brief says the findings gate checks its form exactly. Detail: [CHANGELOG 0.9.80](../CHANGELOG.md).
~~~

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2534 pass, 0 fail, 1323 skipped (engine tests: claude plugin test runs them) · 9 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - node bin/typecheck.mjs . -> exit 0
  - claude plugin validate -> passed with the README marketplace-line warning noted above

## Review

Brain review (Opus 5.5): version 0.9.80 in version.ts, plugin.json and README; CHANGELOG heading 0.9.80 — 2026-11-30; upgrading section From 0.9.79 to 0.9.80 above 0.9.78→0.9.79 with the card paragraph word for word. 5 files, in scope. Review 16 confirmed, 0 refuted. Accept.
