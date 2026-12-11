---
id: MOD-647
title: Release 0.9.91: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.91 section, and upgrading.md gains the 0.9.90 to 0.9.91 section
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
judged: 521b76596300a03e6d410013b02dc986161a3262
patch: 0b9407ed1cf790f537f1bb1113a81c3ec0339f8c
issue: 1005
fixes: []
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/templates/**, hooks/types/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/contracts.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

MOD-644 (setting the redaction list names the words the new list drops and warns on short words) is on main but not in a tagged version, with three internal moves out of `hooks/register.ts` (MOD-642, MOD-643, MOD-646) and type-only test casts (MOD-645). They reach adopters only in a release.

## Upgrading paragraph

~~~
Nothing to do. `/delegation config redact <words>` still replaces the whole list; its answer now names any earlier words the new list dropped, so you can set the list again with them in it, and warns on a word under 4 characters, since the post and merge checks find a listed word inside longer words too.
~~~

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.90, MIT.) all say 0.9.91, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.91 — 2026-12-11 (em dash). Nothing else in the file changes: every other heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.90 to 0.9.91 directly above the section headed ### From 0.9.89 to 0.9.90, in the same shape (heading, blank line, one paragraph, blank line), with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 6 s · verify pass reused at merge
- Gate node: pass · 3164 pass, 0 fail, 1692 skipped (engine tests: claude plugin test runs them) · 18 s · verify pass reused at merge
- Test files changed: none

## Review

Brain review (Opus 5.5): read the whole diff. The version reads 0.9.91 in hooks/lib/version.ts, .claude-plugin/plugin.json and README.md; the CHANGELOG's Unreleased heading is now `## 0.9.91 — 2026-12-11`; docs/upgrading.md gains `### From 0.9.90 to 0.9.91` above the 0.9.89 to 0.9.90 section with the card's paragraph word for word. Gates validate and node (3164 pass). Reviewer 9 confirmed, 3 unverifiable, 0 refuted. Hygiene scan clean.
