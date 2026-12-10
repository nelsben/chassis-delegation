---
id: MOD-635
title: Release 0.9.89: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.89 section with a Fixed section added, and upgrading.md gains the 0.9.88 to 0.9.89 section
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
judged: d7ae3ed29bc84654b8e2fe41ad25d8223f027c0e
patch: 1355348bf5c9b5bbf2a8bf53e3106f2c02f94768
issue: 981
fixes: []
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/templates/**, hooks/types/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/contracts.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

Steps 3.1 to 3.8-A of the planning work, the removal of `land_plan` and two review fixes are on main but not in a tagged version. They reach adopters only in a release.

## Upgrading paragraph

~~~
The `land_plan` tool is gone. To file a feature with its tasks, write a plan file under `.delegation/plans/` and run tree import on it. Issues it filed before are untouched. Nothing else to set: the planning routine stays off unless a repo file's `early` list names `planRoutine`.
~~~

## Fixed section

Add this section to CHANGELOG.md as the last section of the new 0.9.89 section, after its `### Removed` section and before the line `## 0.9.88 — 2026-12-09`. Leave one blank line around the heading and after the last bullet, as the other sections have.

~~~
### Fixed

- With `reviewSpawn` set to `mod`, a `dispatch verify` that opens a new attempt now starts its reviewer when the verdict tool is called. Before, the verdict tool answered one bare line and the card could not be merged. (MOD-621, #951)
- A reviewer's hand-back that lists a refuted row but has no closing review line is now read from its rows, so the refuted row holds the merge. Before, it was recorded as `no review block` with `next=accept`. (MOD-622, #955)
~~~

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.88, MIT.) all say 0.9.89, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.89 — 2026-12-10 (em dash), and the section under Fixed section is added word for word where that section says. Nothing else in the file changes: every other heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.88 to 0.9.89 directly above the section headed ### From 0.9.87 to 0.9.88, in the same shape (heading, blank line, one paragraph, blank line), with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 3103 pass, 0 fail, 1648 skipped (engine tests: claude plugin test runs them) · 11 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - none beyond the gates.

## Review

Brain review (Opus 5.5): read the whole diff at d7ae3ed. Five files: the version reads 0.9.89 in hooks/lib/version.ts, .claude-plugin/plugin.json and README.md; the changelog's Unreleased heading is now `## 0.9.89 — 2026-12-10`, with the card's Fixed section (MOD-621 #951, MOD-622 #955) after Removed; docs/upgrading.md gains `### From 0.9.88 to 0.9.89` above the 0.9.87 to 0.9.88 section with the card's paragraph word for word. Gates: validate and node (3103 pass). Reviewer: 9 confirmed, 0 refuted. Attempt 1.
