---
id: MOD-571
title: The maxConcurrentGates option and its gate queue are removed; gates run at once
domain: mod
tier: standard
tier_reason: mechanical removal across fourteen files, every edit named
status: merged
judged: 1d5335ae21003c3284ddc914fa7e35f3cb29b508
patch: 22cff2204fa84633cae4c5b28b4ed68f0aabe7b4
issue: 857
fixes: []
scope: [.claude-plugin/plugin.json, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/lib/repoconfig.ts, hooks/lib/gaterun.ts, hooks/register.ts, docs/configuration.md, CHANGELOG.md, tests/node/nogatecap.node.mjs, tests/node/gatequeue.node.mjs, tests/gatespawn.test.ts, tests/options.test.ts, tests/repoconfig.test.ts, tests/configcmd.test.ts]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

At its default of 0 the option caps nothing, yet it carries a queue, a parser case, a config row and tests. Step 1.9 removes options that only hold a default; the owner said remove it on 2026-12-07.

## Decided

Read first: `MAX_CONCURRENT_GATES`, `REPO_KEYS`, `RETIRED_REPO_KEYS`, the two `maxConcurrentGates` fields, its parser case and its merge line in `hooks/lib/repoconfig.ts`; `gateQueue` in `hooks/lib/gaterun.ts`; in `hooks/register.ts` the config line `maxConcurrentGates: eff.maxConcurrentGates,`, the `gates` constant and its comment, and `spawnGate` (its `acquire` call and the `release()` that ends it); the `maxConcurrentGates` row of `hooks/lib/configtable.ts` and the field in `hooks/lib/regtypes.ts`.

1. **What is fixed.** Gates run at once, with no cap and no line to wait in: what the default 0 did. Nothing can change it.
2. **The option leaves** `.claude-plugin/plugin.json` (its entry), `hooks/lib/configtable.ts` (its row), `hooks/lib/regtypes.ts` (its field) and `hooks/lib/repoconfig.ts` (the field in both types, the name in `REPO_KEYS`, the parser case, the merge line, `MAX_CONCURRENT_GATES` and its comment).
3. **The retired list.** `RETIRED_REPO_KEYS` gains `'maxConcurrentGates'` at its end (eight names). A repo file that still sets the key, with any value, gets no error line and the value is ignored.
4. **The queue goes.** `gateQueue` leaves `hooks/lib/gaterun.ts` and the import list of `hooks/register.ts`. In `hooks/register.ts` the `gates` constant and its comment go; in `spawnGate` the `acquire` line and its `MOD-379` comment go, and so does the `release()` call that the queue needed, with nothing in its place. Every other line of `spawnGate` stays as it is.
5. **Bytes.** `hooks/register.ts` only shrinks.

## Docs and changelog (word for word)

`docs/configuration.md`:

- The `maxConcurrentGates` row is removed.
- In the `/delegation config` row, `53 options` becomes `52 options`, and `all 53 at their defaults`, where it is in that row, becomes `all 52 at their defaults`.

`CHANGELOG.md`, under `## Unreleased`, `### Removed`, after the entries that are there:

~~~
- **The `maxConcurrentGates` option is removed.** Gate commands run at once, as they did with the option at its default of 0. A repo file that still sets the key gets no error line and the value is ignored. A repo that capped its gates now runs them all at once. (MOD-571, #857)
~~~

## Tests

- `tests/node/nogatecap.node.mjs` (new; the red test is here): the manifest `.claude-plugin/plugin.json` names no `maxConcurrentGates` anywhere in its text; the config table of `hooks/lib/configtable.ts` has no row of that name; `RETIRED_REPO_KEYS` ends with `'maxConcurrentGates'`; `parseRepoConfig(JSON.stringify({ gateMap: { test: 'npm test' }, maxConcurrentGates: 2 }))` is `{ config: { gateMap: { test: 'npm test' } }, errors: [] }`, and the same with the value `17`; `hooks/lib/gaterun.ts` has no export named `gateQueue`.
- `tests/node/gatequeue.node.mjs` is deleted whole: it tests only `gateQueue`.
- `tests/gatespawn.test.ts`: the describe `MOD-379: maxConcurrentGates takes 0 to 16, default 0` is deleted; in the describe `MOD-379: two gates started together`, the test `with maxConcurrentGates 1, the second gate starts only after the first ends` is deleted; the test `unset, both gates start together` stays and passes (its helper may lose its `max` parameter; the repo file it writes is then the `gateMap` alone).
- `tests/options.test.ts`: the test `maxConcurrentGates: 17 in the repo file is named in the config errors; the gate still runs` becomes `a repo file that still sets maxConcurrentGates: the gate runs and no error names it`, in the same world: `gateRunOf(w)?.spawned` is true, and `delivered(w) + w.debugLogs.join('\n')` does not contain `maxConcurrentGates`. Its `MOD-379` comment line goes.
- `tests/repoconfig.test.ts`, the `MOD-519 (#743)` test: the repo file of the test also sets `maxConcurrentGates: 4`; `errors` stays `[]` and `config` stays `{ gateMap: { test: 'npm test' } }`; the list expectation ends `…, 'reviewTier', 'reviewEffort', 'maxConcurrentGates']`.
- `tests/configcmd.test.ts`: `53` becomes `52` in the test title `all 53 at their defaults` and in the strings `53 options, 0 set` and `53 options, 3 set`, and in `all 53 at their defaults` where it is in an expected string.
- Unchanged and expected to pass: every other test, `tests/node/configtable.node.mjs` included. If a test not named here fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Whether the `twoAtOnce` helper in `tests/gatespawn.test.ts` keeps its `max` parameter.
- An import or a type left unused by the removals goes.
- Write one `choice:` line in the hand-back for each of these you decided.

## Not in this card

- `gateTimeoutMinutes`, `gateMap`, the engine lock and its waited line: unchanged.
- The upgrading notes (`docs/upgrading.md`): the release card writes them. `docs/upgrading.md` and `CHANGELOG.md` history below `## Unreleased` still name the option on purpose.

## Done when

- maxConcurrentGates is gone from .claude-plugin/plugin.json, hooks/lib/configtable.ts, hooks/lib/regtypes.ts and hooks/lib/repoconfig.ts, and RETIRED_REPO_KEYS ends with it
- gateQueue is gone from hooks/lib/gaterun.ts and hooks/register.ts, and spawnGate otherwise unchanged
- tests/node/nogatecap.node.mjs passes
- The tests named in the card are deleted or changed as the card says, and no other existing test is deleted, weakened or inverted
- docs/configuration.md and CHANGELOG.md carry the text of the card word for word
- hooks/register.ts bytes before and after are stated in the hand-back
- The gates pass: validate, node, typecheck, test

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-571/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 16 s
- Gate node: pass · 2806 pass, 0 fail, 1549 skipped (engine tests: claude plugin test runs them) · 30 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 11 s
- Gate test: pass · 2665 pass, 0 fail, Ran 2665 tests across 150 files. [150.46s] · 4.3 min
- Test files changed: 6 (tests/configcmd.test.ts, tests/gatespawn.test.ts, tests/node/gatequeue.node.mjs, tests/node/nogatecap.node.mjs, tests/options.test.ts, tests/repoconfig.test.ts); tests added: 7

## Review

Brain review (Opus 5.5): the diff matches the card. The option leaves the manifest, table, regtypes and repoconfig; RETIRED_REPO_KEYS ends with it; gateQueue, the gates constant, the acquire line and the release call are gone and spawnGate is otherwise unchanged. Tests deleted and changed exactly as named; nogatecap node test new. register.ts 706,515 to 706,131 bytes. Review 24 confirmed, 0 unverifiable, 0 misreported. Hygiene scan clean.
