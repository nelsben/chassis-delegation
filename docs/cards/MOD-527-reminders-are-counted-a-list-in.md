---
id: MOD-527
title: Reminders are counted: a list in one library file, a ledger row for each raise of four of them, and at most one of those four per turn
domain: mod
tier: standard
status: merged
issue: 755
scope: [hooks/lib/reminders.ts, tests/node/reminders.node.mjs, tests/reminders.test.ts, hooks/register.ts, docs/internals.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, docs/guide.md, docs/cards/**, docs/spikes/**, .claude-plugin/**, hooks/templates/**, hooks/types/**, bin/**, tests/harness.ts, tests/node/regsize.node.mjs, hooks/lib/advisor.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/drive.ts, hooks/lib/brain.ts, hooks/lib/notes.ts]
red_test: tests/node/reminders.node.mjs: two limited reminders asked for in one turn give one show and one hold, and after the reset both can show again
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

The mod sends several kinds of unasked text that ask the main assistant to do something. It cannot say how often it sends each or whether any is acted on, so none can be retired on evidence, and two can arrive in one turn. This card adds the list, the raised row and the one-per-turn limit for the four reminders that are appended as rows of their own; the next card adds the raised row for the other five.

## Decided

- **What a reminder is.** A message the mod sends unasked that asks the main assistant (the brain) or a worker to do something. Ten of today's messages are that:

  | Name | Audience | The message today | Under the one-per-turn limit |
  | --- | --- | --- | --- |
  | `driveWarn` | brain | the row a repeated or polling command gets ("… Move: …") | yes |
  | `freshSession` | brain | "start a fresh session at the next phase boundary" | yes |
  | `brainEdit` | brain | "the brain edited <path> itself; a card would have delegated it" | yes |
  | `notesPrompt` | brain | "a round of tasks closed: write the review note …" | yes |
  | `readyFallback` | brain | the `ready:` line for a queued task the mod does not start itself | no: it rides in the verdict row and says a slot is free |
  | `stall` | brain | "<id> stalled <n> min …" | no: it reports a fact about a worker |
  | `landNudge` | brain, in the band | the lead line after a prompt that describes work | no: it is a band line, not a row |
  | `parentNudge` | brain, in the band | "parent #N has M open tasks; land the next or close it" | no: the same |
  | `advisorCue` | brain, inside a verdict row | the advisor line | no: it rides in a row that shows anyway |
  | `spendWarn` | worker | "you have spent about $X of a $Y ceiling; wrap up now …" | no (one per worker turn end, which is already so) |

- **The list.** A new file, `hooks/lib/reminders.ts`, holds the ten entries: `name`, `audience` (`'brain'` or `'worker'`), `limited` (true for the four marked yes) and `followed`, one sentence that says what "acted on" means (for the cards after this one; write "not decided yet" for `freshSession` and `advisorCue`). It also holds the pure functions below. A later card that adds a reminder adds a name here.
- **The raised row.** One ledger row each time a reminder is shown: `{ kind: 'reminder', event: 'raised', name, rid, audience, at, sessionId, task?, subtask?, attempt?, agentId? }`. `rid` joins the row to a later outcome row and is unique within the session. The four reminders of this card are about no worker, so their rows carry none of the four optional fields.
- **Which raises this card writes.** The four limited ones, at the place each is appended today: the row from the repeat-command step, the fresh-session row at the brain's turn end, the own-edit warning row, and the review-note prompt row. The other five raise sites are the next card's. The advisor cue never gets a `reminder` row: its `advisor-cue` row stays as it is and a later card counts it as a raise.
- **The limit.** At most one of the four limited reminders is appended to the conversation in one turn of the main assistant. The first to fire is shown. The turn mark is cleared when a new turn of the main assistant starts, whoever started it (the person's prompt or the mod's own wake-up). A reminder that fires at or after a turn's end (the fresh-session row, the review-note prompt) belongs to the turn that just ended.
- **A held reminder** (due, and another was already shown this turn) is not appended, writes no ledger row, and does not use up its own "once": it is due again at its next chance. It leaves one debug line.
- **Pure functions in the library file** (names are yours): one that builds the raised row from its fields and the list; one that takes the turn mark and a name and answers show or hold with the new mark; one that gives the cleared mark.
- **Where the row goes.** Through the same function that writes every other ledger row, so nothing is written when the `ledgerFile` option is off, and nothing is added to the store. The rows are measures: nothing reads them yet.
- The largest file gains only the turn mark, its reset and the calls. Everything that can be pure is in the library file.

## Left to you

- The form of `rid`, within "unique in the session".
- Where exactly the turn mark is cleared, within the rule above.
- The names of the functions and of the list's export.
- How each engine test brings its reminder about (the existing tests of each reminder show a way: `tests/drive.test.ts`, `tests/brain.test.ts`, `tests/notes.test.ts`).

## Not in this card

- No outcome row, no count, no scorecard table: later cards.
- No raised row for `readyFallback`, `stall`, `landNudge`, `parentNudge` or `spendWarn`: the next card.
- No reminder's wording, trigger, option or own limit changes, and no option is added.
- `docs/guide.md` is not touched: it describes the advisor cue's row, which does not change.

## Changelog

Under `### Changed` in the Unreleased section (add the heading above `### Removed` if it is not there), with this card's id in place of `MOD-nnn`:

~~~
- **Reminders are counted, and at most one shows per turn.** Each reminder the mod raises writes a `reminder` row to the ledger. When two would be appended to the brain's conversation in one turn, the first is shown and the other waits for its next chance. Nothing needs changing. (MOD-nnn, #755)
~~~

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. `tests/node/reminders.node.mjs` also checks: the list holds exactly the ten names `driveWarn`, `freshSession`, `brainEdit`, `notesPrompt`, `readyFallback`, `stall`, `landNudge`, `parentNudge`, `advisorCue`, `spendWarn`; exactly four are limited (`driveWarn`, `freshSession`, `brainEdit`, `notesPrompt`); only `spendWarn` has the audience `worker`; a reminder that is not limited always shows and does not use up the turn; the raised row for a name holds `kind: 'reminder'`, `event: 'raised'`, the name, the `rid`, the audience from the list, `at` and `sessionId`, and holds `task`, `subtask`, `attempt` and `agentId` only when given.
- `tests/reminders.test.ts` (new, engine tests) checks, with the ledger read from the test's own repo folder: each of `driveWarn`, `freshSession`, `brainEdit` and `notesPrompt` writes one raised row with its name when its row is appended to the conversation; two of them due in one turn append one row and write one raised row, and the other leaves no row in the conversation or the ledger; a `freshSession` held that way is appended at the next turn end at which it is due; with the `ledgerFile` option off the reminder is still shown and no row is written.
- A held reminder leaves its own once-mark unset: the repeat-command watch's `warned` flag for `driveWarn`, the session's store key for `freshSession`, the turn flag for `brainEdit`, the notes record's time for `notesPrompt`. It leaves one debug line that names it.
- No reminder's text, trigger or own limit changes. The `advisor-cue` ledger row and every existing test of it are unchanged, and no second row is written for the advisor cue.
- The raised row is written through the function that writes every other ledger row, so two raises of one reminder in one session are two rows (the duplicate check has no key for a row with no verdict; the node test states this with `ledgerHas` from `hooks/lib/attempts.ts`, which is read and not changed).
- `hooks/lib/reminders.ts` takes no engine interface and holds no module state. `hooks/register.ts` gains only the turn mark, its reset, and the calls at the four raise sites.
- `docs/internals.md`, in the list of ledger lines under the ledger file's heading, gains one item that gives the raised line's fields, says one is written each time a reminder is shown, names `hooks/lib/reminders.ts` as the list, and says the advisor cue keeps its own line. No other line of that file changes.
- `CHANGELOG.md` gains the one line given under "Changelog" above, word for word, under `### Changed` in the Unreleased section, with this card's id in it. No other line of that file changes.
- No existing test is deleted, weakened or inverted, and no existing test file changes.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 3,000 bytes; the hand-back says what the added bytes are.

## Testing

- Planned: tests/node/reminders.node.mjs: two limited reminders asked for in one turn give one show and one hold, and after the reset both can show again
- Red test: failed before the change (.delegation/MOD-527/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2552 pass, 0 fail, 1300 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2413 pass, 0 fail, Ran 2413 tests across 132 files. [91.11s] · 1.5 min · verify pass reused at merge
- Test files changed: 2 (tests/node/reminders.node.mjs, tests/reminders.test.ts); tests added: 20
- Worker ran:
  - new engine cases for each of the four raised rows -> pass
  - `driveWarn` then `brainEdit` in one turn, and the reverse -> one row appended and one raised row, the held one is shown after the next turn starts
  - `driveWarn` then `freshSession` at turn end -> held, then appended at the next turn end it is due
  - `freshSession` at turn end then the idle review-note prompt -> prompt held, then shown the next turn
  - `ledgerFile` off -> reminder shown and no ledger file written
  - two raises of one reminder -> two rows with different rids

## Review

Brain review (Fable 5.2): read the diff at 63be073. Six files, no existing test changed. The new library file holds the list of ten reminders, the turn mark, the row id and the raised row, with no engine interface and no module state. In hooks/register.ts one helper, `showReminder`, sits in front of the four appended reminders: it holds a second limited reminder in the same turn (a debug line, no row, its own once-mark left unset so it is due again), and when it shows one it sets the once-mark, appends the row and writes the raised row to the ledger. The worker added a close flag so that a turn-time reminder after a turn end counts for the next turn while the idle review-note prompt still counts for the ended one; that keeps the existing once-per-turn test for the brain-edit warning as it was. hooks/register.ts 665,694 to 667,442 bytes (+1,748, under the 3,000 allowed). Review: 19 confirmed, 1 unverifiable (a second engine run), 0 refuted. Gates green: validate, node 2552, typecheck, engine 2413.
