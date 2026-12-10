---
id: MOD-624
title: With planRoutine one reminder, recordOutcome, asks the main assistant in its state section to record an outcome, in place of the two land reminders
domain: mod
tier: standard
tier_reason: Many files but every rule, name and text is decided in the card and the settle machinery exists
status: merged
judged: 0cf72d7e91a6744eb7aa36a73e3504abe934b582
patch: 93a7b6c29ed0a141a8a23a98b7fea90750efdc0a
issue: 957
fixes: []
scope: [hooks/lib/landnudge.ts, hooks/lib/reminders.ts, hooks/lib/compaction.ts, hooks/register.ts, tests/node/outcome.node.mjs, tests/node/reminders.node.mjs, tests/node/focus.node.mjs, tests/reminders.test.ts, docs/guide.md, docs/internals.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/focus.ts, hooks/lib/brain.ts, skills/**, tests/landnudge.test.ts, tests/node/evidence.node.mjs, tests/fixtures/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

The two land reminders are drawn only in the band above the prompt, which the person sees and the main assistant does not, so the one they are written for cannot act on them. Where the planning routine is on, one reminder shown in the state section of the next turn takes their place and is counted like any other reminder.

## Decided

Everything below applies only where `earlyOn(cfg, 'planRoutine')`. Without it, no behaviour changes.

1. **The signal**, in `hooks/lib/landnudge.ts`, three exported pure functions:
   - `statesDecision(text: string): boolean`. On the trimmed text: false when it starts with `/`; otherwise true when it matches, as whole words in any letter case, one of `decided`, `decision`, `agreed`, `approved`, `go with`, `we will`, `instead of`. No minimum length, and an issue number in the text does not rule it out.
   - `outcomeSignal(text: string): boolean` is `describesWork(text) || statesDecision(text)`. `describesWork` is not changed.
   - `outcomeLine(focus?: number): string`. With a number: `lead: record this on #12 (decision, discovery or design) or say it is not project work` (with that number). With none: `lead: pick a focus epic (tree tool, focus: true) and record this there, or say it is not project work`.
2. **The reminder's entry**, in `hooks/lib/reminders.ts`: `REMINDERS` gains, directly after `parentNudge`, `{ name: 'recordOutcome', audience: 'brain', limited: false, followed: '…' }` with this `followed` text, word for word: `in the first turn of the main assistant that starts after the raise, a land, land_plan, tree_import or card tool call; that turn ending without one is not followed. The mod cannot see a correct "it is not project work", so that also counts as not followed and the rate is a floor`. The comment above the list says twelve.
3. **The outcome rule**, in the same file. `recordOutcome` joins `OUTCOME_NAMES` and `COUNTING_NAMES`. In `waitFor` it is replaced like a lead line (a new raise drops an older waiting one of the same name). In `settles`:
   - `prompt`: no effect on it (the prompt starts the turn that counts);
   - `tool` with `land`, `land_plan` or `card`: followed (true), whether or not it is counting; `dispatch`, `verdict`, `merge`: no effect on it;
   - `turnEnd` while counting: not followed (false);
   - every other event: no effect.
   The `OutcomeEvent` type does not change (a tree import is already sent as `land_plan`). The rules for `landNudge` and `parentNudge` do not change.
4. **`hooks/register.ts`.** Two module variables beside `landPending` and `landLine`: one holds whether this turn's prompt carried the signal and nothing has recorded yet (call it `outcomePending`), one holds the line now shown (call it `outcomeShown`, without a leading dash).
   - `prompt.submit`, the branch for a person's own prompt (`!ours`): `landPending` is not set (it stays undefined, so `landNudge` is never raised) and `outcomePending = outcomeSignal(e.text)`. The existing `settleReminders` call and the `landLine` clear stay.
   - `landSeen`: for `land`, `land_plan` and `card` (a tree import arrives as `land_plan`) it also sets `outcomePending` false and clears `outcomeShown`, and redraws when a line was shown. For `dispatch`, `verdict` and `merge` it leaves both alone.
   - `turn.complete`, the main assistant's branch, in this order: the existing `settleReminders({ on: 'turnEnd' })` call first; then `outcomeShown` is cleared (redraw if it was set); then, if `outcomePending`, it is set false, `outcomeShown = outcomeLine(<the session's focus number, or none>)`, `raiseReminder($, 'recordOutcome')` and a redraw. The raise must come after the turn-end settle, so that the turn that raised it never settles it. The existing `landNudge` raise there is unchanged (it cannot fire, because `landPending` is never set).
   - The merge-finish code that sets `parentLine` and raises `parentNudge`: the whole block does not run.
   - The focus number is the session's own focus as `focusRefresh` reads it (`ownFocus` over the focus file); a failed read is no focus.
   - The band: the line it draws is `outcomeShown ?? landLine ?? parentLine`.
   - The snapshot for the state section gains `lead`, set to `- ` followed by `outcomeShown` when it is set.
5. **`hooks/lib/compaction.ts`.** `StateSnapshot` gains `lead?: string`. `composeSection` puts it directly after the focus line (after the last posture line when there is no focus line). Like the focus line it is never dropped and is counted in the reserve passed to `renderState`.
6. **Docs.** `docs/guide.md`, in the focus part: one paragraph on the reminder (when it is raised, the two texts, that it shows for one turn, what counts as followed, and that the two land reminders do not run where `planRoutine` is named). `docs/internals.md`, the bullet that describes the reminder ledger rows: add one sentence naming `recordOutcome` and its outcome rule; do not rewrite the rest of the bullet.
7. **`CHANGELOG.md`**, under `## Unreleased`, `### Added`, as the last entry there, word for word:

~~~
- **One reminder to record an outcome** (where `planRoutine` is named). When the person describes work or states a decision and the turn records nothing, the main assistant's next turn carries one line asking it to record the outcome on the focus epic or to say it is not project work. It takes the place of the two reminders about landing an issue there. Each raise and what followed is counted like any other reminder. (MOD-624, #957)
~~~

## Tests

- Node, new `tests/node/outcome.node.mjs`: `outcomeSignal('agreed, go with the second one')` is true; `'thanks'` is false; a prompt starting `/` that holds a decision word is false; `statesDecision` matches each of the seven as a whole word in any case and does not match inside a longer word (`undecided`, `disagreed`); a decision prompt that names `#12` is still a signal; both texts of `outcomeLine`.
- Node, `tests/node/reminders.node.mjs`. This file pins the list and must change: the exact list of names (eleven, now twelve, `recordOutcome` after `parentNudge`), the count of brain-audience entries (9, now 10), the list of not-limited names, and any title that says eleven. Add the settle cases of rule 3: a card call settles it followed; a dispatch call leaves it waiting; a prompt leaves it waiting; a turn end before a turn start leaves it waiting; turn start then turn end settles it not followed; a second raise drops the first with no row. The checks on `landNudge`, `parentNudge` and on the names with no outcome rule must pass unchanged.
- Node, `tests/node/focus.node.mjs`: one new test that `composeSection` puts `lead` directly after the focus line, and after the posture lines when there is no focus line, and keeps it when many rows are cut. The existing test there must pass unchanged.
- Engine, `tests/reminders.test.ts`, a new describe (copy the set-up of the `landNudge` describe there, and from `tests/focus.test.ts` how `planRoutine` is named and a focus is set; read the helpers, do not change `tests/focus.test.ts`):
  - `planRoutine` named, a focus on #12: the prompt `we decided to drop the menu`, a turn with no tool call: one raised row named `recordOutcome`; the next composed state section holds `- lead: record this on #12 (decision, discovery or design) or say it is not project work` directly after the `- focus:` line; the band's line is the same text without the dash.
  - that next turn calls the card tool: an outcome row with followed true, and the section composed after it has no lead line.
  - the same, but the next turn calls nothing: an outcome row with followed false, and the turn after has no lead line.
  - no focus: the line is the no-focus text.
  - `planRoutine` named: a prompt that describes work (one the `landNudge` tests use) raises no `landNudge` row, and a merge finish that would set the parent line raises no `parentNudge` row (if the file has no helper that reaches a merge finish, leave the parent case out and say so).
  - a turn whose prompt carries the signal and which calls the card tool raises nothing.
- Without `planRoutine`: the existing `landNudge` and `parentNudge` tests, `tests/landnudge.test.ts` and `tests/node/evidence.node.mjs` pass unchanged.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

`hooks/register.ts` has a byte ceiling (720,000, held by a test you may not change). Keep what you add there short and give the file's byte size in your report.

## Left to you

- choice: the two variables' names, and whether the focus number comes from the read `focusRefresh` makes at the same turn end or from a read of its own.
- choice: the wording of the two doc additions.

## Not in this card

- The entry tool does not settle this reminder yet: today it only reads. The card that lets it write adds that.
- The two old reminders stay in the list and keep running where `planRoutine` is not named.
- No option, no command, no change to `bin/**`, and no change to the band's drawing code.

## Done when

- Where the repo file's `early` list names `planRoutine`: a person's prompt that describes work or states a decision, followed by a turn of the main assistant with no land, land_plan, tree_import or card tool call, raises `recordOutcome` at that turn's end (one raised row), and neither `landNudge` nor `parentNudge` is ever raised.
- The line shows in the state section of the main assistant's next turn, directly after the focus line (or where the focus line would be), and in the band; it names the focus epic's number when the session has a focus and uses the no-focus text when it has none; it is gone after that turn ends.
- A land, land_plan, tree_import or card tool call in that next turn writes an outcome row with followed true and clears the line at once; that turn ending without one writes an outcome row with followed false.
- Without `planRoutine` nothing changes: the two land reminders run as today and their existing tests pass unchanged.
- `REMINDERS` holds twelve entries with `recordOutcome` directly after `parentNudge`, audience brain, not limited, and a `followed` text that says a correct "not project work" counts as not followed.
- docs/guide.md and docs/internals.md name the reminder and what followed means; CHANGELOG.md carries the entry in Decided.
- validate, the node suite, the typecheck and the engine suite pass.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-624/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 3012 pass, 0 fail, 1626 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2742 pass, 0 fail, Ran 2742 tests across 155 files. [155.17s] · 2.6 min · verify pass reused at merge
- Test files changed: 4 (tests/node/focus.node.mjs, tests/node/outcome.node.mjs, tests/node/reminders.node.mjs, tests/reminders.test.ts); tests added: 14
- Worker ran:
  - engine tests in `tests/reminders.test.ts` (new describe for `recordOutcome`) -> all pass in the full engine run

## Review

Brain review (Fable 5.2): read the source diff at 0cf72d7. `statesDecision`, `outcomeSignal` and `outcomeLine` are as the card gives them; `recordOutcome` sits after `parentNudge` with its own branch in `settles` (land, land_plan and card follow it; a counted turn end does not; nothing else touches it). In register.ts the prompt hook sets `outcomePending` only with `planRoutine`, the turn end clears the shown line and raises after the turn-end settle, the parent line is not set with `planRoutine`, and the band and the state section read `outcomeShown`. Without `planRoutine` the land reminders are unchanged. Reviewer: 14 confirmed, 0 refuted, 2 unverifiable (the order of the worker's own runs). Gate green at the sha. Known limit, stated in the card: the entry tool does not settle this reminder until it can write.
