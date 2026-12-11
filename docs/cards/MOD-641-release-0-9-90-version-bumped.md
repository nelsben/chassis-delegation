---
id: MOD-641
title: Release 0.9.90: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.90 section, and upgrading.md gains the 0.9.89 to 0.9.90 section
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
judged: 0c976aa6055d5afb4d077991c4e6d917aaaea7cf
patch: e60baac9d469e779882e891cfa202bd9b0cf6ae5
issue: 993
fixes: []
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/templates/**, hooks/types/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/contracts.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

Step 3.2 (nothing is posted to a public repo while the redaction list is empty, and no push lines while the pull request text holds a listed word), step 3.3-B (the entry tool writes) and step 3.7-A (filing a version 2 plan needs approval) are on main but not in a tagged version. They reach adopters only in a release.

## Upgrading paragraph

~~~
If you post to a public repo, set your redaction list before you upgrade: `/delegation config redact <words>`, the product, customer, employer and repo names you must never publish. With an empty list the mod refuses to file an issue, comment on one or close one there. The merge tool also prints no push lines there until the list is set. Tree import now files an epic or feature of a version 2 plan file only once you approve it (`/delegation plan approve <file>`), and work only under an approved one; a version 1 file files as before.
~~~

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.89, MIT.) all say 0.9.90, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.90 — 2026-12-10 (em dash). Nothing else in the file changes: every other heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.89 to 0.9.90 directly above the section headed ### From 0.9.88 to 0.9.89, in the same shape (heading, blank line, one paragraph, blank line), with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 17 s · verify pass reused at merge
- Gate node: pass · 3139 pass, 0 fail, 1689 skipped (engine tests: claude plugin test runs them) · 30 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - claude plugin validate on the worktree -> passed, with the pre-existing README marketplace warning
  - node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs -> 3139 pass, 0 fail
  - node bin/typecheck.mjs . -> exit 0
  - could not run claude plugin test (not in this card's gate list)

## Review

Brain review (Opus 5.5): read the whole diff. The version reads 0.9.90 in hooks/lib/version.ts, .claude-plugin/plugin.json and README.md; the CHANGELOG's Unreleased heading is now `## 0.9.90 — 2026-12-10`; docs/upgrading.md gains `### From 0.9.89 to 0.9.90` above the 0.9.88 to 0.9.89 section with the card's paragraph word for word. Gates validate and node (3139 pass). Reviewer 12 confirmed, 1 unverifiable (typecheck, not a card gate), 0 refuted. Hygiene scan clean.
