---
id: MOD-465
title: "Under scopeAmends new-files, the amend check reads each path at the newest base, so a file another card merged before the worker rebased counts as existing and its amend is held"
domain: mod
tier: standard
status: merged
issue: 707
scope: [hooks/lib/verify-native.ts, hooks/register.ts, CHANGELOG.md, tests/node/newestbase.node.mjs, tests/hooks.test.ts]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, .claude-plugin/types/**, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts, tests/node/verify-native.git.node.mjs]
red_test: "tests/node/newestbase.node.mjs: newestBase with a recorded base X, one ref whose merge-base with the sha is Y, and X an ancestor of Y gives Y"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Why

Issue #707. Under `scopeAmends: new-files`, a `scope+=` amend is applied without approval only when every path is new at the brief's base. `pathsAtBase` in `hooks/register.ts` reads each path at `merge-base(base, sha)`.

When the worker rebased onto a newer main, that merge-base is still the dispatch commit. A file another card merged in between reads as `new` there, so an amend for it is applied when it should be held.

MOD-272 fixed the same case for the verifier's delta in `hooks/lib/verify-native.ts`: it takes the newest of the recorded merge-base and the merge-bases with the base refs. The amend check never got that rule. This card moves the rule into one helper that both use.

## Before you start

Read these:
- In `hooks/lib/verify-native.ts`: the block under the `// MOD-272:` comment, with the `out` and `firstLine` helpers it uses, and `BASE_REFS`.
- In `hooks/register.ts`: `pathsAtBase`, whole, and its one call (under `mode === 'new-files'`).
- In `tests/node/verify-native.git.node.mjs`: the `MOD-272` describe block. It is forbidden to you and must pass unchanged.
- In `tests/hooks.test.ts`: `baseRun`, `SCOPED`, `reportOf`, `HELD` and the two `new-files:` tests.
- `tests/node/localbase.node.mjs`, for the shape of a pure node test.

## Design

1. **One helper** in `hooks/lib/verify-native.ts`, exported, with no `$` and no git of its own:

~~~
export type BaseReads = {
  /** The first line of `git merge-base <a> <b>`; '' when there is none or the read failed. */
  mergeBase: (a: string, b: string) => Promise<string>
  /** Whether `git merge-base --is-ancestor <a> <b>` exits 0. */
  isAncestor: (a: string, b: string) => Promise<boolean>
}
export async function newestBase(reads: BaseReads, recorded: string, sha: string, refs: readonly string[]): Promise<string>
~~~

   `recorded` is the merge-base already taken from the recorded base. The rule is MOD-272's, unchanged:
   - When `recorded` is not an ancestor of `sha`, give `recorded`.
   - The candidates are `recorded` plus `mergeBase(ref, sha)` for each ref, in the order given, keeping only answers that are 40 to 64 hex characters.
   - The newest is the first candidate that every other candidate is an ancestor of. Give it.
   - With no such candidate, give `recorded`.

2. **The verifier's MOD-272 block** calls `newestBase` in place of its own loops.
   - Its outer conditions stay at the call (`mb`, not `input.base`, `contract.base` set), and so does the `rebased past` naming of `base` when the answer differs from `mb`.
   - It makes the same git reads in the same order as today, so every existing test passes unchanged.
   - The refs are `[...BASE_REFS, baseRef]`, with `baseRef` only when the trimmed `input.baseRef` is not empty, as today.

3. **`pathsAtBase`** applies the rule after it has `at` from `merge-base(base, sha)`.
   - It applies only when all three hold: `sha` is set, the merge-base read gave a line, and the base in use is the brief's `base=`. A replay base, the repo's `baseRef` and a `BASE_REFS` ref are left as today: the first is fixed on purpose, and the other two already move with main.
   - Then `at = await newestBase(reads, at, sha, refs)`, with `reads` built on the function's own `git` helper. A failed read counts as '' for `mergeBase` and false for `isAncestor`.
   - The refs are `[...BASE_REFS, baseRef]`, where `baseRef` is the other repo's when the card is for another repo, else this session's, and is left out when empty.
   - Nothing else in `pathsAtBase` changes. An existing path still gives `exists`, and a git failure on a path still gives `error`.

4. **CHANGELOG.md**, under `## Unreleased`, `### Fixed`, word for word:

~~~
- **Under `scopeAmends: new-files`, a file another card merged before the worker rebased counts as existing.** An amend for it is held for approval, not applied. (MOD-465, #707)
~~~

## Tests

`tests/node/newestbase.node.mjs` (new, pure). Build `reads` over a small made-up ancestry table: no git, no temp folder.
- the red test;
- every ref's merge-base equal to `recorded` gives `recorded`;
- `recorded` not an ancestor of `sha` gives `recorded`, and no `mergeBase` read is made;
- two candidates where neither is an ancestor of the other give `recorded`;
- a ref whose `mergeBase` answer is '' or not hex is left out;
- three candidates in a line give the last of the line.

`tests/hooks.test.ts`, one engine test beside the two `new-files:` tests: `new-files: a file main gained before the worker rebased is held`.
- The brief header carries `base=` with a 40-hex sha.
- The stub answers so that the recorded merge-base is that sha, `merge-base origin/main <sha>` gives a second 40-hex sha, and the first is an ancestor of the second.
- The amended path exists at the second sha and not at the first.
- Expect the `HELD('new-files', …)` line and an unchanged brief file.

Run each changed test file alone, `node tests/node/run.mjs`, and `node bin/typecheck.mjs .`, all in the foreground. The verifier runs the engine suite.

## Left to you

- How the engine test's stub is built: a wider `baseRun` or a sibling of it.
- The names of local helpers.

## Not in this card

- Any change to which amends `ask` or `apply` hold.
- The verifier's delta rule itself. It only moves into the helper.
- A base rule for a replay.

## Done when

- `newestBase` holds the MOD-272 rule, and the verifier and `pathsAtBase` both call it.
- After a rebase past another card's merge, an amend for a file that card added is held under `new-files`.
- A worker that did not rebase, a replay, and a brief with no `base=` behave as today.
- The MOD-272 tests pass unchanged.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/newestbase.node.mjs: newestBase with a recorded base X, one ref whose merge-base with the sha is Y, and X an ancestor of Y gives Y
- Red test: failed before the change (.delegation/MOD-465/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 6 s · verify pass reused at merge
- Gate node: pass · 2490 pass, 0 fail, 1315 skipped (engine tests: claude plugin test runs them) · 18 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 4 s · verify pass reused at merge
- Gate test: pass · 2445 pass, 0 fail, Ran 2445 tests across 122 files. [237.95s] · 4 min · verify pass reused at merge
- Test files changed: 2 (tests/hooks.test.ts, tests/node/newestbase.node.mjs); tests added: 7
- Worker ran:
  - `node tests/node/run.mjs` on `tests/node/newestbase.node.mjs` and `tests/node/verify-native.git.node.mjs` alone -> 6 pass and 20 pass
  - `claude plugin test` -> ran twice. The first run had the one failure described above, the second was 2445 pass, 0 fail; no timeouts, so no gate re-run was neede

## Review

Brain review (Opus 5.5): diff read whole. newestBase(reads, recorded, sha, refs) in verify-native.ts holds the MOD-272 rule unchanged. If recorded is not an ancestor of sha, it gives recorded. Otherwise the candidates are recorded plus each ref's 40-64 hex merge-base, collapsed in a Set; the first that every other is an ancestor of wins, else recorded. The verifier block now calls it with the same reads in the same order. The is-ancestor check moved from the outer condition into the helper, and no answer still leaves mb as it was. pathsAtBase calls it only after a merge-base line, for the brief's own base= and not for a replay base, with refs BASE_REFS plus the other repo's or this session's baseRef. A failed read gives '' or false. The MOD-272 tests are unchanged and pass. The CHANGELOG line is word for word, under a new Unreleased section (0.9.79 had just shipped).
