---
id: MOD-585
title: Release 0.9.83: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.83 section, and upgrading.md gains the 0.9.82 to 0.9.83 section
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
judged: f7d1dc05686fd456b35aab33f3137ad1ba1e7390
patch: e10d7a29071bda8dfbc6ce2cacb7f30dcf528990
issue: 883
fixes: []
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/templates/**, hooks/types/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/contracts.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

Everything merged since 0.9.82 (MOD-580 to MOD-584) reaches adopters only in a tagged version, and the init tool's removal needs the upgrading paragraph.

## Why

Everything merged since 0.9.82 (MOD-580 to MOD-584) reaches adopters only in a tagged version. The `init` tool is removed, so an adopter whose notes or skills call it needs the upgrading paragraph in front of them at the first prompt after the load.

## Upgrading paragraph

~~~
The `init` tool is removed. Where you ran `/delegation init`, run `/delegation setup --scaffold`; a skill, a brief or a note of yours that calls the `init` tool calls the `setup` tool with `scaffold: true` instead. `/delegation init` now answers one line that points there. Run `/delegation setup` in a repo to see its new advice lines: one GitHub Project per repo, and the target branch against the remote's default. No action needed for the rest; reload each window once so it runs 0.9.83. Detail: [CHANGELOG 0.9.83](../CHANGELOG.md).
~~~

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.82, MIT.) all say 0.9.83, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.83 — 2026-12-07 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.82 to 0.9.83 directly above the section headed ### From 0.9.81 to 0.9.82, in the same shape (heading, blank line, one paragraph, blank line), with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Done when

- The body's Done when list holds word for word
- validate and node pass

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2848 pass, 0 fail, 1565 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - node bin/typecheck.mjs . -> exit 0

## Review

Brain review (Opus 5.5): release 0.9.83 as carded: version in the three places, Unreleased dated 0.9.83 — 2026-12-07, the 0.9.82 to 0.9.83 upgrading section word for word above 0.9.81 to 0.9.82. Carries MOD-580..584. One Haiku attempt; review 14 confirmed, 2 unverifiable. Gates: validate 0, node 2848.
