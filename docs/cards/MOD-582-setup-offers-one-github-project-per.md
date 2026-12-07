---
id: MOD-582
title: Setup offers one GitHub Project per repo and says when the target branch is not the remote's default, or the default looks like a worker's branch
domain: mod
tier: standard
tier_reason: bounded setup change with one new pure function and one cached read
status: merged
judged: d99a509bd9a24bb0d038e404c1d15469c908093f
patch: ae8165f73f23002db4689b6e3a48991a133e9ac8
issue: 877
fixes: []
scope: [hooks/lib/setup.ts, hooks/register.ts, tests/node/setuptarget.node.mjs, tests/node/setuptree.node.mjs, tests/setup.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/repoview.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

Adopters land on the wrong branch or never set a Project because setup says too little about either. Step 3.1-E of the build order: the Project line offers one Project per repo with the commands to make and record it, and a target line reads the remote's default branch once per setup run through the existing gh repo view reader.

## Decided

Read first: `hooks/lib/repoview.ts` (all of it; `readRepoView` has no caller yet and this card adds the first); in `hooks/lib/setup.ts`, `SetupProbe`, the MOD-547 `targetNoCopy` line in `setupChecks`, `TreeProbe` and `treeLines`; in `hooks/register.ts`, `runSetup`, `gatherSetup`, `gatherTree` (how it finds `ownerRepo` and sets `landRepo` before its gh reads), `noteTargetFault`, `run` and `allowCfg`; `defaultBranchOf` in `hooks/lib/mergecmd.ts`; `tests/node/setuptree.node.mjs` and `tests/setup.test.ts` (the MOD-547 test and the MOD-285 engine test) for the test styles.

1. **The Project line.** In `treeLines`, the line for an unset project changes. Where `projectSet` is false, the advice text is `tree: no GitHub Project is set; one Project per repo is the usual shape` and its fix lines, in this order, joined as the other multi-line fixes are (`'\n    '`):
   - `gh project create --owner <owner> --title "<repo>"`
   - `/delegation config repo project <owner>/<number>   (the number is the last part of the URL gh prints)`
   - `or, to say none on purpose, put "project": "none" in .chassis-delegation.json`

   `<owner>` and `<repo>` are the two halves of `ownerRepo`. The mod runs none of these, and no allowlist form is added. The line for a set project does not change.
2. **The target line, a pure function in `hooks/lib/setup.ts`.** It takes the target branch name and the remote's default branch name, or `undefined` when the read failed, and answers one line or `undefined`:
   - target `HEAD`, or a 7 to 40 hex sha: `undefined`.
   - default starts with `agent/` or `worktree-`: `target: the remote's default branch is <default>, which looks like a worker's branch; set it back in the repo's settings on GitHub` (whatever the target is).
   - default `undefined`: `target: the remote's default branch could not be read`.
   - target differs from default: `target: <target> is not the remote's default branch (<default>); fine if this repo lands on a long-lived branch on purpose`.
   - else `undefined`.
3. **The probe.** `SetupProbe` gains one optional field holding the target name and the remote's default (absent when the read failed). It is set only for the session's own repo (as `targetNoCopy` is), when the target `defaultBranchOf(cfg.baseRef)` is not `HEAD` and not a sha, origin is a GitHub remote (`ownerRepoOf` of the origin url, as `gatherTree` reads it) and `gh` is on PATH. Otherwise it is absent and there is no target line. `setupChecks` puts the function's line, when there is one, directly after the place of the MOD-547 line, as an advice line; the MOD-547 line itself does not change and still shows when its fault holds.
4. **The read.** One read per setup run, through `readRepoView` with a module-level cache in `hooks/register.ts` (a `RepoViewCache` held for the session, so the ten-minute memory is filled by a setup run) and a `run` adapter over the mod's `run` (`cwd` the root; a refused or failed run throws or answers non-zero, so the read answers unknown). Set `landRepo = ownerRepo` before the read, as `gatherTree` does before its gh reads, so the allowlist form passes. The default is `view.defaultBranch` when the view's visibility is not `unknown`, else the read failed.
5. **Nothing else reads it yet.** The state section, `/delegation` and the merge path do not change. The repo's visibility is not printed.
6. **Bytes.** `hooks/register.ts` must stay under 720,000 bytes; aim for under 1,500 added. Logic goes in `hooks/lib/setup.ts`.

## Docs and changelog (word for word)

`docs/guide.md`:

- In the `/delegation setup [path]` row of the commands table, `checks, scaffolds, asks for your first task` becomes `checks, scaffolds, asks for your first task; offers one GitHub Project per repo and says when the target branch is not the remote's default, or the remote's default looks like a worker's branch (advice lines)`.
- In step 1 of the Tree setup list (`**Run setup and act on its Tree lines.**`), `the \`project\` option when it is unset (\`/delegation config project <owner>/<number>\`)` becomes `the GitHub Project when none is set (one per repo is the usual shape: \`gh project create --owner <owner> --title "<repo>"\`, then \`/delegation config repo project <owner>/<number>\`, or \`"project": "none"\` in the repo file to say none on purpose)`.

`CHANGELOG.md`, under `## Unreleased`, under `### Changed` (add the heading after any `### Added` and `### Fixed` sections there if it is missing):

~~~
- **Setup offers one Project per repo and says what it finds about the target branch.** Where no GitHub Project is set, setup prints the command that makes one, the command that records it, and how to say none on purpose; the mod runs none of them. It also says when the branch cards land on is not the remote's default, when the remote's default looks like a worker's branch, or when the default could not be read. These are advice lines; none stops setup. (MOD-582, #877)
~~~

## Tests

- `tests/node/setuptarget.node.mjs` (new; the red test is here): the function of point 2: target `main`, default `main` gives undefined; `release` and `main` gives the differs line; target `main` with default `agent/mod/MOD-12` gives the worker's-branch line alone; the same with `worktree-agent-ab12`; target `main` with default undefined gives the could-not-be-read line; target `HEAD` with default `main` gives undefined; target `abc1234` with default `main` gives undefined.
- `tests/node/setuptree.node.mjs`: the test `project unset names the config command; none in the repo file is fine` changes: with `projectSet: false` the text holds `tree: no GitHub Project is set; one Project per repo is the usual shape` and each of the three fix lines, with `<owner>` and `<repo>` filled from `R`; with `projectSet: true` it still does not hold `config project`. This is the one existing expectation this card changes by name.
- `tests/setup.test.ts` (engine), additions only, in a new describe: a world with a GitHub origin in `${ROOT}/.git/config`, `gh` on PATH, answers for the setup git reads (copy the MOD-285 test's), for `gh label list` and `gh issue list` (empty JSON arrays are fine), and for `gh repo view <owner/repo> --json visibility,defaultBranchRef`:
  - default `develop`, `baseRef` at its default (target `main`): the report holds the differs line, and the required checks hold as in a world without it.
  - default `main`: no `target: ` line other than any MOD-547 line.
  - the view answering exit 1: the could-not-be-read line.
  - no project set: the report holds the new Project line and its three fix lines, and no run starts with `gh project`.
- Every other test passes unchanged; the harness's default view answer (`main`, private) keeps every existing setup test free of a target line. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The names of the function of point 2 and of the probe field.
- The shape of the `run` adapter.
- Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- Any read of visibility before posting (step 3.2).
- A target line in the state section or at merge.
- Setup of another repo (`/delegation setup <path>`): no target line there.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- The body's Decided, Docs and changelog, and Tests sections hold, word for word where they say so
- validate, node, typecheck and the engine suite pass

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-582/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s
- Gate node: pass · 2847 pass, 0 fail, 1565 skipped (engine tests: claude plugin test runs them) · 10 s
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s
- Gate test: pass · 2681 pass, 0 fail, Ran 2681 tests across 150 files. [125.04s] · 2.1 min
- Test files changed: 3 (tests/node/setuptarget.node.mjs, tests/node/setuptree.node.mjs, tests/setup.test.ts); tests added: 9
- Worker ran:
  - node tests/node/run.mjs after the final commit -> 2847 pass, 0 fail.
  - engine suite (`claude plugin test`, foreground) -> 2681 pass, 0 fail, 118 s.

## Review

Brain review (Opus 5.5): step 3.1-E as carded. targetLine in setup.ts gives the four answers string for string (HEAD or sha none; unreadable; worker's-branch default; differs); setupChecks adds it as advice right after the unchanged MOD-547 line. The unset-project tree line offers one Project per repo with the gh project create line (owner and repo filled), the config repo project line and the "project": "none" line. register.ts adds setupTargetView: own repo only, branch target, GitHub origin, gh on PATH; landRepo set before the one readRepoView call; module-level cache; a refused run throws so the read answers unknown. Guide (both edits) and CHANGELOG word for word. register.ts 707,641 (+1,117, under the 1,500 aim). One Sonnet attempt, $0.59; review 15 confirmed, 2 unverifiable (run order), 2 misreported (byte count and suite time in the hand-back only). Gates: validate 0, node 2847, typecheck 0, engine 2681.
