---
id: MOD-627
title: An issue filed from a version 2 plan carries the item's outcome, acceptance lines and out-of-scope list in its body
domain: mod
tier: standard
tier_reason: Three optional fields on one pure builder, a pure reader and one call site, all forms decided in the card
status: merged
judged: 398b7ebee00fc3ad7829582c3de60d14bcf65a1d
patch: d1406520f0600eb2d1ff3be751e633ad6419319b
issue: 963
fixes: []
scope: [hooks/lib/land.ts, hooks/register.ts, tests/node/land.node.mjs, tests/landtree.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [hooks/lib/landtree.ts, hooks/lib/plancheck.ts, tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, tests/background.test.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

A plan file sits in a folder git ignores, so once an item is filed its outcome and acceptance lines exist only on the machine that planned it. Writing them into the issue body, in a fixed form with a reader, lets a later step judge a close against them from the issue alone.

## Decided

1. **`landedBody`** (`hooks/lib/land.ts`) gains three optional inputs: `outcome?: string`, `acceptance?: readonly { line: string; check: string }[]`, `outOfScope?: readonly string[]`. Each given and not empty adds one part, in this order, after the note and the `supersedes:` line and before the `## Scope` part. The parts are joined with one blank line like the others. The text below shows the three parts; in the body the headings start at the line's first column (they are indented here only so this card's own sections stay intact):

~~~
    ## Outcome

    <outcome>

    ## Acceptance

    - <line> [check: <id>]

    ## Out of scope

    - <text>
~~~

   - The outcome, each acceptance line and each out-of-scope text are written on one line: any run of white space that holds a line break becomes one space, and the text is trimmed.
   - An absent or empty field adds no heading.
   - A call without the three inputs returns exactly what it returns today.
2. **`planSections`**, a new export of `hooks/lib/land.ts`, pure: `planSections(body: string): { outcome?: string; acceptance: { line: string; check: string }[]; outOfScope: string[] }`.
   - A section runs from its heading line (`## Outcome`, `## Acceptance`, `## Out of scope`, each the whole line) to the next line that starts with `## `, or the end.
   - `outcome`: the section's text, trimmed; left off when the section is absent or empty.
   - `acceptance`: one entry per line of the section of the form `- <line> [check: <id>]`, where the check is the last `[check: …]` on the line and sits at its end. A list line without it is skipped.
   - `outOfScope`: one entry per `- ` line of its section.
   - A body with none of the three gives `{ acceptance: [], outOfScope: [] }`.
   - It has no caller in this card. Add it to the test of the lib only; do not call it from `hooks/register.ts`.
3. **`hooks/register.ts`**, in `treeImportWith` only: the one `landedBody` call that builds a new item's body passes the item's `outcome`, `acceptance` and `outOfScope` when the item has them. Nothing else there changes. The body is redacted as today (the call already sits inside `redact`). An item that already has an issue takes today's path: its issue is not edited.
   - The other two `landedBody` calls in `hooks/register.ts` (the land tool and `land_plan`) do not change.
4. **`docs/guide.md`**, section `### Tree import`, in the part on version 2 files: one or two sentences saying a filed item's issue body carries its outcome, its acceptance lines as `- <line> [check: <id>]` and its out-of-scope list, above the scope block, and that an item already filed is not rewritten.
5. **`CHANGELOG.md`**, under `## Unreleased`: a new heading `### Changed` after the last entry of `### Added`, with this one entry, word for word:

~~~
- An issue filed from a version 2 plan carries the item's outcome, acceptance lines and out-of-scope list in its body. (MOD-627, #963)
~~~

## Tests

- Node, `tests/node/land.node.mjs` (the red test), beside the `landedBody` tests:
  - the body for an epic with a note, the outcome `A player who quits mid-level returns to the same room with the same inventory.`, one acceptance line `Quit and relaunch returns the player to the same room` with check `person`, the out-of-scope list `Cloud sync`, `Multiple save slots` and the paths `game/save/**`, `game/ui/menu/**`: compare the whole string. The order is note, Outcome, Acceptance, Out of scope, Scope;
  - `planSections` of that body gives back the outcome, the line with its check and the two out-of-scope texts;
  - an item with only an outcome has no `## Acceptance` and no `## Out of scope` heading;
  - an outcome given over two lines is written on one;
  - an acceptance line whose own text holds `[check: a]` in the middle is read back with the check at the line's end;
  - `planSections` of a body with none of the sections gives `{ acceptance: [], outOfScope: [] }`;
  - the existing `landedBody` tests pass unchanged.
- Engine, `tests/landtree.test.ts`, one test: a filing run of a version 2 plan (a loose world, or a strict one whose gate map holds the checks the plan names, so the plan check lets it file). The body file written under `.delegation/landed/` for the epic holds `## Outcome`, `## Acceptance` with `- … [check: person]`, and `## Out of scope`, all before `## Scope`; the body file for a task of the same plan holds none of the three.
- Every existing test of a version 1 file passes unchanged.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- choice: how `planSections` walks the body.

## Not in this card

- No change to the parser, the plan check or the dry run's output.
- No edit of an issue that already exists, and no caller for `planSections`.
- The bodies the land tool and `land_plan` write do not change.

## Done when

- `landedBody` in `hooks/lib/land.ts` takes `outcome`, `acceptance` and `outOfScope` and writes the three sections in the form and place the card's Decided section gives; a call without them returns exactly what it returns today
- `planSections` in `hooks/lib/land.ts` reads the three sections back out of a body: for the example epic it gives the outcome, the lines with their checks and the out-of-scope list
- An item with no `acceptance` gets no `## Acceptance` heading; the same for the other two
- A filing run of a version 2 plan writes a body file under `.delegation/landed/` that holds the item's sections above `## Scope`; a version 1 item's body is byte for byte as today
- An item that already has an issue is not rewritten
- `docs/guide.md`, section `### Tree import`, says in one or two sentences what a filed version 2 item's body carries
- `CHANGELOG.md` has the entry the card gives, word for word, under a `### Changed` heading in `## Unreleased`
- `hooks/register.ts` stays under the ceiling that `tests/node/regsize.node.mjs` checks
- The gates pass

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-627/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 15 s · verify pass reused at merge
- Gate node: pass · 3049 pass, 0 fail, 1633 skipped (engine tests: claude plugin test runs them) · 31 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 12 s · verify pass reused at merge
- Gate test: pass · 2749 pass, 0 fail, Ran 2749 tests across 155 files. [162.49s] · 4.5 min · verify pass reused at merge
- Test files changed: 2 (tests/landtree.test.ts, tests/node/land.node.mjs); tests added: 7
- Attempts: 2

## Review

Brain review (Opus 5.5): read the land.ts and register.ts diffs. landedBody adds Outcome, Acceptance and Out of scope after the note and supersedes and before Scope, only when given; the tree import call passes them, and the body still goes through redact. planSections has no caller. Attempt 1 collapsed every white-space run where the card keeps runs with no line break; attempt 2 collapses only runs that hold a line break, with tests. The check id is only trimmed (the card names no rule for it; a sound reading, though the hand-back listed no choice). Reviewer attempt 2: 5 confirmed, 1 misreported (the choice count only). Hygiene scan clean.
