---
id: MOD-636
title: Nothing is filed on a public repo while the redaction list is empty
domain: mod
tier: standard
tier_reason: every rule, text and test change decided in the card; one pure function and two callers
status: merged
judged: d4a2f34f765b7f0669c79670d1531d21555df8ff
patch: 1f358917a1e169808a444dc4d9044034b7f4c261
issue: 983
fixes: []
scope: [hooks/lib/postrule.ts, tests/node/postrule.node.mjs, hooks/register.ts, tests/land.test.ts, tests/landtree.test.ts, tests/planland.test.ts, docs/configuration.md, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/planstate.ts, hooks/lib/planorder.ts, hooks/lib/plancheck.ts, hooks/lib/landtree.ts, hooks/lib/repoview.ts, hooks/lib/redact.ts, hooks/lib/findings.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

The mod replaces listed words before it files an issue, but a person who has never filled the `redact` list files everything as written. On a public repo that is how a private name gets published. This card adds the rule that decides, and applies it to `land` and `tree import`. A second card applies it to status comments, the close at merge finish, reconcile, setup and the state section.

## Decided

### The pure part: a new file `hooks/lib/postrule.ts`

- Export `type PostVisibility = 'public' | 'private' | 'unknown'`.
- Export `REDACT_ASK = '/delegation config redact <words> (the product, customer, employer and repo names you must never publish)'`.
- Export `postRefusal(repo: string, visibility: PostVisibility, words: number): string | undefined`.
  - It returns `undefined` when `visibility` is `'private'` or `words > 0`.
  - For `'public'` it returns exactly: `` `${repo} is public and your redaction list is empty; nothing is posted there until it is set: ${REDACT_ASK}` ``.
  - For `'unknown'` it returns exactly: `` `${repo}'s visibility could not be read, so it is treated as public, and your redaction list is empty; nothing is posted there until it is set: ${REDACT_ASK}` ``.
- The returned text has no prefix. Callers add `refused: ` or `would be refused: `.

### The read: one helper in `hooks/register.ts`

- Add `async function postBlocked($: Host, root: string, ownerRepo: string): Promise<string | undefined>`.
  - When `cfg.redact.length > 0` it returns `undefined` and runs no command.
  - Otherwise it reads the visibility with `readRepoView(ownerRepo, Date.now(), repoViews, …)`, using the same run wrapper as `setupTargetView` (about line 9902) and the same shared `repoViews` cache. A failed read is `unknown`, as `readRepoView` already gives.
  - It returns `postRefusal(ownerRepo, view.visibility, cfg.redact.length)`.
- The allowlist accepts the read only for `landRepo`, so call it only after `landRepo = ownerRepo` is set, as both callers below already do.

### Land: `landWith`

- Right after `sessionRoot = root` (about line 5229), when `ownerRepo` is set, compute `blocked = await postBlocked($, root, ownerRepo)`. With no `ownerRepo` there is no read and no line.
- **Filing run** (`confirmed` true and `a.dryRun` not true, which includes the in-plan automatic filing from MOD-633): when `blocked` is set, return exactly `refused: ${blocked}` at once, before the landed folder is read for a same body, before any `$.fs.write`, and before any gh command other than the read. Nothing is written under `.delegation/landed/`.
- **Previews**: the dry-run return (`a.dryRun` with an `ownerRepo`) and the not-confirmed return each gain one last line, `would be refused: ${blocked}`, when `blocked` is set. Every other line of both stays as today, in the same order.
- The in-plan refusal (`inPlan?.kind === 'refuse'`) comes first and is unchanged: it makes no read.

### Tree import: `treeImportWith`

- After `ownerRepo` is computed (about line 6149), when `ownerRepo` is set, compute `blocked` the same way.
- The preview return (`a.dryRun || !a.confirm`) gains one last line, `would be refused: ${blocked}`, after its `nothing filed: …` line, when `blocked` is set.
- On a filing run, after the existing plan-check refusal and the existing not-a-GitHub-remote return, when `blocked` is set, return exactly `refused: ${blocked}`. No issue is read, created or closed, and the plan file is unchanged.

### What stays as today

- With a list of one word or more, land and tree import run exactly as today on every repo and run no visibility read.
- On a private repo an empty list changes nothing.
- The debrief post keeps its own refusal, unchanged.
- `tests/harness.ts` is not changed: an unanswered `gh repo view` there reads as a private repo.

### Docs and changelog

- **`docs/configuration.md`.** In the options table, end the `redact` row with: `; on a repo that is not private, an empty list also stops land and tree import from filing`. After the paragraph that starts **The scrub**, add a short paragraph that says: where the repo is public, or its visibility cannot be read, an empty list refuses a filing run of `land` or `tree import` with `refused: …` and a preview ends with `would be refused: …`; a private repo is unchanged; the fix is `/delegation config redact <words>`.
- **`docs/guide.md`.** In the `land` paragraph (the one that starts `` `/delegation land <type> <title> ``) and the tree import paragraph (the one that starts `The dry run (and any call without`): add one sentence on the refusal and the preview line, and where they now say `gh` is not called or no `gh` runs, add that with an empty `redact` list a preview reads the repo's visibility once (`gh repo view`), and runs nothing else.
- **`CHANGELOG.md`.** There is no `## Unreleased` section now. Add `## Unreleased` and `### Changed` above `## 0.9.89 — 2026-12-10`, with this bullet:

~~~
- **Nothing is filed on a public repo while your redaction list is empty.** `land` and `tree import` ask GitHub whether the repo is public. Where it is, or where GitHub does not answer, a run that would file an issue is refused until the `redact` option holds at least one word, and a preview ends with the line that says so. A private repo is unchanged. (MOD-636, #983)
~~~

### Tests

- **`tests/node/postrule.node.mjs`** (new, the red test): the six cases of `public`, `private`, `unknown` by 0 words and 1 word. Assert the two refusal texts whole, and `undefined` for the other four.
- **`tests/land.test.ts`**, a new `describe('MOD-636: …')`. Answer `gh repo view` in the test's `run` with `{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}` for a public repo:
  - confirm, public, empty list: the result is exactly `refused: o/r is public and …` (the whole line); no `gh issue create` ran; no file under `.delegation/landed/`.
  - the same with the view answering exit code 1: the result is the `could not be read` line, whole.
  - the same on a private repo (the harness default): files as today, one `gh issue create`.
  - the same on a public repo with `{ options: { redact: 'globex' } }` and a note holding `Globex`: files; the landed body holds `<redacted>`; no `gh repo view` ran.
  - a preview (no confirm) on a public repo with an empty list: the last line is `would be refused: o/r is public and …`; no `gh issue create` ran.
- **`tests/landtree.test.ts`**: a filing run on a public repo with an empty list returns the `refused:` line, runs no `gh issue create` and leaves the plan file unchanged; a dry run there ends with the `would be refused:` line.

### Existing tests this card changes

The visibility read is a new gh command on every land or tree import call with a GitHub origin and an empty list, which is most existing tests. Two kinds of change, and no other:

1. **A fake gh that answers every argv** would answer the read with something that is not visibility JSON, which reads as `unknown` and refuses. In those handlers, return `undefined` for `argv[1] === 'repo'` so the harness default (private) answers. Candidates: `tests/land.test.ts` near lines 88, 214, 281, 299, 374, 425 and 493; `tests/planland.test.ts` line 17 (`ghRun`); `tests/landtree.test.ts` the `sim` handler (its `argv[2] === 'view'` branch also catches `gh repo view`) and line 304.
2. **An assertion that no gh command ran, or that the gh commands equal a whole list**, on a call with a GitHub origin now also sees the read. Make those ignore `gh repo view` (for example a `gh` helper that filters out `argv[1] === 'repo'`), and keep what they assert about every other command. Candidates: `tests/land.test.ts` near lines 42, 95, 111, 130, 204, 331, 347, 355 and 528; `tests/planland.test.ts` near lines 75, 83 and 92; `tests/landtree.test.ts` near lines 73, 82, 202, 213, 240, 324 and 344.

Do not change any expected output line of an existing test. If one other than these two kinds fails, say which and why in the hand-back.

## Left to the worker

- The name of the `describe` blocks and of any test helper.
- Whether `blocked` is computed once per call or inline at each return, as long as there is at most one read per call.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Done when

- see the body

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-636/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 5 s · verify pass reused at merge
- Gate node: pass · 3107 pass, 0 fail, 1655 skipped (engine tests: claude plugin test runs them) · 13 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 3 s · verify pass reused at merge
- Gate test: pass · 2771 pass, 0 fail, Ran 2771 tests across 158 files. [180.19s] · 3 min · verify pass reused at merge
- Test files changed: 4 (tests/land.test.ts, tests/landtree.test.ts, tests/node/postrule.node.mjs, tests/planland.test.ts); tests added: 11
- Worker ran:
  - node suite before `postrule.ts` existed -> 4 failures; red output saved to `.delegation/MOD-636/red-1.txt` with the closing expected/got line
  - first engine run with only the `register.ts` change -> 42 existing land and tree import tests failed on the new `gh repo view`; they went green after the allowe
  - the first engine run with my new tests -> 2 of them failed, a TypeScript scoping error and a private-repo test whose fake gh answered the view with non-JSON; bo

## Review

Brain review (Opus 5.5): read the whole diff. postRefusal carries the card's exact texts. postBlocked makes no read while the list holds a word and otherwise shares the repoViews cache and the setupTargetView run wrapper. land refuses a confirmed non-dry filing (in-plan auto included) before any write, and its previews end with the would-be-refused line. tree import refuses after the plan check and the not-GitHub return. Test edits are the two allowed kinds only. Docs and CHANGELOG match. The reviewer confirmed 12 claims and refuted none. Hygiene scan clean.
