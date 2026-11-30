---
id: MOD-505
title: "Spike: what the mod's guards need when a worker runs tools through code execution (Code Mode) and not through tool calls of its own"
domain: mod
tier: standard
status: merged
issue: 675
purpose: spike
findings: docs/spikes/MOD-505-findings.md
verdicts: [adopt, adapt, skip]
scope: [docs/spikes/MOD-505-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
red_test: none
gate: findings
budget: 2-attempts
spend: 10
---
## Why

Issue #675. Every guard the mod runs on a worker hangs on a hook at `tool.call`: the git guard and the `gh` write guard on Bash, the write log that feeds the scope check, the spend check, the count of refused Bash calls behind "blocked by environment", and the guard on the brain's own writes. Each was written for a tool call the model makes itself.

Under the platform's Code Mode the model writes a script and the script makes the calls. The engine's types for 2.1.332 say `tool.call` "fires for each tool call a script makes, under that tool's name", and that a hook hears the model's call of the mode's own tool only if its matcher spells the whole name (`REPL`). They also name cases with no event at all: at `tool.judge`, "a command the sandbox auto-allows runs, with none raised". Nobody has checked the mod's guards against this. A guard that silently stops seeing a worker's writes is worse than no guard, because the verdict still reads as checked.

This spike goes guard by guard through the sources and the code, and says what a mod-side guard would need.

## Before you start

- The engine's plugin-authoring reference and types for the newest engine on this machine. `node bin/typecheck.mjs .` prints the types file it found (`…/plugin-authoring/types/claude-code.d.ts`); `reference.md` sits one folder above `types/`. Say which engine version they are for. Cite them as `plugin-authoring/reference.md:<line>` and `plugin-authoring/types/claude-code.d.ts:<line>`. Never write a path from this machine (a home folder by its real name, or a temp folder) into the findings file; a folder name the platform documents, such as `~/.claude/settings.json`, is fine.
  - In the types and the reference: every mention of `Code Mode` and of `REPL` (search both); the `tool.call`, `tool.check`, `tool.judge`, `tool.run` and `tool.list` events; the classic `PostToolUse` and `PostToolUseFailure` events; the fields a `tool.call` event carries (`agentId`, `tool_use_id`, the input).
- Public docs on Code Mode or code execution in Claude Code, cited by URL. Where they and the types disagree, give both. If no public page describes the opt-in, say so.
- In `hooks/register.ts`: every `on('tool.call'` hook, with its matcher and what it reads from the event (there are about twenty; the ones matched on a `mcp__` tool name are the mod's own tools and need one row together); `classic.PostToolUse` and `classic.PostToolUseFailure`; the block headed `part 5D: the git guard` with `bashCwd`; `noteWrites` and `noteWriteEvent`; `delegateDecision`; `trackSpend`; the text `blocked by environment` and the count behind it.
- `docs/contracts.md`: "The git guard" and "How a report is verified".

## Questions

1. What is Code Mode, as the sources give it? Who opts in and where (a setting, a flag, per session or per agent), which tools are the mode's own, which tools a script can call, whether a subagent can run under it, and what a script can do without any tool (can its own code write a file, start a process or reach the network). Mark each point the sources do not settle `⚠ Unverified:`.
2. Which events does a script's tool call raise? For `tool.call`, `tool.check`, `tool.judge`, `tool.run`, `classic.PostToolUse` and `classic.PostToolUseFailure`: does it fire for a script's call, under which tool name, with which `agentId`, and with what `tool_use_id` (its own, or the one of the model's call that ran the script). What does a hook's deny become for the script.
3. Guard by guard, does it still work? One table, a row per hook found in the reading above: what it guards, its event and matcher, the fields it reads, and one class: works unchanged for a script's call; works but reads a field that changes meaning (say which); not reached. For each row not in the first class, say what goes wrong in the worker's verdict or the ledger.
4. Where does a call reach no hook? List each case the sources name (the `tool.judge` cases, a command the sandbox auto-allows, the mode's own tool when a matcher names another tool) and, for each, whether a worker's write to the repo or a `git` or `gh` command could pass through it unseen.
5. What does verify time catch whatever the worker's route? The scope and forbid check against the branch's delta, the report checked against Git, the gates. Which guards in question 3 are then the only protection for something, and which are a second layer?
6. Can the mod keep Code Mode off for a worker, or know that it is on? Is there a switch the mod can set at spawn (in the spawn input, the agent type, the environment or `tool.list`, where the types say no answer removes the mode's own tools), and is there a field that tells a hook that a call came from a script?
7. Does any hook of the mod change how Code Mode itself behaves? The types say a `tool.run` hook that may match a tool turns off the mode's wait for a stopped result: does the mod register one, and what would a session lose.
8. Write the live probe for the brain to run, as numbered steps with what output means yes and what means no: a worker under the opt-in whose script runs a `git commit` on a guarded branch, writes a file outside its scope and runs a refused Bash command, with a dev mod that logs every event of question 2. The probe is written here and not run.
9. Does the mod need a Code Mode guard: build one from the pieces questions 3 to 6 name (adopt); a smaller step, such as keeping the mode off for workers or a warning on the verdict row when it is on (adapt); or nothing, because the hooks already hear a script's calls and verify time covers the rest (skip)? (verdict)

## Rules for this spike

- Read and cite only. Change no file except the findings file. Change no setting and start no agent: the live probe is the brain's to run. Make no network call except web search and web fetch.
- What you see in the reference, the types, the public docs or the repo is an answer with a `path:line` or a URL. What you infer without a source is `⚠ Unverified:` followed by the reason.
- `## Decisions this implies` names the build cards to cut, one line each, in the order to run them, with the paths each would change and what the live probe must show first.

## Done when

- docs/spikes/MOD-505-findings.md answers the nine questions as the findings gate checks them, with question 9's verdict one of adopt, adapt or skip.
- No other file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - none
- Attempts: 2

## Review

Brain review (Opus 5.5): findings read whole at 1143d07 (the attempt-2 review covered only the gate fix). Verdict adapt. Code Mode script calls reach the mod's tool.call hooks under each tool's own name (types 5314-5318, checked by the brain), but nothing says whether they carry the worker's agentId, which the git guard, the gh guard, the write log and the spend refusal all key on. With no id, the gh guard passes every worker gh write silently (hooks/register.ts:12054, checked). Verify time still covers committed paths, so the gap is git and gh writes. The plan: run the Q8 probe first, then card A (a Code Mode notice on spawn and verdict rows), with cards B to E only on the probe's answers. Attempt 1 was refuted on the gate (Q9 cited nothing, and six flags had the wrong form); attempt 2 fixed exactly those. The one misreported row (the report says every flag reads Unverified, while two are Conflict flags that were already right) is minor. Q1 names `~/.claude/settings.json`, a folder the platform documents, which the reworded card rule allows.
