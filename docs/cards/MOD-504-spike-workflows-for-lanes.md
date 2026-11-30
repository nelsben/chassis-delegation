---
id: MOD-504
title: "Spike: could the mod's fan-out and queue ride on the platform's workflow feature, and do the mod's hooks see a workflow's agents"
domain: mod
tier: standard
status: merged
issue: 674
purpose: spike
findings: docs/spikes/MOD-504-findings.md
verdicts: [adopt, adapt, skip]
scope: [docs/spikes/MOD-504-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
red_test: none
gate: findings
budget: 2-attempts
spend: 10
---
## Why

Issue #674. A fan-out in the mod is one card per lane and one spawn per card. The mod keeps the queue, the worker slots, the shared-resource holds and the ready rows itself. The platform now ships workflows: a script holds the fan-out in code, starts agents with `agent()`, and gets back results checked against a schema.

The engine's types for 2.1.332 say some of the mod's hooks reach a workflow's agents and some do not. The `agent.spawn` event fires for a workflow's `agent()` and carries `e.workflow`, but a rewrite of `cwd`, `description`, `subagentType` and `background` does not apply to it. `agent.report` is not raised for a workflow agent, `$.agent.list` leaves them out, and `Workflow` is refused to `$.tool.call`. The mod's whole loop hangs on the worker's folder, its hand-back and its record, so the fit is not obvious either way.

This spike answers it from the sources and the code. Go further than a note only if the sources show the mod's spawn and tool hooks firing on workflow agents.

## Before you start

- The engine's plugin-authoring reference and types for the newest engine on this machine. `node bin/typecheck.mjs .` prints the types file it found (`…/plugin-authoring/types/claude-code.d.ts`); `reference.md` sits one folder above `types/`. Say which engine version they are for. Cite them as `plugin-authoring/reference.md:<line>` and `plugin-authoring/types/claude-code.d.ts:<line>`. Never write a home-folder or temp-folder path into the findings file.
  - In the types: every mention of `workflow` (search the word); the `agent.spawn`, `agent.report`, `turn.complete`, `tool.call`, `tool.check` and `vcs.isolate` events; `$.agent.spawn`, `$.agent.list` and `$.tool.call`.
- Public docs, cited by URL: https://code.claude.com/docs/en/workflows. Where they and the types disagree, give both.
- `docs/contracts.md`: "Spawn and the queue", "The report", "Escalation and resume" and "Exclusive resources and fan-out".
- In `hooks/register.ts`: the `agent.spawn` hook and the three places that hear a worker finish (search `on('agent.spawn'`, `on('tool.call', { tool: 'Agent' }`, `on('turn.complete'` and `classic.PostToolUse`); how a spawn is matched to its card (search `toolUseId` and `spawnByAgent`); the queue and the ready rows (`readyRows`); the slot count (search `maxWorkers`); the `lanes` and `resources` handling of the card tool.
- `docs/spikes/MOD-430-findings.md` and `docs/spikes/MOD-436-findings.md`: what earlier spikes found about the mod starting agents itself.

## Questions

1. What is a workflow run? From the public docs and the types: who can start one and how (the tool, a saved script, a person's opt-in), what `agent()` takes (prompt, model, schema, isolation, label), how many agents run at once, how a result or a failure comes back to the script, what resume does, and what the run costs next to the same agents started one by one. Mark each point the sources do not settle `⚠ Unverified:`.
2. Which events does the mod hear for a workflow agent? One table, a row per event or call the mod uses: `agent.spawn` (and what `e.workflow` holds), `agent.report`, `turn.complete`, `tool.call`, `tool.check`, `tool.run`, `vcs.isolate`, the classic subagent events, `$.agent.list`. Columns: fires or not, with which ids (`agentId`, a tool-use id), which rewrites apply, and the cite.
3. What does the mod's worker loop need from a spawn, and can a workflow agent give it? A row each for: the brief as the prompt; the worktree as the working folder (`cwd` does not apply: can a `vcs.isolate` answer place it); the tier's model; the hand-back report reaching the verifier (name the hook that hears it today, and say whether that hook fires for a workflow agent); the attempt record keyed by agent; a background run and the wake; the resume of a refuted attempt; the spend count; the git guard reading the worker's folder (`bashCwd`). Each row: works as today, works another way (say how), or cannot work.
4. Who would start it? `Workflow` is refused to `$.tool.call`, so the mod cannot. What would the dispatch tool hand the brain instead of one spawn block per lane, can a plugin ship a saved workflow, and does the platform's rule that a person must opt in to a workflow fit a dispatch the brain makes on its own?
5. What would a workflow replace? One table, a row per mechanism the mod runs today: the card tool's `lanes`; `resources` holds; the worker slots and the per-tier slots; the queue and its ready rows; the start by the mod under `workerSpawn` mod; the engine-gate queue. Columns: where it is (`path:line` of its main function), and whether a workflow replaces it, leaves it needed, or conflicts with it.
6. What is lost or put at risk: the verifier's independence from the script's own result check, a card per lane as the record, experimental marks, the engine floor, and the token burst of a wide run on a loaded machine?
7. Write the live probe for the brain to run, as numbered steps with what output means yes and what means no: a two-agent workflow in a scratch repo with a dev mod that logs `agent.spawn` (with `e.workflow`), each `tool.call` with its `agentId`, `vcs.isolate`, and whatever fires when an agent ends. The probe is written here and not run.
8. Should the mod's fan-out ride on workflows: move lanes onto a workflow the brain starts (adopt); use a workflow for one narrow part, or wait for a named platform change (adapt); or keep one card and one spawn per lane (skip)? (verdict)

## Rules for this spike

- Read and cite only. Change no file except the findings file. Start no workflow and no agent: the live probe is the brain's to run. Make no network call except web search and web fetch.
- What you see in the reference, the types, the public docs or the repo is an answer with a `path:line` or a URL. What you infer without a source is `⚠ Unverified:` followed by the reason.
- `## Decisions this implies` names the build cards to cut, one line each, in the order to run them, with the paths each would change and what the live probe must show first. If the verdict is skip, it names the platform change that would reopen the question.

## Done when

- docs/spikes/MOD-504-findings.md answers the eight questions as the findings gate checks them, with question 8's verdict one of adopt, adapt or skip.
- No other file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - node fc.mjs findings check, card read from the main checkout -> ok true
- Attempts: 2

## Review

Brain review (Opus 5.5): findings read whole at 7502944. Verdict adapt: keep one card and one spawn per lane. The mod's hooks see workflow agents, but cwd does not apply, agent.report is not raised, and the run shares one toolUseId, so the resume and record paths cannot ride on a workflow. Attempt 2 fixed the gate: Q7 now names its sources, and the brain checked each cited types range (582-723 agent.spawn, 5993-6030 vcs.isolate, 19640-19660 turn.complete, 24382-24396 the Workflow input), which the reviewer could not reach. The first review's one refute was accepted as a non-defect: Q1 names `~/.claude/workflows/`, a folder the platform documents, not a path from this machine. The card's rule wording was broader than its intent, and it is reworded in MOD-505. A verify re-review then gave 0 refuted. Its misreported rows are accepted as minor: four register.ts cites land a few lines off (on a comment above the function), engineLanesLine lives in hooks/lib/load.ts:60, the spend row holds only once a record exists (the row already says so), and the probe's details were worker picks. The live probe in Q7 is left for the brain to run.
