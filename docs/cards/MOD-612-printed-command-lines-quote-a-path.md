---
id: MOD-612
title: Printed command lines quote a path that has a space
domain: mod
tier: standard
tier_reason: a small change to a few printed lines with an existing helper and clear pins
status: merged
judged: 1ed5419c6cae3226dd6735c9c7dd30e548273bec
patch: a293b055b0c231e18508181a6af3fd74e4270b0d
issue: 935
fixes: []
spike: MOD-611
scope: [hooks/lib/mergecmd.ts, hooks/register.ts, hooks/lib/waiting.ts, tests/node/mergestyle.node.mjs, tests/gitguard.test.ts]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/paths.ts, hooks/lib/identity.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/node/finishissue.node.mjs, tests/hooks4-store.test.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

The mod prints command lines to paste: the line that lands a card, the local fast-forward line, the release pull line, the land create line. A title in them is quoted when it needs it; the paths are not, so from a repo folder with a space in its path the pasted line breaks (issue #923; docs/spikes/MOD-611-findings.md, Q3 and Q7 card 1). Quoting a path only when it needs it leaves every line printed today unchanged.

## Tests

Whole-line assertions on main that build these lines with plain paths, and so must pass unedited:

- `tests/node/mergestyle.node.mjs` (it pins the quoted-title form of the `gh pr create` line; your new cases go here).
- `tests/gitguard.test.ts` (it runs a `landLine` result through the branch guard's `mergeTargets`; your spaced-worktree case goes here).
- `tests/node/finishissue.node.mjs` and `tests/hooks4-store.test.ts` (out of scope: they must pass as they are).

The red run is the node suite with your new `mergestyle` cases failing before the change. For example paths use made-up roots such as `/w/Acme Project`; do not write a home-folder path in a test, a comment or the hand-back.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

The design is yours. In your hand-back, list each design choice you made as a line that starts `choice:`.

## Not in this card

- The allowlist and the gate reader: a command the mod runs itself from a folder with a space is a later card and needs the owner's yes.
- The reader of a debrief path under a root with a space (`hooks/lib/cleanstop.ts`).
- A card's `repo` field with a space.
- Text inside a refusal or a reviewer prompt that names a path in a sentence (`hooks/lib/allow.ts`, `hooks/lib/review.ts`): those are not lines to paste.
- A changelog entry: it comes with a later card of the same fix.
- Merging `shellWord` and `shellQuote` into one helper.

## Done when

- In `landLine` (`hooks/lib/mergecmd.ts`) the worktree path (both places) and the PR body file path are quoted when they hold a character outside the plain set, with the helper the title already uses (`shellWord`); for `worktree: '/w/Acme Project-MOD-9'` and `prFile: '/w/Acme Project/.delegation/MOD-9/pr.md'` the line holds `git -C '/w/Acme Project-MOD-9' push -u origin` and `--body-file '/w/Acme Project/.delegation/MOD-9/pr.md'`.
- The same holds for the repo path in `localLines`, the plugin-clone path in the release pull line (`git -C <clone> pull --ff-only`), and the body file path in the `gh issue create` line that land prints in `hooks/register.ts`.
- Every other line the mod prints for a person or the brain to paste that holds an absolute path either already quotes it or is quoted by this card; the hand-back lists each such line by file and function and says which it was. A line already quoted with `shellQuote` (`hooks/lib/identity.ts`) is left as it is.
- A path made only of plain characters is printed exactly as today: no existing test file's assertion changes, and the whole-line assertions in `tests/node/mergestyle.node.mjs`, `tests/node/finishissue.node.mjs`, `tests/gitguard.test.ts` and `tests/hooks4-store.test.ts` pass unedited.
- A single quote inside a path is escaped the way `shellWord` escapes it in a title.
- The branch guard's reader of a pasted line (the `mergeTargets` check in `tests/gitguard.test.ts`) gives the same answer for a landLine with a spaced, quoted worktree as for a plain one; a test in `tests/gitguard.test.ts` shows it. If it does not, the hand-back says what the reader returns and the card stops there without changing the guard.
- New cases in `tests/node/mergestyle.node.mjs` cover the spaced worktree, the spaced PR file, the spaced repo in `localLines`, the spaced clone path and a path with a single quote.
- Nothing the mod runs itself changes: no argv, no allowlist entry, no gate. `hooks/lib/allow.ts` and `hooks/lib/gates.ts` are not edited.
- `hooks/register.ts` stays under the size ceiling and the hand-back gives its size in bytes (`wc -c`).
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-612/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2923 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2689 pass, 0 fail, Ran 2689 tests across 152 files. [110.04s] · 1.8 min · verify pass reused at merge
- Test files changed: 2 (tests/gitguard.test.ts, tests/node/mergestyle.node.mjs); tests added: 6
- Worker ran:
  - ran the node suite with the two source files stashed -> 6 new cases failed (the 5 `mergestyle` cases and the 1 guard case, which the node run also picks up)

## Review

Brain review (Fable 5.2): 4 files, 40 lines added and 6 removed, all inside scope. The six path places (the worktree twice and the PR body file in the land line, the repo in the local line, the plugin clone in the release pull line, the body file in the land create line) now go through shellWord; a plain path prints as before and no existing assertion changed. Five new node cases and one guard case; the guard's reader gives the same branches for a spaced, quoted worktree. hooks/register.ts is 673,964 bytes. No changelog entry here: it comes with a later card of the same fix. First attempt, nothing sent back.
