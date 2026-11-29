---
id: MOD-452
title: "Release 0.9.78: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.78 section, and upgrading.md gains the 0.9.77 to 0.9.78 section"
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/reviewspawn.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/scheduler.ts, hooks/lib/card.ts, hooks/templates/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

The fixes and additions merged since 0.9.77 (MOD-443 to MOD-451) reach adopters only in a tagged version. MOD-447's fix for the workerSpawn start refusal can only be proved live once a session runs it.

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.77, MIT.) all say 0.9.78, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.78 — 2026-11-29 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.77 to 0.9.78 directly above the section headed ### From 0.9.76 to 0.9.77, in the same shape, with this one paragraph word for word: No action needed; reload each window once so it runs 0.9.78. From this version on, the brain is shown these steps for each new version at the first prompt after the load. A gateMap key may carry a platform (`test@win32`, `test@darwin`, `test@linux`) for a host of that platform. A card dispatched into another repo uses that repo's own `review` and `reviewSpawn` when its config sets them. With `workerSpawn` set to `mod`, the mod starts the worker itself again, without the "spawn decision ran out of time" refusal. An owed row retires once its card is merged. Detail: [CHANGELOG 0.9.78](../CHANGELOG.md).
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 19 s · verify pass reused at merge
- Gate node: pass · 2418 pass, 0 fail, 1301 skipped (engine tests: claude plugin test runs them) · 49 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - could not run claude plugin test (not in this card's gate list; the engine suite was not run)

## Review

Brain review (Opus 5.5): read the whole diff: 0.9.78 in all three places, the CHANGELOG heading dated 2026-11-29 with nothing else changed, and the upgrading section word for word above 0.9.77's. Five files, nothing else. The first attempt's reviewer never started: the verdict tool answered with the review line and no row or spawn block, and after a window reload the store held no record for the card (a self-prune had just run). A second worker attempt on the same commit gave the mod a fresh record and the reviewer ran. Reviewer: 11 confirmed, 0 refuted, 2 unverifiable. Accept.
