---
id: MOD-626
title: The dry run of a version 2 plan file prints a plan check, and a strict repo does not file a plan that fails it
domain: mod
tier: standard
tier_reason: One new pure lib file plus a few lines in the import handler, with every rule, sentence and printed line decided in the
status: merged
judged: 7a47e9b5b0944d04bbbf709726eb811a2d76eb8a
patch: 7d8e107bebcdb6f42b0c4e7a53d9a41e7193954c
issue: 962
fixes: []
scope: [hooks/lib/plancheck.ts, hooks/lib/dispatch.ts, hooks/register.ts, tests/node/plancheck.node.mjs, tests/landtree.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [hooks/lib/landtree.ts, tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, tests/background.test.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

The import's dry run checks a plan file's shape and not whether the plan says what done means. Version 2 files now carry outcomes, acceptance lines, checks and an order, so one pure function can find the plans that cannot be built from before anything is filed.

## Decided

### The new file `hooks/lib/plancheck.ts` (pure; imports types and helpers from `./landtree` and `hedgeWord` from `./dispatch`, nothing else)

~~~ts
export type PlanProblem = { at: string; title?: string; text: string }
/** The checks a set of paths requires. Nothing supplies one yet: the caller passes () => []. */
export type RequiredChecks = (paths: readonly string[]) => readonly { check: string; path: string }[]
export function planProblems(plan: TreePlan, checks: readonly string[], required: RequiredChecks): PlanProblem[]
export function planOrder(plan: TreePlan): TreeNode[]
export function planCheckLines(plan: TreePlan, problems: readonly PlanProblem[], rules: 'strict' | 'loose'): string[]
~~~

`checks` is the list of check ids the repo knows, `person` included, in the order they are printed.

### The seven rules (`planProblems`)

`at` is the item's place (`node.at`), `title` its title. `<i>` counts acceptance lines from 1.

| # | Applies to | Problem when | `text`, word for word |
| --- | --- | --- | --- |
| 1 | an epic | it has no `outcome` | `an epic needs an outcome` |
| 1 | an epic | it has no `acceptance` | `an epic needs at least one acceptance line` |
| 2 | a story | it has no `acceptance` | `a story needs at least one acceptance line` |
| 3 | each acceptance line of any item | its `check` is not in `checks` | `acceptance line <i> names the check "<x>", which this repo does not have (it has: <checks joined with comma and space>)` |
| 4 | each acceptance line of any item | its `line` holds a hedge word | `acceptance line <i> says "<word>": name the outcome` |
| 5 | a task or bug | `required(node.paths)` gives a `{ check, path }` whose check is not in the item's `checks` | `needs the check "<check>" for <path>` |
| 6 | each key in an item's `after` | no item in the file has that key | `after names "<k>", which is no item's key` |
| 6 | the keyed items | the `after` links form a loop | `the order loops: <k1>, <k2>, <k1>` |
| 7 | each open question with `blocks` true | always | `an open question blocks filing: <text>` |

- Rule 4 uses a new export of `hooks/lib/dispatch.ts`: `export function hedgeWord(text: string): string | undefined`, which strips backtick spans, tests `HEDGE_RE` and returns the matched phrase with its white space collapsed to one space. `hedgeHints` is changed to call it; what `hedgeHints` returns does not change. That is the only change to `hooks/lib/dispatch.ts`.
- Rule 6, the loop. The links are: a keyed item points at each key in its own `after` that some item has. A loop is reported once, on the member of the loop that comes first in the file (depth first, the order `flatten` gives). Its keys are listed from that item, each followed by the one it waits on, ending with the first key again (an item that waits on itself gives `the order loops: a, a`). An item already named in a reported loop starts no second report.
- Rule 7 has no item: `at` is `open_questions[<i>]` (counted from 0, as the parser's errors count) and there is no `title`.
- The order of the list: the items in file order; for one item, the rows of the table from top to bottom (for the acceptance rows, line 1's problems before line 2's); then the open questions.
- A feature needs nothing; rules 3 and 4 still read a feature's acceptance lines.

### The order (`planOrder`)

The list holds the plan's tasks, bugs and spikes, no other type. An item waits on each key in its own `after` and in the `after` of each of its ancestors. A key that names a task, bug or spike means that item; a key that names any other item means every task, bug and spike under it; a key no item has, and the item itself, are left out. Walk the items in file order, and for each one not yet listed: first list (the same way, in file order) each item it waits on that is not yet listed and not already being walked, then list the item. This gives one fixed order whether or not there is a loop.

### The printed block (`planCheckLines`)

~~~
plan check (strict)
acceptance:
  save-resume: Quit and relaunch returns the player to the same room [person]
  save-on-quit: A save file exists after quit and loads without error [unti]
order:
  1. save-format  A versioned save file format with a round-trip test
  2. write-on-quit  The quit handler writes the save (after save-format)
problems (1):
  refused: items[0].children[0] "The game writes a save when the player quits": acceptance line 1 names the check "unti", which this repo does not have (it has: unit, person)
result: fails (1 problem)
~~~

- Line 1: `plan check (strict)` or `plan check (loose)`.
- `acceptance:` then one line per acceptance line, items in file order: two spaces, the item's key (its title when it has no key), `: `, the line, ` [`, the check, `]`. With no acceptance line in the plan: one line, `  none`.
- `order:` then one line per item of `planOrder`, numbered from 1: two spaces, the number, `. `, then `<key>  <title>` (two spaces between) or the title alone when the item has no key; then ` (after <its own after keys joined with comma and space>)` when the item has its own `after`. With no task, bug or spike: `  none`.
- With no problem: `problems: none`. Otherwise `problems (<n>):` and one line each: two spaces, `refused` in a strict repo or `warning` in a loose one, `: `, the place, ` "<title>"` when the problem has a title, `: `, the text.
- Last line: `result: passes` with no problem; in a loose repo with problems `result: passes with <n> warnings` (`1 warning` for one); in a strict repo with problems `result: fails (<n> problems)` (`1 problem` for one).

### `hooks/register.ts`, in `treeImportWith` only

- Only when `plan.version === 2`. A version 1 file takes exactly today's path and prints exactly today's lines.
- The check reads `plan`, the value the preview prints (titles already redacted).
- The checks the repo knows: the keys of `cfg.gateMap` that do not start with `_`, in the map's order, then `person`.
- `required` is `() => []`.
- The setting is `repoRules(cfg)`.
- The block's lines are appended to `preview`, after the counts line. So every later return that starts with `...preview` prints the block: the dry run, the run without `confirm`, and a filing run.
- Directly after the dry-run and no-confirm return, and before the origin check: in a strict repo with one or more problems, return the preview and one more line, `tree import: refused: the plan fails its check (<n> problems); nothing filed` (`1 problem` for one). No gh command and no file write happen before it.
- In a loose repo the run goes on and files as today.
- The tool's description (`TREE_IMPORT_TOOL`) does not change.

### Docs and changelog

- `docs/guide.md`, section `### Tree import`, after the part on version 2 files: a part headed in bold `The plan check` that says when it runs, lists the seven rules as the issue lists them, shows the block above, and says what a strict and a loose repo do with a failing plan. No other section of the guide changes.
- `CHANGELOG.md`, under `## Unreleased`, `### Added`, as the LAST entry there, word for word:

~~~
- **The plan check.** The dry run of a version 2 plan file now says whether the plan can be built from: every epic has an outcome and an acceptance line, every story has an acceptance line, every line names a check the repo has and holds no hedge word, the order has no loop, and no open question blocks. In a strict repo a plan that fails is not filed; in a loose repo each problem is a warning. (MOD-626, #962)
~~~

## Tests

- Node, the new `tests/node/plancheck.node.mjs` (the red test). Build each plan with `parseTreePlan` from JSON text, as `tests/node/landtree.node.mjs` does, with `checks` of `['unit', 'person']`:
  - one plan per row of the rules table, each giving exactly one problem with that row's text and the right `at` (for rule 5 pass a `required` that asks for `lint` on one path);
  - a plan that breaks none gives `[]`;
  - a hedge word inside backticks gives no problem, the same word outside gives one;
  - a loop of three keys gives one problem, `the order loops: a, b, c, a`, on the first of the three in the file; a second loop elsewhere in the same file gives a second problem;
  - `planOrder`: a task listed first that waits on a task listed second comes out second; a story with `after` naming another story puts every task of the first after every task of the second; a plan with a loop still returns every task once;
  - `planCheckLines`: the block above, whole, for the plan that produces it (strict); the loose form of the same plan (`warning:` and `result: passes with 1 warning`); a clean plan (`problems: none`, `result: passes`); an item with no key shown by its title in both lists.
- Engine, `tests/landtree.test.ts`, in a new describe `MOD-626: the plan check`. Each world's repo file sets a `gateMap` with the id `unit` (and `rules: 'strict'` where the test is of a strict repo), as the worlds in `tests/issuematch.test.ts` set theirs:
  - a strict repo, dry run of a version 2 plan whose story names the check `unti`: the output holds the counts line, then `plan check (strict)`, a `  refused: ` line with the place and the sentence, `result: fails (1 problem)`, then `nothing filed: dry run`; no gh command ran;
  - the same plan in a loose repo: `plan check (loose)`, `  warning: `, `result: passes with 1 warning`;
  - a strict repo, `confirm: true` on that plan: the last line is the refusal with `(1 problem)`; no gh command ran and the plan file is unchanged;
  - a loose repo, `confirm: true` on that plan: the block prints and the items are filed;
  - a strict repo, dry run of a clean version 2 plan: `result: passes`.
- The existing engine test of a filing run on a version 2 file (added by the card before this one, in the same file) must still pass with what it asserts unchanged. If its plan names a check its world's gate map does not hold, that world is loose and the run still files; if it now fails for another reason, change the test's world, not its assertions.
- Every test of a version 1 file passes unchanged.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- choice: how the loop is found.
- choice: the helper functions inside `hooks/lib/plancheck.ts` beyond the three exports.
- choice: the wording of the guide's part, within what `### Docs and changelog` fixes.

## Not in this card

- `hooks/lib/landtree.ts` and the parser do not change.
- No rule beyond the seven: a task's own `checks` are not matched against the checks the repo knows, and `decisions` are not read.
- The filed issue's body does not change (the next card).
- No new option, and no document besides the guide.

## Done when

- `hooks/lib/plancheck.ts` exports `planProblems`, `planOrder` and `planCheckLines` as the card's Decided section gives them, and imports nothing from `hooks/register.ts`
- A node test gives one version 2 plan per rule, each producing exactly that rule's problem with the sentence word for word, and a plan that breaks none produces an empty list
- A hedge word inside backticks in an acceptance line gives no problem; the same word outside backticks gives one
- A loop of three keys gives one problem that names the three keys and the first again
- The dry run of a failing version 2 plan in a strict repo prints the block with `refused:` lines and `result: fails`; in a loose repo it prints `warning:` lines and `result: passes with`
- A filing run (confirm) of that plan in a strict repo runs no gh command and ends with `tree import: refused: the plan fails its check (<n> problems); nothing filed`; in a loose repo it prints the block and files
- The dry run and the filing run of a version 1 file print exactly what they print today; every existing test of version 1 files passes unchanged
- `docs/guide.md`, section `### Tree import`, lists the seven rules and shows the printed block
- `CHANGELOG.md` has the entry the card gives, word for word
- `hooks/register.ts` stays under the ceiling that `tests/node/regsize.node.mjs` checks
- The gates pass

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-626/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 3043 pass, 0 fail, 1632 skipped (engine tests: claude plugin test runs them) · 11 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 3 s · verify pass reused at merge
- Gate test: pass · 2748 pass, 0 fail, Ran 2748 tests across 155 files. [154.86s] · 2.6 min · verify pass reused at merge
- Test files changed: 2 (tests/landtree.test.ts, tests/node/plancheck.node.mjs); tests added: 28
- Worker ran:
  - ran the red node test with `plancheck.ts` absent -> 23 fail
  - the full engine suite in the foreground -> 2748 pass, 0 fail

## Review

Brain review (Opus 5.5): read plancheck.ts whole and the register.ts, dispatch.ts diffs. The seven rules match the card word for word; planOrder takes ancestors' after and expands a non-leaf key to its leaves; the refusal sits after the dry-run return and before the origin check, strict only, version 2 only. hedgeHints output unchanged through hedgeWord. Reviewer: 21 confirmed, 1 unverifiable (red-first order; the red run with plancheck.ts absent fails all 23 tests, which is honest evidence). The card's example block said [unit] where its problem line said "unti"; the card is corrected to [unti], as the worker read it. Hygiene scan clean. register.ts 689,070 bytes.
