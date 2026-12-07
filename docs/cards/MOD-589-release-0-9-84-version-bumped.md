---
id: MOD-589
title: Release 0.9.84: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.84 section, upgrading.md gains the 0.9.83 to 0.9.84 section, and the land usage line stops naming landAuto
domain: mod
tier: economy
tier_reason: Mechanical release touch; every release card since MOD-298 shipped on haiku first try
status: merged
judged: d8abd6ca3e637c6a052afa68b841a7a253886896
patch: bf5491d945c1876a0975b5f12cf052cd1901af7b
issue: 891
fixes: []
scope: [hooks/lib/version.ts, .claude-plugin/plugin.json, README.md, CHANGELOG.md, docs/upgrading.md, hooks/lib/land.ts]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/templates/**, hooks/types/**, bin/**, docs/internals.md, docs/configuration.md, docs/guide.md, docs/install.md, docs/contracts.md, docs/cards/**, tests/**]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

Everything merged since 0.9.83 (MOD-586 to MOD-588) reaches adopters only in a tagged version. Four options leave (`issueLink`, `issueMatch`, `landAuto`, `landNudge`) and a repo that set `issueLink: require` must say `rules: strict` to keep refusing a card with no issue, so an adopter needs the upgrading paragraph in front of them at the first prompt after the load.

## The usage line

MOD-588 removed the `landAuto` option but left one phrase naming it at the end of `LAND_USAGE` in `hooks/lib/land.ts`. This card drops it: the text `; --confirm files the issue when the landAuto option is off` at the end of that template string becomes `; --confirm files the issue shown`. Nothing else in that file changes.

## Upgrading paragraph

~~~
A repo is now strict or loose; one that sets nothing is loose, which is how every repo ran before. If a repo file sets `"issueLink": "require"`, run `/delegation setup --strict` in that repo, or put `"rules": "strict"` in the file; until you do, the repo is loose: a card with no issue gets a note and is not refused, and the mod says so in one line each time it reads the file. A strict repo will gain more rules in later releases; each is named in the changelog when it arrives. If a repo file sets `issueLink` to `hint` or `off`, or sets `issueMatch`, the key is ignored with no line; delete it when you next edit the file (`off` has no replacement: the note is printed). If your options file (`~/.claude/chassis-delegation/options.json`) or `/config` sets `issueLink`, `issueMatch`, `landAuto` or `landNudge`, delete the line; until you do the mod prints `<name>: no such option (ignored)`. If you had `landAuto` on, land now shows the issue first and files on `confirm`. If you had `landNudge` off, the two land reminders are shown again; a later release replaces them with one. Reload each window once so it runs 0.9.84. Detail: [CHANGELOG 0.9.84](../CHANGELOG.md).
~~~

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.83, MIT.) all say 0.9.84, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.84 — 2026-12-07 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.83 to 0.9.84 directly above the section headed ### From 0.9.82 to 0.9.83, in the same shape (heading, blank line, one paragraph, blank line), with the paragraph given under Upgrading paragraph word for word.
- In hooks/lib/land.ts, LAND_USAGE ends with ; --confirm files the issue shown and no longer holds the word landAuto; nothing else in that file changes.
- No other file changes.
- The validate and node gates are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2864 pass, 0 fail, 1570 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - claude plugin validate on the worktree -> passed (README marketplace warning noted above)
  - node bin/typecheck.mjs . -> exit 0
  - node tests/node/run.mjs -> 2864 pass, 0 fail

## Review

Brain review (Opus 5.5): release 0.9.84 as carded: version in the three places, Unreleased dated 0.9.84 — 2026-12-07, the 0.9.83 to 0.9.84 upgrading section word for word above 0.9.82 to 0.9.83, and LAND_USAGE ends "--confirm files the issue shown". Carries MOD-586..588 (step 3.1). One Haiku attempt; review 11 confirmed, 1 unverifiable (typecheck, not in this gate), 1 misreported (the worker's stated cause of a pre-existing README marketplace warning; not a defect of the change). Hygiene scan clean.
