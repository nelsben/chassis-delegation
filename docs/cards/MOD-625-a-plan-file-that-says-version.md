---
id: MOD-625
title: A plan file that says version 2 is parsed with keys, outcomes, acceptance lines, checks, order, decisions and open questions
domain: mod
tier: standard
tier_reason: One pure parser in one lib file with every field form, name and error text decided in the card
status: merged
judged: 5d0251896025f4ae1abb202294a7661e30de705d
patch: cf3efa85b21b545dee8f948c03c0b521925d3ca8
issue: 960
fixes: []
scope: [hooks/lib/landtree.ts, tests/node/landtree.node.mjs, tests/landtree.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [hooks/register.ts, tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/landnudge.ts, hooks/lib/reminders.ts, hooks/lib/compaction.ts, docs/internals.md, tests/background.test.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 3-attempts
spend: 8
---
## Why

A plan file holds a tree of titles and paths and cannot say what an epic is for, how a story is proved, or what waits on what. Version 2 adds those fields to the parser only; the check of what they must hold and the filed body come in later cards.

## Decided

All of this is in `parseTreePlan` and its types in `hooks/lib/landtree.ts`. Nothing else in the file changes (`TREE_IMPORT_TOOL`'s description included).

1. **The version.** `version` may be 1 or 2. Any other value is the error `version must be 1 or 2` (today's text is `version must be 1`; the one test that pins it, in `tests/node/landtree.node.mjs`, feeds `version: 2` and changes to feed `version: 3` and expect the new text).
2. **New fields on an item** (version 2 only):

| Field | Goes on | Form | On the node as |
| --- | --- | --- | --- |
| `key` | any type | text matching `^[a-z0-9][a-z0-9-]{0,39}$`; unique in the file | `key?: string` |
| `outcome` | epic, feature | text, not empty after trimming | `outcome?: string` |
| `acceptance` | epic, feature, story | a list of objects `{ "line", "check" }`, both text and not empty after trimming | `acceptance?: { line: string; check: string }[]` |
| `out_of_scope` | epic, feature | a list of text, each not empty | `outOfScope?: string[]` |
| `checks` | task, bug | a list of text, each not empty | `checks?: string[]` |
| `after` | story, task, bug, spike | a list of text, each of the form of a key | `after?: string[]` |

3. **New at the top level** (version 2 only): `decisions`, a list of `{ "text", "why" }`, both text and not empty; `open_questions`, a list of `{ "text", "blocks" }` with `text` not empty and `blocks` true or false. On the plan as `decisions?: { text: string; why: string }[]` and `openQuestions?: { text: string; blocks: boolean }[]`. A version 2 plan also carries `version: 2`. A version 1 plan carries none of the three, so it parses to exactly today's value.
4. **Absent values.** A new field that is absent or `null` is left off the node. A list given as `[]` is left off too. Text is trimmed.
5. **Errors in a version 2 file.** `<at>` is the item's place as today (`items[0].children[1]`). One error each:
   - (the unknown-field tests are by the field's own name only: `constructor` or `toString` as a field is an unknown field)
   - a field of an item that is not one of `type`, `title`, `paths`, `note`, `close`, `issue`, `children` or the six above: `<at>: unknown field "<name>"`
   - a top-level field that is not `version`, `parent`, `items`, `decisions`, `open_questions`: `unknown field "<name>"`
   - a field inside an acceptance, decisions or open_questions entry that is not one of its two: `<at>: acceptance[<i>]: unknown field "<name>"`, `decisions[<i>]: unknown field "<name>"`, `open_questions[<i>]: unknown field "<name>"`
   - a new field on a type it does not go on: `<at>: "<field>" does not go on a <type> (it goes on: <the types, comma and space between>)` (`an epic` for an epic)
   - a bad key: `<at>: key must be 1 to 40 lower-case letters, digits or hyphens, starting with a letter or digit`
   - a key used twice: on the second item, `<at>: key "<k>" is also the key of <the first item's place>`
   - `<at>: outcome must be text, not empty`
   - `<at>: acceptance must be a list of { "line", "check" }, both text and not empty`
   - `<at>: out_of_scope must be a list of text`, `<at>: checks must be a list of text`, `<at>: after must be a list of keys`
   - `decisions must be a list of { "text", "why" }, both text and not empty`
   - `open_questions must be a list of { "text", "blocks" }, text not empty and blocks true or false`
   `budget`, `retrospective`, `waive` and any other field are unknown fields here: a file cannot hold a field nothing reads.
6. **A new field in a version 1 file.** Each of the six item fields found on an item gives `<at>: "<field>" needs "version": 2`; `decisions` or `open_questions` at the top level gives `"<field>" needs "version": 2`. Any other unknown field in a version 1 file is ignored as today.
7. **Not checked here** (the next card): whether an epic has an outcome, whether a check is one the repo knows, whether an `after` key exists, loops, hedge words, blocking questions. The existing errors (rank, paths, depth, counts, title) apply to both versions unchanged.
8. **The write-back.** `setIssueAt` works on the raw JSON, so the new fields stay; this card proves it with a test and changes no write-back code.
9. **Docs.** `docs/guide.md`, section `### Tree import`: after the existing description and example of the version 1 file, a short part on version 2 with the item-field table (field, goes on, form), the two top-level fields, the strict reading, and the example below. Do not edit any other section of the guide.
10. **`CHANGELOG.md`**, under `## Unreleased`, `### Added`, as the FIRST entry there (above the entry that starts `- **The entry tool, reading.**`; another card is adding the last entry at the same time), word for word:

~~~
- **Version 2 plan files.** A plan file that says `"version": 2` may give an item a `key`, an epic or feature an `outcome` and an `out_of_scope` list, an epic, feature or story a list of `acceptance` lines that each name a check, a task its `checks`, and a story or task an `after` list. The file may also hold the `decisions` made and the `open_questions`. Version 1 files are read as before. (MOD-625, #960)
~~~

The example (made-up names), used by the first test and in the guide:

~~~
{
  "version": 2,
  "items": [
    {
      "type": "epic",
      "key": "save-resume",
      "title": "A player can save a run and resume it",
      "outcome": "A player who quits mid-level returns to the same room with the same inventory.",
      "out_of_scope": ["Cloud sync", "Multiple save slots"],
      "paths": ["game/save/**", "game/ui/menu/**"],
      "acceptance": [
        { "line": "Quit and relaunch returns the player to the same room", "check": "person" }
      ],
      "children": [
        {
          "type": "story",
          "key": "save-on-quit",
          "title": "The game writes a save when the player quits",
          "acceptance": [
            { "line": "A save file exists after quit and loads without error", "check": "unit" }
          ],
          "children": [
            {
              "type": "task",
              "key": "save-format",
              "title": "A versioned save file format with a round-trip test",
              "paths": ["game/save/format.*", "game/save/tests/**"],
              "checks": ["unit"]
            },
            {
              "type": "task",
              "key": "write-on-quit",
              "title": "The quit handler writes the save",
              "paths": ["game/save/quit.*"],
              "checks": ["unit"],
              "after": ["save-format"]
            }
          ]
        }
      ]
    }
  ],
  "decisions": [
    { "text": "Save files carry a version number from the start", "why": "An update must be able to read old saves" }
  ],
  "open_questions": [
    { "text": "Do we keep old saves after a game update?", "blocks": false }
  ]
}
~~~

## Tests

- Node, `tests/node/landtree.node.mjs`:
  - the example parses with no error; the epic node has `key`, `outcome`, `outOfScope` and `acceptance`; the story has `key` and `acceptance`; each task has `key` and `checks`; the second task has `after`; the plan has `version: 2`, one decision and one open question.
  - a version 1 file with `outcome` on an item: exactly one error, the text of rule 6. A version 1 file with `decisions`: the top-level text.
  - a version 1 file with an unknown field that is not one of the eight (say `colour`) still parses, and a plain version 1 plan has no `version`, `decisions` or `openQuestions` key (compare the whole value, as the existing tests do).
  - version 2 with a misspelt item field (`outcom`): the unknown-field error naming the field and the place. A misspelt top-level field likewise.
  - two items with one key: one error naming both places.
  - `acceptance` on a task, `checks` on a story, `after` on an epic: the does-not-go-on error with the right list of types.
  - one case for each malformed form in rule 5 (a key with an upper-case letter, a key of 41 characters, an empty outcome, an acceptance entry with no check, an acceptance entry with a third field, a decisions entry with no why, an open question whose blocks is text).
  - `[]` and `null` leave the field off the node.
  - version 3: `version must be 1 or 2` (the changed test of rule 1).
  - `setIssueAt` on the parsed raw JSON of the example keeps `key`, `outcome` and `acceptance` on the item it numbers.
- Engine, `tests/landtree.test.ts`, one test beside `a 3-level file is filed parents first, the numbers are written into the file`: the same kind of run on a version 2 file (a cut-down example is fine); the rewritten file holds the issue numbers and still holds `key`, `outcome` and `acceptance`.
- Every existing node and engine test of version 1 files passes unchanged, apart from the one test of rule 1.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- choice: how the parser is laid out inside `parseTreePlan` (helpers, the order errors are pushed in for one item).
- choice: the wording of the guide's version 2 part, within rule 9.

## Not in this card

- The plan check, the dry run's output and the filed issue's body do not change: a version 2 file's dry run prints what a version 1 file's would.
- No change to `hooks/register.ts`, to the tool's description, or to any option.

## Done when

- `parseTreePlan` reads a file with `"version": 2`: the example in Decided parses with no error and every new field is on its node or on the plan, under the names in Decided.
- A version 2 file is read strictly: an unknown field, a new field on a type it does not go on, a malformed value and a repeated key are each one error with the text in Decided.
- A version 1 file with one of the new fields gets the one error `"<field>" needs "version": 2`; every other version 1 file parses to exactly the value it parses to today.
- A version other than 1 or 2 gives `version must be 1 or 2`.
- A filing run on a version 2 file writes the issue numbers back and the rewritten file still holds every new field.
- docs/guide.md has the two tables of the new fields in its Tree import section, and CHANGELOG.md the entry in Decided.
- validate, the node suite, the typecheck and the engine suite pass.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-625/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 5 s
- Gate node: pass · 3015 pass, 0 fail, 1619 skipped (engine tests: claude plugin test runs them) · 17 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 4 s
- Gate test: pass · 2735 pass, 0 fail, Ran 2735 tests across 155 files. [230.57s] · 3.8 min
- Test files changed: 2 (tests/landtree.test.ts, tests/node/landtree.node.mjs); tests added: 9
- Attempts: 3

## Review

Brain review (Fable 5.2): read the parser diff at 5d02518. Version 1 or 2; a version 1 file with a new field is refused by name and otherwise parses to today's value; a version 2 file is read strictly, the item unknown-field test now by the field's own name (the first review found that `constructor` passed; fixed in attempt 2 with node cases). Field placement, key form and uniqueness, the two-field entries and the top-level lists are as decided; the plan carries `version: 2`. `setIssueAt` is untouched and the engine test shows a filing run keeps the new fields. Two changes of the card's own text during review, both mine: the error says `an epic`, and the unknown-field rule names own names only; the brief was brought in line before the last re-judge. Attempt 3 added the second guide table the Done-when asked for. Final review: 6 confirmed, 0 refuted, 1 unverifiable. Gate green at the sha.
