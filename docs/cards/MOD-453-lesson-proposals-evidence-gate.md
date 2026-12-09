---
id: MOD-453
title: "With lessonProposals on, a card that passes review on attempt 2 or later after a refuted attempt may propose one lesson; the mod checks its evidence in code and holds it in a pending file until /delegation lesson approves it"
domain: mod
tier: standard
status: merged
judged: c222fcedf01c897ee115ec4e1f352210629c58c6
patch: 8965dab25a651931024beb6770b9e003420bf0db
issue: 663
scope: [hooks/lib/lessons.ts, hooks/lib/review.ts, hooks/templates/review.md, hooks/register.ts, hooks/lib/repoconfig.ts, hooks/lib/regtypes.ts, hooks/lib/configtable.ts, .claude-plugin/plugin.json, docs/configuration.md, docs/guide.md, CHANGELOG.md, tests/node/lessons.node.mjs, tests/lessonproposals.test.ts, tests/configcmd.test.ts, tests/options.test.ts]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, hooks/templates/brief.md, hooks/lib/dispatch.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, bin/**, tests/node/regsize.node.mjs, docs/cards/**, docs/spikes/**, .claude-plugin/types/**, tests/harness.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

Issue #663. A lesson exists today only when someone types `/delegation lesson <domain> <text>`. This repo's lessons file holds 13 lines after about 450 cards, while 125 ledger rows carry attempt 2. The ledger already holds the contrast (attempt 1 refuted, a later attempt passed, same card), and the mod turns none of it into a lesson. This card lets the reviewer propose one, with no extra worker runs. The mod checks the evidence in code, and the person approves each line before any brief carries it.

## Before you start

Read these:
- In `hooks/lib/review.ts`: `parseReviewBlock`, `ReviewVars`, `renderReview` and `ledgerLines`.
- `hooks/templates/review.md`, whole.
- In `hooks/register.ts`:
  - `finalizeReview` (the reviewer's hand-back).
  - The reviewer start that calls `reviewPlan(` and fills `gaterecord:`.
  - `runLesson`, `ledgerOf`, `appendLedger` and `reviewOptsFor`.
  - The `/delegation` usage line.
- In `hooks/lib/repoconfig.ts`, everything that handles `reviewSpawn`: `REPO_KEYS`, the parse case, the default pick and the two types. In `hooks/lib/regtypes.ts`, the session config's `reviewSpawn` field, and in `hooks/register.ts` the line `reviewSpawn: eff.reviewSpawn` that fills it.
- The `reviewSpawn` row in `hooks/lib/configtable.ts`, `.claude-plugin/plugin.json` and `docs/configuration.md`. That option is the template for the new one.
- `lessonsPath` in `hooks/lib/dispatch.ts` (read only: that file is forbidden; import from it).

**Size.** `hooks/register.ts` is 710,170 bytes and a test holds it under 720,000. Keep what this card adds there to glue of about 4,000 bytes: the parsing, the checks, the prompt section and the line formats all live in `hooks/lib/lessons.ts`. If the glue does not fit, move more out; do not touch the size test.
- One ledger row each with `"firstFailed":"gate"`, `"firstFailed":"scope"` and `"kind":"review"` with `refutedLines`, in `.delegation/ledger.jsonl`. Use them for the row shapes.

## Design

1. **Option `lessonProposals`**: `off` (default) or `on`. It is a repo option, added in every place `reviewSpawn` is:
   - `REPO_KEYS`, the parse case (any other value gives `lessonProposals<where>: needs off or on (ignored)`), the default, the types (`repoconfig.ts` and `regtypes.ts`) and the `register.ts` line that fills the session config;
   - a `configtable.ts` row in the `Checking the work` group: `'Whether a reviewer may propose a lesson from a card that passed after a refuted attempt: off (default) or on'`;
   - a `plugin.json` userConfig entry;
   - a `docs/configuration.md` row after `reviewSpawn`'s, and that file's `51 options` becomes `52 options`.
   
   The session's value applies to every card it reviews, a card dispatched into another repo included: the lessons file and the ledger are this session's. `reviewOptsFor` does not change.
   
   With it off, nothing below runs, the reviewer prompt is byte-for-byte today's, and no file or ledger row is written.

2. **Failure class**: a pure function `failureClass(row)` in the new `hooks/lib/lessons.ts`, read from one ledger row:
   - a `kind` spawn row with `verdict` refuted and `firstFailed` gate: `gate:<id>`, where `<id>` is the first entry of `gates` with `ok: false`, or `gate` when there is none;
   - a refuted spawn row with any other `firstFailed` value: that value, for example `scope`, `files` or `sha`;
   - a `kind` review row with `review.refuted` above 0: `review`;
   - anything else: undefined.
   
   This class is coarse on purpose. Code can check it. Whether two sightings are really the same mistake is the person's call at approve time. Say so in the docs row.

3. **Sightings**: `sightings(rows)` lists `{ task, attempt, cls }` for every row where `failureClass` is defined and the same task has a later attempt with a spawn row of `verdict` consistent. `priorSightings(rows, task, cls, cap = 8)` is the same list for other tasks with that class, newest first, cut to the cap.

4. **The ask in the reviewer prompt**: `review.md` gains `{{lessonask}}` just before `## End`, and `ReviewVars` gains `lessonask?: string`. It is the empty string unless all three hold:
   - the option is on;
   - the reviewed attempt is 2 or more;
   - an earlier attempt of this task has a failure class.
   
   When all three hold, the reviewer start fills it from `ledgerOf` with a `## Lesson (optional)` section. The section:
   - names this card's earlier failed attempts, as `<TASK>#<n> <class>` plus that row's `refutedLines` when it has them;
   - lists `priorSightings` for each class, as `<TASK>#<n> <class>`;
   - tells the reviewer:
     - the default answer is no lesson;
     - propose one only when the earlier attempt's failure and this attempt's fix show a rule a future worker could follow, and at least one listed other card failed the same way;
     - write exactly one lesson block before the review end line, which stays the last line.
   
   The two block shapes, as the prompt shows them:

~~~
[[lesson v=1 task=<ID> none]]
[[lesson v=1 task=<ID> class=<class> cites=<TASK>#<n>,<TASK>#<n> confidence=<low|medium|high> cue="<when it applies>" lesson="<the rule, one line>"]]
~~~

5. **Parse**: `parseLessonBlock(text, task)` reads the last well-formed block for that task.
   - A quoted value runs to the next `"`. Quotes inside a value are not supported, so a value with a quote makes the block not well-formed.
   - `lesson` is 1 to 200 characters after trimming, with no newline.
   - `cue` is 1 to 120 characters.
   - It returns `{ kind: 'none' }`, `{ kind: 'proposal', cls, cites, confidence, cue, lesson }`, or undefined (no block, or none well-formed).

6. **Check**: `checkProposal(p, rows, task)` returns one of three results.
   - **ok**, with the distinct tasks counted, when all of these hold:
     - `p.cls` is the class of an earlier attempt of `task`;
     - every cite `T#n` matches a ledger row of task T at attempt n whose `failureClass` is `p.cls` and that is in `sightings`;
     - the distinct tasks among the cites plus `task` itself number 2 or more.
   - **noted** (one sighting: recorded, not proposed), when the only matching evidence is `task` itself.
   - **refused** with a one-line reason naming the first rule that failed, otherwise.
   
   No model claim is trusted: the count comes from the rows.

7. **At the reviewer's hand-back** (`finalizeReview`), run only when the option is on, the review's counts parsed, `refuted` is 0 and the attempt is 2 or more.
   - Parse the lesson block.
   - Append one ledger row: `{ task, subtask, attempt, kind: 'lesson', lesson: 'none'|'pending'|'noted'|'refused'|'absent', cls?, cites?, reason?, sessionId }`. `absent` means no well-formed block.
   - On ok, append one line to `<cardDir>/lessons/<domain>.pending.md`, next to the lessons file (`lessonsPath` with `.pending.md` in place of `.md`). If the file does not exist, create it with a first line `# Pending lessons: <domain>`. The line is:

~~~
- <YYYY-MM-DD> <lesson> (cue: <cue>; class <cls>; evidence <TASK>#<n>, <TASK>#<n>; confidence <c>; from <TASK>)
~~~

   - The rendered review row gains one line:

~~~
   note: lesson proposed: <pending path> line <n>; /delegation lesson <domain> --approve <n> or --reject <n>
~~~

   - Any failure in this step is a debug line only. It never changes the review's verdict or next.

8. **Approve, reject, list**: `runLesson` gains three forms. Text that starts with `--` is no longer taken as a lesson.
   - `/delegation lesson <domain> --pending` prints the pending file with its lines numbered, numbering only the `- ` lines from 1.
   - `--approve <n>` removes line n from the pending file and appends it to `<domain>.md` the way a typed lesson is appended. It keeps the date, the lesson and `(from <TASK>; evidence …)`, and drops the cue and confidence. The reply is today's `lesson added to …` text.
   - `--reject <n>` removes line n.
   - Approve and reject each append a ledger row `kind: 'lesson', lesson: 'approved'|'rejected'`.
   - An `n` out of range answers `lesson: no pending line <n> in <path>`.
   
   The `/delegation` usage line (`lesson <domain> [text]` becomes `lesson <domain> [text|--pending|--approve <n>|--reject <n>]`), `runLesson`'s own usage answer and `docs/guide.md`'s lesson section name the three forms. Nothing else reads the pending file. In particular dispatch does not, so no brief carries a pending line.

9. **CHANGELOG.md**: `## Unreleased` exists with a `### Changed` section. Add `### Added` above `### Changed`, with this entry word for word:

~~~
- **Lesson proposals, off by default.** With `lessonProposals` on, a reviewer of a card that passed after a refuted attempt may propose one lesson; the mod checks that it cites the same failure on at least two cards, holds it in `lessons/<domain>.pending.md`, and `/delegation lesson <domain> --approve <n>` moves it into the lessons file. (MOD-453, #663)
~~~

## Tests

`tests/node/lessons.node.mjs` (new):
- the red test: `checkProposal` with a proposal citing a ledger row of another card that failed with the same class gives ok, and one citing only the card's own row gives noted;
- `failureClass` for each of the four row kinds in item 2;
- `parseLessonBlock`: none, a proposal, a quote inside a value (undefined), a 201-character lesson (undefined), another task's block (undefined);
- `checkProposal`: ok, noted, and refused for a wrong class, for a cite to a missing row and for a cite whose row has another class.

`tests/lessonproposals.test.ts` (new, engine):
- With the option off, an attempt-2 review prompt holds no `## Lesson` section and the hand-back writes no pending file.
- With it on, an attempt-2 review whose hand-back carries a valid proposal writes the pending line and the note line.
- `--approve 1` moves that line into the lessons file.

Pinned values this card moves:
- `tests/configcmd.test.ts` pins the option count in two whole-line assertions (`47 options` twice, `all 47 at their defaults` once). Each count rises by one.
- `tests/hooks3-debrief.test.ts` holds the typed-lesson test; it must pass unchanged (it is not in scope).
- `tests/node/configtable.node.mjs` checks that the manifest and the table name the same options; it passes once both have the new one.

Add one `tests/options.test.ts` test: `lessonProposals` set to a value other than `off` or `on` gives the `needs off or on (ignored)` line.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The prompt wording of the `## Lesson (optional)` section, within item 4's rules.
- The helper names inside `lessons.ts` beyond the five named above, and how the file work is split between `lessons.ts` and `register.ts`, within the size rule.

## Not in this card

- Using the two-sightings rule as a bar for tier or effort changes (the held adaptive apply card).
- A brain-side proposer at merge time.
- Turning the option on in any repo.

## Done when

- With `lessonProposals` off, review prompts and hand-backs behave exactly as today.
- With it on, an attempt-2-or-later review that passes may yield one pending lesson, but only when the cited ledger rows show the same failure class on at least two cards.
- A single sighting is recorded as noted and never proposed.
- Only `--approve` moves a line into `<domain>.md`.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-453/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2885 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2704 pass, 0 fail, Ran 2704 tests across 152 files. [108.92s] · 1.8 min · verify pass reused at merge
- Test files changed: 6 (tests/configcmd.test.ts, tests/harness.ts, tests/lessonproposals.test.ts, tests/node/lessons.node.mjs, tests/node/templates.node.mjs, tests/options.test.ts); tests added: 19
- Attempts: 2

## Review

Brain review (Fable 5.2): lesson proposals as carded, behind `lessonProposals` (off by default, option count 47 to 48). The pure half is in hooks/lib/lessons.ts (failure class, sightings, block parse, the evidence check, the prompt section, the pending and approved line formats); register.ts carries the glue only and is 716,083 bytes of 720,000. With the option off the reviewer prompt gets an empty `{{lessonask}}` and the hand-back path is not entered. Only `--approve` writes the lessons file.

Two attempts, both on the economy model (an explore draw from standard). Attempt 1 was refuted on scope, a card error of mine: adding a key to the review template also moves the two pinned key lists in tests/node/templates.node.mjs and the stand-in template in tests/harness.ts, and the card named neither; both were granted. Attempt 2 was a resume for two things my read found: the `/delegation config` row in docs/configuration.md said `52 options` and `all 51 at their defaults` (the card's numbers were stale, also mine; the row on main had not followed the earlier option removals), now 48 in both places; and a proposal that passed the check on a brief with no `Domain:` line was dropped with no ledger row, now a `refused` row with the reason, with a test.

Worker choices kept: a resume row counts as a spawn row for the failure class; the domain is read from the brief's `Domain:` line; the config table summary is shorter than the card's wording to fit the 90-character limit. Left as is: approve removes the pending line before it writes the lessons file, so a failed second write would lose the line.

Review rows: attempt 1, 14 confirmed, 1 unverifiable, 2 misreported (hand-back prose only); attempt 2, 15 confirmed. Gates pass (node 2885, engine 2704). Hygiene scan clean.
