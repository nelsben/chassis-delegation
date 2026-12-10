---
id: MOD-619
title: A session can take an open epic as its focus through the tree tool's focus input or /delegation focus, kept in a local record, behind planRoutine
domain: mod
tier: standard
tier_reason: Every rule and refusal text is decided in the card and the record follows the two-brain file's pattern
status: merged
judged: e953de6c873989607c9c486156e0b8a9885e918d
patch: 560488c9a6d6e1c2926003c3874306c4b04fa163
issue: 948
fixes: []
scope: [hooks/lib/focus.ts, hooks/lib/early.ts, hooks/lib/tree.ts, hooks/register.ts, tests/node/focus.node.mjs, tests/focus.test.ts, tests/node/early.node.mjs, docs/configuration.md, docs/guide.md, docs/contracts.md, CHANGELOG.md]
forbid: [tests/harness.ts, tests/tree.test.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/compaction.ts, hooks/lib/entries.ts, hooks/lib/brainseat.ts, hooks/lib/repoconfig.ts, hooks/types/**, hooks/lib/version.ts, hooks/templates/**, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs (tests/node/focus.node.mjs: setFocus records this session's epic and drops an entry older than 24 hours; fails now because hooks/lib/focus.ts does not exist)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

Issue #948. A session does not know which body of work it is serving, and two sessions in one repo cannot see what the other is on. This card adds the record, the way to set and clear it, and the `early` name that gates it; the state-section line that reads it is the next card.

## Decided

Read first: `hooks/lib/brainseat.ts` and `brainSeatNote` in `hooks/register.ts` (the record this one copies: read with `readText`, written whole with `$.fs.write`, session id from `sessionIdOf($)`, root from `rootKey($)`, time from `now($)`); `hooks/lib/early.ts` and one caller of `earlyOn(cfg, …)`; `TREE_TOOL`, `hasEpicLabel` in `hooks/lib/tree.ts`; `treeWith`, the tree tool's `tool.call` hook and the `/delegation` command chain in `hooks/register.ts`; `tests/tree.test.ts` and `tests/brainseat.test.ts` (canned gh answers, `w.runs`, `w.clock.advance`, the world's `sessionId` option).

1. **The name.** `EARLY_KNOWN` gains `'planRoutine'`, last. Everything below runs only when `earlyOn(cfg, 'planRoutine')` is true after `loadRepoConfig($)`.

2. **`hooks/lib/focus.ts`**, new, pure (no host call, no import from register):

```ts
export type Focus = { issue: number; title: string; at: number }
export type Focuses = Record<string, Focus>           // keyed by session id
export const FOCUS_KEEP_MS = 24 * 60 * 60 * 1000
export const parseFocuses = (text: string): Focuses
export const focusTitle = (title: unknown): string
export const setFocus = (all: Focuses, sessionId: string, issue: number, title: string, at: number): Focuses
export const clearFocus = (all: Focuses, sessionId: string, at: number): Focuses
export const touchFocus = (all: Focuses, sessionId: string, at: number): Focuses | undefined
export const ownFocus = (all: Focuses, sessionId: string, at: number): Focus | undefined
export const otherFocuses = (all: Focuses, sessionId: string, at: number): Focus[]
```

   - An entry is old when `at - entry.at > FOCUS_KEEP_MS`. An old entry does not exist for any helper: `ownFocus` and `otherFocuses` never return it, and `setFocus`, `clearFocus` and `touchFocus` leave every old entry out of what they return.
   - `parseFocuses`: text that is not JSON, or not a plain object, gives `{}`. It keeps only entries whose `issue` is a whole number of 1 or more, whose `title` is a string and whose `at` is a finite number.
   - `focusTitle`: a non-string gives `''`; control characters are removed, each run of white space becomes one space, the ends are trimmed, and the result is cut at 120 characters.
   - `setFocus` replaces this session's entry. `clearFocus` removes it. `touchFocus` returns `undefined` when this session has no entry that is not old (the caller then writes nothing); otherwise this session's entry with `at` set to the new time.
   - `otherFocuses`: the other sessions' entries that are not old, one per issue number (the newest `at` wins), ordered by issue number.

3. **The file.** `<root>/.delegation/focus.json`, the `Focuses` object, read and written the way `brainSeatNote` reads and writes its file (`JSON.stringify(x, null, 2)` and a final newline; no lock).

4. **The tool input.** `TREE_TOOL.inputSchema.properties` gains `focus: { type: 'boolean', description: … }` and its `anyOf` gains `{ required: ['focus'] }`. The tool's description gains one sentence saying what `focus` does and that it needs `planRoutine`. No tool is added and no allowlist form: the read is the gh command `treeWith` already runs.

5. **`focusWith($, input)`** in `hooks/register.ts`, kept thin (the rules that need no host go in `hooks/lib/focus.ts`). The tree tool's hook calls it when `input.focus !== undefined`, before its `reconcile` branch; a call without `focus` is untouched. The checks, in this order, each answer with the one line shown and nothing else:
   1. `planRoutine` is not on: `tree: focus needs "planRoutine" in the repo file's early list`. No gh command, no write.
   2. `focus` is neither `true` nor `false`: `tree: focus must be true or false`.
   3. The session id is `''`: `tree: this session has no id, so it cannot hold a focus`.
   4. `focus: false` with any of `issue`, `all`, `reconcile`, `confirm`, `only` present: `tree: focus: false takes no other input`.
   5. `focus: false`: read the file. When this session has an entry, write the file without it and answer `focus cleared: #<n> <title>`. Otherwise write nothing and answer `focus: none`.
   6. `focus: true` without `issue`, or with any of `all`, `reconcile`, `confirm`, `only`: `tree: focus: true goes with issue and nothing else`.
   7. `focus: true` with `issue`: read the issue exactly as `treeWith` does. To get at the parsed answer, split `treeWith` so that one inner function returns either the refusal text or the parsed view together with the tree text; `treeWith` itself keeps its signature, its texts and its one gh command. A refusal from that read is answered as it is, and nothing is written.
   8. The view carries no `type:epic` label (`hasEpicLabel`): `tree: #<n> does not carry the type:epic label; focus not set`.
   9. The view's `state` is not `OPEN` (compare without regard to case): `tree: #<n> is closed; a focus is an open epic`.
   10. Write the file with `setFocus(…, focusTitle(view.title), now)`. When the write throws: `tree: the focus could not be written: <the error as text, cut at 200>`.
   11. Answer: `focus: #<n> <title>`; then, when `otherFocuses` is not empty, the line `other sessions: #15, #20`; then one empty line; then the tree text.

6. **The command.** In the `/delegation` chain, before the `tree` branches: `focus <n>` (digits only) is rule 5 with `{ issue: <n>, focus: true }` and the same answer; `focus none` is rule 5 with `{ focus: false }`; `focus` alone reads the file, writes nothing, and prints `focus: #<n> <title>` or `focus: none`, then the `other sessions:` line when there is one (with `planRoutine` off it prints check 1's line); anything else prints `usage: /delegation focus [<n>|none]`. The usage text of the chain's last fallback gains `|focus [<n>|none]` right after its `tree import <file>` part.

7. **Keeping `at` fresh.** One helper, `focusTouch($)`: when `planRoutine` is on and the session id is not `''`, read the file, call `touchFocus`, and write only when it returns a value; any failure is a `debug` line and nothing else. Call it after the handler returns, whatever the result, in the `tool.call` hooks of `entry`, `land` and `tree_import`, and in the `merge` hook only when the call carried `finish: true`. The `/delegation` command doors do not call it.

8. **Nothing reads the focus yet.** No line in the state section, no change to `hooks/lib/compaction.ts`, no gh command at a turn end. That is the next card.

9. **Docs.**
   - docs/configuration.md, the `early` row: after `modResume (…)`, add `planRoutine` with a gloss in the same style: a session can take an open epic as its focus, through the tree tool's `focus` input or `/delegation focus`.
   - docs/guide.md, under `## Planning on GitHub`, a paragraph after the one that starts "To read what was recorded on an issue": what a focus is, how to set, read and clear it by tool and by command, that it needs `planRoutine`, that it lasts 24 hours from the session's last entry, land, tree import or merge finish, and that the answer names the epics other sessions of the repo on this machine are on. In the `## Commands and tools` table, one row for `/delegation focus [<n>\|none]`.
   - docs/contracts.md, after the sentence about `<root>/.delegation/brains.json`: one sentence on `<root>/.delegation/focus.json` (one entry per session: the epic's number, its title and a time; local, never pushed).

10. **Changelog**, under `## Unreleased`, `### Added`, as the last entry there, word for word:

~~~
- **A focus epic per session, the record** (where the repo file's `early` list names `planRoutine`). The tree tool with `issue` and `focus: true`, or `/delegation focus <n>`, makes an open epic the session's focus; `focus: false`, or `/delegation focus none`, clears it. It is kept in `.delegation/focus.json`, one entry per session, and dropped after 24 hours without use. Nothing reads it yet. (MOD-619, #948)
~~~

## Tests

tests/node/focus.node.mjs (pure, the red test): each helper of rule 2, with the 24-hour edge on both sides (an entry exactly `FOCUS_KEEP_MS` old is kept; one millisecond older is not), a `touchFocus` that returns `undefined`, `otherFocuses` with two sessions on one issue, `parseFocuses` on bad text and on an entry with a wrong field, `focusTitle` on a title with a newline and on one longer than 120.

tests/focus.test.ts (engine; model it on tests/tree.test.ts, with `early: ['planRoutine']` in the repo file the way tests/modresume.test.ts sets its name). Use a made-up root such as `/w/acme` and made-up titles:

- An open epic: the record holds this session's entry, the answer starts `focus: #12 <title>`, the tree text follows an empty line, and `w.runs` holds one gh command.
- No `type:epic` label; a closed epic: each refused with its line, and no file exists afterwards.
- Without `planRoutine`: the tool with `focus: true`, the tool with `focus: false`, and `/delegation focus 12` each answer check 1's line; `w.runs` is empty and no file exists.
- `focus: false` after a focus was set: `focus cleared: #12 <title>` and the file no longer holds the session; with none set: `focus: none`.
- Checks 4 and 6: each refusal line.
- The file already holds another session's entry one hour old: the answer carries `other sessions: #15`. One 25 hours old: it is not named and is gone from the file after the write.
- `/delegation focus 12`, `/delegation focus none`, `/delegation focus` (with and without a focus) and `/delegation focus abc`.
- After `w.clock.advance`, a call of the entry tool (canned gh answer, as tests/entry.test.ts does) moves this session's `at` to the new time; the same call with no focus set writes no file.

The land, tree_import and merge-finish calls of `focusTouch` need no engine test of their own: they are one shared helper, and the review reads the three call sites.

tests/node/early.node.mjs: one added check that `EARLY_KNOWN` holds `planRoutine`. Nothing else in that file changes; its existing parse test names two other names and stays as it is.

Existing tests this change meets (none of them should need an edit):

- tests/tree.test.ts: the tree tool and `/delegation tree <n>` with no `focus`. It is in the forbid list; it must pass untouched.
- tests/background.test.ts (the exact tool list, in order) and tests/hooks2-init.test.ts (`toHaveLength(10)`): no tool is added.
- tests/setup.test.ts: the fallback usage text is pinned by its first part, `usage: /delegation [setup [--scaffold] [--strict|--loose]|`; tests/hooks2-init.test.ts wants `usage: /delegation` in it. Adding the `focus` part after `tree import <file>` meets both.
- tests/node/modresume.node.mjs and tests/node/gitverify.node.mjs check that `EARLY_KNOWN` holds their names; no test pins the whole list.
- tests/node/docs.node.mjs checks relative links in the docs.
- tests/node/regsize.node.mjs: hooks/register.ts must stay under 720,000 bytes (it is about 676,000 now).

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- choice: the name and return shape of the inner function `treeWith` is split into (rule 5, check 7).
- choice: which small steps of `focusWith` move into `hooks/lib/focus.ts` beyond the helpers listed, as long as the lib file stays pure.
- choice: the wording of the `focus` property's description and of the sentence added to the tool's description.

## Not in this card

- The state-section line, the facts behind it (stories done, in flight, open questions, last update) and any read at a turn end.
- Clearing the focus of an epic that was closed later.
- Any change to hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/compaction.ts or tests/harness.ts.
- A new tool, and any write to GitHub.

## Done when

- `EARLY_KNOWN` holds `planRoutine`, and docs/configuration.md lists it in the `early` row.
- With `early` naming `planRoutine`, the tree tool with `issue` and `focus: true` on an open issue that carries the `type:epic` label writes this session's entry to `<root>/.delegation/focus.json` and answers with `focus: #<n> <title>` first and the tree text after it, running one gh command.
- The same call on an issue with no `type:epic` label, or on a closed one, is refused with the line given under Decided and writes nothing.
- Without `planRoutine` in `early`, any call that carries `focus`, and `/delegation focus` in every form, is refused with one line that names `planRoutine`; no gh command runs and no file is written.
- `focus: false` and `/delegation focus none` remove this session's entry; `/delegation focus` alone prints it and writes nothing.
- Where the file holds another session's entry younger than 24 hours, the answer names its epic on an `other sessions:` line; an entry older than 24 hours is dropped at the next write and never named.
- After a call of the entry tool by a session that holds a focus, its entry's `at` is the time of that call; the land tool, tree_import and a merge call with `finish: true` go through the same helper.
- A tree tool call with no `focus` input behaves as before: tests/tree.test.ts passes untouched.
- docs/guide.md, docs/contracts.md and CHANGELOG.md carry the text described under Decided, and hooks/register.ts stays under its size ceiling.
- The hand-back lists every choice made under Left to you.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs (tests/node/focus.node.mjs: setFocus records this session's epic and drops an entry older than 24 hours; fails now because hooks/lib/focus.ts does not exist)
- Red test: failed before the change (.delegation/MOD-619/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 19 s
- Gate node: pass · 2995 pass, 0 fail, 1598 skipped (engine tests: claude plugin test runs them) · 30 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 13 s
- Gate test: pass · 2714 pass, 0 fail, Ran 2714 tests across 154 files. [180.06s] · 4.8 min
- Test files changed: 3 (tests/focus.test.ts, tests/node/early.node.mjs, tests/node/focus.node.mjs); tests added: 18
- Attempts: 2

## Review

Brain review (Fable 5.2): read the whole source diff. hooks/lib/focus.ts is pure and holds the record rules (24-hour keep, one entry per session, titles cleaned and cut at 120). focusWith runs the checks in the card's order with the card's texts; treeWith keeps its signature over the new treeRead; the bump runs through one wrapper on entry, land, tree import and merge finish. Nothing reads the focus yet. Two worker choices stand: `/delegation focus abc` prints the usage line even with planRoutine off, and the bare command with no session id gives the no-id line. One nit goes to the next card (MOD-620): the clear path's write has no try/catch. The reviewer's misreported line is wording only: the land, tree import and merge-finish call sites were left untested by the card's design. The card was judged twice at one sha because a reload interrupted its first verifier (see #951, fixed by MOD-621).
