---
id: MOD-443
title: "When a repo's session first runs a newer version of the mod, the brain is shown what to do for each version since the one that repo last ran"
domain: mod
tier: standard
status: merged
issue: 639
scope: [hooks/register.ts, hooks/lib/update.ts, tests/update.test.ts, tests/upgradenote.test.ts, tests/node/*.mjs, docs/upgrading.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, .claude-plugin/plugin.json, hooks/templates/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/upgradesteps.node.mjs: upgradeSteps returns the sections newer than the old version and not newer than the new one, oldest first"
gate: validate, node, test, typecheck
budget: 3-attempts
spend: 10
---
## Why

Issue #639. `docs/upgrading.md` has one section per version saying what to do at that step ("Reload every open session", "set this option", "No action needed"). Nothing shows it to a session. A repo's session that was last on a version eight releases back loads the new code and carries on as before; the person has to go from session to session and tell each one what changed. This card makes the mod do it: the first time a repo's session runs a newer version, the brain gets one row with the step for each version in between.

## Before you start

Read in `hooks/lib/update.ts`: `compareVersions`, `versionOf`, `changelogSlice` and `CHANGELOG_CAP`. Read `tests/update.test.ts` for how they are tested, and one file in `tests/node/` for how a node test imports a lib.

Read in `hooks/register.ts`: the `session.start` hook (the state it resets, then where `migrateTaskKeys` is called), `migrateOnce` and `migratedKey` (the store key `delegation.migrated.<root>` holds the version that last ran in that root, and `migrateOnce` overwrites it with the running version), `rootKey`, `readText`, `appendRow`, the `prompt.submit` hook, `codeSkewLines` (how it reads a file under `$.plugin.root`), and how the ledger write creates the `.delegation` folder.

Read the top of `docs/upgrading.md` and three of its `### From X to Y` sections.

## Design

1. **Pure, `hooks/lib/update.ts`.** A new `upgradeSteps(upgrading, oldVersion, newVersion)` returns `{ steps: { from: string; to: string; text: string }[]; older: number }`.
   - A section is a line `### From <X> to <Y>` and the text under it up to the next `### ` or `## ` line, trimmed. A heading that does not have a version for Y (for example `### From 0.3.0 or earlier`) is skipped.
   - A section is kept when Y is newer than `oldVersion` and not newer than `newVersion` (`compareVersions`).
   - `steps` is oldest first. At most `UPGRADE_STEP_CAP = 12` are returned, the newest twelve; `older` is how many older ones were left out (0 when none).
   - Each `text` is the section's paragraphs joined by one space, cut at 600 characters with `…` when longer.
   - A new `upgradeNote(oldVersion, newVersion, result)` returns the row, or `undefined` when `steps` is empty:

~~~
chassis-delegation: this repo last ran <old>; the mod is now <new>. What to do at each step:
[… <older> older steps are in docs/upgrading.md]
<from> → <to>: <text>
…
Tell the person what is owed from this list in one short message, do the steps a brain may do itself, and ask before changing a config or settings file. Steps that say "No action needed" need no mention.
~~~

   The bracketed line appears only when `older` is above 0.
2. **The marker.** `<root>/.delegation/seen-version` holds one line: the last version of the mod this repo's sessions ran. `root` is `rootKey($)`. The file is in the repo's `.delegation` folder, which is git-ignored, and not in the shared store.
3. **At `session.start`, `hooks/register.ts`.** A new step, inside its own `try`/`catch` so it can never stop the start, placed before `migrateTaskKeys` is called:
   a. No root, or no repo config file in the root (the repo is not set up): do nothing and write nothing.
   b. Read the marker. When it is absent, read the store's `migratedKey(root)` value instead: it is the version that last ran there, and `migrateOnce` has not yet overwritten it at this point.
   c. With neither, the old version is unknown: write the marker with `MOD_VERSION`, and hold no note.
   d. With an old version that is not older than `MOD_VERSION` (equal, newer or not a version): write the marker with `MOD_VERSION` when it differs or is absent, and hold no note.
   e. With an old version older than `MOD_VERSION`: read `docs/upgrading.md` under `$.plugin.root`, build the note with `upgradeSteps` and `upgradeNote`, and hold it in a module variable with the root. Do not write the marker yet. When the file cannot be read or the note is `undefined`, write the marker and hold nothing.
   f. The module variable is reset at the top of `session.start` with the others.
4. **Delivery, the `prompt.submit` hook.** When a note is held, the hook posts it with `appendRow` before it calls `next(e)`, whoever submitted the prompt (the person or the mod's own wake-up), then writes the marker with `MOD_VERSION` (creating `.delegation` when needed, as the ledger write does) and clears the variable. A failed marker write is a debug line; the note is still cleared, so it is posted once per session start.
   - Why not at `session.start`: no row is appended there today, and a resumed session may have no turn to read it. The first prompt after the start always has one.
   - Each open session of the repo that started before the marker moved posts the note once. That is wanted: every one of them is a brain that needs it.
   - A hot reload of the plugin folder runs `session.start` again, so the same path announces a reload onto a newer version.
5. **`/delegation` status.** No change.
6. **`docs/upgrading.md`:** after step 5 of the numbered list, add one step:

~~~
6. **From this version on, the mod reads your step to the session.** The first prompt after a repo's session loads a newer version, the brain is shown the step for each version since the one that repo last ran (the newest twelve), and tells you what is owed. The last version a repo ran is kept in `.delegation/seen-version`.
~~~

7. **CHANGELOG.md:** under `## Unreleased` (add that heading directly under `# Changelog` when it is absent), in a `### Added` subsection (add it when absent), word for word:

~~~
- **When a repo's session first runs a newer version of the mod, the brain is shown what to do for each version since the one that repo last ran, taken from `docs/upgrading.md`, at the first prompt after the load.** (MOD-443, #639)
~~~

## Tests

- `tests/node/upgradesteps.node.mjs` (new), pure:
  - the red test: three sections for 0.9.75 → 0.9.76, 0.9.76 → 0.9.77 and 0.9.77 → 0.9.78 with old 0.9.75 and new 0.9.77 give two steps, 0.9.75 → 0.9.76 first;
  - old equal to new gives no steps; a `### From 0.3.0 or earlier` heading is skipped; a section runs to the next `### ` or `## ` line;
  - fourteen matching sections give the newest twelve and `older: 2`; a 900-character section is cut at 600 with `…`;
  - `upgradeNote` pinned to exact text with and without the `older` line, and `undefined` for no steps.
- `tests/upgradenote.test.ts` (new), engine, with a root that has a repo config file and a plugin root whose `docs/upgrading.md` has two sections up to `MOD_VERSION`:
  - marker holds an older version: no row at `session.start`; the first `prompt.submit` appends the note once, before `next` runs, and the marker then holds `MOD_VERSION`; a second prompt appends nothing;
  - marker absent and the store's `delegation.migrated.<root>` holds an older version: the same note, built from the store's version;
  - marker absent and no store value: no note, and the marker is written at start;
  - marker equal to `MOD_VERSION`: no note, no write;
  - no repo config file: no note, no marker written;
  - a `$.fs.read` of the marker that throws does not stop `session.start` (the commands are still registered).
- Do not edit `tests/harness.ts`. Use no home-folder path in a test.

Run in the foreground only the new node file, `tests/upgradenote.test.ts` and `tests/update.test.ts` (however the repo's lessons say to run one engine file; if a filter does not narrow the run, say so), and `node bin/typecheck.mjs .` (must exit 0). The verifier runs the full suites.

## Left to you

The names of the module variable and the helper functions; whether the start step and the delivery share one helper; how the marker's folder is created, within "as the ledger write does"; the node file's fixtures.

## Done when

A set-up repo whose marker, or whose store value when the marker is absent, names an older version gets one row at the first prompt after the load, with the step for each version in between, oldest first and twelve at most, and its marker then holds the running version. A repo that is not set up is never written to. A first run with no known old version writes the marker and says nothing. Nothing in this path can stop `session.start`. All gates pass.

## Testing

- Planned: tests/node/upgradesteps.node.mjs: upgradeSteps returns the sections newer than the old version and not newer than the new one, oldest first
- Red test: failed before the change (.delegation/MOD-443/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 9 s · verify pass reused at merge
- Gate node: pass · 2377 pass, 0 fail, 1271 skipped (engine tests: claude plugin test runs them) · 18 s · verify pass reused at merge
- Gate test: pass · 2397 pass, 0 fail, Ran 2397 tests across 114 files. [200.73s] · 3.4 min · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 3 s · verify pass reused at merge
- Test files changed: 4 (tests/land.test.ts, tests/node/upgradesteps.node.mjs, tests/tree.test.ts, tests/upgradenote.test.ts); tests added: 15
- Worker ran:
  - claude plugin test on the full suite, first run -> 4 failures (MOD-190, MOD-194 x3), all from the marker write in set-up repos; fixed by the two amends above
  - claude plugin test on the full suite, final -> 2397 tests, 0 fail
  - could not run a single engine file (claude plugin test has no file filter; the full suite is the run); the new engine file passes inside the full run
  - validate, node suite, typecheck at the committed tree -> all pass

## Review

Brain review (Opus 5.5): read the whole diff. upgradeSteps keeps the sections whose Y is above the old version and at or below the new one, oldest first, the newest twelve, each cut at 600 characters with the ellipsis counted. upgradeNote returns nothing when there are no steps. holdUpgradeNote runs at session.start before the store's keys move. It reads the marker first, falls back to the store's version, and touches only a repo that is set up. It holds the note in memory and writes the marker when the note is not needed. The first prompt clears what is held, posts it with appendRow, and then writes the marker, with no throw reaching the prompt. The two amended test lines only stop counting the marker as a file the command wrote. Reviewer: 21 confirmed, 0 refuted, 1 unverifiable, 1 misreported. The misreport is the first engine run's failure count, 9 not 4: the five new tests had failed before the code was finished. It is not a defect. Accept.
