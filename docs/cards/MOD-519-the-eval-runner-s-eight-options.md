---
id: MOD-519
title: The eval runner's eight options and three repo-file keys are removed, and a repo file that still sets them loads with no error line
domain: mod
tier: standard
status: merged
issue: 743
scope: [.claude-plugin/plugin.json, hooks/register.ts, hooks/lib/configtable.ts, hooks/lib/configcmd.ts, hooks/lib/repoconfig.ts, hooks/lib/init.ts, hooks/lib/update.ts, docs/configuration.md, docs/spend.md, CHANGELOG.md, tests/options.test.ts, tests/configcmd.test.ts, tests/repoconfig.test.ts, tests/init.test.ts, tests/update.test.ts, tests/node/configtable.node.mjs]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .chassis-delegation.json, .claude-plugin/types/**, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: tests/repoconfig.test.ts: a repo file that sets evalCommand, autoEval and evalLiveCommand parses in strict mode with no error line, and the parsed config has none of the three fields
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #743, and it completes #691. After MOD-518 nothing starts an eval runner, and the mod still lists eight options and accepts three repo-file keys that nothing reads. The setup scaffold still writes eval lines into every new config file, and the update command still adds `autoEval` to an older one.

## Decided

- `autoEval`, `evalCommand`, `evalIdleMinutes`, `evalAgent`, `evalLive`, `evalLiveCommand`, `evalLiveMaxUsd` and `sessionUsdCap` leave the manifest, the config table, the config command (with any doc comment that names them), and the options type and its parse lines in `hooks/register.ts`.
- The config group `evals` has no rows left, so the group leaves.
- `evalCommand`, `autoEval` and `evalLiveCommand` leave the repo-file key list (`REPO_KEYS`), both config types, their parse cases, the pick of the effective value, and the comment at the top of `hooks/lib/repoconfig.ts` where it uses `autoEval` as its example (reword it with another key).
- The repo-file parser reports a key it does not know as "unknown key (ignored)" in strict mode, and all three keys are in config files everywhere because the scaffold wrote them. So `hooks/lib/repoconfig.ts` gains a small exported list, `RETIRED_REPO_KEYS`, holding the three names, with a doc comment naming this card. The parser skips a key in it with no line. A note key (one that starts with `_`) is already skipped.
- The scaffold in `hooks/lib/init.ts` loses its four lines: `_evalCommand`, `evalCommand`, `evalLiveCommand`, `autoEval`.
- The update command in `hooks/lib/update.ts` loses its note for `autoEval` and its default for it. It does not delete retired keys from a file; the person may.
- A value still set in a person's settings is ignored by the platform, because the option is no longer in the manifest. The mod adds no message.
- This repo's own config file is not edited. Its lines become retired keys and are skipped.
- `CHANGELOG.md`: in the existing line that begins "**The eval runner is gone.**", the bracket `(MOD-518, #742)` becomes `(MOD-518, MOD-519, #742, #743)`. Nothing else in the file changes.

## Left to you

- The order of the deletions.
- Which tests pin a count or a list of options or repo keys. A test file outside scope that pins one is asked for with a `scope+=` line.
- Whether the settings layer needs a change beyond dropping the three keys.

## Not in this card

- The dashboard, the status tool, the compaction state, the metrics and the three store keys (the next card).
- `autoEval: false` in the options of tests about something else (the last card).
- `pauseCap` and the other spend caps.

`claude plugin test` takes a folder, not one file: run the whole engine suite in the foreground (about 90 seconds), once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- `tests/node/configtable.node.mjs` no longer holds the `RUNNER_GONE` list MOD-518 added: the test "tests/options.test.ts has one case per manifest field" checks every manifest field again, with no field skipped.
- The red test passes.
- No file under `hooks/`, and not `.claude-plugin/plugin.json`, names `autoEval`, `evalCommand`, `evalIdleMinutes`, `evalAgent`, `evalLive`, `evalLiveCommand`, `evalLiveMaxUsd` or `sessionUsdCap`, except the list `RETIRED_REPO_KEYS` in `hooks/lib/repoconfig.ts` and its doc comment.
- `/delegation config autoEval on` answers with the existing no-option text, and `/delegation config evals` answers as it does for any group it does not know.
- `/delegation init` in a repo with no config file writes one with none of `_evalCommand`, `evalCommand`, `evalLiveCommand` or `autoEval`.
- `/delegation update` on a config file without `autoEval` does not add it, and deletes nothing from a file that still holds a retired key.
- In `docs/configuration.md` the eight rows and the word `evals` in the list of groups are gone. In `docs/spend.md` the `sessionUsdCap` and `evalLiveMaxUsd` rows of the caps table are gone, with any sentence that names the live eval. Past upgrade steps in `docs/upgrading.md` are history and stay as they are.
- Each pinned count or list of options in a test goes down by eight, and of repo-file keys by three.
- No existing test is deleted, weakened or inverted except the tests of the eight options and three keys, which are deleted and named in the hand-back.
- The CHANGELOG's eval runner line has this card's id and issue added inside its bracket, and no other change.
- The hand-back states the size of `hooks/register.ts` in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/repoconfig.test.ts: a repo file that sets evalCommand, autoEval and evalLiveCommand parses in strict mode with no error line, and the parsed config has none of the three fields
- Red test: failed before the change (.delegation/MOD-519/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2494 pass, 0 fail, 1290 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2402 pass, 0 fail, Ran 2402 tests across 131 files. [92.50s] · 1.5 min · verify pass reused at merge
- Test files changed: 5 (tests/configcmd.test.ts, tests/init.test.ts, tests/node/configtable.node.mjs, tests/repoconfig.test.ts, tests/update.test.ts); tests added: 4
- Worker ran:
  - `grep` of `hooks/` and the manifest for the eight names -> only the `RETIRED_REPO_KEYS` list matches.
  - node suite, typecheck, validate and the engine suite -> all green. The first engine run failed only on the two pinned 73 counts in `tests/configcmd.test.ts`, fi

## Review

Brain review (Fable 5.2): read the stat, every changed line in hooks/register.ts (eight Config fields and eight parse lines out, the status line loses its eval tail) and the added lines in hooks/lib/repoconfig.ts (`RETIRED_REPO_KEYS`, the strict parser's skip). The skip list MOD-518 left in tests/node/configtable.node.mjs is gone. Review: 21 confirmed, 0 refuted, 2 unverifiable, 1 misreported (a line number in a document, content right). hooks/register.ts 706,856 to 706,195 bytes. This card completes the work of the superseded live-eval card (#691).
