---
id: MOD-604
title: Release 0.9.87: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.87 section, and upgrading.md gains the 0.9.86 to 0.9.87 section
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
judged: 4d9942d389480e3ee02c5b9e1b9851e0e9ff3888
patch: af7f8ff0fe0c57bca3e87a8c1d65c282ded716a8
issue: 918
fixes: []
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/templates/**, hooks/types/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/contracts.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

The debrief change (MOD-600) and the removal of unread code and the /delegation init pointer (MOD-603) reach adopters only in a tagged version. Nothing needs setting, and the upgrading paragraph says so.

## Upgrading paragraph

~~~
Nothing to set. `/delegation init` no longer has its own pointer message: it gets the same answer as any word the command does not know, so a skill, a brief or a note of yours that still types it should say `/delegation setup --scaffold`. The built-in debrief no longer appends a line to `.delegation/ledger.md`; a file that already exists is left alone, and nothing in the mod reads it. Exported names inside the plugin that nothing read were removed, with no change in behaviour.
~~~

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.86, MIT.) all say 0.9.87, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.87 — 2026-12-09 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.86 to 0.9.87 directly above the section headed ### From 0.9.85 to 0.9.86, in the same shape (heading, blank line, one paragraph, blank line), with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2876 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - validate -> passed with one advisory on README marketplace line (pre-existing, not a failure)
  - node suite -> 2876 pass, 0 fail

## Review

Brain review (Fable 5.2): five files, the three version places, the dated changelog heading and the new upgrading section with the card's paragraph word for word. First attempt, nothing sent back.
