---
id: MOD-579
title: Release 0.9.82: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.82 section, and upgrading.md gains the 0.9.81 to 0.9.82 section
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
judged: e6fb7607b47523de309f2f1ad315481c673436d9
patch: 832501698a9c5a02843ed169cd81a02e026beffc
issue: 871
fixes: []
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/templates/**, hooks/types/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/contracts.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

Everything merged since 0.9.81 (MOD-555 to MOD-578) reaches adopters only in a tagged version. Twelve options are removed and two commands change what they write, so adopters need the upgrading paragraph in front of them at the first prompt after the load.

## Upgrading paragraph

~~~
Run `/delegation waiting --pass` once in each repo, then again with `--confirm`: it records the passed cards the landing check finds merged and lists the rest with `accept` lines ready to run; it deletes nothing. If you set `briefTemplate` from `/config` or the user options file, move it to `.chassis-delegation.json`: it is read from the repo file only now. Twelve options are removed: `loadThrottle`, `maxFrontierShare`, `effortNudge`, `treeImportBatch`, `defaultBudget`, `reviewTier`, `reviewEffort`, `modelGlyphs`, `driveWarn`, `driveWarnTokens`, `freshSessionTokens` and `maxConcurrentGates`. Each now works as it did at its default; a name still set in the user options file is named there as `no such option` and ignored, and you may delete it from `.chassis-delegation.json`. A repo that pinned the reviewer's tier or effort, set its own glyphs, turned off the repeat-command or fresh-session rows, or capped its gates now gets the built-in behaviour. A card or brief with no budget line now gets 2 attempts, not 3; write `budget: 3-attempts` on a card that needs more. `accept` and `setaside` now set the card file's status line to `accepted` or `set-aside` and print one `git` line that commits it; the mod does not commit. `accept` releases the blocked cards that wait on the id; `setaside` leaves them blocked and names them. A worker waiting on its own background work is held as a wait, and a pause while that work runs is not charged. No action needed for the rest; reload each window once so it runs 0.9.82. Detail: [CHANGELOG 0.9.82](../CHANGELOG.md).
~~~

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.81, MIT.) all say 0.9.82, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.82 — 2026-12-07 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.81 to 0.9.82 directly above the section headed ### From 0.9.80 to 0.9.81, in the same shape (heading, blank line, one paragraph, blank line), with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2842 pass, 0 fail, 1560 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - claude plugin validate -> passed with the README marketplace warning above
  - node pure suite -> 2842 pass, 0 fail
  - node bin/typecheck.mjs . -> exit 0

## Review

Brain review (Opus 5.5): version 0.9.82 in hooks/lib/version.ts, the manifest and README; the CHANGELOG heading is 0.9.82 — 2026-12-07 and no Unreleased heading remains; docs/upgrading.md has From 0.9.81 to 0.9.82 directly above From 0.9.80 to 0.9.81 with the card's paragraph word for word. Five files, all in scope. One Haiku attempt; review 9 confirmed, 2 unverifiable (typecheck not in the gate; the worker's scratch output), none refuted. Gates: validate 0, node 2842.
