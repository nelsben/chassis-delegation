---
id: MOD-651
title: Release 0.9.92: version bumped in three places, the CHANGELOG gains the dated 0.9.92 section, and upgrading.md gains the 0.9.91 to 0.9.92 section
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
judged: 27e719a254af9ae43a270d79c9adc3e6753b1479
patch: fbf824863dc525469d8517ed3453542f5e0d9a9b
issue: 1013
fixes: []
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/templates/**, hooks/types/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/contracts.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

Three internal moves out of `hooks/register.ts` are on main but not in a tagged version: MOD-648 (the merge prepare, to `hooks/lib/mergeprepare.ts`), MOD-649 (the merge finish, to `hooks/lib/mergefinish.ts`) and MOD-650 (the verify run, to `hooks/lib/verifyrun.ts`). None changed behaviour, so none added a CHANGELOG entry, and the CHANGELOG has no Unreleased section. A release puts the moved code in front of adopters' running sessions.

## CHANGELOG section

Three lines, each followed by one blank line, in this order: the heading `## 0.9.92 — 2026-12-11` (em dash), the heading `### Changed`, then this bullet, word for word:

~~~
- **The merge and verify code moved out of the hooks module.** The merge prepare, the merge finish and the verify run now live in files of their own under `hooks/lib`, with no change in behaviour. (MOD-648, MOD-649, MOD-650)
~~~

## Upgrading paragraph

~~~
Nothing to do. The merge prepare, the merge finish and the verify run moved out of the hooks module into files of their own, with no change in behaviour.
~~~

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.91, MIT.) all say 0.9.92, and nothing else in those files changes.
- CHANGELOG.md gains the section given under CHANGELOG section (its two headings and the bullet, word for word), directly below the line # Changelog and its blank line and directly above ## 0.9.91 — 2026-12-11 (em dash), with one blank line between sections. Every other heading and bullet stays word for word, in its order.
- docs/upgrading.md gains a section headed ### From 0.9.91 to 0.9.92 directly above the section headed ### From 0.9.90 to 0.9.91, in the same shape (heading, blank line, one paragraph, blank line), with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 3183 pass, 0 fail, 1692 skipped (engine tests: claude plugin test runs them) · 11 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - could not run claude plugin test (not in the gate list for this card; validate and node were the required gates)

## Review

Brain review (Opus 5.5): read the whole diff. The version reads 0.9.92 in hooks/lib/version.ts, .claude-plugin/plugin.json and README.md; CHANGELOG.md gains `## 0.9.92 — 2026-12-11` / `### Changed` with the card's bullet word for word, above the 0.9.91 section; docs/upgrading.md gains `### From 0.9.91 to 0.9.92` above the 0.9.90 to 0.9.91 section with the card's paragraph word for word. Gates validate and node (3183 pass). Reviewer 8 confirmed, 1 unverifiable (a typecheck run not in the gate record), 0 refuted. Hygiene scan clean.
