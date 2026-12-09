---
id: MOD-599
title: Release 0.9.86: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.86 section, and upgrading.md gains the 0.9.85 to 0.9.86 section
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
judged: fe5f16b2d2d66f0f7ffe6405f4a192bf7fb83c7a
patch: 1e774c4c92bbf8b1da00e3e5be6fc9f41d51ce60
issue: 909
fixes: []
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/templates/**, hooks/types/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/contracts.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

The two prompt-text corrections merged since 0.9.85 (MOD-596 and MOD-597) reach adopters only in a tagged version. Nothing needs setting, and the upgrading paragraph says so.

## Upgrading paragraph

~~~
Nothing to set. The changes are to text the mod sends. The review prompt now gives one form of its last line, with `attempt=` and `sha=` in it, and lists `git merge-base` among the commands a reviewer may run. The compaction keep-list no longer names a person or a maintainer's release scripts. The drive warning names the card tool's `resources` option in place of a docs path. A spike brief now says web search and web fetch are allowed unless the card says otherwise.
~~~

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.85, MIT.) all say 0.9.86, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.86 — 2026-12-09 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.85 to 0.9.86 directly above the section headed ### From 0.9.84 to 0.9.85, in the same shape (heading, blank line, one paragraph, blank line), with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2892 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - claude plugin validate <worktree> -> Validation passed, with one warning: README has no marketplace install line (text I did not touch; not checked whether it p
  - node bin/typecheck.mjs . -> exit 0
  - node tests/node/run.mjs (pure suite) -> 2892 pass, 0 fail, 1581 skipped (engine tests not run here; claude plugin test not run)

## Review

Brain review (Fable 5.2): release 0.9.86 as carded: version in the three places, Unreleased dated 0.9.86 — 2026-12-09, and the 0.9.85 to 0.9.86 upgrading section word for word above 0.9.84 to 0.9.85. Carries MOD-596 (review prompt end line) and MOD-597 (four shipped text corrections). One economy attempt; review 9 confirmed, 1 unverifiable (a typecheck run outside this card's gate), 1 misreported (validate's README advice was called a warning).
