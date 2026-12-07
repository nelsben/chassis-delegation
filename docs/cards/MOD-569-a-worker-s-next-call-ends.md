---
id: MOD-569
title: A worker's next call ends its wait: the running line shows its step again and the stalled line counts only unbroken waiting
domain: mod
tier: standard
tier_reason: every decision is made in the card; the change is a few small functions and named tests
status: merged
judged: 2fe5757e293e5b18847550760857958dad9a2c4d
patch: 81388852c26a81ea89dbdef5e13612bc6ca0d00b
issue: 851
fixes: []
scope: [hooks/lib/waitstate.ts, hooks/lib/reloadstate.ts, hooks/register.ts, tests/node/waitstep.node.mjs, tests/node/reloadstate.node.mjs, tests/steps.test.ts, tests/waitstate.test.ts, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, hooks/lib/steps.ts, hooks/lib/reminders.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, tests/reminders.test.ts, tests/latereview.test.ts, tests/reloadstate.test.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

A worker's wait is cleared only at a judged hand-back or a resume by the brain, so a worker woken by its own background command shows as waiting until it hands back and can be called stalled while it works. Waits will get more common with the next wait card, so this comes first.

## Decided

Read first: `hooks/lib/waitstate.ts` (`WaitState`, `waitStep`, `waitText`, `stallText`); in `hooks/register.ts` the module maps `waitStates` and `waitTimers`, `clearWait`, `noteWait`, `stallCheck`, `stepField` (its `stepOf` call), the `since` line of `pausedHandback`, the reload snapshot and restore (the `snapshotReload({ … waitStates })` call and the lines that read `prior.waits`), and the tool-call hook registered with no matcher (`on('tool.call', async ($, e, next) => {`, the one that starts with `driveGuard`); `hooks/lib/reloadstate.ts` (all of it); `stepOf` in `hooks/lib/steps.ts`.

1. **A worker's call ends its wait.** At the very top of the tool-call hook with no matcher, before `driveGuard` and before every refusal, when `e.agentId` is set and `waitStates` has that id: cancel and drop its stall timer, delete its wait state, add the id to a new module set `waitSaid`, and save the reload snapshot. Every tool counts, `SubagentHandback` included, and so does a call that a later guard refuses. A call from an agent with no wait state does nothing at all (no store read, no snapshot write). The brain's calls (no `agentId`) are untouched.
2. **`waitSaid`** holds the workers whose wait row was said and whose wait their own call then ended. `clearWait` (a judged hand-back, a resume by the brain) also removes the id from `waitSaid`, so the next wait after those speaks as it does today. The set keeps at most 50 ids (`RELOAD_CAPS.waits`), the oldest added dropped first.
3. **`waitStep`** gains one optional last parameter, `said?: boolean`. With no `prev` and `said` true it returns `{ state: { since: now }, held: true }` with no `say`. Every other input gives exactly what it gives today. `noteWait` passes `waitSaid.has(agentId)`.
4. **The stall timer of a silent wait.** In `noteWait`, a call that starts a new wait (no `prev`) arms the stall timer when `cfg.waitStallMs > 0`, also when nothing is said. Today the early return for "nothing to say" comes before the arming; the arming must run for a new silent wait too. The `still waiting: wake held` debug line stays. When that wait reaches the ceiling, the stalled line is said as today (the row, the `stall` reminder, the brain wake), once per unbroken wait.
5. **Every reader of `waitStates` keeps meaning "waiting now"**, and none of them changes: `stepField` shows the newest step mark again after a call, the stalled list given to `settleReminders` holds only workers still waiting, and `pausedHandback` reads no `since` for a worker whose call ended its wait (the pause row then says `(0 min)`).
6. **The reload snapshot.** `ReloadVars` gains an optional `waitSaid?: Set<string>`; `ReloadSnapshot` gains an optional `waitSaid?: string[]`. `snapshotReload` writes the key only when the set holds at least one id (the newest 50). `restoreReload` returns the key only when the stored value has a list with at least one string in it (anything that is not a string is dropped; at most 50, the newest). A value stored before this card has no key and reads as none said. The restore in `hooks/register.ts` clears `waitSaid` and refills it from the key, as it does `waitStates`.
7. **What follows from point 1, on purpose:** a worker that hands back "still waiting" with a `SubagentHandback` call every few minutes restarts its wait each time, so its stalled line comes only from the timer, a full ceiling after the last wait began.
8. **Bytes.** `hooks/register.ts` is 705,547 bytes with a ceiling of 720,000: aim for under 1,500 added bytes there.

## Docs and changelog (word for word)

`CHANGELOG.md`, under `## Unreleased`, `### Fixed`, after the entries that are there:

~~~
- **A worker that goes back to work is no longer shown as waiting.** A worker's next call ends its wait: the running line shows its step again, and the stalled line counts only unbroken waiting. Before, a worker woken by its own background command stayed `waiting` until it handed back and could be called stalled while working. (MOD-569, #851)
~~~

No other doc changes.

## Tests

- `tests/node/waitstep.node.mjs` (new; the red test is here), importing `waitStep` from `../../hooks/lib/waitstate.ts`, with `MIN = 60_000`:
  - `waitStep(undefined, 0, 20, 'T-4').say` is `T-4 waiting on its own background job (0 min)`.
  - `const b = waitStep(undefined, 5 * MIN, 20, 'T-4', undefined, true)`: `b.say` is undefined, `b.held` is true and `b.state` equals `{ since: 5 * MIN }`.
  - `waitStep(b.state, 25 * MIN, 20, 'T-4').say` is `T-4 stalled 20 min; resume or stop it`.
  - `waitStep(undefined, 0, 20, 'T-4', undefined, false).say` is the wait text of the first case.
- `tests/node/reloadstate.node.mjs`, additions only: vars with `waitSaid: new Set(['agent-b'])` snapshot and restore to `waitSaid` equal to `['agent-b']`; vars with an empty set, and vars with no `waitSaid`, give a snapshot with no `waitSaid` key; a stored value with `waitSaid: [3, 'agent-c']` restores `['agent-c']`; one with `waitSaid: []` restores with no `waitSaid` key; a set of 51 ids keeps the newest 50. Every existing test there passes unchanged.
- `tests/steps.test.ts`, one new test in the `MOD-543` describe, with its `setup`, `call`, `stateOf` and `OPTIONS`: the worker makes one call (a `Read` from `SENT`); its turn ends with the text `The bench is running in the background.\n\nWaiting on the background job to finish.` (`$.turn.complete(turnInput('agent-1', <that text>, undefined, 'turn-w1'))`); after `w.clock.advance(3001)` the `- running: T-9` line ends ` · waiting`; the worker makes one more call (the `Grep` of `SENT`); after `w.clock.advance(3001)` the line ends ` · started` and not ` · waiting`.
- `tests/waitstate.test.ts`, a new describe `MOD-569: a worker's call ends its wait`, using the same `BRIEF`, `HEADER`, `repo`, `OPTS`, `WAITING` and the same world as the `MOD-99: a waiting worker wakes the brain once per state` describe (copy its `setup` and `texts` into the new describe, or move them to file level with the existing tests unchanged). The worker's call is `$.tool.call({ tool: 'Bash', command: 'ls', agentId: 'agent-4' } as never)`; if the call needs an engine answer, register one at the bottom the way `bottom` in `tests/steps.test.ts` does. Cases:
  1. `{ options: { ...OPTS, waitStallMin: 20 } }`: a wait (turn `turn-w0`); `w.clock.advance(5 * MIN)`; one call; a second wait (turn `turn-w1`); `w.clock.advance(15 * MIN)` (20 minutes after the first wait): no submitted text contains `stalled`; `w.clock.advance(5 * MIN)` (20 minutes after the second): exactly one submitted text contains `T-4 stalled 20 min; resume or stop it`.
  2. In the same run as case 1, checked before the stall: exactly one submitted text contains `T-4 waiting on its own background job`, and `w.submitted` has length 1.
  3. A `SubagentHandback` call counts: a wait (turn `turn-w0`); `$.tool.call({ tool: 'SubagentHandback', message: WAITING, agentId: 'agent-4' } as never)`; a second wait (turn `turn-w1`): still exactly one wait text and `w.submitted` has length 1.
- Expected to pass unchanged: every other test in `tests/waitstate.test.ts` (its waits make no calls between them), `tests/reminders.test.ts` (the `MOD-528: stall` test), `tests/latereview.test.ts`, `tests/reloadstate.test.ts` (its `EMPTY` has no `waitSaid`, which is now right), `tests/node/waitwords.node.mjs`, `tests/node/steps.node.mjs`. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The name of the small function in `hooks/register.ts` that point 1 calls (grep for the name first; `endWait` is free).
- How the set of point 2 drops its oldest id (a `Set` keeps insertion order).
- Write one `choice:` line in the hand-back for each of these you decided.

## Not in this card

- W-2 (a turn end after a background start with no hand-back call is a wait) and W-3 (a pause while the worker's own background work is on record is not charged): later cards.
- The wait texts, the `waitStallMin` option, the resource line, the pause rows and the pause caps: unchanged.
- The upgrading notes (`docs/upgrading.md`): nothing to say.

## Done when

- A worker's call that reaches the tool-call hook with no matcher ends its wait, before any refusal, as the card's Decided section says (hooks/register.ts).
- A wait that follows the worker's own call says no wait row and wakes no brain, and still arms the stall timer (hooks/lib/waitstate.ts, hooks/register.ts).
- The reload snapshot carries the said set as an optional key, left out when empty (hooks/lib/reloadstate.ts).
- The tests named in the card's Tests section are added in tests/node/waitstep.node.mjs, tests/node/reloadstate.node.mjs, tests/steps.test.ts and tests/waitstate.test.ts.
- CHANGELOG.md carries the entry word for word under ## Unreleased, ### Fixed.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of hooks/register.ts in bytes before and after.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-569/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2808 pass, 0 fail, 1550 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2668 pass, 0 fail, Ran 2668 tests across 150 files. [120.42s] · 2 min · verify pass reused at merge
- Test files changed: 4 (tests/node/reloadstate.node.mjs, tests/node/waitstep.node.mjs, tests/steps.test.ts, tests/waitstate.test.ts); tests added: 11
- Worker ran:
  - node suite and the full engine suite -> both green.
  - the new `steps.test.ts` test shows ` · waiting` before the second call and ` · started` after it. I did not run it against the unfixed code, so I did not confir

## Review

Brain review (Opus 5.5): read the source diff. endWait is the first statement of the no-matcher tool-call hook and does nothing for an agent with no wait state; clearWait also drops the said mark; waitStep's new said argument holds a first sighting; the stall timer is now armed for every new wait, spoken or silent; the snapshot carries waitSaid only when non-empty and an old snapshot reads as none said. Test diffs are additions only. The ReloadSnapshot widening lives in hooks/lib/reloadstate.ts because hooks/types was forbidden; moving the key into hooks/types is a later tidy. Hygiene scan clean. Review 19 confirmed, 2 unverifiable.
