---
id: MOD-549
title: Where the repo file's early list names modResume, the mod sends the first resume itself for a verdict refuted on the gate, the red test or the sha, or one that asks for proof
domain: mod
tier: standard
status: merged
issue: 790
scope: [hooks/register.ts, hooks/lib/verify.ts, hooks/lib/early.ts, hooks/lib/attempts.ts, hooks/lib/regtypes.ts, tests/modresume.test.ts, tests/node/modresume.node.mjs, tests/node/early.node.mjs, docs/internals.md, docs/configuration.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, hooks/lib/configtable.ts, hooks/lib/review.ts]
red_test: tests/modresume.test.ts: with modResume in early and autoEscalate off, a verdict refuted on the gate sends the worker one message and the row's next clause says resumed by the mod
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

A verdict refuted on the gate, the red test or the sha has one next step: the same worker is told what failed and tries again. Today the main assistant reads the row and sends that message by hand, which costs a turn of the most expensive seat for a step with no decision in it. This card lets the mod send that one resume, and only that one; failures that need a decision (scope, files, a missing report, a review refute) still go to the main assistant.

## Decided

What exists (read, mostly not changed):

- In `finalizeOnce` in `hooks/register.ts`, after the advice is known, the mod sends the resume text itself when the option `autoEscalate` is on, the advice's kind is `resume` and the spawn has an agent id. A delivered send makes the row's next clause `resumed agent=<id> (autoEscalate)` and leaves no owed row; an undelivered one keeps the advice and adds `(autoEscalate could not deliver: <reason>)`.
- The `session.send` hook sees the mod's own send (its origin is this plugin) and, after a delivered send, calls `recordResume`, which writes the resume attempt and charges it. So a resume the mod sends is counted exactly as one the main assistant sends.
- `ESCALATING_CLAIMS` in `hooks/lib/attempts.ts` is the list `sha`, `gate`, `red`. `isProveResume` and `holdsForbidAmend` are in `hooks/lib/verify.ts`. `advise` gives the stop line at the budget, so nothing reaches the send there.

The new switch:

- The known names in `hooks/lib/early.ts` gain `modResume`. Nothing else in that file changes.
- The send in `finalizeOnce` runs when the advice's kind is `resume`, the spawn has an agent id, and either `autoEscalate` is on (today's behaviour, for every resume advice) or the repo file's `early` names `modResume` and the new function below says yes.

The deciding function (pure, in `hooks/lib/verify.ts`, no `$`), given the verdict, the report's gate, the first failed claim's name and the verifier's lines. It gives true in two cases only:

- the verdict is `refuted`, the first failed claim is one of `ESCALATING_CLAIMS` (read the claim the way `advise` reads it: the given name, else the first failed claim of the lines), and `holdsForbidAmend(lines)` is false;
- `isProveResume(verdict, reportGate)` is true (an unverified verdict whose advice is to prove named claims).

It gives false for everything else. Named, so no one has to infer them:

- a first failed claim of `scope`, `files`, `branch` or `pr`;
- a no-report;
- a consistent verdict whose report says the gate failed (the worker already knows; the brain decides);
- a gate failure that holds an amend lifting a forbid (the advice there is "approve the amend, then resume": the approval is the main assistant's);
- a refuted verdict with no failed claim named.

The row, when the send was made under `modResume` with `autoEscalate` off:

- delivered: the next clause is `resumed by the mod agent=<id>`, and no owed row is left;
- not delivered: the next clause is today's advice followed by `(the mod could not deliver the resume: <reason>)`, and the owed row is as today.
- With `autoEscalate` on, the wording is exactly today's, whether or not `modResume` is also named.

Who sent it:

- `AttemptRecord` in `hooks/lib/attempts.ts` gains `by?: 'mod'`. `recordResume` sets it when the delivered send came from this plugin (the test the `session.send` hook already makes), whichever switch caused the send. A resume the main assistant sends has no `by`.
- The ledger row of that attempt's verdict carries the field with the rest of the record.

The reviewer's resume:

- The send after a review refute (further down, where `reviewResumeText` is used) is not changed: it stays switched by `autoEscalate` alone. With `modResume` named and `autoEscalate` off, a review refute sends nothing and its row is as today.

The texts:

- `docs/configuration.md`, the `early` row: after the text for the names already there, add, word for word: `` `modResume` (a verdict refuted on the gate, the red test or the sha, or one that asks the worker to prove a claim, is sent back to the same worker by the mod; scope and files failures still go to the main assistant) ``.
- `docs/internals.md` gets a short paragraph beside the description of the resume: which verdicts the mod resumes itself, which it never does (the five above and a review refute), that the resume is charged like any other, and that `by: 'mod'` on a resume attempt marks it.
- `CHANGELOG.md`, under `## Unreleased`, `### Added`, word for word, with this card's id and issue:

~~~
- **The mod can send the first resume itself.** Where the repo file's `early` list names `modResume`, a verdict refuted on the gate, the red test or the sha, or one that asks the worker to prove a claim, is sent back to the same worker by the mod. Scope and files failures still go to the brain. (MOD-549, #790)
~~~

## Left to you

- The name of the deciding function and how its inputs are passed.
- How `recordResume` learns that the send came from this plugin.
- How each engine test sets `early` in the repo file and brings about each verdict: the tests the cards before this one added for `reportAsk` and `gitVerify` show the first, and the existing tests that set `autoEscalate` show the second. Those files are read, not changed.
- Where in `docs/internals.md` the paragraph goes.
- If the tests need a field on a type in `hooks/lib/regtypes.ts`, it is in scope for that; say in the hand-back what was added.

## Not in this card

- Removing `autoEscalate` (the next card).
- Any respawn or step up by the mod. The mod's resume is the same worker, once per line of attempts, as `advise` already limits it.
- Any change to the resume text, to the advice, to the budget count or to what a review refute does.
- Making `modResume` unconditional: that is decided after ten such resumes are on record.

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. In the same test the message holds the resume text the main assistant would have been told to send, the resume attempt's record carries `by: 'mod'`, and no owed row is left for that verdict.
- `tests/modresume.test.ts` (new, engine), each with `modResume` in `early` and `autoEscalate` off: a verdict refuted on scope sends nothing and its row and owed row are as today; a no-report sends nothing; a consistent verdict whose report says the gate failed sends nothing; a gate failure that holds an amend lifting a forbid sends nothing; an unverified verdict whose advice is to prove named claims sends the prove text and says `resumed by the mod`.
- At the budget nothing is sent and the row holds today's stop line. With neither switch nothing is sent. A send that is not delivered leaves today's advice followed by `(the mod could not deliver the resume: <reason>)` and today's owed row. A test for each.
- With `modResume` named and `autoEscalate` off, a review refute sends the worker nothing. A test shows it.
- A resume the main assistant sends itself is recorded with no `by` field. A test shows it.
- `tests/node/modresume.node.mjs` (new) checks the deciding function: true for a refuted verdict whose first failed claim is `sha`, `gate` or `red`, and for a prove resume; false for `scope`, `files`, `branch` and `pr`, for a no-report, for a consistent verdict with a failed gate, for a gate failure whose lines hold an amend that lifts a forbid, and for a refuted verdict with no failed claim.
- `hooks/lib/early.ts` changes only by the name `modResume` joining the known names; `tests/node/early.node.mjs` holds the new name where it pins the list.
- With `autoEscalate` on, every row and message is exactly as today. Every existing test that sets `autoEscalate` passes unchanged. If one of them fails only because a record it compares whole now carries `by`, stop and send an amend that names the test and its file.
- `docs/configuration.md`, `docs/internals.md` and `CHANGELOG.md` hold the texts given under Decided. No other line of `docs/configuration.md` or `CHANGELOG.md` changes.
- No existing test is deleted, weakened or inverted except a list of known names in `tests/node/early.node.mjs`, if one is pinned there.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 1,500 bytes; the hand-back says what the added bytes are.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/modresume.test.ts: with modResume in early and autoEscalate off, a verdict refuted on the gate sends the worker one message and the row's next clause says resumed by the mod
- Red test: failed before the change (.delegation/MOD-549/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2667 pass, 0 fail, 1497 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2615 pass, 0 fail, Ran 2615 tests across 142 files. [103.98s] · 1.7 min · verify pass reused at merge
- Test files changed: 3 (tests/modresume.test.ts, tests/node/early.node.mjs, tests/node/modresume.node.mjs); tests added: 24
- Worker ran:
  - ran `node bin/typecheck.mjs .` and the full node and engine suites before and after the change -> typecheck exit 0, all green after; before the change the red e
  - the engine test with `modResume` named and `autoEscalate` on -> the row stays `resumed agent=agent-4 (autoEscalate)`, with no `by the mod` wording
  - all existing tests that set `autoEscalate` ran unchanged -> pass; none compared a whole record, so no amend was needed

## Review

Brain review (Fable 5.2): read every changed line of hooks/lib and hooks/register.ts and the docs diff at 063f90e. The send in finalizeOnce runs under autoEscalate exactly as before, or, with autoEscalate off and modResume named in early, only when modResumes says yes: a refuted verdict whose first failed claim is sha, gate or red with no forbid amend waiting, or a prove verdict. The two new wordings are as the card gives them; recordResume marks by: mod from the session.send hook's own-plugin test; the review-refute send is untouched. One Sonnet attempt; review 21 confirmed, none refuted. Gates: validate 0, node 2667, typecheck 0, engine 2615. hooks/register.ts 693,092 to 693,602 bytes.
