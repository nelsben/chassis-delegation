---
id: MOD-616
title: Release 0.9.88: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.88 section, and upgrading.md gains the 0.9.87 to 0.9.88 section
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
judged: 0789f913e5254f32cc62d56e96b3f796d01e6360
patch: 44790ae874b0fc3a3f0789b3884ed4ae88405b46
issue: 942
fixes: []
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/templates/**, hooks/types/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/contracts.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

The fixes for a repo folder whose path has a space (MOD-612 to MOD-615, issue #923) and the five moves out of the hooks module (MOD-606 to MOD-610) reach adopters only in a tagged version. Nothing needs setting, and the upgrading paragraph says so.

## Upgrading paragraph

~~~
Nothing to set. A repo folder whose path has a space now works: the gates run, land, the land plan, a debrief post and the status comments reach GitHub, the debrief file is found, and the command lines the mod prints for you to paste quote such a path. The space may sit only in the repo folder's own path (the folder, a path under it, or a worktree beside it): a card's `repo` field, a configured worktree root and an output folder with a space are still refused. Five functions moved out of the hooks module into files of their own, with no change in behaviour.
~~~

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.87, MIT.) all say 0.9.88, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.88 — 2026-12-09 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.87 to 0.9.88 directly above the section headed ### From 0.9.86 to 0.9.87, in the same shape (heading, blank line, one paragraph, blank line), with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2958 pass, 0 fail, 1583 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Test files changed: none

## Review

Brain review (Fable 5.2): read the whole diff at 0789f91. Five files, eight added lines and four removed: the version reads 0.9.88 in hooks/lib/version.ts, .claude-plugin/plugin.json and README.md; the changelog's Unreleased heading is now `## 0.9.88 — 2026-12-09` with its four Fixed entries unchanged; docs/upgrading.md gains `### From 0.9.87 to 0.9.88` above the 0.9.86 to 0.9.87 section with the card's paragraph word for word. Gates: validate and node (2958 pass). Reviewer: 10 confirmed, 0 refuted. Attempt 1.
