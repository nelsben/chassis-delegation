---
id: MOD-441
title: "Release 0.9.77: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.77 section, and upgrading.md gains the 0.9.76 to 0.9.77 section"
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/reviewspawn.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/scheduler.ts, hooks/templates/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

The type-check fix in MOD-438 (#631) and the `workerSpawn` option in MOD-439 (#633) and MOD-440 (#635) reach adopters only in a tagged version.

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.76, MIT.) all say 0.9.77, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.77 — 2026-11-28 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.76 to 0.9.77 directly above the section headed ### From 0.9.75 to 0.9.76, in the same shape, with this one paragraph word for word: No action needed. A new `workerSpawn` option (default `brain`, which keeps today's behaviour): set to `mod` on Claude Code 2.1.332 or later, a real dispatch of a worktree card starts the worker itself, and a queued worktree card is started as soon as a slot frees. The type-check gate now uses the newest engine types it can find and prints which. Detail: [CHANGELOG 0.9.77](../CHANGELOG.md).
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2368 pass, 0 fail, 1265 skipped (engine tests: claude plugin test runs them) · 9 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - node bin/typecheck.mjs . -> exit 0
  - could not run claude plugin test (not in the card's gate list; validate and node were the gates)

## Review

Brain review (Opus 5.5): read the whole diff: 0.9.77 in all three places, the CHANGELOG heading dated with nothing else changed, and the upgrading section word for word above 0.9.76's. Five files, nothing else. Reviewer: 6 confirmed, 0 refuted, 2 unverifiable. Accept.
