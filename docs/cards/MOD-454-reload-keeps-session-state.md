---
id: MOD-454
title: "A plugin reload keeps the mod's held wakes, usage-limit hold, effort nudge, comment dedupe, announced rows and stall waits, re-derives the land repo, and says once when it happened while a worker ran"
domain: mod
tier: standard
status: merged
issue: 664
scope: [hooks/lib/reloadstate.ts, hooks/register.ts, hooks/types/index.d.ts, CHANGELOG.md, tests/node/reloadstate.node.mjs, tests/reloadstate.test.ts]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, .claude-plugin/types/**, hooks/templates/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/reloadstate.node.mjs: restoreReload(snapshotReload(vars)) gives back the held wakes (with their seq and spawn key), rateHeld, nudgedUp, nudgeOpen, the commented keys, announced and the wait states"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #664. With a watched plugin folder, a pull or edit reloads the mod about 15 s after the folder goes quiet, even mid-turn. A live probe on 0.9.78 confirmed this. A reload runs `register` and `session.start` again: module variables start over, while `$.state` (this session's) and `$.store` stay.

The MOD-442 spike classed every module variable (`docs/spikes/MOD-442-findings.md`, Q3). Several are harmful to lose:
- A held verdict wake is dropped, so the brain never hears a worker finished.
- A usage-limit hold is forgotten.
- The lead's effort stays nudged up.
- An issue can get the same verdict comment twice.
- Ready rows are announced again.
- A stalled worker is never called.
- Status comments can be refused until the land repo is set again.

## Before you start

Read the Q3 table in `docs/spikes/MOD-442-findings.md`. Then read in `hooks/register.ts` each declaration below with every write to it (search the name):
- `heldWakes`, `wakeSeq`, `messaged`, `wakeBrain`, `flushWakes`;
- `rateHeld`, `nudgedUp`, `nudgeOpen`, `nudgeDownNow`, `commentedVerdicts` (including the `.clear()` beside `posted.clear()`);
- `announced` and `readyRows`;
- `waitStates`, `waitTimers`, `noteWait` and the code that arms the stall timer;
- `landRepo` and one of the places that set it from `gitConfigValue(… 'remote "origin"', 'url')`;
- `turnOpen`;
- the `on('session.start'` handler;
- how `WORKERS` and `QUEUE` are read and written through `$.state`.

Read `interface PluginState` in `hooks/types/index.d.ts`.

## Design

1. **State key.** `PluginState['chassis-delegation']` gains `reload: ReloadSnapshot | null`, declared in `hooks/types/index.d.ts`:

~~~
type ReloadSnapshot = {
  loads: number
  wakes: { text: string; ready: string; seq: number; read?: boolean; spawnKey?: string }[]
  wakeSeq: number
  messaged: [string, { seq: number; at: number }][]
  rateHeld?: { at: number; resetsAt?: string }
  nudgedUp: string[]
  nudgeOpen: boolean
  commented: string[]
  announced: string[]
  waits: [string, WaitState][]
}
~~~

   `WaitState` is the type `waitStates` holds today. If it is not a plain JSON value, store the fields the stall check needs and name them in the hand-back.

2. **Pure lib** `hooks/lib/reloadstate.ts` (no `$`), with two functions:
   - `snapshotReload(vars)` builds the snapshot. A held wake keeps its spawn's store key (`spawn.key`) in place of the record. It applies these caps, keeping the newest entries:

     | entries | cap |
     | --- | --- |
     | wakes | 50 |
     | messaged | 100 |
     | nudgedUp | 100 |
     | commented | 200 |
     | announced | 200 |
     | waits | 50 |

   - `restoreReload(value)` validates an unknown value. It drops any malformed entry and gives undefined for anything that is not an object with a numeric `loads`.

3. **Write-through.** One helper `saveReload($)` writes `snapshotReload` of the current variables to the `reload` key. It is called after every write to the variables in item 1:
   - every push, set, delete and assignment, including `flushWakes` emptying `heldWakes` and `messaged`;
   - the `commentedVerdicts.clear()`;
   - the announcing in `readyRows`.
   
   Writes go through one promise chain, so a later snapshot never lands before an earlier one. A failed write is a debug line only.

4. **Restore at `session.start`.** Do this before any other code there reads these variables.
   - Read the key.
     - Undefined or null: write `{ loads: 1, … }` with empty lists. This is a fresh process.
     - A snapshot: this is a reload. Set every variable from it, and write it back with `loads + 1`.
   - A restored wake's `spawn` is read with `storeGet(K.spawn(spawnKey))`. A record that is gone leaves the wake without a spawn, so its text and ready lines are still delivered.
   - Re-arm one stall timer per restored wait, the way `noteWait` arms one.
   - Then, if `turnOpen` is false and wakes were restored, call `flushWakes` once. Otherwise they flush at the turn's end as today.
   - This keeps `announced` from the snapshot. It does not seed it from `readyRows`, because a seeded row would never count as fresh, and under workerSpawn mod a fresh ready row is what the mod starts.

5. **Land repo.** At `session.start`, set `landRepo` from the session root's `.git/config` origin, the same way the land path does, when it reads one. A failure leaves it as today.

6. **Reload while a worker ran.** On a reload (item 4), when `liveState` shows a worker or a pending verdict, call `wakeBrain` once with:

~~~
chassis-delegation: the mod reloaded while <labels> ran; if a verdict does not arrive, call the verdict tool for it
~~~

   `<labels>` is the comma-joined labels.

7. **CHANGELOG.md**, under `## Unreleased`, `### Fixed`, word for word:

~~~
- **A plugin reload keeps the mod's held wakes and holds.** A watched folder that reloads mid-session no longer drops a verdict wake, the usage-limit hold, the effort nudge, the issue-comment dedupe, announced ready rows or stall timers, and the brain is told once when a reload happened while a worker ran. (MOD-454, #664)
~~~

## Tests

`tests/node/reloadstate.node.mjs` (new):
- the red test;
- every cap;
- a malformed wake is dropped and the rest are kept;
- a non-object, null and a missing `loads` each restore to undefined.

`tests/reloadstate.test.ts` (new, engine):
- A fresh start writes `loads: 1`.
- A start over a seeded `reload` snapshot with one held wake and `turnOpen` false submits that wake once.
- A start over a snapshot with a live worker submits the reload line.

If the harness cannot seed `$.state` before `session.start` without changes to `tests/harness.ts`, cover items 4 and 6 with node tests of the decision functions instead, and say so in the hand-back.

Run each changed test file alone and `node bin/typecheck.mjs .` in the foreground.

## Left to you

- Whether `saveReload` debounces, at most 250 ms.
- How the stall timer is re-armed, within item 4.
- The helper names beyond the three named.

## Not in this card

- The slot holds between claim and start.
- `workerEngineDepth`.
- The delta tracking.
- The lock and ledger chains. These stay narrow windows, per the spike.
- `/delegation update`'s text, which is MOD-455.

## Done when

- After a reload, a held wake is delivered once.
- `rateHeld`, the open nudge, the comment dedupe, `announced` and the stall waits carry over.
- `landRepo` is set from the origin at start.
- A reload with a live worker says so once.
- A fresh process starts with empty state.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/reloadstate.node.mjs: restoreReload(snapshotReload(vars)) gives back the held wakes (with their seq and spawn key), rateHeld, nudgedUp, nudgeOpen, the commented keys, announced and the wait states
- Red test: none
- Gate validate: pass · ✔ Validation passed · 6 s · verify pass reused at merge
- Gate node: pass · 2440 pass, 0 fail, 1308 skipped (engine tests: claude plugin test runs them) · 18 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 5 s · verify pass reused at merge
- Gate test: pass · 2434 pass, 0 fail, Ran 2434 tests across 120 files. [170.26s] · 2.8 min · verify pass reused at merge
- Test files changed: 2 (tests/node/reloadstate.node.mjs, tests/reloadstate.test.ts); tests added: 7
- Worker ran:
  - claude plugin test (full engine suite, no per-file filter exists) -> 2434 tests, 0 fail, the three MOD-454 engine tests pass; the first run had one failure in m
  - could not run tests/reloadstate.test.ts alone (claude plugin test takes a folder, no file filter); the full run covers it

## Review

Brain review (Opus 5.5): diff read whole (Haiku explore attempt). reloadstate.ts is pure: the snapshot caps each list to its newest entries as the card's table says, and restore drops malformed entries and gives undefined without a numeric loads. saveReload snapshots at call time onto one promise chain and stays silent until this process has restored, so a fresh start never overwrites an unread snapshot. It is called after every write the card names: held wakes push and flush, messaged, rateHeld set and clear, nudgedUp and nudgeOpen, commentedVerdicts, announced, waitStates in noteWait and clearWait, and the read flags on turn.step. The restore runs first in session.start, after the land repo is read. A restored wake re-reads its spawn by K.spawn(spawn.key), which is the form the rest of register.ts uses. Stall timers are re-armed for the time left. The held wakes flush when no turn is open, and the reload line goes out once when a worker or verdict is live. announced is not seeded from readyRows. No debounce. Known limit (card design): $.state outlives a process within the same session, so a reopened session also counts as a reload.
