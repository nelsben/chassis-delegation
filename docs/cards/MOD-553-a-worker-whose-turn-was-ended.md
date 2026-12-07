---
id: MOD-553
title: A worker whose turn was ended by the host's permission-check stop is recorded as blocked by the environment, not charged as a no-report, and the row says to resume it
domain: mod
tier: standard
tier_reason: engine tests across the turn-end, verdict and resume paths, so no cheaper draw on the first attempt
status: merged
issue: 793
fixes: []
scope: [hooks/register.ts, hooks/lib/handback.ts, hooks/lib/identity.ts, tests/hoststop.test.ts, tests/node/hoststop.node.mjs, docs/internals.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, hooks/lib/reportask.ts, hooks/lib/verify.ts, hooks/lib/attempts.ts]
red_test: tests/hoststop.test.ts: a briefed background worker whose turn ends with no report line and whose last tool result is the permission-check stop of the host gets a verdict row that says blocked by environment and resume agent, and its attempt is not counted against the budget
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

When the host's permission check gives no verdict ten times in a row it ends the worker's turn: the last tool call is not run and the worker writes nothing more. The mod reads that turn end as a missing report and charges the attempt, though the worker did nothing wrong and its work is intact. This card has the mod see that stop in the worker's transcript and record the attempt as blocked by the environment, with the same worker's resume as the next step.

## Decided

What exists (read first, mostly not changed):

- `finalizeOnce` in `hooks/register.ts` has a rule for a worker whose every Bash call the host refused and whose report has no usable sha: `blocked` is set to the text `blockedByEnvironment` in `hooks/lib/identity.ts` gives, the verdict becomes `unverified` and the lines become one `note:` line. From there a blocked attempt is handled in one way: its record carries `blocked`, `budgetCount` in `hooks/lib/attempts.ts` leaves it out, the row shows the blocked text as its verdict in both forms, the advice is `{ kind: 'none', next: 'stop' }` and the spawn record's `lastFailed` is false.
- `resumeTarget` in `hooks/register.ts` records a message the main assistant sends to a judged worker as a resume attempt only when the spawn record's `lastFailed` is true. `lastFailed` has no other reader.
- `$.session.messages({ agentId })` gives a worker's transcript rows; `transcriptHandbacks` in `hooks/register.ts` reads them and `handbackMessages` in `hooks/lib/handback.ts` finds where the run starts (after the last user row that carries no tool results). A tool result is in the rows twice: as an entry of a user row's `toolResults` (its `text`) and as the answered entry of the assistant row's `toolUses` (its `text`).
- In the worker branch of the `turn.complete` handler, the card for `reportAsk` added the ask: a briefed background worker whose turn ends with no report line is sent one message, and that turn end is not judged.

The stop:

- The host's text starts, word for word, `Auto mode is unavailable:`. It is a constant in `hooks/lib/identity.ts`. A tool result is the stop when its text, with leading white space dropped, starts with those words.
- A new pure function in `hooks/lib/handback.ts` takes the rows and gives the text of the last tool result of the run the transcript ends on when that result is the stop; else nothing. "Last" is last in row order inside the run; a stop followed by any other tool result in the same run is not the last.
- A new wording function in `hooks/lib/identity.ts`, beside `blockedByEnvironment`, gives, word for word: `blocked by environment: the host's permission check ended the turn (<the stop text, white space collapsed, its first 80 characters>)`.

When the rule applies. All of these hold:

- the spawn is briefed, not ad hoc and not a reviewer, and has an agent id;
- the turn's text has no report line;
- it is not a pause (a pause line or waiting words: the pause path runs as today) and has no usage-limit words (that path runs as today);
- the function above gives a text for the worker's transcript.

What it does, in `finalizeOnce`, where the Bash rule sits:

- `blocked` is the wording above, the verdict is `unverified`, and the lines are one line, word for word: `note: <the blocked text>; the host ended the worker's turn before it could report, so nothing was judged`.
- Everything a blocked attempt gets today follows from `blocked`: the record carries it, the attempt is not counted, the row shows it.
- Two things differ from the Bash rule. The advice is `{ kind: 'none', next: … }` with the next text, word for word, `resume agent=<agent id> when the host's permission check answers again (attempt <n> is not counted)`. And the spawn record's `lastFailed` is true, so the main assistant's message to the worker is recorded as a resume attempt by `resumeTarget`. The kind stays `none` so that no switch sends anything to the worker by itself.
- When this rule and the Bash rule both apply, this rule wins; the Bash rule's count for the agent is still cleared as today.
- The advice's kind is `none`, so the step-up offer (made only on the kind `exhausted`) is never added to this row, and the attempt, not being counted, plays no part in a later offer.
- `finalizeOnce` now has a block before the no-report point that judges a silent, already-asked worker from its branch (`gitJudgeable`, behind `gitVerify` in `early`). That block runs first and is not changed. An attempt it judged from git is not blocked by this rule: the commit is judged, the way the Bash rule yields to a usable sha. Where that block finds nothing to judge, this rule applies.

In the `turn.complete` handler:

- Before the ask is considered, the same check runs. When the stop is found nothing is asked (`reportAsked` stays unset, no reminder is raised) and the turn end is judged like any other, so `finalizeOnce` writes the row above.
- The transcript is read for this only at a turn end whose text has no report line.
- Because the rule sits in `finalizeOnce`, a foreground worker's hand-back judged through its Agent result gets the same row. No test is asked for that route.

The texts:

- `docs/internals.md`, under `## Known issues`: one bullet that starts `**A worker whose turn the host ended**` and says what is read (the last tool result of the run in the worker's transcript), what the row says, that the attempt is not counted, that the worker is never asked for its report at that turn end, and that a message from the main assistant is the next attempt.
- `CHANGELOG.md`, under `## Unreleased`, `### Fixed`, word for word:

~~~
- **A worker stopped by the host's permission check is no longer charged.** When a worker's turn ends with no report line and the last tool result in its transcript is the host's "Auto mode is unavailable" stop, the attempt is recorded as blocked by the environment and is not counted; the row says to resume the same worker. (MOD-553, #793)
~~~

## Left to you

- The names of the two functions and the constant, and whether the function in `hooks/lib/handback.ts` imports the constant or takes it as a parameter.
- How the answer found before the ask reaches `finalizeOnce` without a second read of the transcript where that is simple; a second read is acceptable. Say in the hand-back which it is.
- Whether the read is shared with the read `workerText` already makes.
- How the engine tests seed a worker's transcript: the harness has `transcripts` for it and `tests/hooks.test.ts` shows a way. That file is read, not changed.

## Not in this card

- Any change to the Bash rule, its wording or its `next=stop`.
- Telling the stop from the turn-end event's `reason` or from a `tool.call` hook.
- The mod resuming the worker itself, or probing whether the permission check answers again.
- Any change to the ask or to `hooks/lib/reportask.ts`.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms).

## Done when

- The red test passes. In `tests/hoststop.test.ts` (new, engine): the worker's transcript ends on a tool result whose text starts `Auto mode is unavailable:`, its turn ends with an empty answer; the verdict row's first line holds `blocked by environment: the host's permission check ended the turn`, its next clause holds `resume agent=<the worker's agent id>`, the row holds the `note:` line given under Decided, the attempt's record carries `blocked`, and the count the budget uses for the task is 0.
- In the same file, with `early` naming `reportAsk`: that turn end sends the worker no message, the spawn record has no `reportAsked`, and no `reportAsk` reminder is raised.
- After that row, a message the main assistant sends to the worker is recorded as a resume attempt, and the worker's hand-back with a report line is judged on that attempt. The row numbers it `2/2` (the attempt number is its place on the ladder, which also counts a blocked run, as `attemptOf` in `hooks/lib/attempts.ts` says), and the count the budget uses for the task is 1. A test shows it.
- Today's path, each shown by a test in `tests/hoststop.test.ts`: (a) the last tool result of the run is an ordinary one and the turn has no report line: a no-report as today (and, with `reportAsk` named, asked as today); (b) the stop text is an earlier tool result of the run and a later ordinary tool result follows it: a no-report as today; (c) the stop text is the last tool result of an earlier run, before the last prompt row, and the current run has none: a no-report as today; (d) the turn's text holds a report line and the last tool result is the stop text: judged from the report line as today; (e) the transcript cannot be read (the read answers with a deny): a no-report as today.
- With `early` naming `reportAsk` and `gitVerify`: a worker that was asked once, whose next turn ends with no report line, the stop as its last tool result and a commit on its branch past the base, is judged from git as today: the row holds `judged from git` and no `blocked by environment`. A test shows it; `tests/gitverify.test.ts` shows the set-up and is read, not changed.
- A reviewer's turn end and an ad hoc spawn's turn end are never read for the stop. A test shows one of the two.
- `tests/node/hoststop.node.mjs` (new, node) checks the pure function in `hooks/lib/handback.ts` on rows of both shapes a tool result can take (a user row's `toolResults` entry and an assistant row's answered `toolUses` entry): the stop text as the last result of the run gives that text; an ordinary last result, an empty run, a stop before the last prompt row and rows with no tool result give nothing; and it checks the wording function in `hooks/lib/identity.ts` (the text is cut to 80 characters with white space collapsed).
- `tests/automode.test.ts` is not in scope and passes unchanged: an attempt blocked because the host refused its Bash calls still says `Bash refused by the host` and `next=stop`. If a test there fails, stop and send an amend that names the test.
- `tests/reportask.test.ts` and `tests/hooks.test.ts` are not in scope and pass unchanged. If a test in either, or in any other existing test file, fails only because the worker's transcript is now read at a turn end with no report line, stop and send an amend that names the test and its file.
- `docs/internals.md`: the list under `## Known issues` gains the bullet described under Decided, directly after the bullet that starts `**A worker judged from git**`. No other line of that file changes.
- `CHANGELOG.md` holds the entry given under Decided under `## Unreleased`, `### Fixed`. No other line of `CHANGELOG.md` changes.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 1,500 bytes; the hand-back says what the added bytes are.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/hoststop.test.ts: a briefed background worker whose turn ends with no report line and whose last tool result is the permission-check stop of the host gets a verdict row that says blocked by environment and resume agent, and its attempt is not counted against the budget
- Red test: failed before the change (.delegation/MOD-553/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2686 pass, 0 fail, 1515 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2632 pass, 0 fail, Ran 2632 tests across 144 files. [99.11s] · 1.7 min · verify pass reused at merge
- Test files changed: 2 (tests/hoststop.test.ts, tests/node/hoststop.node.mjs); tests added: 22

## Review

Brain review (Fable 5.2): read every changed line of hooks/lib and hooks/register.ts and the docs diff at 7768726. hostStopOf gives the last tool result of the run the transcript ends on only when it starts with the host's stop words, reading both places a result sits; hostStopFor leaves out ad hoc spawns, reviewers and any turn with a report, pause, waiting or usage-limit words, and a failed transcript read gives nothing. In finalizeOnce the rule sits ahead of the Bash rule, runs only with no report block, so an attempt judged from git is untouched; the row is blocked and unverified with the card's note line, the advice kind stays none with the resume text, and lastFailed is true so the main assistant's message is recorded as a resume. At the turn end the ask is skipped when the stop is found, and the transcript is read there only where reportAsk is named. The first review refuted my own Done-when line: I had written that the resumed attempt shows as 1/2, but a row numbers an attempt by its place on the ladder, which counts a blocked run, so it reads 2/2 with a budget count of 1. I corrected the line in card and brief and re-verified the same sha; the second review refuted nothing (20 confirmed, 2 unverifiable, 2 misreported, both about the hand-back's wording). No existing test changed. One Sonnet attempt. Gates: validate 0, node 2686, typecheck 0, engine 2632. hooks/register.ts 695,043 to 696,381 bytes.
