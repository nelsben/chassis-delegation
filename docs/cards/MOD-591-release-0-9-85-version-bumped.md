---
id: MOD-591
title: Release 0.9.85: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.85 section, and upgrading.md gains the 0.9.84 to 0.9.85 section
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
judged: 4e21e200ab66c22d54c88debc50a86770c8057b0
patch: 8e422086cd0c31e1a14e60f836d7bc85f8e4b104
issue: 897
fixes: []
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/templates/**, hooks/types/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/contracts.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

Everything merged since 0.9.84 (MOD-590 and MOD-453) reaches adopters only in a tagged version. A session that reads rows by hand sees a new row for a worker stopped from outside, and one option is new, so an adopter needs the upgrading paragraph in front of them at the first prompt after the load.

## Upgrading paragraph

~~~
Nothing to set. A worker whose turn is stopped from outside now gets a row that says so, with `next=ask the person`, where it got a no-report row; a session that reads rows by hand sees the new wording. One option is new, `lessonProposals`, off by default: with it on, a reviewer may propose one lesson after a refuted attempt, and no brief carries it until you approve it with `/delegation lesson <domain> --approve <n>`. Reload each window once so it runs 0.9.85. Detail: [CHANGELOG 0.9.85](../CHANGELOG.md).
~~~

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.84, MIT.) all say 0.9.85, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.85 — 2026-12-08 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.84 to 0.9.85 directly above the section headed ### From 0.9.83 to 0.9.84, in the same shape (heading, blank line, one paragraph, blank line), with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2885 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - node bin/typecheck.mjs . -> exit 0
  - could not run claude plugin test (not in this card's gate set; engine suite left to the verifier)

## Review

Brain review (Fable 5.2): release 0.9.85 as carded: version in the three places, Unreleased dated 0.9.85 — 2026-12-08, and the 0.9.84 to 0.9.85 upgrading section word for word above 0.9.83 to 0.9.84. Carries MOD-590 (a worker stopped from outside) and MOD-453 (lesson proposals, off by default). One economy attempt; review 10 confirmed, 2 unverifiable (a typecheck run outside this card's gate, and a log outside the worktree). Hygiene scan clean.
