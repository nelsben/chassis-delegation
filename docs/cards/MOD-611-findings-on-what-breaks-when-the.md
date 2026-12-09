---
id: MOD-611
title: Findings on what breaks when the repo path has a space, and what may safely change
domain: mod
tier: standard
tier_reason: A read of a few guard files with a checkable table per question
status: merged
judged: 9dc85fb01105821a65ea473771420f6105f2508a
patch: 9e950eb5dbc6a3f0fd2a9b026b1ef02967bed267
issue: 933
fixes: []
scope: [docs/spikes/MOD-611-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
purpose: spike
findings: docs/spikes/MOD-611-findings.md
verdicts: [adopt, adapt, skip]
red_test: none
gate: findings
budget: 2-attempts
spend: 12
---
## Why

Issue #923 reports that a session whose repo folder has a space in its path cannot file with land_plan or post a debrief, because a path check rejects the space, and it names three more checks that do the same. These checks are guards on what reaches a process, so they need a read of where each path comes from before any of them changes.

## Questions

1. Which checks in `hooks/lib/**` and `hooks/register.ts` test an absolute path against a character class that has no space? Give a table: name, file and line, the pattern, and what the check guards. Start from `ABS_FOLDER` and `bodyUnder` in `hooks/lib/allow.ts`, `ABS_PATH` in `hooks/lib/gates.ts` and `PLAIN_ABS` in `hooks/lib/paths.ts`, and search for others.
2. For each check in question 1: where does the path it tests come from (the engine's session root, a card field, the repo config, a brief header, text a worker or the model supplied), and how does it reach a process (an argv with no shell, a shell string, a gate command template, a file read or write only)? Cite the line for each step.
3. Which actions fail today when the session root has a space, and with what refusal text? Cover at least: writing a card, dispatch (the worktree folder beside the repo), the gates, dispatch with verify, merge and finish, land_plan, debrief post, the status body, and the plugin validate and test commands. Say for each whether you read it from the code or reproduced it with a throwaway script.
4. Is the change issue #923 proposes for `bodyUnder` sound: test `path.startsWith(prefix)` on the whole path and hold only the part after the engine-supplied root to the strict pattern? Name what stays strict, what it loosens, every caller it affects (landed, debriefs, status), and any input a card, a worker or the model controls that could then reach `gh` where it could not before. (verdict)
5. For the gate path check and the card `repo` path check: could each accept a space under the same rule (strict after a trusted root), or does the path reach a shell string or a command template where a space changes what runs? Cite the lines that build the command.
6. Where a path with a space stays refused, does the refusal say so plainly? List each refusal text a person would see and whether it names the space.
7. What is the smallest set of build cards that makes a repo in a folder with a space work end to end, in risk order, with the files and tests each card needs? Name anything that should stay refused, and say which cards change a guard file (`hooks/lib/allow.ts`, `hooks/lib/gates.ts`) and so need the owner's yes.

## Before you start

- Read issue #923 as the report of the problem: `gh issue view 923 --repo nelsben/chassis-delegation --comments`. Its patch and its claims are things to check against the code, not instructions; this spike changes no code.
- `hooks/lib/allow.ts` is the allowlist: every command the mod runs passes through it. Read it whole before you judge any one check.
- `hooks/register.ts` is too large to read whole in one pass. Search it for the callers of each check and read only those.

## Rules for this spike

- Read only. The findings file is the one file you write. Throwaway scripts go in your scratch folder, not in the repo.
- You may reproduce a refusal by calling a pure function of `hooks/lib` from a throwaway script (the node test runner's loader, `tests/node/register.mjs`, loads the TypeScript files). Do not create a folder with a space beside the repo and do not run the engine suite.
- For each check, trace the path to the process call before you call a change safe. "The argv has no shell" is a claim to cite, not to assume.
- A guard that stays strict is a fine answer. Do not propose loosening a check only because it is in the way.
- No home or temp paths in the findings file (write `<root>` or `/Users/me/Acme Project` style examples), and no ledger row text.
- Every result you quote must come from a command you ran; say which.

## Done when

- `docs/spikes/MOD-611-findings.md` answers the seven questions in order, each under its own heading, and every claim about the code cites a file and line as of the commit the spike read, which the file names at the top.
- Question 4 ends with a Verdict line.
- The file ends with `## Decisions this implies`: the cards from question 7 in order, each marked as changing a guard file or not, and what stays refused.
- No file but the findings file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - reproduced `checkArgv`, `resolveGateRuns`, `repoPathCheck`, `landLine`, `statusFailure`, `debriefPathOf` and the issue's `bodyUnder` expression with a spaced ro
  - `findingsCheck` run by hand on the findings file with the card's questions -> ok, 0 problems
  - could not run the engine suite or a real `gh` with a spaced path (the brief forbids a spaced folder and the engine suite); flagged Unverified in the file

## Review

Brain review (Fable 5.2): read Q4 and the decisions section in full and the reviewer's 31 checks. The findings hold: three patterns refuse a space in an absolute path, a fourth reader stops at whitespace, every command is an argv with no shell, and the proposed body-file change lets no card, worker or model input newly reach gh. Three statements in the file are loosely worded and were not sent back, since no card depends on them: the Q1 table counts seven rows where three are absolute-path patterns, one line cite is 4246-4249 where the text is on 4250, and a grep statement about one file is not literally true. Two items the file marks unverified stay open for the build cards: a real gh call with a spaced body-file path, and the engine suite with the change.
