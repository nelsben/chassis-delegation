---
id: MOD-547
title: Setup's report and the state section name a target branch with no copy on the remote, for as long as the fault lasts
domain: mod
tier: standard
status: merged
issue: 786
scope: [hooks/lib/setup.ts, hooks/lib/compaction.ts, hooks/register.ts, tests/setup.test.ts, tests/compaction.test.ts, tests/targetfault.test.ts, docs/configuration.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, hooks/lib/mergecmd.ts, tests/merge.test.ts, tests/hooks2-init.test.ts, tests/resources.test.ts]
red_test: tests/compaction.test.ts: a snapshot with one fault renders a fault line that says target work has no copy on the remote
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

A target branch with no copy on the remote is a fault in a repo's set-up: merges there finish locally and nothing is published. After the card before this one the merge tool no longer stops on it, so something else has to keep naming it. This card adds one line to setup's report and one to the state section while the fault lasts.

## Decided

The fault and its words:

- The fault is: the session's repo has a remote named `origin`, its `baseRef` names a branch, the branch exists locally, and the remote has no copy of it. Its text, everywhere, is `target <name> has no copy on the remote`.
- A repo with no `origin` remote has no such fault: setup writes `baseRef` for a repo that works with no remote at all, and there is nothing to publish to. Whether the repo has one is read from `<root>/.git/config`, the way `originOwnerAt` in `hooks/register.ts` reads that file (a file read, not a command); any `url` under `remote "origin"` counts.
- It is about the session's own repo only. A task's other repo is not checked here.

How it is known:

- By the two probes the merge tool already runs (one shared function in `hooks/register.ts` since an earlier card). With `baseRef` unset, naming a sha or set to `HEAD`, or in a repo with no `origin` remote, no probe runs and there is no fault.
- The answer is held in memory, one value for the session. It is taken at session start, at each merge call for a task of the session's own repo (the merge tool runs the probes anyway: it stores what it found; a merge call for a task dispatched into another repo probes that repo, and stores nothing here) and at each setup run. A reload takes it again at its session start. No store key is added.
- A probe that fails to run leaves the held answer as it was.

The state section (`hooks/lib/compaction.ts`):

- `StateSnapshot` gains `faults?: string[]`. `renderState` prints one line for each, `- fault: <text>`, directly before the `- owed:` lines. `isEmptyState` is false when the list has an entry. `emptySnapshot` is unchanged.
- `snapshot()` in `hooks/register.ts` fills `faults` from the held answer and runs no command. With no fault the field is left out, not set to an empty list. It fills it also on the path that returns early for want of a session id.
- The band, the dashboard, `/delegation` and the Work pane are unchanged.

Setup's report (`hooks/lib/setup.ts`):

- The probe value `setupChecks` takes gains one optional field for the fault's branch name. When it is set, `setupChecks` returns one more line, after the `mode:` line:

  ~~~
  target: <name> has no copy on the remote; merges finish locally until it is published (git push -u origin <name>)
  ~~~

- `gatherSetup` in `hooks/register.ts` fills the field from the shared probes, run then, under the same conditions (an `origin` remote, a `baseRef` that is not unset, a sha or `HEAD`).
- Setup writes nothing new into a config file and publishes nothing.

`docs/configuration.md`, the `baseRef` row, at its end:

~~~
While it lasts, setup's report and the state section say `target <name> has no copy on the remote`.
~~~

`CHANGELOG.md`: the `### Changed` line that starts `- **A target branch with no copy on the remote no longer stops a merge.**` gains, before its bracket, the sentence `Setup and the state line name the fault until it is fixed.`, and its bracket becomes `(MOD-546, MOD-547, #785, #786)`.

## Left to you

- The names of the held value, the probe field and any new function.
- The mark setup's new line carries, in the form its neighbours have.
- How the engine tests answer the probes: `onBranch` in `tests/merge.test.ts` shows the two answers (read it, do not change it).

## Not in this card

- No change to what the merge tool does for such a target.
- No line for a task's other repo.
- No new option: the line cannot be turned off.

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes: in `tests/compaction.test.ts`, `renderState` of a snapshot whose `faults` holds `target work has no copy on the remote` gives the line `- fault: target work has no copy on the remote`, placed directly before the first `- owed:` line (or where that line would be).
- `isEmptyState` is false for a snapshot that holds only a fault, so the state section is shown for it. A snapshot with no `faults`, or an empty list, renders exactly as before: every test that is in `tests/compaction.test.ts` and `tests/resources.test.ts` before this card passes unchanged.
- `tests/targetfault.test.ts` (new, engine): with `baseRef` naming a branch that only the local probe finds, the state section composed after session start holds the fault line; with the branch on the remote it holds none; with `baseRef` unset no probe command runs and it holds none.
- `tests/targetfault.test.ts`: in a repo whose `.git/config` holds no `origin` remote, with `baseRef` naming a branch that only the local probe would find, no probe command runs at session start, and the state section and setup's report hold no fault. The same with `baseRef` set to `HEAD` in a repo that has the remote.
- `tests/hooks2-dispatch.test.ts` is not in scope and passes unchanged: its test `GH-16: a card that says repo: here dispatches the same way; baseRef HEAD is pinned to its sha; ignore= adds the files in-flight cards claimed` compares the whole list of git commands with `baseRef` set to `HEAD`. If any other existing test fails because of the probes at session start or at a setup run, stop and send an amend that names the test and its file.
- The answer is held in memory and the state section runs no command of its own: a test composes the section twice and counts the probe commands (the same count after the second as after the first).
- The held answer is taken again at each merge call and at each setup run: in `tests/targetfault.test.ts`, the remote probe starts to answer after session start, one merge call runs, and the next state section holds no fault line.
- Setup's report: in `tests/setup.test.ts`, `setupChecks` given the fault returns one more line, `target: <name> has no copy on the remote; merges finish locally until it is published (git push -u origin <name>)`; given no fault its lines are exactly as before. Every test that is in `tests/setup.test.ts` and `tests/hooks2-init.test.ts` before this card passes unchanged.
- `docs/configuration.md`, the `baseRef` row, gains the sentence given under Decided at its end. `CHANGELOG.md`: the `### Changed` line of the card before this one gains the sentence and the id given under Decided.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 1,200 bytes; the hand-back says what the added bytes are.

## Testing

- Planned: tests/compaction.test.ts: a snapshot with one fault renders a fault line that says target work has no copy on the remote
- Red test: failed before the change (.delegation/MOD-547/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2640 pass, 0 fail, 1449 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2567 pass, 0 fail, Ran 2567 tests across 139 files. [100.93s] · 1.7 min · verify pass reused at merge
- Test files changed: 3 (tests/compaction.test.ts, tests/setup.test.ts, tests/targetfault.test.ts); tests added: 14
- Worker ran:
  - the pure compaction and setup tests ran inside the node suite -> passed.
  - a merge call for a card with no verdict, to trigger the probes -> the held answer was retaken and the next state section had no fault line.

## Review

Brain review (Fable 5.2): one Sonnet attempt; review 17 confirmed, 0 refuted, 1 misreported (a suite time off by two seconds). Source diff read in full. The card was corrected before dispatch: the fault needs an origin remote (setup writes baseRef for repos with no remote at all) and a baseRef that is not unset, a sha or HEAD; a pinned git command list in tests/hooks2-dispatch.test.ts was named and passes unchanged. Worker's choices accepted: /delegation drops the fault line after the snapshot, setup of another path leaves the held value alone, branchProbes reports a probe that did not run. register.ts +1,192 bytes (limit 1,200).
