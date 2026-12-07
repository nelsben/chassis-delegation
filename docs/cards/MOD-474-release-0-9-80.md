---
id: MOD-474
title: "Release 0.9.81: version bumped in three places, the CHANGELOG's Unreleased section becomes the dated 0.9.81 section, and upgrading.md gains the 0.9.80 to 0.9.81 section"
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

Blocked by MOD-470 (the `workerSpawn` default and the ready fallback), the last card this release carries. Before dispatch the brain checks the date in `## Done when` (the release day, `YYYY-MM-DD`), that the paragraph below still matches the CHANGELOG's `## Unreleased` section, and that 0.9.80 is the version in the files.

## Why

Everything merged since 0.9.80 reaches adopters only in a tagged version: the decisions the trial reads settled (the advisor rule, the review default, the `workerSpawn` default and the ready fallback), the corrected evidence page, the `early` list and the three behaviours behind it, the step-up offer, the joined merge line, the epic rule, the landing-check and merge fixes, and the removals (`autoEscalate`, the pacing bar, the model probe, the eval runner). Two defaults change, so adopters need the upgrading paragraph in front of them at the first prompt after the load.

## Done when

- hooks/lib/version.ts, .claude-plugin/plugin.json (the version value only) and README.md (the line that reads Version 0.9.80, MIT.) all say 0.9.81, and nothing else in those files changes.
- In CHANGELOG.md, the heading line that reads ## Unreleased becomes ## 0.9.81 — 2026-12-07 (em dash). Nothing else in the file changes: every heading and bullet stays word for word, in its order, and no Unreleased heading remains.
- docs/upgrading.md gains a section headed ### From 0.9.80 to 0.9.81 directly above the section headed ### From 0.9.79 to 0.9.80, in the same shape, with the paragraph given under Upgrading paragraph word for word.
- No other file changes.
- The validate and node gates are green.

## Upgrading paragraph

~~~
Two defaults changed. The `review` default is now `on`: every consistent hand-back gets the read-only reviewer. Set `"review": "on-frontier"` in `.chassis-delegation.json` for the old behaviour, or `"review": "off"` for none. The `workerSpawn` default is now `mod`: on Claude Code 2.1.332 or later the mod starts a dispatched worker itself. Set `"workerSpawn": "brain"` in `.chassis-delegation.json` for the old behaviour. On an older Claude Code the brain still starts every worker, and a ready row left unclaimed now waits for the brain: the mod no longer starts it after `readyFallbackMinutes`. `autoEscalate` is gone: if you had turned it on, add `"early": ["modResume"]` to the repo file instead; the mod now resumes only for gate, red-test and sha failures and for a "prove it" verdict. A frontier card no longer gets the advisor call unless it says `advisor: once`. Epics are no longer closed automatically when their last sub-issue closes: close an epic yourself with the printed `gh issue close` line when it is done. The eval runner is removed (`autoEval`, `evalCommand`, `evalIdleMinutes`, `evalAgent`, `evalLive`, `evalLiveCommand`, `evalLiveMaxUsd`, `sessionUsdCap`): you may delete the `_evalCommand`, `evalCommand`, `autoEval` and `evalLiveCommand` lines from `.chassis-delegation.json`; if you ran an eval this way, run it from your own script or CI. The merge tool's block is now one joined line that also deletes the remote branch; permission rules that allow `git push`, `gh pr create` and `gh pr merge` one by one still match. If a repo's `baseRef` names a branch that exists only locally, merges there now finish locally; publish the branch (`git push -u origin <branch>`) to return to merging through a pull request. Three new behaviours stay off until the repo file's `early` list names them: `reportAsk`, `gitVerify` (needs `reportAsk` in the same list) and `modResume`. No action needed for the rest; reload each window once so it runs 0.9.81. Detail: [CHANGELOG 0.9.81](../CHANGELOG.md).
~~~

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2747 pass, 0 fail, 1547 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - node bin/typecheck.mjs . -> exit 0
  - could not run claude plugin test (the engine suite is not in this brief's gate; not run)

## Review

Brain review (Fable 5.2): version 0.9.81 in hooks/lib/version.ts, the manifest and README; the CHANGELOG heading is 0.9.81 — 2026-12-07 and no Unreleased heading remains; docs/upgrading.md has From 0.9.80 to 0.9.81 directly above From 0.9.79 to 0.9.80 with the card's paragraph word for word. Five files, all in scope. One Haiku attempt; review 13 confirmed, none refuted. Gates: validate 0, node 2747. The engine suite is not in a release card's gate; it passed at the commit before this one (2671).
