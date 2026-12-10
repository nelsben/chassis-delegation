---
id: MOD-629
title: A card with no issue whose scope overlaps an unfiled item of a version 2 plan that is not approved is refused by the card tool and dispatch, and /delegation plan drop prints the command that sets a plan aside
domain: mod
tier: standard
tier_reason: Two pure exports, two call sites and one command word, with every text and rule decided in the card
status: merged
judged: f9d544a4451d7064dbd1b0b3118badc10cb58b2d
patch: 5fc3cc7b5e4e3f208477225995a495d9139f63a9
issue: 967
fixes: []
scope: [hooks/lib/planstate.ts, hooks/lib/cardrun.ts, hooks/register.ts, tests/node/planstate.node.mjs, tests/plan.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [hooks/lib/landtree.ts, hooks/lib/plancheck.ts, hooks/lib/land.ts, hooks/lib/issuematch.ts, hooks/lib/brief.ts, tests/landtree.test.ts, tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

A plan under discussion can be started on before anyone has agreed to it, one card at a time. A card with no issue whose scope lands on a planned item that is not approved is refused, so work on a plan begins only after the plan is approved (the next card adds approval) or set aside.

## Decided

### Two new exports in `hooks/lib/planstate.ts` (still pure; imports from `./landtree`, `./plancheck` and `./brief` only)

~~~ts
export type PlanHold = { file: string; title: string }
/** The first unfiled task, bug or spike, in the files' order and then file order, whose paths overlap the scope and whose nearest feature (else epic) is not approved. */
export function planHold(plans: readonly { file: string; source: string }[], scope: readonly string[], approved: (n: TreeNode) => boolean): PlanHold | undefined
/** Every issue number an item of the file carries, at any depth, closed or not, in file order. Text that is not JSON, or has no items array, gives []. */
export function filedIn(source: string): number[]
~~~

`planHold` rules:

- `source` is given to `parseTreePlan`. A file that does not parse, or that is not version 2, holds nothing.
- The items are those of `flatten(plan.items)` whose type is `task`, `bug` or `spike`, that have no `issue`, and that have at least one path.
- The owner of an item is its nearest ancestor of type `feature`. If it has none, the owner is its nearest ancestor of type `epic`. An item with neither holds nothing: only epics and features are approved (the next card).
- An item holds when `scopeOverlap(scope, [path])` (from `./brief`) is defined for one of its paths and `approved(owner)` is false.
- The first holding item gives `{ file, title: <the item's title> }`. `file` is passed through as given.

`filedIn` walks the raw JSON as `plannedFromPlan` does. It takes every item whose `issue` is an integer of 1 or more, and it keeps closed items.

### The refusal

The card tool and dispatch print exactly this line, with `<file>` as `.delegation/plans/<name>`:

~~~
refused: this card's scope overlaps "<title>" in the plan <file>, which is not approved. Ask for approval (/delegation plan approve <file>) or drop the plan (/delegation plan drop <file>)
~~~

- **The card tool** (`hooks/lib/cardrun.ts`): add one deps member, `planHold: (root: string, scope: readonly string[]) => Promise<PlanHold | undefined>`.
  - After `made` is built and before the issue-link loop, check each made card (each lane) when `input.issue` is undefined.
  - The first hold returns `card refused: <the line>`. No file is written.
- **Dispatch** (`hooks/register.ts`, beside `plannedHits`): when the card names no issue and this is not a replay, a hold returns `/dispatch <id>: refused — <the line>`. The check sits before `linkCheck`.
- Both skip a card whose `repo` is `none` or a path. The plan folder is this repo's.
- `repoRules` plays no part: the rule is the same in a strict and a loose repo.
- **The reader** in `hooks/register.ts` lists `<root>/.delegation/plans`. It takes every entry of kind file whose name ends `.json`, sorted by name, with no cap. A folder (`dropped/` among them) is skipped, and a missing folder holds nothing.
- It calls `planHold` with `approved = () => false`. Put a one-line comment on that argument: approval arrives with the next card, so until then no item is approved.

### `/delegation plan drop <file>`

In the `plan` branch, `drop` followed by exactly one word ending `.json` is the drop. Anything else after `plan` is a sentence, as now.

The mod has no way to move or delete a file (`$.fs` has none, and the allowlist refuses `mv` and `rm`). So the drop checks the file and prints one command for the person to run. It writes, moves and files nothing.

Each line below is printed with `<rel>` as `.delegation/plans/<name>` and `<root>` as the session root. The first condition that holds wins:

1. `planFileOf(root, file)` is undefined, or the file is not directly in `.delegation/plans/` (a file under `dropped/` included):
   `plan drop: <file> is not a plan file in .delegation/plans`
2. The file does not exist:
   `plan drop: <rel> does not exist`
3. `filedIn` of its text is not empty:
   `plan drop: refused: <rel> has filed items (#12, #14); a plan with a filed item is not dropped`
4. `<root>/.delegation/plans/dropped/<name>` exists:
   `plan drop: refused: .delegation/plans/dropped/<name> exists; rename the plan file first`
5. Otherwise, these lines:

~~~
plan drop: run this to set <rel> aside (nothing is filed or deleted):
```sh
mkdir -p '<root>/.delegation/plans/dropped' && mv '<root>/.delegation/plans/<name>' '<root>/.delegation/plans/dropped/'
```
~~~

Paths are single-quoted, as every printed paste line is. A plan under `dropped/` is no longer listed by `/delegation plan` and no longer holds a card.

- The usage string's plan part becomes `|plan [<a sentence>|drop <file>]`. The command table row in `docs/guide.md` says the same.

### Docs and changelog

- `docs/guide.md`, in the plan part that MOD-628 wrote: one paragraph on the refusal and on `plan drop`. Say that approval comes with the next release card and that, until then, no plan item counts as approved.
- `CHANGELOG.md`, under `## Unreleased` / `### Added`, as the LAST entry of that heading (after the MOD-626 entry, before any `### Changed` heading):

~~~
- **No card for a plan that is not approved.** While a version 2 plan file has an epic or feature that is not approved, a card with no issue whose scope overlaps one of its unfiled tasks is refused, by the card tool and by dispatch. `/delegation plan drop <file>` prints the command that sets a plan aside. (MOD-629, #967)
~~~

## Tests

- Node, `tests/node/planstate.node.mjs` (the red test), new cases:
  - `planHold`, using a version 2 plan of an epic → feature → task with paths `src/save/**`:
    - scope `src/save/format.ts` holds and gives the task's title;
    - scope `src/menu/**` does not hold;
    - `approved` true for the feature does not hold;
    - a task straight under the epic, with `approved` false for the epic, holds;
    - a task with an `issue` does not hold;
    - a task with no epic or feature above it does not hold;
    - a version 1 file does not hold;
    - text that is not JSON does not hold;
    - two files where only the second holds give the second's `file`.
  - `filedIn`: nested issues in file order; a closed item is kept; not JSON gives `[]`.
- Engine, `tests/plan.test.ts`, in a world with that plan at `.delegation/plans/save.json`:
  - The card tool with scope `src/save/format.ts` and no issue returns `card refused: refused: this card's scope overlaps "<title>" in the plan .delegation/plans/save.json, …`, and no card file is written. Do this in both a strict and a loose world.
  - The same card with scope `src/menu/**` is written as today. In the strict world it still meets today's issue rule, so assert only that the plan line is absent.
  - Dispatch of a card file written by hand with that scope and no issue is refused with the line.
  - `/delegation plan drop save.json` prints the `sh` block with both quoted paths, and the file is still in place.
  - After the test moves the file to `dropped/` itself, the card tool writes the first card, and `/delegation plan` no longer lists it.
  - `/delegation plan drop` for a plan with an item carrying `issue: 12` prints the refusal naming `#12`.
  - A version 1 plan file with the same paths never refuses.
- Before you start, grep `tests/` for whole-value pins of the usage string and of the MOD-628 plan texts this card touches. Name any you change in the report.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- choice: whether the reader shares a helper with the plan listing MOD-628 added.
- choice: the names of the reader and of the deps member's implementation in `hooks/register.ts`.
- choice: the wording of the guide's paragraph.

## Not in this card

- No approval command, no `approved` field and no store record: those come with the next card.
- No change to the existing match against filed items (`plannedFor`), to the issue rules, or to the plan check.
- A card that names an issue is not checked, and neither is a replay.

## Done when

- hooks/lib/planstate.ts exports planHold and filedIn with the signatures and rules the card gives, and a node test covers each case the card lists
- the card tool and dispatch refuse a card with no issue whose scope overlaps an unfiled task, bug or spike of a version 2 plan whose nearest feature (else epic) is not approved, with the refusal line word for word, in a strict and a loose repo alike; no card file is written
- a card whose scope does not overlap, a card that names an issue, a replay, a card whose repo is none or a path, and any version 1 plan file are not refused by this rule
- /delegation plan drop <file> prints the five outcomes the card gives, word for word, writes and moves nothing, and a plan under .delegation/plans/dropped/ neither holds a card nor is listed
- the usage string's plan part reads |plan [<a sentence>|drop <file>], and docs/guide.md has the paragraph and the table row
- CHANGELOG.md has the card's entry word for word as the last entry under ## Unreleased / ### Added
- hooks/register.ts stays under the 720,000-byte ceiling
- the gates pass: validate, node, typecheck, test

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-629/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s
- Gate node: pass · 3073 pass, 0 fail, 1650 skipped (engine tests: claude plugin test runs them) · 11 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s
- Gate test: pass · 2766 pass, 0 fail, Ran 2766 tests across 156 files. [148.47s] · 2.5 min
- Test files changed: 2 (tests/node/planstate.node.mjs, tests/plan.test.ts); tests added: 17
- Attempts: 2

## Review

Brain review (Opus 5.5): the diff matches the card. planHold and filedIn are in planstate.ts. The card tool and dispatch both check for a hold, skipping a card that names an issue, a replay, a repo of none or a path, and any version 1 plan. The dispatch refusal now carries the card's `refused — ` prefix: attempt 1 left it out, the review refuted that, and attempt 2 fixed it. `plan drop` prints a quoted mkdir/mv block with five outcomes. Approval is fixed at `() => false` until MOD-630. The hygiene scan found nothing. Review: 15 confirmed and 1 refuted on attempt 1 (fixed), then 6 confirmed on attempt 2. A small note left for later: the printed move line wraps paths in single quotes, so a path holding a single quote would break the line.
