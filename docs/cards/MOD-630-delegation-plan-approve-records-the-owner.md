---
id: MOD-630
title: /delegation plan approve records the owner's approval of a version 2 plan's epics and features in the plan file and the store, with a sum of what was agreed, and only a command typed in the session's own window approves
domain: mod
tier: standard
tier_reason: Every rule, text, key and the sum's exact input are decided in the card; parser field, pure helpers, one command branch
status: merged
judged: 6fcb64996783b4d7f0dee8ae9e7d25c7063c6fab
patch: 47fbe9c2f15fa47434f1a506040ec367d61fc831
issue: 968
fixes: []
scope: [hooks/lib/landtree.ts, hooks/lib/planstate.ts, hooks/register.ts, tests/node/landtree.node.mjs, tests/node/planstate.node.mjs, tests/plan.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [hooks/lib/plancheck.ts, hooks/lib/land.ts, hooks/lib/cardrun.ts, hooks/lib/retention.ts, tests/landtree.test.ts, tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

Nothing records that a person agreed to a plan, or which version of it they agreed to. The approval is a field in the plan file plus a record in the mod's own store. Each carries a sum of what was agreed, so later edits that widen the work show up as `changed since approval`.

## Decided

### What is approved, and the sum

- Only epics and features are approved. An epic or feature with no `key` cannot be approved.
- The sum is computed as `approvalSum(n)`:
  - take the first 12 hex digits of `sha256Text` (from `./land`, lower case) over exactly this text:
    `JSON.stringify([n.type, n.title, n.outcome ?? '', (n.acceptance ?? []).map(a => [a.line, a.check]), n.paths, n.outOfScope ?? []])`;
  - children are not in it, so stories and tasks added inside an approved feature leave it approved.

### The parser (`hooks/lib/landtree.ts`)

- `TreeNode` gains `approved?: { on: string; sum: string }`.
- `approved` is a version 2 field of `epic` and `feature`. Add it to `V2_ITEM_FIELDS`, so the existing does-not-go-on and needs-version-2 errors apply.
- Its value must be an object whose `on` matches `/^\d{4}-\d{2}-\d{2}$/` and whose `sum` matches `/^[0-9a-f]{12}$/`. Anything else gives `<at>: "approved" must be { "on": "YYYY-MM-DD", "sum": "<12 hex>" }`.
- New export `setApprovedAt(raw, idx, value)`, beside `setIssueAt` and in the same form. It puts `approved` on the item at the index path in the parsed (raw) file.

### `hooks/lib/planstate.ts` (pure; may now import `sha256Text` from `./land`)

~~~ts
export type ApprovalRecord = { sum: string; on: string }
export type Approval = 'approved' | 'changed since approval' | 'approval not recorded here' | 'not approved'
export function approvalSum(n: TreeNode): string
/** The store key of one item's approval: `delegation.planApproval.<abs file>#<key>`. */
export function approvalKey(absFile: string, key: string): string
/** not approved: no `approved` field. changed: the field's sum is not approvalSum(n). not recorded: no record, or the record's sum differs from the field's. */
export function approvalOf(n: TreeNode, record: ApprovalRecord | undefined): Approval
/** undefined when the run may approve; else the one line to print. The only place origin kinds are named. */
export function ownerRefusal(origin: { kind: string } | undefined): string | undefined
~~~

- `approvalOf` checks its rules in the order given in its doc comment. It gives `approved` only when the field is present, its sum equals `approvalSum(n)`, and the record's sum equals the field's sum.
- `ownerRefusal` covers the origin kinds:
  - `composer`: undefined;
  - `bridge`: `approval is the person's: type this command in the session's own window, not over Remote Control`;
  - every other kind, or no origin: `approval is the person's: type the command`.
- `planState` gains a last parameter, `records: (n: TreeNode) => ApprovalRecord | undefined`. Rule 6 becomes two rules:
  - if the plan has at least one epic or feature, and every epic and feature reads `approved`: `approved, not filed`;
  - otherwise: `waits for approval`.
  Rules 1 to 5 are unchanged.
- `planList` gains the same `records` (or the per-plan lines it needs; the shape is your choice). After a plan's line it prints one line for each epic or feature whose `approvalOf` is one of these:
  - `  <key>: changed since approval`
  - `  <key>: approval not recorded here · type /delegation plan approve <file> <key>`

  Here `<file>` is `.delegation/plans/<name>`.

### `/delegation plan approve <file> [<key> ...]` (`hooks/register.ts`, in the `plan` branch)

`approve` followed by a word ending `.json`, then any number of keys, is the approve command. The first case that holds wins. Each line is printed exactly as given, with `<rel>` meaning `.delegation/plans/<name>`:

1. `ownerRefusal(e.origin)` is defined: print it, and change nothing.
2. The file is not a plan file directly in `.delegation/plans/`: `plan approve: <file> is not a plan file in .delegation/plans`. Read `<file>` exactly as `plan drop` (MOD-629, `planDropWith`) reads it: a name with no `/` is `.delegation/plans/<name>`, and a name with a `/` goes through `planFileOf`. Share that reading with `plan drop` rather than copying it.
3. It does not exist: `plan approve: <rel> does not exist`.
4. It is not version 2: `plan approve: <rel> is not a version 2 plan file`.
5. It does not parse: `plan approve: <rel> does not parse:`, then each error on its own line, indented two spaces.
6. A key names no epic or feature: `plan approve: "<k>" is no epic or feature key in <rel>`.
7. A target has no key: `plan approve: refused: <at> "<title>" has no key; give every epic and feature a key`.

   The targets are every epic and feature when no key is given; otherwise the items with those keys.
8. Run the plan check: `planProblems` with the repo's known checks (the helper tree import uses) and `() => []`. Then print `planCheckLines` with `repoRules(cfg)`.
   - In a strict repo, if there are problems: print the block, then `plan approve: refused: <rel> fails its check; nothing approved`.
   - In a loose repo, the block (with its warnings) is printed above the lines that follow, and approval goes ahead.
   - With no problems, the block is not printed.
9. Otherwise, for each target in file order:
   - write `approved: { on: <today, YYYY-MM-DD, local>, sum: approvalSum(n) }` into the raw file with `setApprovedAt`;
   - set the store key `approvalKey(<abs file>, key)` to the same `{ sum, on }`.

   Write the file back as tree import writes it after `setIssueAt`. Then print one line per target, `approved: <key> "<title>" · sum <sum>`, and last `file it: /delegation tree import <rel> --confirm`.

### Other changes in `hooks/register.ts`

- Each place that calls `planState`, and the plan hold that MOD-629 added, reads the records with `$.store.get(approvalKey(...))`. Only a value that has string `sum` and string `on` counts.
- The hold's `approved` argument becomes `n => approvalOf(n, <its record>) === 'approved'`. Remove the comment that said approval comes later.
- `plan drop` (its last outcome only, the one that prints the `sh` block): before printing, delete every store key that starts with `approvalKey(<abs file>, '')`. A dropped plan's approvals go with it.
- The usage string's plan part becomes `|plan [<a sentence>|approve <file> [<key>...]|drop <file>]`. The guide's table row says the same.

### Docs and changelog

- `docs/guide.md`, plan part:
  - MOD-629's paragraph says approval comes with a later card and that until then no plan item counts as approved. Replace that sentence with one that points to `plan approve`.
  - one paragraph on approval: who may approve, what the sum covers, `changed since approval`, `approval not recorded here` and why (the store is per machine), and strict against loose;
  - change MOD-629's sentence that no plan item counts as approved yet.
- `CHANGELOG.md`, the LAST entry under `## Unreleased` / `### Added` (after MOD-629's):

~~~
- **`/delegation plan approve <file>`** records the owner's approval of a plan's epics and features in the plan file, with the date. Approval covers an item's title, outcome, acceptance lines, paths and out-of-scope list; if one of them changes, the item needs approval again. Stories and tasks added inside an approved feature do not. Only a command typed in the session's own window approves. (MOD-630, #968)
~~~

## Tests

- Node, `tests/node/planstate.node.mjs` (the red test):
  - `approvalSum`: 12 lower-case hex digits; the same for the same item; a different sum when the outcome, an acceptance line or a path changes; the same sum when a child is added.
  - `approvalOf`: one case for each of the four answers.
  - `ownerRefusal`: composer gives undefined; bridge, sdk, plugin and no origin each give their line.
  - `planState`: every epic and feature approved with records gives `approved, not filed`; one changed gives `waits for approval`; a field with no record gives `waits for approval`.
  - `planList`: the two indented lines.
- Node, `tests/node/landtree.node.mjs`:
  - a good `approved` on an epic parses;
  - a bad `sum` gives the error;
  - `approved` on a task gives the does-not-go-on error;
  - `setApprovedAt` puts the field on a nested item.
- Engine, `tests/plan.test.ts`:
  - `/delegation plan approve save.json` run through `$.command.run(commandInput-shaped input)` with `origin: { kind: 'composer' }` writes `approved` on the epic and feature, sets the store keys, and prints the lines.
    If the engine stamps a plugin origin on a command a test runs, so this cannot approve, say so in the report and cover the approving path with a node test of a function you factor out. Do not change `tests/harness.ts`.
  - The same with `origin: { kind: 'bridge' }` prints the bridge line, and the file is unchanged.
  - A strict repo with a failing plan is refused, and the file is unchanged.
  - After approval, MOD-629's held card is no longer held. In a strict repo it is still refused by the issue rule (assert only that the plan line is gone). In a loose repo it is written.
  - Editing the epic's outcome in the file after approval makes `/delegation plan` print `changed since approval`.
  - `plan drop` of an approved plan deletes its store keys.
- Before you start, grep `tests/` for whole-value pins of the usage string and of the plan texts this card changes. Name any you change in the report.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- choice: how `planList` receives the per-item approvals.
- choice: the names of the register.ts helpers that read the records.
- choice: the wording of the guide's paragraph.

## Not in this card

- Filing still does not require approval: that is the next step's card. No Decision entry is posted.
- No new option. The store family is not added to the retention lists, so approvals are never aged out.
- No change to the plan check or to the issue rules.

## Done when

- hooks/lib/landtree.ts parses approved on epics and features of version 2 files with the card's error text, and exports setApprovedAt
- hooks/lib/planstate.ts exports approvalSum, approvalKey, approvalOf and ownerRefusal as the card gives them, and planState returns approved, not filed when every epic and feature reads approved
- /delegation plan approve gives the nine outcomes the card gives, word for word; only a composer origin approves; a strict repo refuses a plan that fails its check and the file is unchanged
- approval writes the field into the plan file and the store record; an edit to a summed field afterwards reads changed since approval, and a field with no store record reads approval not recorded here, each with the card's list line
- the plan hold of MOD-629 lets an approved item's card through; plan drop deletes the plan's approval records
- the usage string's plan part reads |plan [<a sentence>|approve <file> [<key>...]|drop <file>], and docs/guide.md has the approval paragraph and the table row
- CHANGELOG.md has the card's entry word for word as the last entry under ## Unreleased / ### Added
- hooks/register.ts stays under the 720,000-byte ceiling
- the gates pass: validate, node, typecheck, test

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-630/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 17 s · verify pass reused at merge
- Gate node: pass · 3081 pass, 0 fail, 1631 skipped (engine tests: claude plugin test runs them) · 32 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 12 s · verify pass reused at merge
- Gate test: pass · 2747 pass, 0 fail, Ran 2747 tests across 156 files. [182.85s] · 7.6 min · verify pass reused at merge
- Test files changed: 3 (tests/node/landtree.node.mjs, tests/node/planstate.node.mjs, tests/plan.test.ts); tests added: 20
- Worker ran:
  - node suite -> 3081 pass, 0 fail
  - `node bin/typecheck.mjs .` -> exit 0
  - `claude plugin validate` -> exit 0
  - `claude plugin test` (whole engine suite, foreground) -> 2747 pass, 0 fail

## Review

Brain review (Opus 5.5): the diff matches the card. approvalSum is taken over the card's exact array; the store key is delegation.planApproval.<abs>#<key>. approvalOf gives four answers, in the card's order. ownerRefusal lets a composer origin through. plan approve has the nine outcomes, and strict refuses before any write. The hold now reads the stored records, plan drop deletes a plan's keys, and the usage and guide match. The worker's added outcomes (a plan with no epic or feature to approve; a file that is not JSON) are sensible and listed as choices. The plan list's "type /delegation plan approve" line builds its path from the bare file name, which is correct. The hygiene scan found nothing. Review: 19 confirmed, 1 unverifiable (the red run's timing).
