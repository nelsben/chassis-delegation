---
id: MOD-533
title: The landing check looks at the configured target, and runs all three routes for a task in another repo
domain: mod
tier: standard
status: merged
issue: 764
scope: [hooks/register.ts, hooks/lib/mergecmd.ts, tests/landtarget.test.ts, tests/node/landingref.node.mjs, tests/hooks4-store.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/attempts.ts, hooks/types/**, README.md, docs/upgrading.md, docs/cards/**, docs/spikes/**, .claude-plugin/**, hooks/templates/**, bin/**, tests/harness.ts, tests/node/regsize.node.mjs, tests/node/localbase.node.mjs]
red_test: tests/landtarget.test.ts: with baseRef naming a branch that is not main, an owed row whose commit is an ancestor of that branch retires
gate: validate, node, typecheck, test
budget: 3-attempts
spend: 10
---
## Why

The landing check decides whether a passed card has landed. It always looks at `origin/main`, whatever the repo's `baseRef` says, so in a repo that merges onto another branch it disagrees with the merge tool and a landed card stays owed. For a task that works in another local repo it runs one of its three routes and skips the other two.

## Decided

- **One pure function says which ref the check reads.** `hooks/lib/mergecmd.ts` gains `landingRef(baseRef, isBranch, isLocalOnly)`, built on `mergeTarget` (which stays as it is): it returns `mergeTarget`'s `baseRef` (`origin/<name>`, or `origin/main`), except that where `mergeTarget` would refuse because the branch has no copy on the remote, it returns the local branch name `<name>`.
- **The two probes are shared.** `mergeCommand` in `hooks/register.ts` works out "is it a branch on the remote" and "is it a local branch only" with two `git rev-parse --verify --quiet` calls. Those two calls become one function in `hooks/register.ts` that takes the repo root and the `baseRef` value and returns the two answers; `mergeCommand` and the landing check both call it. `mergeCommand` behaves as before.
- **The check reads `landingRef`'s answer wherever it read `origin/main`:** the ancestry command, the card listing and the card read in `retireProbe`. With `baseRef` unset no probe runs and the ref is `origin/main`, so every command is the same as today.
- **A task in another repo uses that repo's own target.** Its `baseRef` and card folder come from `loadTarget` in `hooks/lib/targets.ts` (read, not changed), the function dispatch already uses for a task that names a repo. The probes run in that repo.
- **All three routes run for a task in another repo, in that repo:**
  - ancestry: as for the session's repo, against that repo's target ref;
  - patch: the same `git log --cherry-mark --right-only --no-merges --format=%m%H` command, run in that repo, with `<that repo's target ref>...<sha>` as its range. For the session's own repo the range stays `HEAD...<sha>`, whatever the current branch is, as today: an adopter whose work lands by cherry-pick on a long-lived working branch relies on it, and the existing tests of that case in `tests/hooks2-spend.test.ts` (named `MOD-101`) pass unchanged. No branch read is added;
  - card: the card is looked for on that repo's target first, in that repo's card folder; if it is not found there, on the session repo's target, in the session's card folder. The working-tree card read stays for the session's own repo only.
- **The card read at a target that is not `origin/main` goes through a sha.** The command allowlist (`hooks/lib/allow.ts`, not in scope and not to change) lets `git ls-tree` and `git show` read a card only at `origin/main` or at a sha. For any other target the check first resolves the ref with `git rev-parse --verify --quiet <ref>^{commit}` and reads the card at that sha. The allowlist also passes those two commands only for the session's card folder or `agents/tasks`; when another repo's card folder is neither, the card route gives no answer for that task, as an unanswered route does today.
- **The guard that skips a commit older than the dispatch stays, for every route**, as does the skip for a sha equal to the dispatch base.
- **No fetch is added.** The check reads the refs as they were last fetched.
- **The target is worked out once per repo in one sweep,** not once per task.

## Left to you

- The name of the shared probe function and where the per-sweep answer is kept.
- Whether the routes run through one function that takes the repo, or two.
- How the engine tests reach the check: read `tests/owed.test.ts` and `tests/hooks4-store.test.ts` first, which drive it with stand-in command answers.

## Not in this card

- No patch id is recorded or read (the next card).
- The patch route in the session's own repo does not change: a patch on the current branch counts as landed, whatever that branch is.
- The set of rows the check looks at does not change (two cards on).
- `retirePatch` in `hooks/lib/attempts.ts` is not touched: a route still answers `ancestor`, `picked` or `card`.
- Nothing in the merge tool changes for a branch with no copy on the remote: it still refuses.

## Changelog

Under `### Fixed`:

~~~
- **The landing check looks where the merge tool merges.** It used `origin/main` whatever `baseRef` said, and for a task in another repo it checked ancestry only. It now uses the configured target, the local branch when the target has no copy on the remote, and all three of its routes in the other repo. Nothing needs changing. (MOD-533, #764)
~~~

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. In `tests/landtarget.test.ts`, with the repo config's `baseRef` set to `work` and `refs/remotes/origin/work` present, the ancestry command the check runs names `origin/work`, not `origin/main`, and the owed row retires when that command exits 0.
- `tests/landtarget.test.ts` also holds: (a) a task for another repo whose commit is not an ancestor of that repo's target but whose patch is on it (the cherry-mark log run in that repo against that repo's target ref gives a `=` mark and no `>`) retires; (b) a task for another repo whose card on that repo's target reads `status: merged` retires, with the card read at a sha when the target is not `origin/main`; (c) a `baseRef` naming a branch that exists only as `refs/heads/<name>` makes the check use the local branch `<name>`, and an ancestor there retires the row; (d) with `baseRef` unset, the commands the check runs are exactly the ones it runs today (the ancestry command names `origin/main`, and no `rev-parse` of a branch ref is run).
- `tests/node/landingref.node.mjs` covers the new pure function `landingRef` in `hooks/lib/mergecmd.ts`: unset gives `origin/main`; a branch on the remote gives `origin/<name>` (with or without an `origin/` prefix in the value); a branch only local gives `<name>`; a sha, a tag or an unknown name gives `origin/main`.
- In `hooks/register.ts`, the text `origin/main` no longer appears between the line that starts `async function retireProbe(` and the end of that function, except inside a comment.
- The merge tool's own target, refusals and printed lines do not change: `mergeTarget` in `hooks/lib/mergecmd.ts` keeps its signature and its results, and `tests/node/localbase.node.mjs` and `tests/merge.test.ts` pass unchanged.
- `docs/guide.md`: the table row that starts `| Owed row retires itself |` says the sha is an ancestor of the configured target (`baseRef`, else `origin/main`; the local branch when the target has no copy on the remote), and that a task for another local repo is checked in that repo, by all three routes. The words `own repo only` leave that row. No other line of that file changes.
- `CHANGELOG.md` gains the one line given under Changelog below, under `### Fixed` in `## Unreleased`, with this card's id and issue number filled in. No other line of that file changes.
- No file under `tests/` changes except the two new test files and, only if it fails, two assertions of one test in `tests/hooks4-store.test.ts`: the test whose name starts `a hand-back from that worker is verified in /other-T-1` compares the whole list of git commands run in the other repo, and that list may gain the commands of the patch route and the card route, in the order they run; the same test asserts that no git command runs in the session's own folder, and that list, empty before, now holds exactly the one card listing (`ls-tree --name-only`) of the card route's fallback to the session repo. Nothing else in that file changes. No other existing test is deleted, weakened or inverted; if another existing test that compares a whole list of commands fails for the same reason, stop and send an amend that names it.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 3,000 bytes; the added bytes are the target lookup and the two routes for another repo.
- `tests/landtarget.test.ts` also holds: in the session's own repo with `baseRef` set to another branch, the cherry-mark log is still run with `HEAD...<sha>`, and a `=` mark with no `>` retires the row. The `MOD-101` tests in `tests/hooks2-spend.test.ts` pass unchanged.

## Testing

- Planned: tests/landtarget.test.ts: with baseRef naming a branch that is not main, an owed row whose commit is an ancestor of that branch retires
- Red test: failed before the change (.delegation/MOD-533/red-2.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2591 pass, 0 fail, 1359 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2472 pass, 0 fail, Ran 2472 tests across 133 files. [88.13s] · 88 s · verify pass reused at merge
- Test files changed: 3 (tests/hooks4-store.test.ts, tests/landtarget.test.ts, tests/node/landingref.node.mjs); tests added: 18
- Attempts: 2

## Review

Brain review (Fable 5.2): read every changed line of hooks/register.ts and hooks/lib/mergecmd.ts at a6fa9c2. The landing check now reads the configured target in each repo: `landingRef` is built on `mergeTarget` and reads a local-only branch as the local branch; `branchProbes` is shared by the merge command and the landing check, with the same refs and timeouts as the code it replaced; `retireProbe` holds no `origin/main` outside comments; the session's own repo keeps `HEAD...<sha>` for the patch route; a task for another local repo is checked in that repo by all three routes, with the card read falling back to the session repo's target. The per-sweep map is filled only while a sweep runs and cleared when the last one ends. Attempt 1 was lost to a host permission-check outage, not to the work. The first review refuted one line: the worker changed a second assertion of one test in tests/hooks4-store.test.ts (the session folder's command list, empty before, now holds the one card listing). That change follows the card's own Decided; the card had named only the first assertion. Card and brief corrected, the same commit re-judged: consistent, review 19 confirmed, 0 refuted. Gates at the sha: validate, typecheck, node 2591, engine 2472. hooks/register.ts 671,859 to 674,647 bytes.
