---
id: MOD-460
title: "Four small wrong lines: merge finish leaves a partial card's issue open, the red_test scope warning skips quoted sample text, the unmatched-spawn debug line stays quiet for the lead's own spawns, and a findings-gate refute names its first problem"
domain: mod
tier: standard
status: merged
issue: 696
scope: [hooks/lib/mergecmd.ts, hooks/lib/card.ts, hooks/lib/scheduler.ts, hooks/lib/verify-native.ts, hooks/register.ts, CHANGELOG.md, tests/node/finishissue.node.mjs, tests/finishissue.test.ts, tests/node/redsample.node.mjs, tests/node/selfspawn.node.mjs, tests/node/verify-native.git.node.mjs]
forbid: [hooks/lib/version.ts, hooks/lib/reconcile.ts, hooks/lib/spike.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, .claude-plugin/types/**, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/redsample.node.mjs: redTestWarnings gives no warning for a red_test whose only path outside scope sits inside single quotes"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #696. Four lines the mod prints or acts on are wrong in small ways. Each was seen on a merged card. They share one card because each fix is a few lines with a node test.

1. **Merge finish closes the issue of a card marked `partial: true`.** Reconcile leaves such an issue open and lists it as partly done (MOD-446). `finishRecord` in `hooks/register.ts` never reads the field: it closes the issue with `merged in #<pr>` and walks the parents.
2. **The red_test scope warning fires for sample text.** `redTestWarnings` in `hooks/lib/card.ts` reads every path-like word of the red_test. A red_test such as `tests/node/x.node.mjs: f('docs/a.md runs') gives no warning` names `docs/a.md` only as the input of the assertion, and dispatch prints `warning: red_test names docs/a.md, which is outside scope`.
3. **The unmatched-spawn debug line fires for the lead's spawns.** MOD-447 added a debug line for a spawn the hook cannot match to one the mod is starting. It fires for every spawn that arrives while `spawnSelf` is in its turn, so each Agent call the lead makes in that window writes it.
4. **A findings-gate refute does not name the problem.** The verifier's claim reads `gate=pass claimed but the findings gate is RED at <sha>: 2 problem(s)`. The problems follow as bullets in the full lines, but the verdict row shows only the claim, so the lead must open the output to learn which heading is missing.

## Before you start

Read these:
- In `hooks/lib/mergecmd.ts`: `closesOf`, `finishLines`, `walkAncestors`. In `hooks/register.ts`: `finishRecord` and its two callers (search `finishRecord(`), which read `cardIssue` and `cardParent` from the card's fields. In `hooks/lib/reconcile.ts`: `partialOf` (read only).
- In `hooks/lib/card.ts`: `redTestWarnings`, `donePaths`, `cleanWord`.
- In `hooks/lib/scheduler.ts`: `selfKey`. In `hooks/register.ts`: `spawnSelf` and the top of the `on('agent.spawn'` handler down to the `selfTurnsOpen` debug line.
- In `hooks/lib/verify-native.ts`: the block that calls `findingsCheck`.
- `tests/node/finishissue.node.mjs`, `tests/node/selfspawn.node.mjs` and the two `findings gate is RED` assertions in `tests/node/verify-native.git.node.mjs`.

## Design

### 1. Merge finish and a partial card

- `closesOf` and `finishLines` in `hooks/lib/mergecmd.ts` take `partial?: boolean`.
  - `closesOf` with `partial` true gives `{ ancestors: [] }`: no task close and no parent close.
  - `finishLines` with `partial` true and an `issue` prints no close line and no parent line. In their place, first in the list, it prints this one line:

~~~
# issue #<n> left open: the card says partial: true
~~~

- `finishRecord` takes `partial: boolean` from both callers, read with `partialOf(<card>.fields.partial)`. With it true:
  - it does not read the parent's sub-issues and does not change the parent nudge line;
  - it runs no `gh issue close`;
  - it passes `partial: true` to `finishLines`.
- Everything else in the finish is unchanged: the merged row, the owed row, the released blocked cards, the branch and tag lines.

### 2. Quoted sample text in a red_test

- In `redTestWarnings` only, quoted spans are removed from the text before any path word or placeholder word is collected.
  - A span opens at a `'` or `"` that is at the start of the text or follows whitespace, `(`, `[`, `,` or `=`. It closes at the next same character. An opening quote with no close removes nothing.
  - A span is removed whole, backticks inside it too.
  - An apostrophe inside a word (`card's`) opens nothing.
- A path in backticks outside a quoted span, and a bare path, are read as today. `donePaths` itself does not change; the Done-when checks keep reading quoted paths.
- One accepted cost: a command whose path argument is quoted (`node 'tests/x.mjs'`) no longer gets the warning.

### 3. The unmatched-spawn debug line

- `nearOwnPrompt(prompt, own, briefOf)` goes in `hooks/lib/scheduler.ts` beside `selfKey`. It is pure. `own` is the prompts `spawnSelf` holds now; `briefOf` is `findBriefPath`, passed in. It is true when either holds for some own prompt:
  - the two texts are equal once runs of whitespace are collapsed and the ends trimmed;
  - `briefOf` gives the same defined path for both.
- `spawnSelf` keeps its prompts where the hook can read them (a map beside `selfCwds`, set and deleted with it).
- In the `on('agent.spawn'` handler, the `selfTurnsOpen > 0` debug line is written only when `nearOwnPrompt` is true. Its text does not change.

### 4. The findings-gate claim names the first problem

- In `hooks/lib/verify-native.ts`, the two findings claims that carry `${r.problems.length} problem(s)` add the first problem after the count:

~~~
gate=pass claimed but the findings gate is RED <where>: <n> problem(s), first: <problem>
gate=fail confirmed (findings gate red <where>: <n> problem(s), first: <problem>) — an honest terminal state
~~~

- `<problem>` is `r.problems[0]`, cut to 160 characters with `…` at the cut. The bullets under the claim stay.

### 5. CHANGELOG.md

Under `## Unreleased`, `### Fixed` (add a heading that is not there), word for word:

~~~
- **Merge finish leaves the issue of a card marked `partial: true` open, as reconcile does.** (MOD-460, #696)
- **Small line fixes: the red_test scope warning skips quoted sample text, a findings-gate refute names its first problem, and the unmatched-spawn debug line is written only for a spawn that looks like the mod's own.** (MOD-460, #696)
~~~

## Tests

`tests/node/finishissue.node.mjs`:
- `closesOf` with `partial: true` gives no task and no ancestors;
- `finishLines` with `partial: true`, an issue and a parent gives the left-open line first, then the branch line, and no `gh issue close` line.

`tests/finishissue.test.ts` (engine): a merge finish of a card with `issue:` and `partial: true` runs no `gh issue close` and prints the left-open line.

`tests/node/redsample.node.mjs` (new):
- the red test;
- a path in double quotes gives no warning, and a placeholder path in quotes gives no placeholder warning;
- a bare path outside scope still warns; a backticked path outside scope still warns;
- `the card's test tests/a/b.ts` still warns for `tests/a/b.ts`.

`tests/node/selfspawn.node.mjs`: `nearOwnPrompt` is true for the same prompt with other whitespace and for two prompts naming one brief path, and false for an unrelated prompt and for an empty `own`.

`tests/node/verify-native.git.node.mjs`: the two existing assertions take the new text; add one where the first problem is longer than 160 characters.

Run each changed test file alone and `node bin/typecheck.mjs .` in the foreground.

## Left to you

- The name of the map that holds `spawnSelf`'s prompts.
- How the quoted spans are found (one pattern or a small scan), within item 2's rules.

## Not in this card

- Reconcile's own handling of `partial`.
- The other red_test warnings (inside forbid, placeholder) beyond skipping quoted spans.
- The merge gate loop's findings output in `hooks/register.ts`.

## Done when

- A merge finish of a `partial: true` card closes nothing and prints the left-open line.
- A red_test path inside quotes raises no warning; one outside quotes still does.
- The unmatched-spawn debug line is written only for a prompt near one the mod is starting.
- A findings-gate refute's claim names its first problem.
- Both CHANGELOG lines are in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/redsample.node.mjs: redTestWarnings gives no warning for a red_test whose only path outside scope sits inside single quotes
- Red test: failed before the change (.delegation/MOD-460/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 6 s · verify pass reused at merge
- Gate node: pass · 2467 pass, 0 fail, 1311 skipped (engine tests: claude plugin test runs them) · 15 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 4 s · verify pass reused at merge
- Gate test: pass · 2441 pass, 0 fail, Ran 2441 tests across 121 files. [198.15s] · 3.3 min · verify pass reused at merge
- Test files changed: 5 (tests/finishissue.test.ts, tests/node/finishissue.node.mjs, tests/node/redsample.node.mjs, tests/node/selfspawn.node.mjs, tests/node/verify-native.git.node.mjs); tests added: 13
- Worker ran:
  - could not run a manual dry run of a real partial-card merge finish against GitHub (needs a live repo and gh auth; the engine test covers the same path with a fa

## Review

Brain review (Opus 5.5): diff read whole. Item 1: closesOf returns nothing for a partial card. finishLines puts the "left open" line first, with no close line and no parent line. Both finish paths read partial with partialOf and pass it to finishRecord, which also skips the parent sub-issue read. Item 2: withoutQuoted is a small character scan. It opens a span only at a quote at the start or after whitespace, ( [ , or =, and leaves an unclosed quote and an apostrophe inside a word alone. redTestWarnings and donePaths read the quote-free text. Item 3: nearOwnPrompt compares whitespace-collapsed text or the same brief path. selfPrompts lives and dies with selfCwds, and the debug line is gated on it with its text unchanged. Item 4: both findings claims name the first problem, cut to 159 characters plus the ellipsis. The two CHANGELOG lines are word for word. The reviewer's two unverifiable rows concern the worker's own test wall-clock figure only.
