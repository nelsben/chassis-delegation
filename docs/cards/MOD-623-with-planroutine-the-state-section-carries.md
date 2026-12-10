---
id: MOD-623
title: With planRoutine the state section carries the routine's two posture lines, and the plugin ships a planning skill
domain: mod
tier: standard
tier_reason: One constant, one line in the compose hook and one shipped file, every text decided in the card
status: merged
judged: 2da00c1719903be373d992ef7bdc1984f2525861
patch: bdf2e5691bd0cea5585d98ed67bf66c79dd88ae3
issue: 956
fixes: []
scope: [hooks/lib/brain.ts, hooks/register.ts, skills/planning/SKILL.md, tests/routine.test.ts, tests/node/planskill.node.mjs, tests/focus.test.ts, docs/guide.md, docs/configuration.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/compaction.ts, hooks/lib/focus.ts, hooks/lib/review.ts, hooks/lib/finalizereview.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

The mod tells the main assistant how to dispatch and verify but nothing about keeping a plan true while the work runs. Two posture lines give it a routine for each message from the person, and one shipped skill holds the longer how-to that is loaded only when asked for.

## Decided

1. `hooks/lib/brain.ts` gains `ROUTINE_POSTURE: readonly string[]`, beside `PREMIUM_POSTURE`, holding exactly these two lines, word for word:

~~~
Project work: for each message from the person, (1) place it: an item of the focus epic, another epic, or not project work; (2) answer it or do it; (3) record an outcome with the entry tool on the item it concerns; (4) file new work under its parent as backlog and do not start it; (5) if it changes the plan, amend the plan file; if it widens approved work, write a Scope change entry and wait.
Record outcomes, not conversation. A question that was answered and changed nothing gets no entry.
~~~

2. `hooks/register.ts`, the `prompt.compose` hook, the one line that builds `posture`: the two lines are added after `brainAdvisorLine(family)` when `earlyOn(cfg, 'planRoutine')`, whatever the brain's family and whatever `delegateOnly` says. Nothing else in the hook changes. `composeSection` is not changed: it already puts its own conditional lines and then the focus line after the posture it is given, so the order in the section is: the premium lines (when shown), the advisor line, the two routine lines, any conditional line, the focus line.
3. The lines are shown with or without a focus.
4. The plugin ships one skill as the file `skills/planning/SKILL.md` at the plugin root (the repo has no `skills` folder today). No manifest entry names it. The file starts with this front matter; the description is in double quotes because it holds a colon followed by a space:

~~~
---
name: planning
description: "How to plan a body of work with the delegation mod: the interview, slicing into stories, writing an acceptance line, writing an update. Load it before writing a plan file or an Update entry."
---
~~~

5. After the front matter, the file's text is the block below. In this card the block is indented by four spaces; the file has no indentation. You may fix a sentence that reads badly; you may not add, drop or rename a section.

~~~
    # Planning a body of work

    ## The interview
    Ask the person five things before you slice anything: what is true when this is done; who it is for; what is deliberately left out; how they will know it worked; what must not break. Write the answers down as the epic's outcome, its out-of-scope list and its acceptance lines.

    ## Slicing
    Epic, then features, then stories, then tasks. A story delivers something a user can see or a caller can call. If a story's title names a file or a layer, it is a task. A task names the paths it may touch and fits one card. Put a spike first where you do not know enough to write a task's done lines.

    ## An acceptance line
    One line, one fact, checkable by the check it names. Good: "A save file written by version 1 loads in version 2" with a unit check. Bad: "Saving works properly". Name `person` as the check only where a person must look. Words like "appropriate", "as needed" and "properly" are refused.

    ## Order
    Give a task an `after` list only where it cannot be built or tested before the other merges. Order by habit is not order.

    ## Decisions and questions
    Each choice made while planning goes in `decisions` with its reason. Each thing still open goes in `open_questions`; mark it as blocking only if work filed today would be wrong without the answer.

    ## An update
    What finished since the last one, what is in flight, what is next, the decisions made, the open questions, the risks, the worker spend. The mod drafts the facts. You add what they mean: is the epic on course, and what would change that.
~~~

6. Docs. `docs/guide.md`: in the part on the focus epic, one short paragraph that gives the two routine lines' purpose (not their full text) and names the `planning` skill, its file and when to load it. `docs/configuration.md`: in the `early` row, the `planRoutine` text also says it adds the routine's two posture lines to the state section. `README.md` is not changed.
7. `CHANGELOG.md`, under `## Unreleased`, `### Added`, as the last entry there, word for word:

~~~
- **A planning skill and a routine for project work.** The plugin ships a skill, `planning`: how to interview, slice stories, write an acceptance line and write an update. Where `planRoutine` is named, the main assistant's state section also carries a five-step routine for each message: place it, answer it, record the outcome, file new work without starting it, amend the plan or ask for a scope change. (MOD-623, #956)
~~~

## Tests

- Engine, in the new `tests/routine.test.ts` (copy the set-up of `tests/focus.test.ts`: how it names `planRoutine` in the repo file and how it reads the section from `prompt.compose`):
  - with `planRoutine`, the section holds both lines of `ROUTINE_POSTURE` (import the constant; do not retype the text), the first directly after the advisor line (`brainAdvisorLine` of the family the test runs as);
  - with `planRoutine` and a focus set, both lines come before the `- focus:` line; with `planRoutine` and no focus, both lines are still there;
  - without `planRoutine`, the section holds neither line.
- Node, in the new `tests/node/planskill.node.mjs`: the file `skills/planning/SKILL.md` starts with `---`, its front matter holds `name: planning` and a `description:` line that contains `Load it before writing a plan file or an Update entry.`; the text has exactly these six `## ` headings in this order: The interview, Slicing, An acceptance line, Order, Decisions and questions, An update. Also: `ROUTINE_POSTURE` has two entries and the first starts with `Project work:`.
- `tests/focus.test.ts` is in scope only for a test there that fails because two more lines now sit before the focus line. Its helper finds the focus line by its `- focus:` start, so none is expected to fail; if none does, do not touch the file. No other existing test names `planRoutine` except `tests/node/early.node.mjs`, which does not read the section.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

`hooks/register.ts` has a byte ceiling (720,000, held by a test you may not change); this card adds one short line to it. Give its byte size in your report.

## Left to you

- choice: where in the focus part of `docs/guide.md` the paragraph goes, and its wording.
- choice: the wording added to the `early` row.
- Whether the skill shows in a fresh session's skill list has not been checked live by anyone. Do not start a session to check it. Say in your report, on a `tested:` line, that the skill list was not checked.

## Not in this card

- No reminder to record an outcome (the next card).
- No manifest change, no option, no command.
- No change to `hooks/lib/compaction.ts` or `hooks/lib/focus.ts`.

## Done when

- Where the repo file's `early` list names `planRoutine`, the main assistant's state section holds the two routine lines, word for word as in Decided, directly after the advisor line and before the focus line; without `planRoutine` it holds neither.
- The two lines show whether or not the session has a focus.
- `skills/planning/SKILL.md` exists with the front matter and the text in Decided, and `claude plugin validate .` passes.
- docs/guide.md names the skill and the two lines; the `early` row of docs/configuration.md says `planRoutine` also turns on the routine lines.
- CHANGELOG.md carries the entry in Decided under `## Unreleased`, `### Added`.
- validate, the node suite, the typecheck and the engine suite pass.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-623/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 18 s
- Gate node: pass · 3003 pass, 0 fail, 1615 skipped (engine tests: claude plugin test runs them) · 33 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 12 s
- Gate test: pass · 2731 pass, 0 fail, Ran 2731 tests across 155 files. [165.56s] · 4.5 min
- Test files changed: 2 (tests/node/planskill.node.mjs, tests/routine.test.ts); tests added: 6
- Worker ran:
  - could not check whether the skill shows in a fresh session's skill list (the card said not to start a session) -> not checked

## Review

Brain review (Fable 5.2): built as the card says. `ROUTINE_POSTURE` in hooks/lib/brain.ts holds the two lines word for word; the compose hook adds them after the advisor line where `planRoutine` is named, for every brain family; `composeSection` is untouched, so the focus line still comes last. The skill file has the quoted description and the six sections. Docs and the changelog entry are as decided; README is not changed. Worker choices that stand: the guide paragraph sits straight after the focus paragraph; the engine test reads the advisor line of the test world's model. Not checked by anyone: whether the skill shows in a fresh session's skill list. Note for the reader: the routine names the entry tool, which today only reads; no repo should name `planRoutine` before the entry tool can write. Gates at 2da00c1: validate, node 3003 pass, typecheck, engine 2731 pass. Review: 14 confirmed, 0 refuted, 1 misreported (the validate output is advice and a note, not warnings). hooks/register.ts is 686,957 bytes of 720,000.
