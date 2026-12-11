---
id: MOD-639
title: The entry tool writes an entry
domain: mod
tier: standard
tier_reason: the design is decided in the card and the change follows existing tool and comment paths
status: merged
judged: d98e8793d217541a1ed0821cefbf455110fc7625
patch: c19b63a3b54382a9e35f6e596f9a7cd2713d242b
issue: 986
fixes: []
scope: [hooks/lib/entries.ts, tests/node/entries.node.mjs, hooks/register.ts, hooks/lib/reminders.ts, tests/node/reminders.node.mjs, tests/entry.test.ts, tests/reminders.test.ts, docs/guide.md, docs/contracts.md, docs/internals.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/planstate.ts, hooks/lib/planorder.ts, hooks/lib/plancheck.ts, hooks/lib/landtree.ts, hooks/lib/repoview.ts, hooks/lib/redact.ts, hooks/lib/findings.ts, hooks/lib/postrule.ts, hooks/lib/mergecmd.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

A conversation that changes the work leaves nothing on the work. Today the mod's only comment on an issue is a card's status, and the `entry` tool (MOD-617) only reads entries. This card gives `entry` a writing form: one comment whose first line is `<Kind> · <title>`, the same first line `entriesOf` already reads. It uses the posting rule of MOD-636 (`postRefusal` in `hooks/lib/postrule.ts`) and the visibility read of MOD-637 (`repoVisibility` in `hooks/register.ts`); both are on main.

## Decided

### The pure part: `hooks/lib/entries.ts`

- Export the kinds' labels for the text builder (the existing `KINDS` / `LABEL`; the seven are `decision`, `discovery`, `design`, `question`, `scope-change`, `update`, `link`, printed as `Decision`, `Discovery`, `Design`, `Question`, `Scope change`, `Update`, `Link`).
- **`entryWriteOf(input: Record<string, unknown>)`** returns the checked input `{ issue, kind, title, body?, answers?, blocks?, url?, dryRun }` or `{ error }`. It checks in this order and returns the first refusal, word for word:
  1. `kind` is not one of the seven: `entry: kind must be one of decision, discovery, design, question, scope-change, update, link`.
  2. `issue` is not a whole number from 1 to 999999999: `entry: the issue must be a whole number, 1 or more` (the existing text).
  3. `title` is not a string, or after `.trim()` it is empty, longer than 120 characters or holds a character in `\u0000`–`\u001f` or `\u007f`: `entry: the title must be one line of 1 to 120 characters`. The trimmed title is the one used from here on.
  4. `body` is given and is not a string, or is longer than 60,000 characters: `entry: the body must be text of at most 60,000 characters`.
  5. `blocks` is given and is not a boolean: `entry: blocks must be true or false`. `blocks: true` with a kind other than `question`: `entry: blocks is for a question only`.
  6. Kind `link` without a `url` matching `^https?://\S+$`: `entry: a link needs a url that starts with http:// or https://`. A `url` with any other kind: `entry: url is for a link only`.
  7. `answers` is given and is not a string of 1 to 20 digits: `entry: answers must be a comment id from entry list`.
  8. Kind `decision` whose title, lower-cased, starts with `approved by the owner` or `scope change approved by the owner`: `entry: that first line is written only when the owner approves a plan: /delegation plan approve`. Other kinds are not tested.
  9. `dryRun` is given and is not a boolean: `entry: dryRun must be true or false`.
- **`entryText(o: { kind; title; answersUrl?; blocks?; url?; body?; decisions?: readonly { title: string; url: string }[] })`**: the first line `${LABEL[kind]} · ${title}`. Then up to three parts, each present only when it has content, in this order, joined with a blank line (`\n\n`), and set after the first line with a blank line:
  - the header lines, joined with `\n`, in this order: `Answers: <answersUrl>`, `Blocks: yes` (only when `blocks` is true), the link's `url` on its own line;
  - the body, with its trailing white space cut (`trimEnd`); an empty body is left out;
  - for kind `update` with one decision or more: the line `Decisions since the last update`, then one line per decision, `- <title> <url>`. With none, the part is left out.
  - With no parts the text is the first line alone. The text has no trailing newline.
- **`keptText(o: { kind; title; answersUrl?; file: string })`**: the first line, a blank line, then `Answers: <answersUrl>` when given, then `Kept in a local file: <file>` (`file` is the path from the root, `.delegation/entries/<issue>/<name>`).
- `export const KEPT_KINDS: readonly EntryKind[] = ['design', 'discovery']`.
- Whatever `entryText` writes, `entriesOf` reads back with the same kind, title, `answers` and `blocks` (a node test proves it).

### The tool's schema: `ENTRY_TOOL`

- `kind`'s enum becomes the seven. Add `title` (string), `body` (string), `answers` (string, a comment id from `entry list`), `blocks` (boolean, a question only), `url` (string, a link only) and `dryRun` (boolean). `required` stays `['issue']`, `additionalProperties` stays `false`.
- The description keeps what it says about reading and drafting, and adds: with a `kind` and a `title` (and no `list` or `draft`) it posts one comment on the issue whose first line is `<Kind> · <title>`; the text passes the redaction list first; on a repo that is not private a design or a discovery is kept in a local file and the comment holds its title and where the file is; an update lists the decisions since the last update; `dryRun: true` shows the text and posts nothing. Record outcomes, not conversation.

### The handler: `entryWith` in `hooks/register.ts`

- The input routing, in this order:
  1. `list: true` and `draft: true`: the existing `entry: pass list: true or draft: true, not both`.
  2. `list: true` with a `kind`: `entry: pass list: true or a kind, not both`.
  3. `draft: true`: the existing draft path, unchanged (it still needs kind `update` and `planRoutine`).
  4. `list: true`: the existing list path, unchanged.
  5. No `kind`: `entry: pass list: true, draft: true with kind update, or a kind and a title to record an entry`. This replaces the text `entry: pass list: true, or draft: true with kind update`.
  6. Otherwise the writing path below. It is not gated on `planRoutine`.
- **The writing path**, in this order; every refusal returns before any file is written or any gh write runs:
  1. `entryWriteOf`; an `error` is returned as it is.
  2. The origin, as the list path reads it; not GitHub: the existing `entry: origin is not a GitHub remote (…)` line.
  3. `vis = await repoVisibility($, root, ownerRepo)` (one `gh repo view`, cached as MOD-637 caches it). `const why = postRefusal(ownerRepo, vis, cfg.redact.length)`; when defined, return exactly `` `refused: ${why}` ``.
  4. When the kind is `update` or `answers` is given: one `entryRead($, root, ownerRepo, n, 60000)`; its failure texts are returned as they are, and an answer with no comments list gives the existing `entry: gh's answer has no comments list`. With `answers`, the entry whose `id` equals it must be in `read.entries`; otherwise return `` `entry: ${answers} is not an entry counted on #${n} (see entry list)` ``. Its `url` is the `answersUrl`. For `update`, `decisions` is `read.decisionsSinceUpdate` as `{ title, url }`.
  5. `full = entryText(…)`. `kept = vis !== 'private' && KEPT_KINDS.includes(kind)`. The text to post is `kept ? keptText(…) : full`, passed through `redact(text, await redactRules($, true))` (the redaction for a post to the repo itself).
  6. When `vis !== 'private'`: `left = survivingWord(posted, cfg.redact)` (import from `./lib/findings`); when defined return `` `refused: "${left}" from the redact list survives in the entry; nothing posted` ``.
  7. `dryRun: true`: return `` `dry run: nothing posted to #${n}` ``, then the text to post, then, when `kept`, the line `the body would be kept in a local file under .delegation/entries/${n}/`. No file is written and no gh write runs (the reads of steps 3 and 4 do run).
  8. When `kept`: write `full` (not redacted; the file is local) and a newline to `<root>/.delegation/entries/<n>/<time>-<kind>.md`. A failed write returns `` `entry: the local file was not written: ${String(err)}` `` and nothing is posted.
  9. Write the text to post and a newline to `<root>/.delegation/status/entry-<n>-<time>.md`. A failed write returns `` `entry: the comment body was not written: ${String(err)}` ``.
  10. Set `landRepo = ownerRepo` and `sessionRoot = root`, then run `['gh', 'issue', 'comment', String(n), '--repo', ownerRepo, '--body-file', <that file>]` with `{ cwd: root, timeoutMs: 30000 }`. This is the comment form the allowlist already passes for a body under `.delegation/status/`; the allowlist is not changed. A run that did not start returns `` `entry: gh did not run: ${why}` ``; a non-zero exit returns `` `entry: gh issue comment failed: ${(stderr || stdout).trim().slice(0, 400)}` ``.
  11. Return `` `recorded on #${n}: ${first line of the posted text}` ``, then, on its own line, the last line of gh's stdout that starts with `https://`, when there is one.
- `<time>` is the time from `await now($)`; its form is the worker's, but it uses letters, digits and `-` only and goes down to the millisecond, so two entries in one second get two files.

### `recordOutcome` settles on a writing call

- `hooks/lib/reminders.ts`: the `tool` event's union gains `'entry'`. In `settles()`, `recordOutcome` is followed on `land`, `card` or `entry`; the lead lines (`landNudge`, `parentNudge`) are followed on the same three. Update the `followed` texts of these three entries to name "a writing entry call" beside the tools they name now.
- `hooks/register.ts`: `landSeen`'s union gains `'entry'`, and `recorded` is true for `land`, `card` and `entry`. In the entry tool's `tool.call` handler, call `await landSeen($, 'entry')` before `entryWith` when the input is a writing call: `kind` given, `list` not true, `draft` not true and `dryRun` not true. It settles whatever the call returns, as a land call does. A list, draft or dry-run call does not settle.

### Docs and changelog

- **`docs/guide.md`.** After the paragraph that describes `entry` with `list: true` (about line 338), a paragraph for the writing form: the inputs, the first line and the order of the lines after it, the refusals of a repo that is not private (an empty list; a surviving word), the kept design and discovery and their folder, the update's decisions part, `answers` must name a counted entry, the two reserved first lines, `dryRun`, and the result line. In the `recordOutcome` paragraph (about line 344), name a writing `entry` call beside `land`, `tree_import` and `card`. In the tools table row for `mcp__chassis-delegation__entry` (about line 588), add the writing form.
- **`docs/contracts.md`.** In the paragraph that lists the gh shapes (about line 398), say the entry tool posts through the MOD-200 comment shape, its body under `.delegation/status/`. Beside the `focus.json` sentence (about line 317), one sentence: `<root>/.delegation/entries/<issue>/` holds the designs and discoveries kept from a repo that is not private; it is local and never pushed.
- **`docs/internals.md`.** In the MOD-624 sentence of the reminders paragraph (about line 101), name a writing `entry` call beside `land` and `card`.
- **`CHANGELOG.md`.** Under `## Unreleased`, a `### Added` section placed directly under the `## Unreleased` line and above `### Changed`, with this bullet:

~~~
- **The entry tool, writing.** `entry` records an outcome on an issue as a comment with a fixed first line: a decision, a discovery, a design, a question, a scope change, an update or a link. The text passes your redaction list first. On a repo that is not private, a design or a discovery is kept in a local file and the comment holds its title and where the file is. An update lists the decisions recorded since the update before it. A writing call counts as recording the outcome for the `recordOutcome` reminder. (MOD-639, #986)
~~~

### Tests

- **`tests/node/entries.node.mjs`**, a new `describe('MOD-639: …')`:
  - each of the seven kinds gives its first line (`Decision · t`, `Discovery · t`, `Design · t`, `Question · t`, `Scope change · t`, `Update · t`, `Link · t`);
  - `entryText` with every part gives the lines in the order above, and `entriesOf` on a comment with that body (author `OWNER`, not hidden, a comment url) reads back the kind, the title, `answers` and (for a question) `blocks: true`;
  - an update with no decisions has no `Decisions since the last update` line;
  - `keptText` without `answers` has exactly two non-empty lines;
  - each refusal of `entryWriteOf` gives its text; `Approved by the owner on 2026-12-10` and `scope change approved by the owner` as decision titles are refused, `approved by the team` is not, and a question titled `approved by the owner` is not;
  - `ENTRY_TOOL.inputSchema.properties.kind.enum` is the seven, in the order above.
- **`tests/entry.test.ts`**, a new `describe('MOD-639: …')`. The repo is the file's `acme/acme-app`. The run handler answers `gh issue comment` with exit 0 and stdout `https://github.com/acme/acme-app/issues/50#issuecomment-900`, answers `gh issue view` with a fixture, and returns `undefined` for `argv[1] === 'repo'` (the harness answers private) unless the test answers `{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}`. The listed word is `globex` (`{ options: { redact: 'globex' } }`).
  - **Red test:** a private repo, kind `decision`, title `drop the menu`, body `because`: the gh runs are exactly the repo view and one `gh issue comment 50 --repo acme/acme-app --body-file <file>` whose file sits under `<ROOT>/.delegation/status/` and is named `entry-50-…`; the file's first line is `Decision · drop the menu`; the result's first line is `recorded on #50: Decision · drop the menu` and its second the comment url.
  - A private repo, kind `design`: posted in full (the body is in the comment file).
  - A public repo, list `globex`, kind `design` with a body: the comment file's non-empty lines are exactly `Design · <title>` and `Kept in a local file: .delegation/entries/50/<name>`, and that file holds the body.
  - A public repo, empty list: the result is exactly `refused: acme/acme-app is public and your redaction list is empty; …` (the whole MOD-636 text), no file under `.delegation/status/`, no `gh issue comment`.
  - A public repo, list `globex`, a decision titled `Globex export`: the comment file's first line holds `<redacted>` and no `globex` in any case.
  - Kind `update` on an issue whose fixture has an Update entry then two Decision entries: the comment ends with `Decisions since the last update` and the two lines `- <title> <url>`; the gh runs are the repo view, one `gh issue view` and the comment.
  - `answers: '999'`, not on the issue: the result is `entry: 999 is not an entry counted on #50 (see entry list)` and no `gh issue comment` runs.
  - `dryRun: true`: no `gh issue comment`, no file under `.delegation/status/` or `.delegation/entries/`, and the result starts `dry run: nothing posted to #50`.
  - A reserved decision title: the refusal text, and no gh command at all.
- **`tests/node/reminders.node.mjs`**: `settle` with `{ on: 'tool', tool: 'entry' }` follows a waiting `recordOutcome`, `landNudge` and `parentNudge`.
- **`tests/reminders.test.ts`**, in the MOD-624 `recordOutcome` describe: after the raise, a turn that calls `entry` with a kind and a title writes the outcome row with `followed: true`; a turn whose only entry call is `dryRun: true` does not. That describe's handler answers every gh with a failure, so the entry call is refused; it settles all the same.

### Existing tests this card changes

Change only these assertions, and say so in the hand-back:

1. The refusal text `entry: pass list: true, or draft: true with kind update` becomes `entry: pass list: true, draft: true with kind update, or a kind and a title to record an entry` at `tests/entry.test.ts` lines 31, 32 and 163.
2. Nothing else is known to pin the entry tool's schema or texts: `tests/node/entries.node.mjs` line 127 pins `required` (unchanged), and `tests/focus.test.ts` calls `entry` with `list: true` only. If an assertion of another kind fails, say which and why in the hand-back. `tests/harness.ts` is not changed.

## Left to the worker

- The time's form in the two file names, within the rule above.
- The wording of the tool description, as long as it says the things listed.
- The names of the `describe` blocks and of any test helper.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Done when

- see the body

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-639/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 23 s
- Gate node: pass · 3121 pass, 0 fail, 1671 skipped (engine tests: claude plugin test runs them) · 35 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 22 s
- Gate test: pass · 2787 pass, 0 fail, Ran 2787 tests across 158 files. [262.19s] · 7.9 min
- Test files changed: 4 (tests/entry.test.ts, tests/node/entries.node.mjs, tests/node/reminders.node.mjs, tests/reminders.test.ts); tests added: 17
- Worker ran:
  - the 9 new `tests/entry.test.ts` cases and the reminders cases in the full engine suite -> all pass
  - the `reminders.test.ts` case calls `entry` with `dryRun: true` first (no outcome row), then without it (`followed: true`) -> passes

## Review

Brain review (Opus 5.5): read the whole source diff. entryWriteOf runs the card's checks in order with no I/O; entryWith routes list, draft and write as decided and keeps the draft path. entryRecord reads visibility through repoVisibility, refuses with postRefusal, reads entries only for an update or answers, keeps design/discovery in a local file on a repo that is not private, redacts the posted text, refuses on a surviving word, returns a dry run before any write, writes the body under .delegation/status/ and runs the allowlisted gh issue comment. recordOutcome and the lead lines settle on a writing entry call. Reviewer 13 confirmed, 1 unverifiable (the red run order), 0 refuted. Hygiene scan clean.
