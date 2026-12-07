---
id: MOD-531
title: The scorecard lists each reminder: how often it was raised, how often it was followed, and a mark on the ones that are mostly ignored
domain: mod
tier: standard
status: merged
issue: 759
scope: [bin/evidence.mjs, tests/node/evidence.node.mjs, tests/node/reminders.node.mjs, tests/fixtures/evidence/ledger-g.jsonl, docs/guide.md, CHANGELOG.md]
forbid: [hooks/**, README.md, docs/upgrading.md, docs/internals.md, docs/cards/**, docs/spikes/**, .claude-plugin/**, tests/harness.ts, tests/node/regsize.node.mjs, tests/reminders.test.ts, tests/fixtures/evidence/ledger-a.jsonl, tests/fixtures/evidence/ledger-b.jsonl, tests/fixtures/evidence/ledger-c.jsonl, tests/fixtures/evidence/ledger-d.jsonl, tests/fixtures/evidence/ledger-e.jsonl, tests/fixtures/evidence/ledger-f.jsonl, bin/typecheck.mjs, bin/ts-resolve.mjs, bin/chassis-hook.mjs]
red_test: tests/node/evidence.node.mjs: the scorecard of the reminder fixture counts driveWarn as raised 3, followed 1, not followed 1
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

The reminder rows are written and nothing reads them. This card counts them in the scorecard script so that a reminder nobody follows can be seen and then reworded or removed. It reads ledgers only; the mod itself does not change.

## Decided

- The count lives in `bin/evidence.mjs`, beside the scorecard's other counts. That script is plain Node with no import from `hooks/`, and it stays so: it is run on its own against ledgers from many repos.
- What is read, from every ledger given:
  - a raised row: `kind: 'reminder'`, `event: 'raised'`, with `name` and `rid`;
  - an outcome row: `kind: 'reminder'`, `event: 'outcome'`, with `rid` and `followed` (`true` or `false`);
  - a row with `kind: 'advisor-cue'`: one raise of `advisorCue`. That reminder keeps its own row and writes no `reminder` row.
- An outcome is joined to its raise by `rid`, inside one ledger. An outcome whose `rid` matches no raise is ignored. A second outcome for one `rid` is ignored.
- Per name, over all ledgers given: `raised`, `followed`, `notFollowed`, and `rate` = followed divided by (followed + notFollowed), or `null` when that sum is 0.
- `note`:
  - `'raised only'` for the names that have no outcome rule. They are `freshSession` and `advisorCue`, held as a short list in the script.
  - `'review'` when followed + notFollowed is 50 or more and `rate` is under one third. The count is of raises that have an outcome, not of raises: a raise can end with no outcome by design, and a name with 50 raises and three outcomes would otherwise be marked from three rows.
  - otherwise no `note` key.
- JSON output: `scorecard.reminders`, an object keyed by reminder name, holding only the names that have at least one raise. It is `{}` when there is none.
- Text output (`--scorecard`): when at least one name has a raise, a blank line and then a block after the blocks printed today. First column left-aligned, the rest right-aligned, as the brains block is:

  ```
  reminder      raised  followed  not  rate  note
  driveWarn         62        10   40   20%  review
  freshSession      12         -    -     -  raised only
  ```

  One line per name, most raised first, ties by name. `followed` and `not` are `-` for a raised-only name; `rate` is `-` when `null`; `note` is empty when there is none. With no raise at all the block is not printed, so today's output does not change.
- `--by-repo` adds nothing for reminders: the block is over all ledgers given.
- The reminder rows already pass the script's card counting untouched (a row with an `event` is skipped there). This card does not change that.
- The new fixture `tests/fixtures/evidence/ledger-g.jsonl` is made up for the test: plain task ids such as `T-1`, session ids such as `s1`, no real name or path. It holds at least: three `driveWarn` raises with one `true` and one `false` outcome; one name with 50 or more outcomes and a rate under one third; one name with 50 or more raises, fewer than 50 outcomes and a rate under one third; one name with raises and no outcome; a `freshSession` raise; an `advisor-cue` row; an outcome with an unknown `rid`; two outcomes for one `rid`.
- `docs/guide.md`, added at the end of the paragraph that starts "Run `node bin/evidence.mjs --scorecard`":

  > When a ledger holds reminder rows, a last block lists each reminder the mod raised: `raised` is how often it was shown, `followed` and `not` are how often the mod then saw it acted on or passed over, and `rate` is followed over the two. Not every raise has an outcome, so the two need not add up to `raised`. `review` marks a reminder with 50 outcomes or more that was followed less than one time in three: reword it or remove it. `raised only` marks a reminder the mod cannot see an outcome for.

## Changelog

The entry that starts `- **Reminders are counted` gains this sentence before its bracket, and this card's id inside the bracket:

```
The scorecard (`node bin/evidence.mjs --scorecard`) lists each reminder with how often it was raised and followed.
```

## Left to you

- The names of the new functions in the script and where in it the counting goes.
- Which name plays each part in the fixture, and the row counts beyond the ones the Done-when lines fix.
- How the node test reads the list from `hooks/lib/reminders.ts` (the other node tests that import a library file show the way) and how it finds the script's short list in the script's text.

## Not in this card

- No change under `hooks/`: no reminder is reworded or removed here. That is decided from this table, later.
- No week-by-week split of the reminder counts.
- No new command-line flag.

This card's red test is a node test: run the node suite for the red run and again at the end, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (`claude plugin test` takes a folder, not one file; about 90 seconds).

## Done when

- The red test passes: with the new fixture `tests/fixtures/evidence/ledger-g.jsonl`, the JSON output's `scorecard.reminders.driveWarn` is `{ raised: 3, followed: 1, notFollowed: 1, rate: 0.5 }` (no `note` key, since it is under 50 raises).
- `tests/node/evidence.node.mjs` also checks, on the same fixture: a name with 50 or more outcomes (followed plus not followed) and a rate under one third has `note: 'review'`; a name with 50 or more raises, fewer than 50 outcomes and a rate under one third has no note; a name with raises and no outcome row has `rate: null` and no note; `freshSession` and `advisorCue` have `note: 'raised only'` and `rate: null`; an `advisor-cue` row counts as one raise of `advisorCue`; an outcome row whose `rid` matches no raised row is ignored; a second outcome row for one `rid` is ignored.
- `node bin/evidence.mjs --scorecard` on the fixture prints a reminder block after the blocks it prints today, with the head `reminder raised followed not rate note` and one line per name, most raised first. On a ledger with no reminder row and no `advisor-cue` row the text output is byte for byte what it is today; a test shows it on `ledger-c.jsonl`.
- The text and JSON output hold no task id, session id, agent id, `rid` or path from the reminder rows. A test checks the fixture's ids do not appear in either output.
- A node test in `tests/node/reminders.node.mjs` reads the reminder list from `hooks/lib/reminders.ts` and the text of `bin/evidence.mjs`, and fails when the script's list of names with no outcome rule differs from the names whose `followed` sentence in the list is `not decided yet` (after the card before this one they are `freshSession` and `advisorCue`).
- The card counts and every other number the script prints are unchanged on the six existing fixtures: no existing assertion changes, except that an existing assertion listing the keys of `scorecard` may gain `reminders`.
- `docs/guide.md`: the paragraph under the heading `## Is the mod working?` gains the sentences given under Decided. No other part of that file changes.
- `CHANGELOG.md`: the entry that starts `- **Reminders are counted` gains the sentence given under Changelog and this card's id inside its bracket. No other line of that file changes.
- `bin/evidence.mjs` still imports only Node built-ins. No file under `hooks/` changes.
- No existing test is deleted, weakened or inverted, except one: in `tests/node/advisor.node.mjs`, the test that compared the whole scorecard value with and without an `advisor-cue` row now checks that the cue adds one `advisorCue` raise to the reminder block and that every other figure is the same. `hooks/register.ts` is not touched, so its size is unchanged; the hand-back says so.

## Testing

- Planned: tests/node/evidence.node.mjs: the scorecard of the reminder fixture counts driveWarn as raised 3, followed 1, not followed 1
- Red test: failed before the change (.delegation/MOD-531/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2586 pass, 0 fail, 1346 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2459 pass, 0 fail, Ran 2459 tests across 132 files. [92.69s] · 1.5 min · verify pass reused at merge
- Test files changed: 4 (tests/fixtures/evidence/ledger-g.jsonl, tests/node/advisor.node.mjs, tests/node/evidence.node.mjs, tests/node/reminders.node.mjs); tests added: 8

## Review

Brain review (Fable 5.2): read every changed line of bin/evidence.mjs. Reminder and advisor-cue rows are collected before the other row kinds and were skipped by the judged-row test before, so no existing figure moves; outcomes join their raise by rid inside one ledger; an unknown rid and a second outcome are ignored; the review mark needs 50 outcomes and a rate under one third. The first verdict was refuted on scope, and the fault was the card's: an existing test in tests/node/advisor.node.mjs compared the whole scorecard value with and without an advisor-cue row, and the card neither named it nor put the file in scope. The worker changed that one test and sent an amend; the amend was granted, the Done-when corrected to name the test, and the same commit judged again: consistent, review 11 confirmed, 0 refuted. hooks/register.ts unchanged at 671,859 bytes.
