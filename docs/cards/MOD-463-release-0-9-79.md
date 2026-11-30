---
id: MOD-463
title: "Release 0.9.79: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.79 section, and upgrading.md gains the 0.9.78 to 0.9.79 section"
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
## Hold

Written ahead of the cards it releases. Before dispatch the lead re-checks three things against the `## Unreleased` section of CHANGELOG.md as it stands on main, and edits this card where they differ:

1. **The paragraph.** Each sentence of the upgrading paragraph below matches a line that is in Unreleased. A sentence whose card did not merge is removed; a merged line with no sentence gets one. MOD-458 is parked behind a probe and has no sentence; add one only if it merged.
2. **The version.** 0.9.79 is still the next version.
3. **The date.** The date in the CHANGELOG heading below is the day of the dispatch.

## Why

The fixes merged since 0.9.78 (MOD-454 to MOD-464) reach adopters only in a tagged version.

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.78, MIT.) all say 0.9.79, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.79 — 2026-11-29 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.78 to 0.9.79 directly above the section headed ### From 0.9.77 to 0.9.78, in the same shape, with this one paragraph word for word: No action needed; reload each window once so it runs 0.9.79. A plugin reload keeps the mod's held wakes and holds, and `/delegation update` knows a watched folder reloads on its own. A task waiting on its review or its merge keeps its records through a store prune. After a lost store record the next attempt is numbered from the ledger, and an attempt numbered past its budget prints as `attempt 4 (budget 2)`, not `4/2`; a script of yours that reads the attempt out of a row should take both forms. Merge finish leaves the issue of a card marked `partial: true` open. The red_test scope warning skips quoted sample text, and a findings-gate refute names its first problem. The brief tells the worker to end its background commands before the report line. The stored per-worker path lists are deleted when their task is merged or accepted. Detail: [CHANGELOG 0.9.79](../CHANGELOG.md).
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 6 s · verify pass reused at merge
- Gate node: pass · 2484 pass, 0 fail, 1314 skipped (engine tests: claude plugin test runs them) · 17 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - claude plugin test not run here; the engine suite was not part of the gate for this card.

## Review

Brain review (Opus 5.5): diff read whole. The version is 0.9.79 in version.ts, plugin.json (value only) and README. The CHANGELOG heading is 0.9.79 — 2026-11-29 (em dash) with nothing else changed. upgrading.md gains the 0.9.78 to 0.9.79 section above 0.9.77 to 0.9.78, with the card's paragraph word for word. Five files changed. The hold re-check was done by the lead before dispatch: the date set to the dispatch day, a sentence added for MOD-460's small fixes, and the script sentence reworded; MOD-458 is not merged and has no sentence.
