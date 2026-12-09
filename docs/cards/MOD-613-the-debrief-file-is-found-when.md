---
id: MOD-613
title: The debrief file is found when the repo path has a space
domain: mod
tier: standard
tier_reason: one small reader with the design decided on the card and clear pins
status: merged
judged: 5cebff7762c9be88c123c2c1e91db879c5d3314a
patch: 76bcf31e2420bb2cc6508a4873c402506bdcc463
issue: 937
fixes: []
spike: MOD-611
scope: [hooks/lib/cleanstop.ts, hooks/register.ts, tests/node/debriefpath.node.mjs, tests/background.test.ts, tests/cleanstop.test.ts, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/paths.ts, hooks/lib/postfindings.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

When a debrief agent finishes, the mod reads the path of the debrief file out of the agent's answer. The reader stops at the first space, so from a repo folder with a space in its path the file is not found: the debrief's findings are not checked or written and the toast only says the debrief finished (issue #923; docs/spikes/MOD-611-findings.md, Q1, Q3 and Q7 card 2). The mod knows the session's repo root, so it can look for the file under that root by exact text.

## Decided

- The root form is tried first, then today's pattern. With a root given and not empty: drop trailing slashes from the root, build the exact text `<root>/.delegation/debriefs/`, and find its first place in the answer with a plain text search (`indexOf`), not a pattern built from the root, so a character in the root that means something in a pattern does no harm. What follows it must be a file name ending `.json`, made only of characters today's pattern allows in a path (no whitespace, backtick, single or double quote, round bracket or angle bracket) and, in addition, no slash. If it does, the result is the prefix plus that name. If the text is not there, or the name does not match, fall through to today's pattern, unchanged.
- Today's pattern is not loosened. Only the root, which the engine supplies, may hold a space; the name after `debriefs/` may not.
- The harness form (`~/…/harness/debriefs/<name>.json`) is read by today's pattern only; the root plays no part in it.
- `debriefToast(answer, root?)` calls `debriefPathOf(answer, root)`.
- `onRunnerComplete` reads the root once (`await $.session.root()`) and gives it to both calls. No other caller changes.
- The second argument is optional so every present call and test stays as it is.
- Changelog entries, word for word, under `### Fixed`:
  - `Command lines the mod prints for you to paste (to land a card, to merge locally, to pull the plugin clone after a release, to create an issue from a land plan) now quote a path that has a space or a quote in it. A path without one prints as before.`
  - `After a debrief the mod finds the debrief file when the repo folder's path has a space. Before, the findings of a debrief run from such a folder were not checked or written.`

## Tests

- `tests/cleanstop.test.ts` pins today's results (two blocks: the harness path with its toast, and the file "in either place"). They must pass unedited; the file is in scope only so you may add a case beside them.
- `tests/background.test.ts` has the two engine cases that complete a debrief agent's turn (a harness path, and a path under the root). Your spaced-root case goes beside the second. The test world's `root` field is what `$.session.root()` answers.
- The red run is the node suite with the new `tests/node/debriefpath.node.mjs` failing before the change.
- For example paths use made-up roots such as `/w/Acme Project`; do not write a home-folder path in a test, a comment or the hand-back.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

Nothing by design. If you had to make a choice the card did not make, list it in your hand-back as a line that starts `choice:`.

## Not in this card

- The allowlist and the gate reader (posting a debrief finding to the tracker from a spaced root is a later card and needs the owner's yes).
- A home folder with a space (the harness form).
- A debrief file name that itself holds a space.
- A card's `repo` field with a space.

## Done when

- `debriefPathOf` in `hooks/lib/cleanstop.ts` takes a second, optional argument, the repo root: `debriefPathOf(answer: string, root?: string): string | undefined`.
- With a root given, `debriefPathOf('Wrote /w/Acme Project/.delegation/debriefs/2026-12-01-x.json; 2 gaps.', '/w/Acme Project')` returns `/w/Acme Project/.delegation/debriefs/2026-12-01-x.json`, and the same answer inside backticks or quotes returns the same path.
- With a root that has no space, and with no root at all, every result is what it is today: the four existing assertions on `debriefPathOf` and the two on `debriefToast` in `tests/cleanstop.test.ts` pass unedited, and so do the existing cases in `tests/background.test.ts`.
- An answer that names a file under some other folder with a space (not the given root) is not read under the root: the result is whatever today's pattern gives for that answer.
- `debriefToast` takes the same optional root and passes it on; for the spaced answer above it returns `debrief written: /w/Acme Project/.delegation/debriefs/2026-12-01-x.json`.
- In `hooks/register.ts`, `onRunnerComplete` passes the session's repo root (`await $.session.root()`) to both calls, so from a spaced root the debrief's findings are checked and the stored debrief record carries the path.
- A new node test file `tests/node/debriefpath.node.mjs` covers: the spaced root (plain, in backticks, in double quotes); a root with a trailing slash; a root holding a regex character such as `(` or `+`; a name with a slash after `debriefs/` (not read by the root form); no root; a root with no space; the harness form `~/.claude/harness/debriefs/<name>.json` with a root given; the toast for the spaced answer.
- An engine test in `tests/background.test.ts`, beside the existing case that names a file under the root, sets the test world's root to a path with a space, completes the debrief agent's turn with an answer naming a file under it, and shows the stored debrief record carries that path. If that cannot run without a change to `tests/harness.ts`, leave the case out and say why in the hand-back.
- `CHANGELOG.md` has a new `## Unreleased` heading above `## 0.9.87 — 2026-12-09` with a `### Fixed` section holding the two entries given under Decided, word for word.
- `hooks/lib/allow.ts`, `hooks/lib/gates.ts` and `hooks/lib/paths.ts` are not edited. `hooks/register.ts` stays under the size ceiling and the hand-back gives its size in bytes (`wc -c`).
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-613/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2931 pass, 0 fail, 1582 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2690 pass, 0 fail, Ran 2690 tests across 152 files. [113.47s] · 1.9 min · verify pass reused at merge
- Test files changed: 2 (tests/background.test.ts, tests/node/debriefpath.node.mjs); tests added: 9
- Worker ran:
  - `wc -c hooks/register.ts` -> 674016

## Review

Brain review (Fable 5.2): 5 files, 83 lines added and 5 removed, all inside scope. debriefPathOf takes the root, finds the exact text of the root's debrief folder with a plain search and accepts only a file name with no space or slash after it; anything else falls through to the old pattern, which is unchanged. The toast and onRunnerComplete pass the session root. Eight new node cases and one engine case from a spaced root; no existing assertion changed. The changelog entries match the card word for word. hooks/register.ts is 674,016 bytes. First attempt, nothing sent back.
