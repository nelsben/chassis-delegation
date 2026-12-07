---
id: MOD-470
title: "The mod starts a dispatched worker itself by default, and the ready fallback never starts a worker outside the mod's hooks"
domain: mod
tier: standard
tier_reason: wide card that changes a default and who starts a worker; not an exploratory draw
status: merged
issue: 669
scope: [hooks/lib/scheduler.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/register.ts, .claude-plugin/plugin.json, docs/configuration.md, docs/contracts.md, docs/alignment.md, docs/guide.md, CHANGELOG.md, tests/node/fallbackhooks.node.mjs, tests/node/configtable.node.mjs, tests/node/reviewspawn.node.mjs, tests/scheduler.test.ts, tests/hooks3-workers.test.ts, tests/workerspawn.test.ts, tests/options.test.ts]
forbid: [hooks/lib/reviewspawn.ts, hooks/lib/version.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/configeff.ts, hooks/lib/configcmd.ts, hooks/templates/**, hooks/types/**, bin/**, README.md, docs/upgrading.md, .claude-plugin/types/**, .chassis-delegation.json, docs/cards/**, docs/spikes/**, tests/harness.ts, tests/node/regsize.node.mjs]
red_test: "tests/node/fallbackhooks.node.mjs: fallbackKindOn('worktree', false) gives 'unhooked', fallbackKindOn('worktree', true) gives 'worktree', and here, none and unknown come back unchanged either way"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Decided

The owner's yes, 7 December 2026: row A1 and row B1. Build those two rows and nothing else.

The read (7 December 2026; attempts since the first start by the mod, 29 November 2026; counted from the ledgers' spawn rows by `startedBy`):

| Starter | Attempts | First attempt consistent (exploring attempts left out) | With exploring attempts | No verdict |
| --- | --- | --- | --- | --- |
| the mod | 63 | 43 of 51 (84%) | 53 of 63 (84%) | 0 |
| the brain | 197 | 150 of 170 (88%) | 162 of 189 (86%) | 0 |

- Every attempt the mod started is in this repo; the attempts the brain started are in three other repos.
- No ledger row records a refused start by the mod or a fallback start.
- Brain usd per card could not be compared over the same weeks: the brain's running total did not move across many of the merged cards (issue #810).
- Row A1 holds on the count (63 attempts, 20 needed), the rate (84% against 88%, within 5 points) and the verdicts (none missing). Its cost line could not be read; the owner chose A1 knowing the numbers above.

Run this card before MOD-473 if both are queued: MOD-473 removes what row B1 adds.

## Why

Issue #669. Two things about who starts a worker are still provisional.

**workerSpawn.** With `workerSpawn: mod` the mod starts a dispatched worktree worker itself, so the brain does not spend a turn making the Agent call. It has been a trial setting in this repo only. The read says whether it becomes the default, a recommendation, or stays as it is.

**The ready fallback.** A ready worktree row the brain leaves unclaimed for `readyFallbackMinutes` (default 10) is started by the mod. Below Claude Code 2.1.332 that worker runs outside the mod's hooks: no git guard, no effort setting, and a cost known only at its end, so the spend ceiling cannot act while it runs. `docs/alignment.md` lists this as the one default-on path where the mod drops its own enforcement. From 2.1.332 the hooks reach such a worker (MOD-440).

## Before you start

Read these:
- In `hooks/lib/scheduler.ts`: `DEFAULT_READY_FALLBACK_MINUTES`, `parseReadyFallbackMinutes`, `FallbackKind`, `fallbackKind`, `NEVER_STARTS`, `readyWaitLine` and `fallbackRow`.
- In `hooks/register.ts`: `queuedKind` and every call to it, `fallbackCheck`, `selfSpawnReady`, `readyRows`, `engineVersionOnce`, `workerByMod`, and the comment block above `selfSpawnReady` and the one above `spawnSelf`'s caller notes that names 2.1.332.
- In `hooks/lib/repoconfig.ts`: the `workerSpawn` parse case and `workerSpawn: pick('workerSpawn', 'brain')`. The parse keeps `brain` only on its `strict` branch (the repo file, and the value the config command writes); a `brain` that arrives through the session's options is dropped as "not set".
- In `tests/node/configtable.node.mjs`: the test whose title starts `MOD-73:` and its `resolved` map, which lists the options whose built-in default differs from the manifest's (`review` is there since MOD-469).
- The `workerSpawn` and `readyFallbackMinutes` rows in `hooks/lib/configtable.ts`, `.claude-plugin/plugin.json` and `docs/configuration.md`.
- `docs/contracts.md`, section `Spawn and the queue`: the paragraph that starts `A ready worktree row unclaimed`.
- `docs/alignment.md`: the first bullet under `## Where it differs`.
- `docs/guide.md`: the paragraph that starts `The same choice exists for the worker`.
- `tests/workerspawn.test.ts`: how a test sets the engine version (`on('session.version' …)`), and the test named `the fallback row at 2.1.332 says its hand-back wakes this session`.
- `tests/hooks3-workers.test.ts`: the four fallback tests named under Tests.
- `## Decided` above. Build only the rows it names.

## Design

### Table A: workerSpawn

| Row | The read says | What changes |
| --- | --- | --- |
| A1 | At least 20 attempts started by the mod. Their first-attempt consistent rate is within 5 points of brain-started attempts over the same weeks, every one has a verdict, and brain usd per card is not higher. | The built-in default becomes `mod`. |

**A1.**
1. `hooks/lib/repoconfig.ts`: `workerSpawn: pick('workerSpawn', 'mod')`. The parse case is unchanged: `brain` in `/config` still means "not set here", so the one way back to the brain's call is `"workerSpawn": "brain"` in the repo file. Update the doc comments that say `brain (default)`.
2. `hooks/lib/configtable.ts`: the `workerSpawn` row's text becomes `'Who starts a dispatched worker: mod (default, on Claude Code 2.1.332 or later) or brain'` and its default `'mod'`.
3. `.claude-plugin/plugin.json`, the `workerSpawn` description only (its `default` stays `brain`), word for word:

~~~
Who starts a dispatched worker. mod (the default): on Claude Code 2.1.332 or later a real dispatch of a worktree card starts the worker itself and answers with its agent id; repo=here, repo=none, a dry run, a queued card, an older engine, an unreadable version or a refused start keep the Agent call. brain: dispatch prints the worker's Agent call for the brain to make. brain here means not set; to keep the brain's call, put "workerSpawn": "brain" in the repo file (.chassis-delegation.json)
~~~

4. `docs/configuration.md`, the `workerSpawn` row: the default cell becomes `` `mod` ``, and the sentence `` `brain` puts the worker's Agent call in dispatch's answer for the brain to make. `` gains, directly after it: `` Set it in the repo file; `brain` in `/config` means "not set here". ``
5. `docs/guide.md`, the paragraph that starts `The same choice exists for the worker`: `` With `workerSpawn: brain` (the default) `` becomes `` With `workerSpawn: brain` ``, and `` With `workerSpawn: mod`, on Claude Code 2.1.332 or later, `` becomes `` With `workerSpawn: mod` (the default), on Claude Code 2.1.332 or later, ``.
6. The two doc comments on `workerSpawn` say the mod is the default: in `hooks/lib/regtypes.ts` (`the brain (default) or the mod`) and in `hooks/lib/repoconfig.ts` (`brain (default) or mod`). The `reviewSpawn` comments beside them do not change.
7. The existing tests this changes are listed under Tests, by name. `.claude-plugin/plugin.json` is JSON: the double quotes inside the description are escaped there.
8. **CHANGELOG.md**, under `## Unreleased`, `### Changed`, word for word:

~~~
- **The mod starts a dispatched worker itself by default.** `workerSpawn` now defaults to `mod` on Claude Code 2.1.332 or later; an older engine keeps the brain's Agent call. Put `"workerSpawn": "brain"` in the repo file for the old behaviour. (MOD-470, #669)
~~~

### Table B: the ready fallback

| Row | Chosen when | What changes |
| --- | --- | --- |
| B1 | The owner wants the fallback kept where it is safe. Recommended. | The fallback starts a row only where the mod's hooks reach the worker (Claude Code 2.1.332 or later). On an older engine the row waits for the brain. |

**B1.**
1. `hooks/lib/scheduler.ts`:
   - `FallbackKind` gains `'unhooked'`.
   - New pure function `fallbackKindOn(kind: FallbackKind, inHooks: boolean): FallbackKind`: `'unhooked'` when `kind` is `'worktree'` and `inHooks` is false; otherwise `kind`.
   - `NEVER_STARTS` gains, word for word: `unhooked: 'this Claude Code is older than 2.1.332, where a worker the mod starts runs outside its hooks, so the mod does not start it'`.
   - `fallbackRow` loses its `inHooks` parameter and always ends `Its hand-back wakes this session.` The sentence about running outside the mod's hooks goes. Update its doc comment.
2. `hooks/register.ts`:
   - `queuedKind` returns `fallbackKindOn(<today's result>, engineAtLeast(await engineVersionOnce($), REVIEW_SPAWN_MIN))`. Every caller then treats an `unhooked` row as it treats `here` and `none`: `fallbackCheck` skips it, and the ready line says how long it waited and why. `readyRows` is unchanged in effect: it asks for `'worktree'` only under `workerByMod`, which already needs the same engine.
   - In `fallbackCheck`, the debug line for a skipped row says, for `unhooked`: `` ready <label> waited past readyFallbackMinutes; this engine is below 2.1.332, so the mod does not start it ``.
   - `selfSpawnReady` no longer reads the engine version and passes no `inHooks`.
   - The two comment blocks that describe a fallback worker below 2.1.332 say what is true now: below 2.1.332 the fallback starts nothing.
3. `.claude-plugin/plugin.json`, the `readyFallbackMinutes` description only, word for word:

~~~
A queued row the mod said ready: for that the brain has not spawned after this many minutes is started by the mod itself, but only a worktree brief (repo=here and repo=none always wait for the brain, and the ready line says how long), and only on Claude Code 2.1.332 or later, where the mod's hooks reach a worker it starts; on an older engine the row waits for the brain. With workerSpawn mod (the default) a ready worktree row is started at once, not after this wait. 0 = off
~~~

4. `docs/configuration.md`, the `readyFallbackMinutes` row's text becomes, word for word:

~~~
minutes a `ready:` row waits before the mod starts it itself, on Claude Code 2.1.332 or later; on an older engine the row waits for the brain, because the mod's hooks would not reach the worker. `0` = off. With `workerSpawn: mod` (the default) a ready worktree row is started at once, so this wait applies where the repo file says `"workerSpawn": "brain"`.
~~~

5. `docs/contracts.md`: in the paragraph that starts `A ready worktree row unclaimed`, the sentence from `Below Claude Code 2.1.332 that worker runs` to `from 2.1.332 the hooks reach it.` becomes, word for word:

~~~
The fallback starts a row only on Claude Code 2.1.332 or later, where the mod's hooks reach the worker; on an older engine the row waits for the brain, and its ready line says how long.
~~~

6. `docs/alignment.md`: remove the first bullet under `## Where it differs` (the one that starts `**The ready fallback starts workers outside the mod's hooks`), whole, down to the line before the next bullet. The difference is closed.
7. **CHANGELOG.md**, under `## Unreleased`, `### Changed`, word for word:

~~~
- **The ready fallback never starts a worker outside the mod's hooks.** Below Claude Code 2.1.332 a ready row left unclaimed now waits for the brain, and its ready line says why; from 2.1.332 the fallback works as before. (MOD-470, #669)
~~~

Both CHANGELOG lines go in, A's first. `### Changed` exists. No other line of `CHANGELOG.md` changes.

## Tests

Since row A1, a ready worktree row on Claude Code 2.1.332 or later is started by the mod at once. The fallback (the start after `readyFallbackMinutes`) is therefore reached only where the engine is 2.1.332 or later and the repo says `"workerSpawn": "brain"`. A test of the fallback needs both.

New:
- `tests/node/fallbackhooks.node.mjs` (new): the red test; `readyWaitLine('T-9', 'T-9', 12, 'unhooked')` ends with the `unhooked` text; `fallbackRow` ends `Its hand-back wakes this session.` and never says `outside the mod's hooks`.
- `tests/workerspawn.test.ts`, one engine test for A1: with no `workerSpawn` set anywhere, at 2.1.332, a real dispatch of a worktree card answers `4. started` with an agent id.
- `tests/workerspawn.test.ts`, one engine test for B1: with no engine version set and `readyFallbackMinutes` 1, a ready worktree row left unclaimed for more than a minute starts no worker and posts no fallback row, and its ready line in the state ends with the `unhooked` text.

Existing tests that change (each keeps what it asserts unless said):
- `tests/node/configtable.node.mjs`, the `MOD-73:` test: the `resolved` map gains `workerSpawn: 'mod'`.
- `tests/node/reviewspawn.node.mjs`, `resolves to brain by default` (in `MOD-439: the workerSpawn repo key`): it expects `mod`, and its title says so.
- `tests/scheduler.test.ts`: `the row after a fallback spawn says it ran outside the mod hooks and what that costs` and `with inHooks the row ends Its hand-back wakes this session. and does not say it runs outside the hooks` become one test of the single form. `the wait line keeps the ready line and says how long and why the mod does not start it` gains the `unhooked` case. One test is added for `fallbackKindOn` beside the `fallbackKind` test.
- `tests/workerspawn.test.ts`: `brain at 2.1.332: the verdict row carries today's ready line and nothing is started before readyFallbackMinutes` and `the fallback row at 2.1.332 says its hand-back wakes this session` pass `brain` through the options, which no longer says brain. Each says brain the way the test `brain at 2.1.332: the dispatch answers with the spawn block` in the same file does (`set($, 'workerSpawn', 'brain')`).
- `tests/hooks3-workers.test.ts`, four tests set no engine version and rely on the fallback starting a worker: the one whose title starts `readyFallbackMinutes 1: a ready worktree row left unclaimed is self-spawned`, `the fallback spawn is the whole decision: tier, budget and slot are taken, ...`, `readyFallbackMinutes defaults to 10`, and the one whose title starts `a fallback spawn the engine refuses starts nothing`. Each sets the engine version to 2.1.332 the way `tests/workerspawn.test.ts` does and says `"workerSpawn": "brain"` for its repo. The first one's row now ends `Its hand-back wakes this session.`; its title and its search for the row say that in place of `outside the mod's hooks`.
- `tests/options.test.ts`, `readyFallbackMinutes: 1 starts a waiting task itself after a minute (the built-in 10)`: the same two settings.

No other existing test changes. If another test fails, stop and send an amend that names the test and its file: do not change it.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .` (it also type-checks the tests, so a leftover `inHooks` argument fails it), then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms).

## Left to you

- How each changed test says `"workerSpawn": "brain"` for its repo: the `set` helper of `tests/workerspawn.test.ts`, or a line in the world's repo config file. If `set($, 'workerSpawn', 'brain')` does not keep brain under the new default, write the line into the repo config file and say so in the hand-back.
- The wording of the changed test titles.
- The new node test file's helper names.

## Not in this card

- `reviewSpawn`, its default and this repo's trial line for it.
- Removing the engine version checks (`engineVersionOnce`, `workerByModOn`): MOD-473, after the engine floor.
- A scorecard column for `startedBy`.
- The upgrading paragraph: the release card carries it.
- `hooks/lib/configeff.ts` and `hooks/lib/configcmd.ts`: how a `/config` value is counted and written does not change. `brain` chosen in `/config` means "not set", and the manifest's description says so.
- This repo's own `.chassis-delegation.json`.

## Done when

- The red test passes, and `tests/node/fallbackhooks.node.mjs` holds the three checks named under Tests.
- `workerSpawn` defaults to `mod`: `hooks/lib/repoconfig.ts`, the row in `hooks/lib/configtable.ts`, the description in `.claude-plugin/plugin.json` (its `default` stays `brain`), `docs/configuration.md` and `docs/guide.md` hold the texts given under A1, and the two doc comments say the mod is the default.
- With no `workerSpawn` set, at 2.1.332, a real dispatch of a worktree card is started by the mod; with `"workerSpawn": "brain"` for the repo it answers with the spawn block. A test shows each (the second exists).
- On an engine below 2.1.332, or one whose version cannot be read, the fallback starts nothing and the ready line says why; at 2.1.332 with `"workerSpawn": "brain"` it starts the row as today and the row ends `Its hand-back wakes this session.` A test shows each.
- `hooks/lib/scheduler.ts`, `hooks/register.ts`, `.claude-plugin/plugin.json`, `docs/configuration.md`, `docs/contracts.md` and `docs/alignment.md` hold what B1 gives. No doc under `docs/` (outside `docs/cards/` and `docs/spikes/`) says a worker the mod starts runs outside the mod's hooks.
- `CHANGELOG.md` holds the two lines under `## Unreleased`, `### Changed`, A1's first. No other line of that file changes.
- No existing test is deleted, weakened or inverted except the ones this card names under Tests.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 600 bytes.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/fallbackhooks.node.mjs: fallbackKindOn('worktree', false) gives 'unhooked', fallbackKindOn('worktree', true) gives 'worktree', and here, none and unknown come back unchanged either way
- Red test: failed before the change (.delegation/MOD-470/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2747 pass, 0 fail, 1547 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2671 pass, 0 fail, Ran 2671 tests across 146 files. [106.45s] · 1.8 min · verify pass reused at merge
- Test files changed: 7 (tests/hooks3-workers.test.ts, tests/node/configtable.node.mjs, tests/node/fallbackhooks.node.mjs, tests/node/reviewspawn.node.mjs, tests/options.test.ts, tests/scheduler.test.ts, tests/workerspawn.test.ts); tests added: 13
- Worker ran:
  - hand-compared the `plugin.json` descriptions to the card's text, and parsed the JSON after the edit -> valid, `workerSpawn` default still `brain`.
  - grepped `docs/` outside `cards/` and `spikes/` for "outside the mod's hooks" -> no match. `docs/contracts.md` line 86 still says "a subagent a plugin starts its

## Review

Brain review (Fable 5.2): read every changed line of hooks/, docs/, CHANGELOG.md and the manifest at 062bb96. Rows A1 and B1 as the owner chose on 7 December 2026, and nothing else. A1: the built-in workerSpawn default is mod in hooks/lib/repoconfig.ts, the config table row, the manifest description (its default stays brain, and brain there means not set), docs/configuration.md and docs/guide.md, and the two doc comments. B1: FallbackKind gains unhooked and fallbackKindOn turns a worktree row into it where the engine is below 2.1.332 or unreadable; queuedKind applies it once, so the fallback check, the ready rows and the ready line all see it; fallbackRow has one form; selfSpawnReady reads no version; the alignment bullet is removed whole. The nine named tests changed as the card says, three files gained the new tests, and no other test changed. One Sonnet attempt; review 22 confirmed, none refuted, 1 unverifiable (how the engine suite was run), 1 misreported: docs/contracts.md still holds an unqualified sentence that a subagent a plugin starts itself runs outside that plugin's hooks; the card did not name it and the Done-when is met; it goes into a later docs card. Gates: validate 0, node 2747, typecheck 0, engine 2671. hooks/register.ts 702,128 to 702,347 bytes.
