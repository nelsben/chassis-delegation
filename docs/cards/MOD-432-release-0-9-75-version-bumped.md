---
id: MOD-432
title: "Release 0.9.75: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.75 section, and upgrading.md gains the 0.9.74 to 0.9.75 section"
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

The `reviewSpawn` option (MOD-431, #618) reaches adopters only in a tagged version.

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.74, MIT.) all say 0.9.75, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.75 — 2026-11-28 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.74 to 0.9.75 directly above the section headed ### From 0.9.73 to 0.9.74, in the same shape, with this one paragraph word for word: No action needed. A new option, `reviewSpawn` (default `brain`), decides who starts the reviewer when `review` is on. Set it to `mod` in a session on Claude Code 2.1.332 or later and a verdict row carries one line in place of the reviewer's spawn block: call the verdict tool, and it starts the reviewer, waits for it and answers with the worker's row and the review's row. On an older engine, or when the engine refuses the start, the spawn block comes back as before and the brain makes the call. The `mod` setting is new: try it in one repo first. Detail: [CHANGELOG 0.9.75](../CHANGELOG.md).
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed with warnings · 39 s · verify pass reused at merge
- Gate node: pass · 2334 pass, 0 fail, 1246 skipped (engine tests: claude plugin test runs them) · 19 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - none beyond the gates.

## Review

Brain review (Fable 5.2): read the diff at acab6cd. Version 0.9.75 in version.ts, plugin.json and the README line; the Unreleased heading is now the dated 0.9.75 heading; the upgrading section sits above 0.9.73 to 0.9.74 with the paragraph word for word. Five files, eight lines added, nothing else. Verifier gates green (validate, node 2334). Reviewer: 11 confirmed, 0 refuted, 1 unverifiable (output files outside the worktree), 1 misreported (the hand-back calls the README install-line advice the warning; the work is unaffected).
