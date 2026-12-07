---
id: MOD-578
title: briefTemplate is a repo-file key only: the /config option leaves, the repo key stays
domain: mod
tier: economy
tier_reason: mechanical removal of one manifest entry and table row, every edit named
status: merged
judged: e9b8c40a0feaffaec615703a25d10942c0e6895a
patch: 43710ca817a28d139a94f274126ccba871e6d2b3
issue: 866
fixes: []
scope: [.claude-plugin/plugin.json, hooks/lib/configtable.ts, hooks/lib/configcmd.ts, docs/configuration.md, CHANGELOG.md, tests/node/nobrieftemplateopt.node.mjs, tests/options.test.ts, tests/configcmd.test.ts]
forbid: [hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/regtypes.ts, hooks/lib/init.ts, hooks/lib/configeff.ts, tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, tests/node/configtable.node.mjs]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs tests/node/nobrieftemplateopt.node.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 3
---
## Why

Step 1.9 ruling (entry 40, kept in entry 53): the manifest option leaves and the repo-file key stays, taking the option count from 52 to 51. A brief template belongs to the repo, and the host and user layers add nothing.

## Decided

Read first: the `briefTemplate` entry of `.claude-plugin/plugin.json`; its row in `hooks/lib/configtable.ts`; its `case` in `hooks/lib/configcmd.ts`; `parseUserOptions` and the loop that builds the host and user layers in `hooks/lib/configeff.ts` (both walk the config table only); `REPO_KEYS`, the `briefTemplate` parser case and its `mergeConfig` line in `hooks/lib/repoconfig.ts`; in `tests/node/configtable.node.mjs`, the test that holds `tests/options.test.ts` to one case per manifest field.

1. **What changes.** `briefTemplate` stops being a manifest option. It stays a repo-file key: a repo's `.chassis-delegation.json` may still name a brief template file, and the brief is read from it exactly as today. It can no longer be set from `/config`, the user options file or `/delegation config`.
2. **It leaves** `.claude-plugin/plugin.json` (its entry), `hooks/lib/configtable.ts` (its row) and `hooks/lib/configcmd.ts` (its `case` and the line it returns). The option count goes from 52 to 51.
3. **It stays**, unchanged: `REPO_KEYS`, the parser case and the `mergeConfig` line in `hooks/lib/repoconfig.ts`; the `briefTemplate` field of `Config` in `hooks/lib/regtypes.ts`; every use in `hooks/register.ts`; the `_briefTemplate` and `briefTemplate` lines `hooks/lib/init.ts` writes into a new repo file. It is not added to `RETIRED_REPO_KEYS`.
4. **A user options file that still sets it** gets `briefTemplate: no such option (ignored)` from `parseUserOptions`, as for any name not in the table. Nothing to write for that: it follows from point 2.
5. **Bytes.** `hooks/register.ts` is not changed.

## Docs and changelog (word for word)

`docs/configuration.md`:

- The `briefTemplate` row's last cell, `brief template file.`, becomes `brief template file, an absolute path. Set in the repo file only: \`/delegation config\` does not list it.`
- In the `/delegation config` row, `52 options` becomes `51 options`, and `all 52 at their defaults`, where it is in that row, becomes `all 51 at their defaults`.

`CHANGELOG.md`, under `## Unreleased`, `### Removed`, after the entries that are there:

~~~
- **`briefTemplate` is no longer a `/config` option.** It is still read from the repo file (`.chassis-delegation.json`), as before. Set in the user options file it is reported as `no such option`; set as a `/config` row it is no longer read. (MOD-578, #866)
~~~

## Tests

- `tests/node/nobrieftemplateopt.node.mjs` (new; the red test is here): the manifest `.claude-plugin/plugin.json` names no `briefTemplate` anywhere in its text; the config table of `hooks/lib/configtable.ts` has no row of that name; `REPO_KEYS` of `hooks/lib/repoconfig.ts` includes `'briefTemplate'` and `RETIRED_REPO_KEYS` does not; `parseRepoConfig(JSON.stringify({ briefTemplate: '/tpl/brief.md' }))` is `{ config: { briefTemplate: '/tpl/brief.md' }, errors: [] }`; `parseUserOptions('{"briefTemplate":"/tpl/brief.md"}')` of `hooks/lib/configeff.ts` is `{ options: {}, errors: ['briefTemplate: no such option (ignored)'] }`.
- `tests/options.test.ts`: the test `briefTemplate: a file of your own is the layout of the brief` is deleted (`tests/node/configtable.node.mjs` holds that file to one case per manifest field, and the field leaves the manifest). The repo-file route stays covered by the tests that set `briefTemplate` in the repo file (`tests/brieflocal.test.ts`, `tests/options.test.ts`'s `briefExtra:` and `briefLocal:` cases, among others), which pass unchanged.
- `tests/configcmd.test.ts`: `52` becomes `51` in the test title `all 52 at their defaults` and in the strings `52 options, 0 set` and `52 options, 3 set`, and in `all 52 at their defaults` where it is in an expected string.
- Unchanged and expected to pass: every other test, `tests/node/configtable.node.mjs`, `tests/repoconfig.test.ts` and `tests/init.test.ts` included. If a test not named here fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- An import or a helper left unused by the deleted test goes.
- Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- `briefExtra`, `briefLocal` and `briefDir`: unchanged.
- `/delegation init` and its repo-file template: unchanged (a later card removes `init`).
- The upgrading notes (`docs/upgrading.md`): the release card writes them. `docs/upgrading.md` and `CHANGELOG.md` history below `## Unreleased` still name the option on purpose.

## Done when

- See the card body.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs tests/node/nobrieftemplateopt.node.mjs
- Red test: failed before the change (.delegation/MOD-578/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 16 s
- Gate node: pass · 2833 pass, 0 fail, 1560 skipped (engine tests: claude plugin test runs them) · 30 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 11 s
- Gate test: pass · 2676 pass, 0 fail, Ran 2676 tests across 150 files. [142.58s] · 3.9 min
- Test files changed: 3 (tests/configcmd.test.ts, tests/node/nobrieftemplateopt.node.mjs, tests/options.test.ts); tests added: 6

## Review

Brain review (Opus 5.5): the diff matches the card. briefTemplate leaves the manifest, the config table and the configcmd case; REPO_KEYS, the parser case, mergeConfig, regtypes, register.ts and init.ts are untouched, and RETIRED_REPO_KEYS does not name it. configuration.md row and the 52 to 51 counts carry the card's words; the CHANGELOG Removed entry is word for word. The options.test.ts /config case is deleted; configcmd.test.ts counts move to 51. New node test holds the five assertions. Review 10 confirmed, 1 unverifiable, 1 misreported (the hand-back counted two changed strings in configcmd.test.ts where there are three; the changes themselves are right). Hygiene scan clean.
