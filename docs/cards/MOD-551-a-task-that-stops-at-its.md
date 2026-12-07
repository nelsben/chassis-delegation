---
id: MOD-551
title: A task that stops at its budget on gate, red-test or sha failures only is offered one attempt one tier up, and dispatch --step-up takes it once
domain: mod
tier: standard
status: merged
issue: 792
scope: [hooks/register.ts, hooks/lib/dispatch.ts, hooks/lib/attempts.ts, hooks/lib/tier.ts, hooks/lib/verify.ts, hooks/lib/regtypes.ts, tests/stepup.test.ts, tests/node/stepup.node.mjs, tests/dispatchtool.test.ts, tests/dispatch.test.ts, tests/node/budgetcount.node.mjs, docs/guide.md, docs/contracts.md, docs/how-it-works.md, docs/internals.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, hooks/lib/scheduler.ts, hooks/lib/compaction.ts, tests/verify.test.ts, tests/hooks2-queue.test.ts]
red_test: tests/node/stepup.node.mjs: two attempts refuted on the gate at standard give a step-up offer that names frontier, and the same two with one refuted on scope give none
gate: validate, node, typecheck, test
budget: 4-attempts
spend: 12
---
## Why

Past a spent budget the only way on is to edit `budget=` in the brief by hand, which re-opens the whole ladder. A gate failure repeated at one tier is where a stronger model most often helps. This card says so on the stop row and gives one command that takes that one step, once per task, with nothing stepping up on its own.

## Decided

What exists (read first):

- At the budget, `advise` in `hooks/lib/verify.ts` returns the kind `exhausted` with the next text `stop — budget exhausted for <ID> (<n> attempts); …`. That text does not change in this card: tests and other code read its first words.
- `budgetCount` in `hooks/lib/attempts.ts` is the count every budget check uses (the advice, the resume refusal in `resumeTarget`, the spawn refusal in `gateSpawn`). `escalatesOn` and `heldClaim` in the same file say whether one attempt failed on a claim that climbs the ladder (`sha`, `gate`, `red`, or a confirmed failed gate). `nextTier` in `hooks/lib/tier.ts` gives the tier one above, and gives the same tier back for `frontier` and `premium`.
- A dispatch is parsed by `parseDispatchArgs` (the command) and `parseDispatchTool` (the tool) in `hooks/lib/dispatch.ts` into one `DispatchArgs` value, and run by `dispatchBody` in `hooks/register.ts`, which reaches `prepareSpawn`, `planSpawn`, `pickFor` and `gateSpawn`. The Agent spawn hook reaches the same `planSpawn` and `gateSpawn` through `decideSpawn`.

The offer:

- A new pure function in `hooks/lib/attempts.ts` takes a task's records, the subtask and the lane, and returns the offered tier or nothing. It returns a tier only when all of these hold: there is at least one record that `budgetCount` counts; every such record is a failure that climbs the ladder (`escalatesOn(verdict, reportGate)` is true and `heldClaim` gives nothing); no record of the task carries `stepUp`; and `nextTier` of the last counted record's tier is a different tier. The tier it returns is that next tier.
- So there is no offer when any counted attempt was refuted first on `scope`, `files`, `branch` or `pr`, was a no-report, went over its spend, is a work-present record, or passed and was later refuted by a review; and none at `frontier` or `premium`.
- In `finalizeOnce`, when the advice's kind is `exhausted` and the function returns a tier, three things are added and nothing else changes:
  - one line among the row's lines, in both forms of the row, the way the `note:` lines ride, word for word, with the tier and the task id filled in:

~~~
offer: one more attempt at <tier>, once for this task and not counted against the budget: dispatch task=<ID> stepUp=true (or /dispatch <ID> --step-up)
~~~

  - on the judged attempt's record (`AttemptRecord` gains them): `offer: 'step-up'` and `offerTier: <tier>`;
  - the ledger row carries both with the rest of the record.
- The offer is not behind the `early` list.

Taking it:

- `DispatchArgs` gains `stepUp?: true`. The command spells it `--step-up`; the tool's input gains `stepUp` (boolean). It takes no other option: with any other, both parsers return a new refusal constant beside `VERIFY_ALONE`, word for word: `--step-up takes no other option`. `amendAlone` names the new field too.
- `USAGE` gains ` | /dispatch <TASK-ID> --step-up` at its end. The command's `argumentHint` gains ` | <TASK-ID> --step-up` at its end. The tool's description gains one sentence at its end, word for word: ` With stepUp, after a stop row that carries an offer: starts one more attempt one tier up, once per task.`
- In `dispatchBody`, a `stepUp` call is accepted only when the last record the budget counts carries `offer` (`step-up` or `taken`) and no record of the task carries `stepUp`. Otherwise it returns one of these lines and does nothing else, word for word:

~~~
step-up refused: <ID> has no step-up on offer; the offer rides on a stop row
step-up refused: <ID> was already stepped up once; raise budget= in the brief to continue
~~~

- An accepted call writes `offer: 'taken'` on that record and then runs the dispatch as a plain `dispatch <ID>` runs it.
- `planSpawn` reads the same records for both doors. When the last counted record carries `offer: 'taken'` and no record carries `stepUp`, the spawn being planned is the stepped-up attempt:
  - `gateSpawn`'s budget refusal does not fire for it (its other refusals stand);
  - its tier is `offerTier`, with the source `escalated`, and its model is what an escalated pick at that tier gets today;
  - it is never an exploratory draw;
  - its attempt record carries `stepUp: true`.
- `budgetCount` leaves out a record that carries `stepUp`. So while that attempt runs and after it is judged the count equals the budget: a failed stepped-up attempt gets the stop line with no offer, and no resume.
- A second `--step-up` before the worker has started (the record still says `taken`) runs the dispatch again; once the stepped-up attempt's record exists it is refused with the second line.
- A `taken` offer whose spawn never followed stays taken: the next plain `dispatch <ID>` plans the stepped-up attempt too. That is accepted; the person asked for it once.

The texts:

- `docs/guide.md`, the table under `## Commands and tools`: a row for `/dispatch <ID> --step-up` after the `--verify` row.
- `docs/contracts.md`: in the brief's `budget` row, what is counted is corrected to "spawns and resumes; a verify, a review, a failed exploratory attempt, a blocked attempt and a stepped-up attempt are not counted". After the sentence on the stop advice under `## How a report is verified`, and in `### Escalation and resume`, one sentence each on the offer and the command.
- `docs/how-it-works.md`, under `## Resume and the attempt budget`: one sentence after the one on the spent budget.
- `docs/internals.md`: a short paragraph: when the offer is made, the three fields (`offer`, `offerTier`, `stepUp`), and that nothing steps up on its own.
- `CHANGELOG.md`, under `## Unreleased`, `### Added`, word for word:

~~~
- **A task that stops at its budget on gate failures can be stepped up once.** The stop line offers a respawn one tier up; `dispatch <id> --step-up` takes it and adds one attempt to that task. Nothing steps up on its own. (MOD-551, #792)
~~~

## Left to you

- The names of the new functions, and whether `pickTier` gains an input or `pickFor` sets the pick.
- How the offer line reaches both forms of the row.
- How each engine test brings a task to its budget on gate failures: the existing tests of the stop line in `tests/hooks2-queue.test.ts` and the test of the stop line at a budget of 1 in `tests/modresume.test.ts` show a way; a second attempt is the same worker handing back a new sha, or a resume the main assistant sends, the way the test `a resume the main assistant sends itself is recorded with no by field` in `tests/modresume.test.ts` does. Those files are read, not changed. The option `autoEscalate` no longer exists.
- Where in `docs/internals.md` the paragraph goes.
- How the take-up tests (the two Done-when lines after the stop-row line) reach a dispatch. A worker started from a hand-written brief has no card, and a dispatch needs a card file for the task. The second `describe` of `tests/advisorrule.test.ts` (`MOD-366: dispatch writes the rule into the brief and the row`) shows the whole route by command: its `card` and `setup` helpers put a card file with a glob scope in the card folder (with `dirs` naming it), `commandInput` runs `/dispatch`, and `brainSpawn` makes the Agent call the dispatch text names. `tests/hooks2-queue.test.ts` and `tests/dispatch.test.ts` show the same through the tool (`const TOOL = 'mcp__chassis-delegation__dispatch'`). Use that route for the whole take-up scenario: a card with `budget: 2-attempts` at tier standard, dispatched and spawned, its two attempts refuted on the gate, then the step-up. Whether that card is `repo: none` with a gate command that fails or a worktree card with the git answers the stop-row test already uses is yours. Those files are read, not changed.

## Where the work stands (third attempt)

The branch already holds two commits with everything this card asks for except the take-up engine tests: the code, the node tests, the docs, the changelog and the stop-row engine test are there and all four gates pass. Do not rewrite them.

- What is missing: the engine tests of the two Done-when lines that start `After that row` and `A stepped-up attempt`. Five tests in `tests/stepup.test.ts`: the command starts a frontier attempt whose record carries `stepUp: true` with the budget count unchanged; the same through the tool's `stepUp: true`; a second `--step-up` once that attempt exists is refused with the second line; `--step-up` with no offer is refused with the first line; a stepped-up attempt refuted on the gate gets the stop row with no offer line, and a resume to that worker is refused as at the budget.
- Change code only where one of these tests shows a real defect, and say in the hand-back what the defect was.
- Write `.delegation/MOD-551/red-3.txt` by running the red test against the tree as it was before this card (the base), leaving no tracked change behind, and name it in `red=`.
- Give each suite call a timeout of 300000 ms so it runs in the foreground; the engine suite takes about 2 minutes.
- End with a report line. A pause line alone is judged as a missing report. If the take-up path cannot be reached in the engine harness, commit what stands, say exactly which call stops and what it returns, and still end with a report line.

## Not in this card

- Any step up the mod takes by itself, and any change to the ladder between attempts.
- A second step up, or a step up to `premium`.
- Any change to the stop text, to `budgetDenyMessage`, or to how `budget=` is raised in a brief.
- A row for a hand-back that arrives after its attempt was judged.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 90 seconds).

## Done when

- The red test passes. `tests/node/stepup.node.mjs` also checks no offer for: a no-report among the counted attempts; an over-spend among them; a last tier of `frontier` and of `premium`; a task that already has a record carrying `stepUp`; and that a confirmed failed gate (a consistent verdict whose report says the gate failed) counts as a gate failure.
- `tests/node/budgetcount.node.mjs` gains: a record carrying `stepUp` is left out of `budgetCount`. Its existing tests pass unchanged.
- `tests/stepup.test.ts` (new, engine): a task with a budget of 2 whose two attempts are refuted on the gate at standard gets the stop row with today's next text, the offer line naming frontier, and a ledger row carrying `offer: 'step-up'` and `offerTier: 'frontier'`.
- After that row, `--step-up` (and the tool's `stepUp: true`) starts one attempt at frontier whose record carries `stepUp: true`; the task's budget count is the same before and after. A second `--step-up` once that attempt exists is refused with the second refusal line. `--step-up` on a task with no offer is refused with the first. A test for each.
- A stepped-up attempt that is refuted on the gate gets the stop row with no offer line, and a resume to that worker is refused as at the budget. A test shows it.
- `--step-up` with any other option is refused by both parsers with `--step-up takes no other option`. The command and the tool give the same parsed value for a step-up.
- Three existing assertions change and are named here: in `tests/dispatchtool.test.ts`, the whole description and the whole input schema of the tool (they gain the sentence and the `stepUp` property); in `tests/dispatch.test.ts`, the whole usage line (it gains ` | /dispatch <TASK-ID> --step-up`). No other existing test is deleted, weakened or inverted. If an existing test whose task stops at its budget on gate failures fails only because a row it compares whole now carries the offer line, stop and send an amend that names the test and its file.
- The next text of the stop row and `budgetDenyMessage` are unchanged.
- `docs/guide.md`, `docs/contracts.md`, `docs/how-it-works.md`, `docs/internals.md` and `CHANGELOG.md` hold the texts given under Decided.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 2,500 bytes; the hand-back says what the added bytes are.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/stepup.node.mjs: two attempts refuted on the gate at standard give a step-up offer that names frontier, and the same two with one refuted on scope give none
- Red test: failed before the change (.delegation/MOD-551/red-3.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2677 pass, 0 fail, 1503 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2620 pass, 0 fail, Ran 2620 tests across 143 files. [102.74s] · 1.7 min · verify pass reused at merge
- Test files changed: 5 (tests/dispatch.test.ts, tests/dispatchtool.test.ts, tests/node/budgetcount.node.mjs, tests/node/stepup.node.mjs, tests/stepup.test.ts); tests added: 20
- Worker ran:
  - the stepped-up worker's stop row and its refused resume -> row has the stop text and no `offer:` line; `isDelivered` false with a budget reason
  - a second `--step-up` before the worker has started (record still `taken`) -> not tested; the card makes no Done-when line for it
- Attempts: 4

## Review

Brain review (Fable 5.2): read every changed line of hooks/lib/attempts.ts, hooks/lib/dispatch.ts, hooks/lib/regtypes.ts and hooks/register.ts at 7d8ee65. The offer is made only in finalizeOnce when the advice is exhausted and every counted attempt climbed the ladder (gate, red or sha, no held claim), no record is a step-up and a tier sits above the last one; it adds one line to the row and two fields to the judged record. dispatch --step-up (command and tool, alone) is refused with the two lines the card gives, marks the counted attempt taken, and the planned spawn then runs at the offered tier as an escalated pick, never an exploratory draw, past the budget refusal, with stepUp on its record; budgetCount leaves that record out, so a failed stepped-up attempt gets the stop line with no offer and no resume. Nothing steps up by itself. Four attempts: two on a Haiku draw (the take-up engine tests were not written; the second ended on a pause), a verify, and one Sonnet attempt that added the five take-up tests and changed no code. Final review 21 confirmed, none refuted, one misreported duration. Gates: validate 0, node 2677, typecheck 0, engine 2620. hooks/register.ts 692,769 to 695,043 bytes.
