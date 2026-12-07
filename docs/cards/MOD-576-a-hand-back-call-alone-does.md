---
id: MOD-576
title: A hand-back call alone does not end a worker's wait
domain: mod
tier: economy
tier_reason: one guard on one call plus one engine test replaced as written
status: merged
judged: 957a71ae50824b993982dd2cc1a6ed5b9889c718
patch: 265b9b06bb81b73610b7252697dfd9f100d6f2fe
issue: 864
fixes: [MOD-569]
scope: [hooks/register.ts, tests/waitstate.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: claude plugin test . (tests/waitstate.test.ts, the MOD-569 describe)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 3
---
## Why

Since MOD-569 any call ends a wait, the hand-back call included, so a worker that keeps handing back while it waits restarts its stall clock. The design session ruled (log entry 54) that a hand-back call alone does not end a wait; any other call does.

## Decided

Read first: in `hooks/register.ts`, `endWait`, `clearWait`, `noteWait`, and the no-matcher `on('tool.call', …)` hook whose first lines call `endWait` and fill `handedBackNow`; in `tests/waitstate.test.ts`, the describe `MOD-569: a worker's call ends its wait` (both tests) and its `setup`.

1. **The rule.** A worker's call of the hand-back tool (`SubagentHandback`) alone does not end its wait. Any other call does, as MOD-569 made it. A worker that hands back "still waiting" every few minutes is then one unbroken wait: its stalled line comes `waitStallMin` after the first wait began, not after the last hand-back.
2. **The change.** In the tool.call hook, `endWait` is not called when the tool is `SubagentHandback`; the `handedBackNow` line stays as it is. Nothing else in `endWait`, `clearWait`, `noteWait` or the turn-complete hook changes. A message delivered to the worker (the brain resuming it) still clears the wait through `clearWait`, and a hand-back with a report still clears it on the verdict path.

## Docs and changelog (word for word)

`docs/guide.md`: in the paragraph that starts `A worker waiting on its own background job wakes the brain once;`, after its first sentence (`… it says the worker is stalled.`) add:

~~~
The worker's next call ends the wait, except a hand-back call: a worker that hands back again and again while it waits is one wait, and the stalled line counts from the first.
~~~

`CHANGELOG.md`, under `## Unreleased`, in the MOD-569 entry, `A worker's next call ends its wait:` becomes `A worker's next call, other than a hand-back, ends its wait:`. The rest of the entry stays. No new entry.

## Tests

- `tests/waitstate.test.ts` (engine; the red test is here). In the describe `MOD-569: a worker's call ends its wait`, the test `a SubagentHandback call counts as a call` is replaced by `a SubagentHandback call alone does not end the wait`, with `{ options: { ...OPTS, waitStallMin: 20 } }`:
  1. `turn-w0` ends with `WAITING`;
  2. the clock advances 10 minutes;
  3. a `SubagentHandback` call from `agent-4` with message `WAITING`;
  4. `turn-w1` ends with `WAITING`;
  5. expected: one `T-4 waiting on its own background job` text, one text submitted in all;
  6. the clock advances 10 minutes;
  7. expected: one `T-4 stalled 20 min; resume or stop it` text.

  This is the one existing test this card changes by name. With today's code, step 7 finds no stalled text (the timer restarted at step 3), so the test fails red.
- Every other test passes unchanged, the first MOD-569 test (a `Bash` call ends the wait) and the MOD-570 describe among them. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: for the red run, run the engine suite once on the folder before the source change and keep its output (the red test is an engine test), then make the change, run the node suite, `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Nothing. Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- The reload snapshot type tidy (`ReloadSnapshot` in `hooks/types/`): a later card.
- Any change to what counts as a wait at the turn end.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- The tool.call hook skips endWait for SubagentHandback; handedBackNow is still filled
- The MOD-569 test `a SubagentHandback call counts as a call` is replaced by `a SubagentHandback call alone does not end the wait` as the card gives it
- guide.md and the CHANGELOG MOD-569 entry carry the card's words

## Testing

- Planned: claude plugin test . (tests/waitstate.test.ts, the MOD-569 describe)
- Red test: failed before the change (.delegation/MOD-576/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 5 s
- Gate node: pass · 2824 pass, 0 fail, 1558 skipped (engine tests: claude plugin test runs them) · 30 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 11 s
- Gate test: pass · 2674 pass, 0 fail, Ran 2674 tests across 150 files. [144.60s] · 4.2 min
- Test files changed: 1 (tests/waitstate.test.ts); tests added: 1
- Worker ran:
  - node suite (node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs) -> 2824 pass, 0 fail, 1558 engine tests skipped (run by the engine suite)
  - claude plugin validate on the worktree -> passed
  - node bin/typecheck.mjs . -> exit 0

## Review

Brain review (Opus 5.5): the diff matches the card. The tool.call hook skips endWait for SubagentHandback and still fills handedBackNow; nothing else in the wait code changes. The MOD-569 test is replaced by name with the seven-step test (waitStallMin 20, stalled at 20 min from the first wait). guide.md and CHANGELOG carry the card's words. Review 10 confirmed, 0 unverifiable. Hygiene scan clean.
