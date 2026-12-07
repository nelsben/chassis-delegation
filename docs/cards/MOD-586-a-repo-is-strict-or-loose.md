---
id: MOD-586
title: A repo is strict or loose: rules in the repo file, shown and set by setup
domain: mod
tier: standard
tier_reason: every decision is in the card; config, setup and one tool input
status: merged
judged: b44f08029d8fdf1946586fd2304e9bec0f6bec63
patch: ac41bca006358c83f2bd55578cd511298e596925
issue: 885
fixes: []
scope: [hooks/lib/rules.ts, hooks/lib/repoconfig.ts, hooks/lib/setup.ts, hooks/register.ts, tests/node/rules.node.mjs, tests/repoconfig.test.ts, tests/setup.test.ts, tests/node/setuptarget.node.mjs, tests/node/setuptree.node.mjs, docs/configuration.md, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, .chassis-delegation.json]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

Design section 10 lists rules that are tighter in a strict repo, but nothing says which kind a repo is. This card adds the one switch (the repo file's rules key, read from the repo file only) and lets setup show and set it; the person alone makes a repo loose. No rule reads it yet.

## Decided

Read first: in `hooks/lib/repoconfig.ts`, `REPO_KEYS`, `RepoConfig`, `Effective`, `layerOf` (its `early` case, and its `strict` parameter), `settingsLayer` and `mergeConfig`; `repoFileWith` in `hooks/lib/configeff.ts` and its caller in `hooks/register.ts` (the `/delegation config repo` write); in `hooks/lib/setup.ts`, `SetupProbe`, `setupChecks` and `setupText`; in `hooks/register.ts`, `SETUP_TOOL`, `runSetup`, `gatherSetup` (how `setupGateMap` reads the target root's repo file), the `/delegation setup` branch of the `delegation` command's `command.run` hook and the setup tool's `tool.call` hook; `tests/setup.test.ts` and `tests/repoconfig.test.ts` for the test styles.

**A word that means two things.** `layerOf` already has a parameter named `strict`, meaning "this layer is the repo file, so report every bad value". It has nothing to do with a strict repo. Do not rename it and do not join the two.

1. **The key.** The repo file takes `"rules"`, with the values `"strict"` and `"loose"`. Unset is loose. Any other value adds the error line `rules: needs strict or loose (ignored)` (with the layer's `where` suffix, as the other lines take it) and sets nothing.
2. **Repo file only.** `rules` joins `REPO_KEYS` and gets a `case` in `layerOf`, a field `rules?: 'strict' | 'loose'` in `RepoConfig` and `rules: 'strict' | 'loose'` in `Effective`. `mergeConfig` takes it from the repo layer alone: `repo.rules ?? 'loose'`. A value in the settings layer or the person's layer is not read, and `sources.rules` is `'repo'` when the repo file sets it, else `'default'`. It is not in the manifest and not in the config table, so a person's own options file that sets it already gets `rules: no such option (ignored)` from the existing check, and `/delegation config` neither lists nor sets it.
3. **The library.** A new file, `hooks/lib/rules.ts`, holds the two words, the parser `layerOf` calls, and one function `repoRules(config: { rules?: 'strict' | 'loose' }): 'strict' | 'loose'` (unset is loose). `hooks/register.ts` gains calls only.
4. **The setting is the session repo's.** Nothing reads it in this card; later cards do, and judge a card that names another repo by the session repo's setting.
5. **Setup shows it.** `SetupProbe` gains an optional field holding the target root's own setting (strict, loose, or unset), read from `<root>/.chassis-delegation.json` (the file `setupGateMap` reads). `gatherSetup` always sets it; where that file is missing or is not a JSON object the field says unset. `setupChecks` adds one advice line, the last of its list, only when the field is present:
   - unset: `rules: loose (not set); /delegation setup --strict makes this repo strict`
   - set: `rules: loose` or `rules: strict`
6. **Setup sets it.**
   - The command takes `--strict` or `--loose`, alone or beside `--scaffold`, in any order, before the optional path: `/delegation setup [--scaffold] [--strict|--loose] [path]`. Both `--strict` and `--loose` in one call answer the usage line and do nothing else.
   - The setup tool's schema gains `rules: { type: 'string', enum: ['strict', 'loose'], description: 'strict: also write "rules": "strict" to the repo file. A repo is made loose by the person only' }`. From the tool only `"strict"` is acted on: `"loose"` answers exactly `refused: a repo is made loose by the person: /delegation setup --loose` and nothing is run or written.
   - With a flag, setup runs as always (checks, tree lines, and the scaffold when it would write one), then writes the one key through `repoFileWith` into `<root>/.chassis-delegation.json`, keeping every other key and every `_` note. The `rules:` line of that report then reads `rules: strict (written to .chassis-delegation.json)` (or `loose`).
   - Where that file does not exist after the run (a required check failed and no scaffold was written), nothing is written and the line reads `rules: not written; .chassis-delegation.json does not exist yet (fix the required checks, then run this again)`. Where it exists but is not a JSON object (`repoFileWith` answers undefined), the line reads `rules: not written; .chassis-delegation.json is not a JSON object; fix it first`.
   - The flag applies to the root setup checks: the session's repo, or the path given.
7. **Not behind an `early` name.** A repo that sets nothing is loose, which is how every repo runs today.
8. **Bytes.** `hooks/register.ts` is 707,641 bytes, ceiling 720,000; aim for under 1,500 added. Logic goes in `hooks/lib/rules.ts` and `hooks/lib/setup.ts`.

The command's register call: in its argument hint, `[setup [--scaffold] [path]|` becomes `[setup [--scaffold] [--strict|--loose] [path]|`; the rest of the hint and the description stay to the character. The usage line's `setup [--scaffold]` becomes `setup [--scaffold] [--strict|--loose]`.

## Docs and changelog (word for word)

`docs/configuration.md`: after the `early` row, add

~~~
| `rules` | repo | `loose` | `strict` or `loose`. Set in the repo file only (`/delegation setup --strict` writes it); a person's own options and the host's settings do not read it. A strict repo adds rules that a loose one does not; the guide's Strict and loose section lists them. |
~~~

`docs/guide.md`: a new section directly above `## One-client resources`:

~~~
## Strict and loose

A repo is strict or loose: `"rules": "strict"` or `"rules": "loose"` in `.chassis-delegation.json`; unset is loose. `/delegation setup` says which, and `/delegation setup --strict` writes it. Only the person makes a repo loose, with `/delegation setup --loose`; the setup tool can make a repo strict only.

A strict repo adds rules one at a time, each listed here as it arrives. None yet.
~~~

In the commands table, the `/delegation setup --scaffold [path]` row is unchanged; in the `/delegation setup [path]` row, `` `/delegation setup [path]` `` becomes `` `/delegation setup [--strict|--loose] [path]` `` and in its last cell `(advice lines)` becomes `` (advice lines); `--strict` or `--loose` writes the repo's rules setting ``. In the `mcp__chassis-delegation__setup` row, `` (optional `path` and `scaffold`, `` becomes `` (optional `path`, `scaffold` and `rules: "strict"`, ``.

`CHANGELOG.md`, under `## Unreleased` (add it directly above the newest release heading if it is missing), under `### Added` (add the heading first in that section if it is missing):

~~~
- **A repo is strict or loose.** The repo file takes `"rules": "strict"` or `"rules": "loose"`; unset is loose. `/delegation setup --strict` writes it, and setup's report says which the repo is. Only the person makes a repo loose (`/delegation setup --loose`); the setup tool can make a repo strict only. No rule reads it yet; each rule that is tighter in a strict repo is named here when it arrives. (MOD-586, #885)
~~~

## Tests

- `tests/node/rules.node.mjs` (new; the red test is here), in the runner form of the other node tests: the parser takes `strict` and `loose` and refuses any other value and a non-string; `repoRules({})` is `loose`; `repoRules({ rules: 'strict' })` is `strict`.
- `tests/repoconfig.test.ts`, additions only: a file with `"rules": "strict"` parses with no error line and merges to `strict` with `sources.rules` `'repo'`; `"rules": "tight"` gives the one error line and the parsed config holds no `rules`; `mergeConfig({}, settingsLayer({ rules: 'strict' }).config)` has `rules` `loose` and `sources.rules` `'default'`; the same for a person's layer passed as `mergeConfig`'s third argument.
- `tests/node/setup*.node.mjs` or `tests/setup.test.ts`, additions only: `setupChecks` with the field unset, loose and strict gives the three lines of point 5, last; without the field, no `rules:` line.
- `tests/setup.test.ts` (engine), additions only, in a new describe: a world whose repo file holds a `gateMap` and a `_note` key:
  - `/delegation setup --strict`: the file now holds `"rules": "strict"`, the `gateMap` and the `_note`; the report holds `rules: strict (written to .chassis-delegation.json)`.
  - the setup tool with `rules: "loose"`: the answer is exactly the refusal line of point 6, and the file is unchanged.
  - `/delegation setup --strict --loose`: the usage line, and the file is unchanged.
  - a world with no repo file where a required check fails, `/delegation setup --strict`: no file is written and the report holds the `not written; .chassis-delegation.json does not exist yet` line.
- Every other test passes unchanged: `tests/setup.test.ts`'s whole-report test builds its probe without the new field, and `tests/node/configtable.node.mjs` compares the table's repo list with the `REPO_KEYS` that are in the manifest, which `rules` is not. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The names inside `hooks/lib/rules.ts` other than `repoRules`, and the name and shape of the probe field.
- How the flags are parsed.
- Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- Any rule that reads the setting (3.1-B is the first).
- `issueLink`, `issueMatch`, `landAuto`, `landNudge`: unchanged.
- The mod's own `.chassis-delegation.json`: unchanged (3.1-B sets it strict).
- A guard against an edit of the repo file by hand.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- The repo file's rules key parses as strict or loose, merges from the repo layer only, and setup shows it and sets it as the card's Decided section says
- The docs and changelog edits are made word for word
- The tests named in the card pass, and every other test passes unchanged

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-586/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2863 pass, 0 fail, 1573 skipped (engine tests: claude plugin test runs them) · 11 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2694 pass, 0 fail, Ran 2694 tests across 150 files. [113.23s] · 1.9 min · verify pass reused at merge
- Test files changed: 4 (tests/node/rules.node.mjs, tests/node/setuptarget.node.mjs, tests/repoconfig.test.ts, tests/setup.test.ts); tests added: 23
- Worker ran:
  - grep of the full node suite output for the MOD-586 tests -> all pass; whole-report test, `configtable.node.mjs` and every other test passed unchanged
  - could not run a live `/delegation setup --strict` in a real session (engine tests cover it with the harness world)

## Review

Brain review (Opus 5.5): read the whole diff. rules.ts is pure and small; mergeConfig reads repo.rules only and sources.rules is repo or default; the flag parse takes the three flags in any order before the path, and both strict and loose fall through to the usage line; the tool refuses loose before anything runs; setRules runs on every return path, after the scaffold's own config write. The worker's choices are sound. Two notes for later cards: the guide's commands-table cell holds an unescaped pipe in `[--strict|--loose]`, which splits the cell under GFM (the card's own wording; the next card fixes it to `\|`); a failed write of the repo file in setRules is not caught and would end the setup run with an error rather than a not-written line (a nit, left).
