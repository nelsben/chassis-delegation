---
id: MOD-455
title: "/delegation update says a watched folder reloads on its own, and the restart story names the watch switch instead of saying nothing can reload the folder"
domain: mod
tier: economy
tier_reason: One new branch in a pure function, one env read in runUpdate and fixed strings, with unit tests; classifyRoot's dev-mods branch is the template
status: merged
issue: 665
scope: [hooks/lib/update.ts, hooks/register.ts, tests/update.test.ts, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, docs/install.md, .claude-plugin/plugin.json, .claude-plugin/types/**, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/update.test.ts: classifyRoot for a clone outside dev-mods with watched true gives reload 'watched' and the watched story"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 3
---
## Why

Issue #665. `classifyRoot` in `hooks/lib/update.ts` tells one of two reload stories. A folder under `~/.claude/dev-mods` reloads at turn end. Any other clone gets "Nothing can reload a folder outside ~/.claude/dev-mods … reload the window".

Since Claude Code 2.1.332, a `CLAUDE_CODE_PLUGIN_DIRS` or `--plugin-dir` folder is watched when `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` is set; a terminal session watches it anyway. A live probe on 0.9.78 showed such a folder reloads about 15 seconds after it goes quiet, even mid-turn. So in a watched session the update's last line is wrong, and an unwatched session is not told how to stop needing reloads.

## Before you start

Read `hooks/lib/update.ts` (`RootClass`, `classifyRoot`) and `tests/update.test.ts`. In `hooks/register.ts`, read `runUpdate` and its one `classifyRoot` call.

## Design

1. `RootClass.reload` gains `'watched'`. Update its doc comment so it says the folder is watched and reloads once it goes quiet.
2. `classifyRoot(root, home, isClone, watched = false)`. The not-a-clone and dev-mods branches are unchanged. For a clone outside dev-mods:
   - With `watched` true, return `{ kind: 'clone', reload: 'watched', devMods: false, reloadStory }`. The story is this one line, word for word:

~~~
reload: this folder is watched (CLAUDE_CODE_PLUGIN_DIR_WATCH=1), so this session loads the new code on its own about 15 seconds after the folder goes quiet, even during a turn; no window reload is needed.
~~~

   - Otherwise, keep today's `'restart'` result, with these four lines (`${r}` as today):

~~~
reload: not done. This session does not watch ${r}, so it still runs the old copy: reload the window to load it.
In the VS Code extension: Developer: Reload Window. In a terminal: restart claude. The session can be reopened with its transcript.
To skip this next time: set CLAUDE_CODE_PLUGIN_DIR_WATCH=1 in the env block of ~/.claude/settings.json (see docs/install.md), then reload once; a terminal session watches the folder without it.
The folder is the one CLAUDE_CODE_PLUGIN_DIRS or --plugin-dir points at.
~~~

3. `runUpdate` passes `watched = (await $.env.get('CLAUDE_CODE_PLUGIN_DIR_WATCH')) === '1'`. The name is a string literal, as `$.env.get` requires. A throw counts as false.
4. Nothing else changes:
   - The refusal while a worker runs stays as it is.
   - So do the `reload: nothing changed` line and `codeSkewLine`.
5. **CHANGELOG.md**, under `## Unreleased`, `### Fixed`, word for word:

~~~
- **`/delegation update` knows a watched folder reloads on its own.** With `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` it no longer says to reload the window, and without it the reload text names the switch. (MOD-455, #665)
~~~

## Tests

Extend `tests/update.test.ts`:
- the red test;
- watched false keeps `'restart'`, and its story holds the `To skip this next time` line;
- watched true on a dev-mods folder stays `'turn-end'`;
- watched true on a folder that is not a clone stays `'none'`.

Update any existing assertion on the old restart text. Run that file and `node bin/typecheck.mjs .` in the foreground.

## Left to you

Nothing beyond the test names.

## Done when

- `classifyRoot` gives the watched story for a watched clone outside dev-mods, and the new restart story otherwise.
- `runUpdate` reads the switch.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/update.test.ts: classifyRoot for a clone outside dev-mods with watched true gives reload 'watched' and the watched story
- Red test: none
- Gate validate: pass · ✔ Validation passed · 14 s · verify pass reused at merge
- Gate node: pass · 2444 pass, 0 fail, 1308 skipped (engine tests: claude plugin test runs them) · 28 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 11 s · verify pass reused at merge
- Gate test: pass · 2438 pass, 0 fail, Ran 2438 tests across 120 files. [298.00s] · 5 min · verify pass reused at merge
- Test files changed: 1 (tests/update.test.ts); tests added: 4
- Worker ran:
  - claude plugin test on the red file before the fix -> the two MOD-455 assertions failed (reload 'restart' not 'watched'; old restart text), the dev-mods and non-

## Review

Brain review (Opus 5.5): diff read whole. classifyRoot gains watched (default false). The not-a-clone and dev-mods branches are unchanged. A watched clone outside dev-mods gives reload 'watched' with the card's one-line story word for word, and the restart story has the card's four lines. runUpdate reads CLAUDE_CODE_PLUGIN_DIR_WATCH as a string literal, and a throw counts as false. The refusal while a worker runs, the nothing-changed line and codeSkewLine are untouched. The CHANGELOG line is word for word.
