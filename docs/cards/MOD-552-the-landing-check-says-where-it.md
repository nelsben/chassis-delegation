---
id: MOD-552
title: The landing check says where it found the patch: an accept row for a patch found on a branch that is not the target carries on
domain: mod
tier: standard
status: merged
issue: 798
scope: [hooks/register.ts, hooks/lib/attempts.ts, tests/landon.test.ts, tests/node/landon.node.mjs, docs/internals.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/lib/landsweep.ts, hooks/lib/mergecmd.ts, docs/guide.md]
red_test: tests/landon.test.ts: in the session repo on a branch that is not the target a patch landing writes an accept row with on set to the branch name
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

In the session's own repo the landing check's patch route compares against the checked-out branch, whatever it is, so that rows retire where work lands by cherry-pick on a working branch. But the record does not say which branch held the patch. A later step that removes a worktree or a branch because the work landed must be able to tell work on the target from work on another branch.

## Decided

What exists (read first):

- `retireProbe` in `hooks/register.ts` finds a landing by three routes. The patch route runs `git -C <root> log --cherry-mark --right-only --no-merges --format=%m%H <left>...<sha>`, where `<left>` is `HEAD` in the session's own repo and the repo's target ref for a task of another repo. When that finds a landing it runs the same log with `--left-only` and returns `picked: true` with `landedSha`.
- A second place returns `picked: true`: the recorded patch id found among the target's commits (`patchOnTarget`). That one reads the target only.
- `landVia` in `hooks/lib/attempts.ts` turns the probe's answer into the optional fourth parameter of `acceptRow` (type `AcceptVia`), and `acceptRow` adds only the fields given.

What is added:

- **One read, in one place.** In the session's own repo, after the `--left-only` log, `retireProbe` runs `git -C <root> rev-parse --abbrev-ref HEAD` (10 second timeout). It does not run for a task of another repo, for the patch-id route, for the ancestor route or for the card route, and it does not run when the `--right-only` log found no landing.
- **When `on` is set.** The answer's first line, trimmed, is the checked-out ref's name. The target's name is the landing check's own ref for that repo (`landingTarget`'s `ref`) with a leading `origin/` removed. `retireProbe`'s answer gains `on: <name>` only when the read succeeded, the name is not empty and it differs from the target's name. A checkout with no branch prints `HEAD`; `on` is then `HEAD`.
- **By name only.** A local branch of the target's name gives no `on`, whether or not it is ahead of the remote. No ancestry command is added.
- **The row.** `AcceptVia` gains `on?: string`, `landVia` passes the probe's `on` through, and `acceptRow` adds it when given. So the `accept` row of a patch landing found on another branch carries `on`; every other row is byte for byte what it is today. Both parts of the sweep get this through `landVia`; no caller changes.
- **Nothing else changes** in what the check finds, when a row retires, or what the store record holds.

The texts:

- `docs/internals.md`: the bullet that starts `- An accept line,` names `on` and says when it is present (a patch landing found on a checked-out branch that is not the repo's target). No other line of that file changes.
- `CHANGELOG.md`, under `### Added` in `## Unreleased` (add the heading if it is not there), word for word:

~~~
- **The landing check says where it found the work.** When an equal patch is found on a branch that is not the repo's target, the record names that branch. Rows retire as before. Nothing needs changing. (MOD-552, #798)
~~~

## Left to you

- The stand-ins of the engine test: `tests/landsweep.test.ts` shows a ledger with a judged row, a `git` stand-in that answers the two cherry logs, and a sweep driven by a main turn and the clock. That file is read, not changed.
- Whether the name comparison is a small pure function in `hooks/lib/attempts.ts` (then the node test covers it) or sits in `retireProbe`.

## Not in this card

- Any reader of `on`. A later step that removes a worktree or a branch reads it and names it in its own card.
- Any change to the closing state of a task found this way.
- `on` for a task of another repo: there the patch route already reads the target.

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. In `tests/landon.test.ts`, with the checked-out branch answered as a name that is not the target's, a judged commit whose patch the `--right-only` log marks `=` gives after one sweep an `accept` row with `how: 'merged'`, `route: 'patch'` and `on` equal to that branch name.
- `tests/landon.test.ts` also holds: (a) the same with the checked-out branch answered as the target's name (`main` for the target `origin/main`): the row has no `on` key; (b) a landing found by the ancestor route and one found by the card route write no `on`, and no `rev-parse --abbrev-ref HEAD` runs for them; (c) when the `--right-only` log finds no landing, no `rev-parse --abbrev-ref HEAD` runs; (d) a branch read that fails or prints nothing leaves `on` absent and the row is still written; (e) a task of another repo whose patch is on that repo's target writes no `on` and runs no `rev-parse --abbrev-ref HEAD` in either repo.
- `tests/node/landon.node.mjs` covers the pure code in `hooks/lib/attempts.ts`: `landVia` passes `on` through when the probe's answer holds it and adds no key when it does not; `acceptRow` adds `on` only when given, and called without it returns exactly what it returns today.
- The new command runs only where Decided says. The existing tests that pin the landing check's commands pass unchanged: `tests/landtarget.test.ts`, `tests/landsweep.test.ts`, `tests/patchid.test.ts`, `tests/hooks4-store.test.ts`, `tests/hooks2-spend.test.ts`, `tests/node/landsweep.node.mjs`. If one of them fails only because the new command now runs, stop and send an amend that names the test and its file.
- `docs/internals.md`: the bullet that starts `- An accept line,` names `on` and says when it is present. No other line of that file changes.
- `CHANGELOG.md` gains the one line given under Decided, under `### Added` in `## Unreleased`. No other line of that file changes.
- No file under `tests/` changes except the two new test files. No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 600 bytes; the added bytes are the one branch read and the name comparison.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/landon.test.ts: in the session repo on a branch that is not the target a patch landing writes an accept row with on set to the branch name
- Red test: failed before the change (.delegation/MOD-552/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2631 pass, 0 fail, 1413 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2527 pass, 0 fail, Ran 2527 tests across 138 files. [103.70s] · 1.7 min · verify pass reused at merge
- Test files changed: 2 (tests/landon.test.ts, tests/node/landon.node.mjs); tests added: 14
- Worker ran:
  - `tests/node/landon.node.mjs` alone before the change -> 5 fail, as expected
  - the full engine suite before the change -> 3 of the 9 new tests failed, the rest of the 2527 passed

## Review

Brain review (Fable 5.2): read every added source line. retireProbe reads the checked-out branch (rev-parse --abbrev-ref HEAD, 10 s) only in the session's own repo and only after the --left-only log of a patch landing; the pure onBranch in hooks/lib/attempts.ts gives the name only when it is not empty and differs from the target ref less a leading origin/; landVia and acceptRow add `on` only when given, so every other row is unchanged. No existing test changed. hooks/register.ts 682,499 to 682,887 bytes (+388). The review's misreported row is the hand-back's wording (the HEAD test is the detached-checkout case); the work at the sha is as the card asks. Known gap, left on purpose: a local branch with the target's name that is ahead of the remote gets no `on`.
