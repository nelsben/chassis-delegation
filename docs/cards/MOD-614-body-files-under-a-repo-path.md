---
id: MOD-614
title: Body files under a repo path with a space pass the allowlist
domain: mod
tier: standard
tier_reason: one function in a guard file with the rule written out on the card
status: merged
judged: 97fc26df7620e8775629c7f5374d011c630e8afb
patch: 6ec78bb1c6faab6c84a4ba9351e5540fc3090bdd
issue: 939
fixes: []
spike: MOD-611
scope: [hooks/lib/allow.ts, tests/node/bodyroot.node.mjs, tests/allow.test.ts, tests/land.test.ts, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/register.ts, hooks/lib/gates.ts, hooks/lib/paths.ts, hooks/lib/status.ts, hooks/lib/postfindings.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/ghguard.test.ts, tests/status.test.ts, tests/verdicttool.test.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

The allowlist's body-file check holds the whole path to a plain character class, so from a repo folder with a space in its path every `gh` call with a body file is refused: land and the land plan, a debrief post and the status comments (issue #923; docs/spikes/MOD-611-findings.md, Q3, Q4 and Q7 card 3). The root is the engine's value, not text a card, a worker or the model writes, and the command is an argv with no shell, so the root can be matched as exact text while the part the mod builds after it stays as strict as today. The owner agreed to this change on 2026-12-09.

## Decided

- The new function, in full. Keep its name, its three arguments and its three callers (`debriefBodyOk`, `landedBodyOk`, `statusBodyOk`) as they are:

  ~~~ts
  function bodyUnder(path: string, root: string | undefined, folder: string): boolean {
    const r = (root ?? '').replace(/\/+$/, '')
    const prefix = `${r}/.delegation/${folder}/`
    return r.startsWith('/') && !/[\x00-\x1f\x7f]/.test(r) && path.startsWith(prefix) && path.length > prefix.length && ABS_FOLDER.test(path.slice(r.length)) && !path.split('/').slice(1).some(seg => seg === '..' || seg === '.' || seg === '') && !path.endsWith('/')
  }
  ~~~

- What moved: the character class is now tested on the part after the root (it starts `/.delegation/<folder>/`), not on the whole path. The root is matched as exact text by `startsWith(prefix)`.
- What was added: the root must start with `/` (the old whole-path class test implied it) and may hold no control character.
- What did not move: the `..`, `.` and empty-segment rule and the no-trailing-slash rule still read the whole path, root included. The `.md` rule on a landed body is untouched.
- Every other character of the root is trusted. That is the owner's decision, not an oversight; do not narrow it and do not widen anything else.
- Update the one-line comments above `debriefBodyOk` and `landedBodyOk` only if they would now be false; say "the part after the root: plain segments".
- No refusal text changes. A refused body file still gets the present `exact shape` text.
- Changelog entry, word for word, as the third entry under `### Fixed`:
  - `From a repo folder with a space in its path, land, the land plan, a debrief post and the status comments now reach GitHub. Before, the allowlist refused their body file. The file name the mod builds after the repo folder is held to the same rules as before.`

## Tests

- `tests/allow.test.ts` has three body-file blocks: the debriefs block (`create and comment pass with the configured repo and a body file under .delegation/debriefs/`), the `MOD-192` block for land, and the status block (its file is `…/.delegation/status/MOD-1-attempt-1-started.md`, with a merge-context case below it). Add your spaced-root cases beside each. Their existing lines use an older example root; leave those lines as they are.
- The red run is the node suite with the new `tests/node/bodyroot.node.mjs` failing before the change. Node tests that already import the allowlist (for the import form): `tests/node/repoview.node.mjs`, `tests/node/patchid.node.mjs`.
- In every line you add, use made-up roots such as `/w/Acme Project`; do not write a home-folder path in a test, a comment or the hand-back.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

Nothing by design. If you had to make a choice the card did not make, list it in your hand-back as a line that starts `choice:`.

## Not in this card

- `claude plugin validate` and `claude plugin test` on a folder with a space, and the gate placeholders (`checkClaude`, `hooks/lib/gates.ts`): the next card.
- A card's `repo` field with a space: it stays refused.
- A clearer refusal text for a body file name with a space: the mod builds those names and never puts a space in one.
- Any change to `hooks/register.ts`.

## Done when

- Only `bodyUnder` in `hooks/lib/allow.ts` changes, as written under Decided. `ABS_FOLDER`, `checkClaude`, every shape and every refusal text in the file are untouched, and `hooks/lib/gates.ts` and `hooks/lib/paths.ts` are not edited.
- With `root: '/w/Acme Project'` these pass `checkArgv`: `gh issue create --repo <landRepo> --title T --label type:task --body-file '/w/Acme Project/.delegation/landed/a.md'` (one argv word for the file); `gh issue create --repo <issueRepo> --title T --body-file <root>/.delegation/debriefs/x.md`; `gh issue comment 3 --repo <issueRepo> --body-file <root>/.delegation/debriefs/x.md`; `gh issue comment 3 --repo <landRepo> --body-file <root>/.delegation/status/MOD-1-attempt-1-started.md`, both outside and inside a merge context.
- With the same root these are refused, each as its own assertion: a file name after the folder holding a space (`a b.md`), `;` (`a;b.md`), `$(x).md`, a newline, a quote; `<root>/.delegation/landed/../x.md`; a trailing slash; `<root>/.delegation/landed/a.txt` for land; a file under the root with the space dropped (`/w/Acme/.delegation/landed/a.md`) and under another root.
- A root that does not start with `/`, an empty root, and a root holding a control character (a newline or a tab) refuse every body file.
- A root holding other characters passes, as the owner decided: with `root: '/w/Acme (v2) & Co'` the landed, debriefs and status files under it pass.
- With a root of plain characters every result is what it is today: no existing assertion in `tests/allow.test.ts`, `tests/ghguard.test.ts`, `tests/status.test.ts`, `tests/verdicttool.test.ts` or `tests/land.test.ts` is edited or removed.
- A new node test file `tests/node/bodyroot.node.mjs` holds the cases above through `checkArgv`; `tests/allow.test.ts` gains a spaced-root case beside each of its three body-file blocks (debriefs, landed, status).
- One engine case in `tests/land.test.ts` sets the test world's root to `/w/Acme Project` and shows land's `gh issue create` with the body file under that root is run, not refused. If that cannot run without a change to `tests/harness.ts`, leave it out and say why in the hand-back.
- `CHANGELOG.md` gains, under the existing `## Unreleased` / `### Fixed`, the entry given under Decided, word for word, after the two entries already there.
- The hand-back states the new `bodyUnder` in full and lists each caller of it you read.
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-614/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2949 pass, 0 fail, 1583 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2694 pass, 0 fail, Ran 2694 tests across 152 files. [122.31s] · 2 min · verify pass reused at merge
- Test files changed: 3 (tests/allow.test.ts, tests/land.test.ts, tests/node/bodyroot.node.mjs); tests added: 14
- Worker ran:
  - ran the node suite after the change -> 0 fail, 2949 pass

## Review

Brain review (Fable 5.2): 5 files, 130 lines added and 3 removed, all inside scope. The one changed line of code is bodyUnder, exactly as the card wrote it: the root is matched as exact text, must start with a slash and hold no control character, and the part after the root keeps the old character class; the segment and trailing-slash rules still read the whole path. Two comments were updated. No refusal text, shape or other check changed. New node file with the pass, refuse and root cases; one case beside each of the three body-file blocks; one engine case showing land's create runs from a spaced root. No existing test line removed. The owner agreed to this guard-file change on 2026-12-09. First attempt, nothing sent back.
