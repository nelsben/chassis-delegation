---
id: MOD-628
title: /delegation plan prints where a plan file goes and the steps of planning, lists the plan files with their state, and the state section shows each open plan
domain: mod
tier: standard
tier_reason: One new pure lib file, a command branch, a snapshot line and a posture line, with every text and rule decided in the car
status: merged
judged: 5cc1793d4bfa07cf74996d0f87affc0e6407c5e0
patch: 61032c2b69eb09c59b0b929531fb58d14c664267
issue: 965
fixes: []
scope: [hooks/lib/planstate.ts, hooks/lib/brain.ts, hooks/lib/compaction.ts, hooks/register.ts, tests/node/planstate.node.mjs, tests/node/focus.node.mjs, tests/plan.test.ts, tests/routine.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [hooks/lib/landtree.ts, hooks/lib/plancheck.ts, hooks/lib/land.ts, tests/landtree.test.ts, tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, tests/background.test.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

There is no way to start planning and nothing that says a plan is half made. A command that names the file and the steps, a state read from the file each time, and one state-section line per open plan make a plan visible without storing a mode that could fall out of step.

## Decided

Nothing is stored. A plan's state is read from its file each time.

### The new file `hooks/lib/planstate.ts` (pure; imports from `./landtree` and `./plancheck` only)

~~~ts
export type PlanStateName = 'not checked' | 'check fails' | 'waits for approval' | 'approved, not filed' | 'filed'
/** `text` is the state as printed: the name, or `check fails (3)`. */
export type PlanState = { state: PlanStateName; problems: number; text: string }
export function planSlug(sentence: string): string
/** undefined: the file is not a version 2 plan file and is not listed. */
export function planState(source: string, checks: readonly string[], required: RequiredChecks, rules: 'strict' | 'loose'): PlanState | undefined
/** The state-section lines for the open plans. */
export function planLines(plans: readonly { file: string; mtimeMs: number; state: PlanState }[]): string[]
/** What `/delegation plan <a sentence>` prints. */
export function planStart(slug: string, exists?: string): string[]
/** What `/delegation plan` prints. */
export function planList(plans: readonly { file: string; state: PlanState }[]): string[]
~~~

- **`planSlug`**: the sentence's runs of letters and digits, lower-cased, the first eight, joined with hyphens; `plan` when there is none. `a player can save and resume` gives `a-player-can-save-and-resume`.
- **`planState`**, the first rule that holds:
  1. the text is not valid JSON: `not checked`;
  2. it is valid JSON but not an object, or its `version` is not 2: `undefined` (a version 1 file is never listed);
  3. `parseTreePlan` gives errors: `not checked`;
  4. every item in the file holds an issue number: `filed`;
  5. the repo is strict and `planProblems` gives one or more problems: `check fails`, with `problems` the count and `text` `check fails (<n>)`;
  6. otherwise: `waits for approval`.
  `approved, not filed` is in the type for the approval card and is never returned here. `problems` is 0 for every state but `check fails`.
- **`planLines`**: the plans whose state is not `filed`, newest first (`mtimeMs` descending, then file name), the first three, each as `- plan: <file> · <text>`. `<file>` is the file's name, such as `save-resume.json`.
- **`planStart`** returns these lines, with `<slug>` filled in. When `exists` is given, the first line ends with ` (exists: <exists>)`:

~~~
plan file: .delegation/plans/<slug>.json
load the planning skill first
1. Read the repo and any open epics that touch the same paths.
2. Interview the person: the outcome, who it is for, what is out of scope, how they will know it worked, what must not break.
3. Slice the work: features, then stories that each deliver something a user can see, then tasks.
4. Write acceptance lines for the epic and each story, each naming its check.
5. Set the order: which tasks wait for which.
6. Record the decisions made and the questions still open.
7. Write the plan file ("version": 2) and check it.
check it: /delegation tree import .delegation/plans/<slug>.json --dry-run
~~~

- **`planList`**: with no plan, one line, `plans: none (start one: /delegation plan <a sentence>)`. Otherwise `plans (<n>):` and one line per plan, sorted by file name, two spaces then `<file> · <text>`. Filed plans are listed too.

### `hooks/lib/brain.ts`

One new export beside `ROUTINE_POSTURE`: `PLAN_FIRST_POSTURE`, the text `A request larger than one task, with no epic, is planned first: write a plan file and check it before any card.`

### `hooks/lib/compaction.ts`

`StateSnapshot` gains `plans?: string[]`. `composeSection` prints them directly after the outcome line (`lead`), or after the focus line when there is no outcome line, or as the last posture lines when there is neither. They are never dropped and count in the reserve, as the focus line does.

### `hooks/register.ts`

- **Reading the folder.** One helper reads `<root>/.delegation/plans`: the entries of `$.fs.list` that are files whose name ends `.json` (a folder inside it is skipped; a missing folder is no plans), the newest 20 by `mtimeMs`, each read and given to `planState` with the repo's known checks, `() => []` and `repoRules(cfg)`. The known checks are the same list the tree import handler gives the plan check; if that list is built inline there, move it into one helper and call it from both places.
- **The command.** In the `/delegation` chain, before the `tree` branches: `plan` alone prints `planList` of a fresh read; `plan <a sentence>` prints `planStart(planSlug(sentence), <the text of that file's state when the file exists and is listed, `exists` given as that text; a file that exists and is not listed gives `not a version 2 plan file`>)`. It writes no file and runs no command.
- **The usage string** of `/delegation` gains `|plan [<a sentence>]` directly after `|focus [<n>|none]`. The command's `argumentHint` does not change.
- **The state section.** Only where `planRoutine` is named (`earlyOn(cfg, 'planRoutine')`): the snapshot's `plans` is `planLines` of the folder read. The read is kept in a module variable with its time and root, and made again only when it is 60,000 ms old or more (by `now($)`) or the root differs. A read that throws gives no lines and is tried again after the same wait.
- **The posture line.** In the `prompt.compose` hook, `PLAN_FIRST_POSTURE` follows the two routine lines when `planRoutine` is named and `repoRules(cfg)` is `strict`. In a loose repo, or without `planRoutine`, it is absent.

### Docs and changelog

- `docs/guide.md`: one row in the command table for `/delegation plan [<a sentence>]`, and one short paragraph directly after the paragraph on the outcome line (the focus part, not the tree import section) saying what the command prints, the four states, the state-section line and the strict repo's posture line. No other section changes.
- `CHANGELOG.md`, under `## Unreleased`, `### Added`, as the FIRST entry there (another card is adding a heading after the last entry at the same time), word for word:

~~~
- **`/delegation plan <a sentence>`** prints where the plan file goes and the steps of planning; with no sentence it lists the plan files and where each stands. With `planRoutine`, the state section shows the newest three open plans. (MOD-628, #965)
~~~

## Tests

- Node, the new `tests/node/planstate.node.mjs` (the red test), with checks `['unit', 'person']`:
  - `planSlug`: the sentence above; a sentence of ten words gives eight; punctuation only gives `plan`;
  - `planState`, one fixture per state: text that is not JSON (`not checked`); a version 2 file with a misspelt field (`not checked`); a version 1 file (`undefined`); a version 2 plan whose every item has an issue (`filed`); a version 2 plan whose epic has no outcome, strict (`check fails`, `problems` 2 or whatever the plan gives, `text` to match), the same plan loose (`waits for approval`); a clean version 2 plan (`waits for approval`);
  - `planLines`: four open plans and one filed give three lines, newest first, the filed one absent; the line's exact text;
  - `planStart`: the whole text for the slug above; with `exists` the first line's ending;
  - `planList`: none; two plans sorted by name.
- Node, `tests/node/focus.node.mjs`, beside the outcome-line tests: `composeSection` with `plans` prints them after the outcome line; with no outcome line, after the focus line; with neither, last among the posture lines.
- Engine, the new `tests/plan.test.ts` (import `test` from `./harness`, as every engine test does):
  - `/delegation plan a player can save and resume` returns the text with the path, and no file was written;
  - `/delegation plan` in a world with one version 1 file and one version 2 file lists only the version 2 file with its state;
  - with `planRoutine` named, a strict repo and one failing version 2 plan: the composed state section holds `- plan: <file> · check fails (<n>)`; with `planRoutine` absent it holds no line starting `- plan: `;
  - two composes inside one minute list the folder once; after the clock moves 60 seconds the folder is listed again.
- Engine, `tests/routine.test.ts`: in a strict repo with `planRoutine` the line after the two routine lines is `PLAN_FIRST_POSTURE`; in the file's existing loose world it is absent. The existing tests there pass unchanged.
- `tests/setup.test.ts` pins only the start of the usage string and passes unchanged.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- choice: the names of the helper and the module variable in `hooks/register.ts`.
- choice: the wording of the guide's paragraph and table row.

## Not in this card

- No approval, no refusal of a card, no `plan approve` or `plan drop` word: those are the next cards.
- No stored mode and no new option.
- The parser, the plan check and the tree import's output do not change.

## Done when

- `/delegation plan a player can save and resume` prints the path `.delegation/plans/a-player-can-save-and-resume.json` in the text the card gives and writes no file
- `/delegation plan` with no sentence lists the version 2 plan files, one line each with its state, in the form the card gives; a version 1 file is not listed
- `hooks/lib/planstate.ts` exports `planSlug`, `planState` and `planLines` as the card gives them; a node test has one fixture per state and each gives that state
- With `planRoutine` named and one failing version 2 plan in a strict repo, the state section holds the line `- plan: <file> · check fails (<n>)` directly after the focus and outcome lines; with `planRoutine` absent it holds no plan line
- The state section shows at most three plan lines, the newest files first, and a plan whose state is `filed` has no line
- The plan folder is read at most once a minute for the state section
- In a strict repo with `planRoutine` named the posture lines hold the plan-first line directly after the two routine lines; in a loose repo, or without `planRoutine`, they do not
- The command's usage string names `plan [<a sentence>]`
- `docs/guide.md` has the command in its command table and a short part on starting a plan
- `CHANGELOG.md` has the entry the card gives, word for word
- `hooks/register.ts` stays under the ceiling that `tests/node/regsize.node.mjs` checks
- The gates pass

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-628/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 17 s
- Gate node: pass · 3057 pass, 0 fail, 1640 skipped (engine tests: claude plugin test runs them) · 32 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 11 s
- Gate test: pass · 2756 pass, 0 fail, Ran 2756 tests across 156 files. [153.30s] · 4.1 min
- Test files changed: 4 (tests/node/focus.node.mjs, tests/node/planstate.node.mjs, tests/plan.test.ts, tests/routine.test.ts); tests added: 22
- Worker ran:
  - engine tests `tests/plan.test.ts` (3 command cases, 3 state-section cases) and 2 posture cases in `tests/routine.test.ts` -> all pass
  - the first full engine run failed everywhere because a local named `exists` in `register.ts` shadowed the imported helper; I renamed it and the whole suite passe

## Review

Brain review (Opus 5.5): read the register.ts diff (knownChecks shared by tree import and the plan folder read, planFolder newest 20, planSnapshotLines behind planRoutine with a 60 s cache per root, the plan command before the tree branches, the posture line strict and planRoutine only) and planstate.ts through the reviewer's full read. Reviewer: 20 confirmed, 1 unverifiable (an earlier failed engine run, not part of the work). Hygiene scan clean. register.ts 691,932 bytes before the rebase over MOD-627.
