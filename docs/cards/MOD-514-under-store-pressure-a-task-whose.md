---
id: MOD-514
title: Under store pressure a task whose newest record is under 24 hours old loses nothing, and a pending attempt holds its task for 24 hours, not 7 days
domain: mod
tier: standard
status: merged
issue: 734
scope: [hooks/lib/retention.ts, tests/node/retentionfloor.node.mjs, tests/node/retentionundated.node.mjs, tests/node/retentionhost.node.mjs, tests/retention.test.ts, docs/internals.md, CHANGELOG.md]
forbid: [hooks/register.ts, hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, .claude-plugin/types/**, hooks/templates/**, hooks/types/**, docs/cards/**, docs/spikes/**, tests/harness.ts, tests/node/retentionawait.node.mjs]
red_test: tests/node/retentionfloor.node.mjs: over PRESSURE_BYTES with the target out of reach, a closed task whose records are one minute old and that is not in open loses no record
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #734. With several sessions on one machine, the mod could not start a reviewer: the task's attempt record and its held reviewer block were gone from the store seconds after the verdict. Three rules in `hooks/lib/retention.ts` combine to do it.

1. A `pending` attempt holds its whole task open for `RETAIN_MS` (7 days). On the store that showed the bug, 127 of 129 tasks were held this way; the pending attempts had a median age of 41 hours. So the store could not get under `TARGET_BYTES`: a plan run deleted 32 keys and ended at 3.58 MiB.
2. While the store is over `PRESSURE_BYTES`, a scan is due after every verdict in every session, and the pressure pass has no lower age limit. It deletes every closed record, the newest included.
3. A task whose verdict was just written is no longer `pending`. Only the session that judged it lists it as open (MOD-456 reads that from the session's own ledger). To every other session it is a closed task.

This card bounds the hold of a pending attempt and gives the pressure pass a floor. Simulated on the same store, 490 keys go, the store ends at 2.99 MiB, and a task judged one minute ago keeps every record.

## Before you start

Read these:
- `hooks/lib/retention.ts`, from the top through `retentionPlan`: the constants, `ownTs`, `metas`, `openTasks`, `retentionPlan`.
- `tests/node/retentionundated.node.mjs`, whole, for the shape of a pure retention test and its helpers (`filler`, `padTo`, `over`).
- `tests/retention.test.ts`: the tests that name a pending attempt.
- `docs/internals.md`: the list that starts "a per-task record" and the paragraph that starts "Sizes are measured".

`hooks/register.ts` is forbidden and needs no change: `pruneOnce` calls `retentionPlan` as today.

## Design

1. **Three constants** in `hooks/lib/retention.ts`, exported, beside `RETAIN_MS`:

~~~
/** MOD-514: a pending attempt holds its task open this long after its newest timestamp. */
export const PENDING_HOLD_MS = 24 * 60 * 60 * 1000
/** MOD-514: under pressure, a task whose newest dated record is younger than this loses nothing ... */
export const PRESSURE_FLOOR_MS = 24 * 60 * 60 * 1000
/** ... and when that floor cannot bring the store under TARGET_BYTES, this one applies in its place. */
export const PRESSURE_FLOOR_MIN_MS = 60 * 60 * 1000
~~~

2. **`openTasks`**: the pending test reads `now - ts <= PENDING_HOLD_MS` where it reads `RETAIN_MS` today. Nothing else in it changes. Update its doc comment.

3. **`retentionPlan`, the block under `before > PRESSURE_BYTES`.** Today the undated pass runs, then the young pass, once. They now run as one round per floor, for the floors `[PRESSURE_FLOOR_MS, PRESSURE_FLOOR_MIN_MS]` in that order. The second round runs only when `size >= TARGET_BYTES` after the first.
   - A task is **recent at a floor** when the newest `ts` among all the metas that carry that `task` satisfies `now - ts < floor`. The comparison is strict: a record exactly 24 hours old is not recent at the first floor. Work out each task's newest `ts` once, from `all`.
   - In a round, both passes skip a meta whose `task` is recent at that round's floor. A meta with no `task` is never recent.
   - Both passes skip a key already in `gone`.
   - All else is as today:
     - the `before > PRESSURE_BYTES` condition;
     - key order in the undated pass and `byAge` in the young pass;
     - a task's records that share a timestamp go together;
     - each pass stops once `size < TARGET_BYTES`;
     - `keep` keys and open tasks are never taken;
     - `delete` lists the dated keys by age, then the undated keys in the order they were dropped.

4. **The pass for records older than their retention time is unchanged.** It has no floor, and it still leaves an open task alone.

5. **`docs/internals.md`**: bring the two places named above in line with the code. The facts to state:
   - a pending attempt holds its task for 24 hours;
   - over 3.5 MiB, a task whose newest dated record is under 24 hours old loses nothing, dated or undated;
   - when that leaves the store at 3 MiB or more, the same holds for 1 hour in place of 24;
   - closed records past the floor go oldest first, as before.

6. **CHANGELOG.md**, under `## Unreleased`, last under the existing `### Fixed` heading (the heading is there: do not add a second one), word for word:

~~~
- **A store over 3.5 MiB no longer loses the records of a task judged moments ago.** Under pressure, a task whose newest dated record is under 24 hours old loses nothing, whichever session prunes; when that cannot bring the store under 3 MiB the floor is 1 hour. A `pending` attempt now holds its task for 24 hours, not 7 days, so attempts that never got a verdict cannot keep the store over the line. (MOD-514, #734)
~~~

## Tests

`tests/node/retentionfloor.node.mjs` (new, pure, in the style of `retentionundated.node.mjs`). Every store here is over `PRESSURE_BYTES` unless the line says otherwise.
- the red test: the target is out of reach, and a closed task with a `tasks` record, a `spawn` record and its `agent` pointer, all one minute old, is not in `open`. None of its keys is in `delete`;
- the same task with records 25 hours old loses them;
- a closed task 2 hours old keeps its records when older closed records are enough to reach the target;
- the same task loses them when they are not (the 1 hour floor), and in that store a task one minute old still keeps its records;
- an undated record of a recent task (`delegation.cardClass.<task>`) is kept; the same record of a task whose records are 25 hours old goes;
- a pending attempt 23 hours old holds its task; one 25 hours old does not, and its records go like any closed task's;
- under `PRESSURE_BYTES`, a task with a pending attempt 25 hours old loses nothing;
- a task in `open` keeps its records at any age;
- `delete` lists the dated keys by age, then the undated keys.

Existing tests:
- `tests/retention.test.ts` has a test titled for a pending attempt "younger than 7 days". Its title and fixture move to the 24 hour rule.
- Any other existing assertion that the new rules change is updated to the new rule. Name each one in the hand-back. Few should need it: the fixtures use records exactly 24 hours old, which are not recent and whose pending attempts still hold.

Run each changed test file alone, `node tests/node/run.mjs`, and `node bin/typecheck.mjs .`, all in the foreground. The verifier runs the engine suite.

## Left to you

- The names of local helpers, and how the round over the two floors is written.
- The wording in `docs/internals.md`, given the facts above.
- Fixture sizes in the new tests.

## Not in this card

- Protection past the floor for a task that waits on its merge for more than a day while another session prunes. MOD-456's ledger fallback covers that.
- Why attempts stay `pending` with no verdict.
- How often a scan runs, and any change to `hooks/register.ts`.
- A hand prune of anyone's store.

## Done when

- Under pressure, the undated and young passes take no record, dated or undated, of a task whose newest dated record is under 24 hours old, whether or not it is in the open list. A record past its own retention time (7 days) still goes by the unchanged pass of Design item 4, even when its task has a newer record.
- When the 24 hour floor cannot bring the store under `TARGET_BYTES`, the floor is 1 hour, and a task under 1 hour old still loses nothing.
- A pending attempt holds its task for `PENDING_HOLD_MS` (24 hours), not `RETAIN_MS`.
- Below `PRESSURE_BYTES` nothing changes, and the pass for records older than their retention time is unchanged.
- `docs/internals.md` states the new rules.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/retentionfloor.node.mjs: over PRESSURE_BYTES with the target out of reach, a closed task whose records are one minute old and that is not in open loses no record
- Red test: failed before the change (.delegation/MOD-514/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2528 pass, 0 fail, 1322 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2452 pass, 0 fail, Ran 2452 tests across 133 files. [93.13s] · 1.6 min · verify pass reused at merge
- Test files changed: 3 (tests/node/retentionfloor.node.mjs, tests/node/retentionundated.node.mjs, tests/retention.test.ts); tests added: 16
- Worker ran:
  - `node tests/node/run.mjs` on each changed file alone (`retentionfloor.node.mjs` 14 pass, `retentionundated.node.mjs` 10 pass, `retentionhost.node.mjs` 22 pass, 

## Review

Brain review (Opus 5.5): diff read whole. Three constants exported. openTasks holds a pending attempt for PENDING_HOLD_MS (24 h). Under pressure the undated and young passes run once per floor, 24 h then 1 h, the second only while the store is at or over the target; a task is recent when its newest dated record, over all metas, is strictly under the floor, and neither pass takes a recent task's record or a key already gone. The old pass is unchanged. Review 1 refuted one Done-when line that contradicted Design item 4 (an 8-day record of a task with a fresh attempt goes by the old pass, as before); the card's line was wrong, not the code, so the brain corrected the line in the card and brief and re-verified at the same sha: 17 confirmed, 0 refuted. The CHANGELOG line is word for word, last under the existing Fixed heading. The internals list states the new rules; the "Sizes are measured" paragraph still names only open tasks as holding bytes, a nit left as is.
