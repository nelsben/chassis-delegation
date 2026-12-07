---
id: MOD-544
title: The repo file gains an early list: names of behaviours that are on in that repo only
domain: mod
tier: standard
status: merged
issue: 782
scope: [hooks/lib/early.ts, hooks/lib/repoconfig.ts, hooks/lib/regtypes.ts, hooks/register.ts, tests/node/early.node.mjs, tests/repoconfig.test.ts, docs/configuration.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/lib/configtable.ts, hooks/lib/configeff.ts, hooks/lib/update.ts, hooks/templates/**, .chassis-delegation.json]
red_test: tests/node/early.node.mjs: an early list of reportAsk and nope parses to reportAsk only, with one error that names nope
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

Three coming behaviours act unasked (an ask for a missing report, a verify run from git, a resume the mod sends), so each starts in one repo before it is on everywhere. The mod has no way to say which repo, and an option per behaviour would grow the option list each time. One repo-file key that holds a list of names does it once.

## Decided

- One repo-file key, `early`: a list of names. It is taken as an array or a comma string and travels exactly as `finishSkip` does: it is added to `REPO_KEYS`, to the `RepoConfig` type (`early?: string[]`), to the `Effective` type and `mergeConfig` (`early: string[]`, default `[]`), to the `Config` type in `hooks/lib/regtypes.ts`, and to the loaded config in `hooks/register.ts` (one line beside `finishSkip: eff.finishSkip`). Follow `finishSkip` at each of those places.
- It is not a manifest option and gets no `/config` row. `finishSkip` is already such a key: it is in `REPO_KEYS` and not in `.claude-plugin/plugin.json` nor in the config table.
- A new pure file, `hooks/lib/early.ts`, holds:
  - the names the mod knows: `['reportAsk']`;
  - the names it has retired: an empty list;
  - the parsing function, which takes the raw value, the error list and the `where` text as the other list parsers of `hooks/lib/repoconfig.ts` do, plus the known and the retired lists as parameters that default to the two above. Name by name: a known name is kept; a retired name is dropped with no line; any other name is dropped with one error, `early<where>: "<name>" is not a known name (ignored)`. A name is trimmed; an empty one is skipped; a repeat is kept once. A value that is neither an array of strings nor a string gives one error, `early<where>: needs a list of names (ignored)`, and no list;
  - `earlyOn(config, name)`: whether the loaded config's `early` holds the name. It takes any object with an optional `early` list, so both the effective config and the loaded one fit.
- `hooks/lib/repoconfig.ts` calls the parsing function from its `case 'early'`. An empty list from the repo file is kept as `finishSkip`'s is.
- Unset or empty means nothing is on. That is the default in every repo.
- Nothing reads `earlyOn('reportAsk')` yet: the card that builds that behaviour does. A later card that makes a behaviour unconditional moves its name from the known list to the retired list, so a repo file that still names it gets no error.
- Errors are shown the way other repo-file errors are (the toast and the debug line the loader already writes). No new way of showing one.
- Setup's scaffold does not write the key, and this repo's own config file is not edited.
- `docs/configuration.md`, one new row in the options table, after the `finishSkip` row:

```
| `early` | repo | `[]` | names of behaviours that are shipped but not yet on everywhere. A behaviour of that kind runs only in a repo whose file names it; an unknown name is reported and ignored. Known names: `reportAsk` (no behaviour reads it yet). |
```

- `CHANGELOG.md`, under `## Unreleased`, `### Added`:

```
- **`early` in the repo file.** A list of names of behaviours that are shipped but not yet on everywhere. A behaviour of that kind runs only in a repo whose file names it. The list is empty by default and no name is needed for anything the mod did before. (MOD-544, #782)
```

## Left to you

- The names of the two lists and of the parsing function in `hooks/lib/early.ts`.
- Whether `hooks/lib/early.ts` imports anything from `hooks/lib/repoconfig.ts` (it must not make an import cycle that the typecheck or the node suite trips on; the simplest is that it imports nothing).
- `.claude-plugin/plugin.json`, `hooks/lib/configtable.ts`, `hooks/lib/configeff.ts` and `hooks/lib/update.ts` are forbidden on purpose: the key must not need them. If the typecheck or a test shows that one of them has to change, stop and send an amend that says which line.

## Not in this card

- No behaviour behind `reportAsk`.
- No `/delegation config` row and no line in setup's report.
- No change to how repo-file errors are shown.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 90 seconds).

## Done when

- The red test passes. `tests/node/early.node.mjs` calls `parseRepoConfig` with `{"early": ["reportAsk", "nope"]}` and finds `config.early` equal to `['reportAsk']` and exactly one error, `early: "nope" is not a known name (ignored)` (with the layer's `where` text where other errors carry it).
- The same file: the comma string `"reportAsk, nope"` gives the same config and the same error as the array.
- The same file: a name in the retired list (the test passes its own known and retired lists to the parsing function of `hooks/lib/early.ts`) gives no error and is not kept.
- The same file: `earlyOn` says `false` for `reportAsk` on a config with no `early`, on one with an empty list, and `true` on one whose list holds it; `mergeConfig({}, {}).early` is `[]`.
- `tests/repoconfig.test.ts` gains one test: a repo file with `early` gives an effective config whose `early` holds the known names. It changes only by additions.
- `docs/configuration.md`: the options table has one new row, `early`, scope `repo`, default `[]`, with the sentence under Decided. No other line of that file changes.
- No manifest option and no `/config` row is added: `.claude-plugin/plugin.json` and `hooks/lib/configtable.ts` are unchanged, and `tests/node/configtable.node.mjs` passes unchanged. Setup's scaffold does not write the key.
- `CHANGELOG.md` holds the entry under Decided, under `## Unreleased`, `### Added`. No other line of that file changes.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 100 bytes (the one line that copies the list into the loaded config).

## Testing

- Planned: tests/node/early.node.mjs: an early list of reportAsk and nope parses to reportAsk only, with one error that names nope
- Red test: failed before the change (.delegation/MOD-544/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2604 pass, 0 fail, 1373 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2487 pass, 0 fail, Ran 2487 tests across 134 files. [94.59s] · 1.6 min · verify pass reused at merge
- Test files changed: 2 (tests/node/early.node.mjs, tests/repoconfig.test.ts); tests added: 6
- Worker ran:
  - `node bin/typecheck.mjs .` -> exit 0
  - `claude plugin validate` -> passed

## Review

Brain review (Fable 5.2): read every added line of the eight files. The `early` key travels the way `finishSkip` does (REPO_KEYS, RepoConfig, Effective, mergeConfig default [], regtypes Config, one line in register.ts). hooks/lib/early.ts is pure and imports nothing: EARLY_KNOWN holds `reportAsk`, EARLY_RETIRED is empty, parseEarly takes an array or a comma string, trims, skips empties, keeps a repeat once, drops a retired name silently and reports an unknown one. The worker's choice that a list with a non-string entry is refused whole is accepted. The manifest and configtable.ts are untouched. register.ts grows 24 bytes (678,062 to 678,086). Reviewer: 12 confirmed, 0 refuted, 1 unverifiable (a run count). One attempt.
