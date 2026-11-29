---
id: MOD-442
title: "Spike: can a session pick up a new version of the mod without the editor window being reloaded, and if not, how can the reload be asked for remotely"
domain: mod
tier: standard
status: merged
issue: 638
purpose: spike
findings: docs/spikes/MOD-442-findings.md
verdicts: [adopt, adapt, skip]
scope: [docs/spikes/MOD-442-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
red_test: none
gate: findings
budget: 2-attempts
spend: 10
---
## Why

Issue #638. After every release each open editor window has to be reloaded by hand before its session runs the new version: `docs/upgrading.md` step 3 says a folder loaded through `--plugin-dir` or `CLAUDE_CODE_PLUGIN_DIRS` "needs the window reloaded". The owner is often away from the machine and works from a phone, so reloads stay owed for days and sessions run old code against a store that newer sessions share.

The engine's plugin-authoring reference for 2.1.332 says something the mod's docs do not: a plugin folder named by `--plugin-dir` or `CLAUDE_CODE_PLUGIN_DIRS` is watched in an interactive session, and in a long-lived session a host started (SDK, desktop) it is watched when `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` is set the same way. A save reloads the hooks module; a reload runs `register` and `session.start` again, stops the `$.clock.every` timers, starts the module's variables over, and keeps `$.state` and `$.store`. If that holds for an editor-hosted session, a pull of the plugin folder is the whole upgrade and no window reload is needed. What is not known: whether a reload re-reads `plugin.json` (new options, commands, tools), and what this mod loses when a reload lands while a worker or a reviewer is running.

This spike answers both from the sources and the code, names the routes to a true window reload in case the watch cannot be used, and writes the live probe the brain will run.

## Before you start

- The engine's plugin-authoring reference and types for the newest engine on this machine. `node bin/typecheck.mjs .` prints the types file it found (`…/plugin-authoring/types/claude-code.d.ts`); `reference.md` sits one folder above `types/`. Say which engine version they are for. Cite them as `plugin-authoring/reference.md:<line>` and `plugin-authoring/types/claude-code.d.ts:<line>`. Never write a home-folder or temp-folder path into the findings file.
  - In `reference.md`: the sections on `--plugin-dir` and `CLAUDE_CODE_PLUGIN_DIRS` while developing, hot reloading, `shape`, and `/reload-plugins`.
  - In the types: `session.start`, `$.clock`, `$.state`, `$.store`, `$.command`, `$.prompt.submit`, `$.process`, `$.http`, `$.plugin`, and any name with `reload`, `restart`, `window` or `editor` in it.
- `hooks/register.ts`: every module-level `let` and every module-level `Map`, `Set` or array that is written after load; the `session.start` hook (what it resets and what it rebuilds from the store); `spawnTurns`, `waitStates`, `announced`, `messaged`, `rateHeld`; the fallback, wait and mod-start timers (`armFallback`, `armModStart`, every `$.clock.after` and `$.clock.every`); `reviewViaMod` and the late-hand-back reviewer path; `runMerge` between prepare and finish; `codeSkewLines` and `updateStatusLines`; the `/delegation update` body.
- The module-level state of each file in `hooks/lib/` that keeps any.
- `docs/upgrading.md` steps 1 to 4 and `docs/install.md` (search `CLAUDE_CODE_PLUGIN_DIRS`).
- Public docs on Claude Code plugins, the editor extension and Remote Control (cite by URL). Where they and the reference disagree, give both.

## Questions

1. What does the engine reload, and when? From the reference and types: when is a `CLAUDE_CODE_PLUGIN_DIRS` folder watched in a session an editor extension started; what `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` changes and where it must be set; what a reload re-reads (the hooks module only, or also `plugin.json` options, commands and registered tools); when it fires relative to a running turn and to a `git pull` that rewrites many files; what `/reload-plugins` covers. Mark each point the sources do not settle `⚠ Unverified:`.
2. Can the mod trigger or detect a reload? Is there any call a mod can make that reloads its own module, the session's plugins or the editor window (`$.command`, `$.prompt.submit` of a slash command, anything else in the types)? Can a slash command of the mod be typed from a remote client (phone, Remote Control), and does a mod command registered with `$.command.register` run there? How does the mod know, inside `session.start`, that this start is a reload and not a new session?
3. What does this mod lose in a reload? List every module-level mutable found in the reading above, in a table: name, file and line, what it holds, and one class: rebuilt at `session.start` from the store or the ledger; safe to lose; harmful to lose mid-flight. For each harmful one, say what breaks (a background worker's hand-back never judged, a reviewer's answer dropped, a ready row never started, a wait row repeated, a merge left between prepare and finish, a spend count restarted) and the smallest fix (keep it in `$.state`, rebuild it from the store at start, or hold the reload).
4. Can a reload be held or made safe while work is in flight? Does the engine offer a way to defer a reload, or must the mod make every in-flight path survive one? What is the smallest set of changes that makes "pull while a worker runs" safe?
5. If the watch cannot be used, what reloads the editor window or restarts the session's process without a person at the machine? Compare, each with cost, risk and what the owner must install or allow: (a) a small editor extension that watches a flag file the mod writes and runs the editor's reload-window command; (b) operating-system scripting of the editor; (c) the session's process ending so the extension starts a fresh one (does the conversation resume, and can a mod end it?); (d) anything the types or docs offer. The mod's own rule stands: it makes no network call.
6. What would the person type, from a phone, in the adopted route? Sketch the command (for example `/delegation reload`, or nothing beyond today's `/delegation update`), what it answers, how every other open session on the machine gets the new version, and how each session's brain learns it was reloaded (MOD-443 posts the upgrade steps when a session first runs a newer version).
7. Write the live probe for the brain to run, as numbered steps with what output means yes and what means no: set the switch, restart one window, then change the plugin folder (a) at idle, (b) while a turn runs, (c) while a background worker runs. Record for each: the `/delegation` version line, the skew line, whether the tools and commands are registered again, whether a new `plugin.json` option is visible, and whether the worker's hand-back is still judged.
8. Should the mod rely on the engine's watch for upgrades: document the switch and fix what a reload breaks (adopt); do that only after the live probe, or behind a check (adapt); or keep the window reload and build a remote way to ask for it (skip the watch)? (verdict)

## Rules for this spike

- Read and cite only. Change no file except the findings file. Change no settings file, set no environment variable, and do not edit, touch or pull the plugin folder: the live probe is the brain's to run after the owner agrees. Spawn no process that writes anything, and make no network call except web search and web fetch.
- What you see in the reference, the types or the repo is an answer with a `path:line`. What you infer without a source is `⚠ Unverified:` followed by the reason.
- `## Decisions this implies` names the build cards to cut, one line each, in the order to run them, and what the live probe must show first.

## Done when

- docs/spikes/MOD-442-findings.md answers the eight questions as the findings gate checks them, with question 8's verdict one of adopt, adapt or skip.
- No other file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - ran `findingsCheck` and `spikeQuestions` directly against the brief and the file -> ok, 0 problems
  - ran a script checking every grepped declaration name and line appears in the file -> 146 of 146 present, 0 missing
  - could not run the live probe (a spike reads and cites only; the brain runs it after the owner agrees)
- Attempts: 2

## Review

Brain review (Opus 5.5): read the whole findings file. Verdict adapt: the plugin-folder watch (CLAUDE_CODE_PLUGIN_DIR_WATCH=1) is the remote reload route, the flag-file extension is the fallback only if the probe fails, and the mod never ends its own process. The Q3 table now covers all 151 module-level declarations in 41 rows, each classed, and Card 1 lists the state a reload loses that matters. Reviewer: 15 confirmed, 0 refuted, 2 unverifiable, 1 misreported: the Q1 conflict line puts the quote "never hot-reloads" on three citations when only CHANGELOG.md:1202 says it in those words (the other two say the same thing in other words); the docs-fix card names all three, so it changes nothing. Accept.
