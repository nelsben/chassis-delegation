---
id: MOD-428
title: "Release 0.9.74: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.74 section, and upgrading.md gains the 0.9.73 to 0.9.74 section"
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/retention.ts, hooks/lib/verdicttext.ts, hooks/lib/storewrite.ts, hooks/lib/verify-native.ts, hooks/templates/**, bin/**, docs/internals.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

The store fixes (MOD-426, #609; MOD-427, #610; MOD-429, #612) reach adopters only in a tagged version.

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.73, MIT.) all say 0.9.74, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.74 — 2026-11-28 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.73 to 0.9.74 directly above the section headed ### From 0.9.72 to 0.9.73, in the same shape, with this one paragraph word for word: Reload every open session: the store is shared by all of them, and a session still on an older version keeps writing the larger records. A verdict's spawn block is now kept once in the store and dropped when its reviewer starts, a verdict line that lists changed paths names 20 and counts the rest, and no verdict line runs past 2,000 characters. The store's size is measured as the host writes it, so `store: <x> MiB of 4 MiB` reads about 8% higher than before for the same store; it is re-checked every 10 minutes while over 2.5 MiB, and under pressure a posted verdict an hour old keeps only its summary line (`dispatch task=<ID> verify=<sha>` gives a fresh spawn block if one was still wanted). A store write refused because another session holds the store's lock is now tried again three times before it is given up. Detail: [CHANGELOG 0.9.74](../CHANGELOG.md).
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed with warnings · 26 s · verify pass reused at merge
- Gate node: pass · 2282 pass, 0 fail, 1241 skipped (engine tests: claude plugin test runs them) · 34 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - validate with the warning above, pre-existing on HEAD -> passed with warnings
  - node pure suite -> 2282 pass, 0 fail

## Review

Brain review (Fable 5.2): read the diff at 2e1f657. Version 0.9.74 in version.ts, plugin.json and the README line; the Unreleased heading is now the dated 0.9.74 heading; the upgrading section sits above 0.9.72 to 0.9.73 with the paragraph word for word. Five files, eight lines added, nothing else. Verifier gates green (validate, node 2282). Reviewer: 7 confirmed, 0 refuted, 1 unverifiable (a scratchpad file outside the worktree), 1 misreported (the hand-back's reason for not running a type-check; no compiler is on PATH, and the work is unaffected).
