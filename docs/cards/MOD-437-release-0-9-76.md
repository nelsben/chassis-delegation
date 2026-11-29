---
id: MOD-437
title: "Release 0.9.76: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.76 section, and upgrading.md gains the 0.9.75 to 0.9.76 section"
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/reviewspawn.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/templates/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

The fixes in MOD-433 (#621) and MOD-435 (#626) reach adopters only in a tagged version.

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.75, MIT.) all say 0.9.76, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.76 — 2026-11-28 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.75 to 0.9.76 directly above the section headed ### From 0.9.74 to 0.9.75, in the same shape, with this one paragraph word for word: No action needed. With `reviewSpawn` set to `mod`, a verdict the mod cannot start the reviewer for now carries the reviewer's spawn block and a note, in place of a line that pointed back at the verdict tool, and a `dispatch verify=<sha>` re-judge starts the reviewer as a hand-back does. A worker whose turn ends while an agent it started is still running is held as waiting, not judged no-report. Detail: [CHANGELOG 0.9.76](../CHANGELOG.md).
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 36 s · verify pass reused at merge
- Gate node: pass · 2350 pass, 0 fail, 1253 skipped (engine tests: claude plugin test runs them) · 41 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - could not run engine suite claude plugin test (ran past 180 s, moved to background, stopped before finishing)

## Review

Brain review (Opus 5.5): read the whole diff: the version is 0.9.76 in all three places, the CHANGELOG heading is dated, and the upgrading section is word for word and in the right place. Nothing else changed. Reviewer: 10 confirmed, 0 refuted, 3 unverifiable.
