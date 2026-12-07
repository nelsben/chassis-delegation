---
id: MOD-537
title: A merge run by a helper agent is recorded like the brain's own
domain: mod
tier: standard
status: merged
issue: 769
scope: [hooks/register.ts, hooks/lib/attempts.ts, tests/agentmerge.test.ts, tests/node/agentmerge.node.mjs, docs/internals.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/mergecmd.ts, hooks/lib/landsweep.ts, hooks/types/**, README.md, docs/upgrading.md, docs/guide.md, docs/review-and-merge.md, docs/cards/**, docs/spikes/**, .claude-plugin/**, hooks/templates/**, bin/**, tests/harness.ts, tests/hooks4-store.test.ts, tests/merge.test.ts, tests/ghguard.test.ts, tests/node/regsize.node.mjs]
red_test: tests/agentmerge.test.ts: gh pr merge of a task's branch run by an agent with no spawn record writes an accept row with by agent
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

When the brain merges a task by hand the mod writes the closing record, but when a helper agent the brain started runs the same command nothing is written: the hook returns early for every agent. Cards merged that way stay owed with no record. The fix is narrow: record the command unless the agent is one of the mod's own workers or reviewers.

## Decided

- **Which agents count.** The hook that records a hand merge (`on('tool.call', { tool: 'Bash' }, …)` above the git guard, which calls `noteMergeCommand`) stops returning early for every agent. It looks the agent up with `spawnByAgent`: no spawn record, or a record marked `adhoc`, means a helper agent and the command is recorded. Any other record (a card's worker, or a reviewer) is skipped, as today.
- **What is recorded.** Exactly what the brain's own hand merge records at that point: the attempt record is marked retired, the owed entry is cleared, and the `accept` row is written. The row also carries `by: 'agent'` and `byAgent: <the agent id>`. The brain's own row carries neither.
- **Where the two fields are added.** `acceptRow` in `hooks/lib/attempts.ts` takes them in its optional fourth parameter (the one that already carries `route`, `landedSha` and `root`) and adds only the ones given.
- **The current-branch form is not recorded for an agent.** `gh pr merge` with no branch and no number means "the branch of the folder I am in", and the mod does not know a helper agent's folder. From an agent, only a command that names a branch or a pull request number is recorded. The landing check finds the other case later.
- **Nothing else changes.** The command forms recognised, the "denied or failed writes nothing" rule, and the brain's own path stay as they are.

## Left to you

- Whether `noteMergeCommand` takes the agent id as a parameter or the hook builds the extra fields.
- The stand-ins the engine test uses for a worker's, a reviewer's and an `adhoc` spawn record.

## Not in this card

- No change to which commands count as a merge.
- No record for a merge a script runs when the command text does not show it.
- No change to the merge tool.

## Changelog

Under `### Fixed` in `## Unreleased`:

`- **A merge run by a helper agent is recorded.** The closing record was written only when the brain ran the merge command itself. A helper agent's `gh pr merge <branch>` or `git merge agent/<domain>/<id>` now writes it too, marked `by: agent`. A worker's or reviewer's merge command is still not recorded. Nothing needs changing. (MOD-537, #769)`

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. In `tests/agentmerge.test.ts`, a Bash call `gh pr merge agent/mod/<ID>` that carries an agent id with no spawn record, for a task whose last attempt is recorded, leaves one `accept` row in the ledger with `how: 'merged'`, `by: 'agent'` and `byAgent` equal to that agent id, and the task's owed entry is cleared as it is for the brain's own merge.
- `tests/agentmerge.test.ts` also holds: (a) the same command from the task's own worker (an agent id whose spawn record is a card worker's) writes no row; (b) the same command from a reviewer's agent id writes no row; (c) the same command from an agent whose spawn record is marked `adhoc` writes the row; (d) the same command with no agent id writes the row with no `by` and no `byAgent`; (e) a command from an agent that names no branch and no pull request number (the current-branch form) writes no row.
- `tests/node/agentmerge.node.mjs` covers `acceptRow` in `hooks/lib/attempts.ts`: with `by` and `byAgent` given in its optional fourth parameter the row carries both; without them the row is exactly what it is today.
- Every other field of the row an agent's merge writes is what the brain's own hand merge writes at that point of the code (the card before this one in the chain gave that row `route: 'hand'`; it stays).
- The command forms recognised (`mergeTargets` in `hooks/lib/`) do not change, and a denied or failed command writes nothing, as today.
- `docs/internals.md`: the bullet that starts `- An accept line` names the two new fields and says when they are present. No other line of that file changes.
- `CHANGELOG.md` gains the one line given under Changelog below, under `### Fixed` in `## Unreleased`. No other line of that file changes.
- No file under `tests/` changes except the two new test files; `tests/hooks4-store.test.ts`, `tests/merge.test.ts` and `tests/ghguard.test.ts` pass unchanged. No existing test is deleted, weakened or inverted. If an existing test fails only because the hook now looks up the agent or records its command, stop and send an amend that names the test and its file.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It grows by less than 700 bytes; the added bytes are the test for which agent ran the command and the two values passed on.

## Testing

- Planned: tests/agentmerge.test.ts: gh pr merge of a task's branch run by an agent with no spawn record writes an accept row with by agent
- Red test: failed before the change (.delegation/MOD-537/red-2.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2626 pass, 0 fail, 1404 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2518 pass, 0 fail, Ran 2518 tests across 137 files. [107.68s] · 1.8 min · verify pass reused at merge
- Test files changed: 2 (tests/agentmerge.test.ts, tests/node/agentmerge.node.mjs); tests added: 9
- Attempts: 2

## Review

Brain review (Fable 5.2): read every added source line. The hand-merge hook no longer returns early for every agent: it looks the agent up with spawnByAgent and skips only a record that is not adhoc (a card's worker or a reviewer); a helper agent's merge is recorded with by: agent and byAgent, and from an agent the current-branch form is not recorded. acceptRow adds by/byAgent only when given, so the brain's own row is unchanged. Attempt 1's review refuted one Done-when line (the red test did not check the owed entry); attempt 2 added the assertion with no source change. hooks/register.ts 682,211 to 682,499 bytes (+288). The review's misreported row (choice: none on the resume) is about the hand-back's wording only; the two choices were listed in attempt 1's hand-back.
