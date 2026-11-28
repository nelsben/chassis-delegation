---
id: MOD-430
title: "Spike: can the mod start the reviewer itself, so the brain never carries the reviewer's prompt"
domain: mod
tier: standard
status: merged
issue: 615
purpose: spike
findings: docs/spikes/MOD-430-findings.md
verdicts: [adopt, adapt, skip]
scope: [docs/spikes/MOD-430-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
red_test: none
gate: findings
budget: 2-attempts
spend: 10
---
## Why

Issue #615. With review on, a consistent verdict hands the brain a reviewer spawn block: the whole reviewer prompt, holding the report, the verifier's gate record and the worker's hand-back. The brain reads that block in the verdict tool's answer, reads it again in the plugin note, and writes it out a third time as the Agent call it must make verbatim. On the most expensive model in the session that is the largest fixed cost of a reviewed card, and it is the reason the store kept the block per attempt (MOD-426, #609).

The mod already starts two kinds of agent itself, the debrief and eval runners, through `spawnSelf` in hooks/register.ts, which calls the engine's `$.agent.spawn`. Workers are not started that way: the comment on `spawnSelf` (MOD-12, #22) says the engine steps the mod's own hooks past an agent the mod spawned, so such an agent gets no git guard, no effort setting, and its cost is known only at the end. A reviewer needs less than a worker: it writes nothing, runs a few read-only commands and ends with one line. If the mod can start it, wait for it and judge it inside the verdict tool, the brain sees one final row and no prompt.

Before a build card we need to know what the engine gives a mod today, since the MOD-12 comment is from an early engine version.

## Before you start

- hooks/register.ts: `spawnSelf` and the comment above it; its three callers (search `spawnSelf(`); `decideSpawn`; `decideReview`; `reviewerGuard` and where it is called; `selfDecided` and `selfIds`.
- hooks/lib/review.ts: `reviewPlan`, `REVIEW_STARTS`, `reviewMarker`, `matchReview`, `reviewerDeny`.
- hooks/lib/verdicttool.ts (the verdict tool's wait: `DEFAULT_WAIT_SECONDS`, `MAX_WAIT_SECONDS`, `POLL_MS`) and hooks/lib/verdicttext.ts (`packSpawn`, `unpackSpawn`).
- hooks/templates/review.md: the reviewer prompt. Count its characters once rendered for a typical card (the template plus a report line, a 20-line gate record and a 2,000-character hand-back is a fair estimate; say how you estimated).
- The tests that drive a self-spawn (search `debrief` and `spawnSelf` under tests/).
- The engine's API types. They are git-ignored, so your worktree may not have them: read `.claude-plugin/types/claude-code/index.d.ts` in the main checkout this worktree was cut from (`git worktree list`, the first line). That copy may be weeks old: its first lines or its folder's other files may say which engine version wrote it; say which version you read. Search `AgentSpawnArgs`, `AgentSpawnInput`, `AgentSpawnResult`, `turn.complete`, `'agent.spawn'`, `agent.offer`, `$.agent`, `permissionMode`, `isolation`, `maxTurns`, `effort`. Cite by `path:line`, written relative to that checkout, as `.claude-plugin/types/claude-code/index.d.ts:<line>`. Never write a home-folder path into the findings file.
- Public docs on Claude Code plugins, hooks modules and subagents (any source; cite each by URL). Where the public docs and the types file disagree about what `$.agent.spawn` takes, say so and give both.

## Questions

1. What does `$.agent.spawn` take and what does it answer on the engine version you read: every input field (model, effort, turn limit, tool or permission limits, isolation, background, working folder), and how a mod learns the spawned agent's final text and its spend?
2. Which of the mod's own hooks does the engine run for an agent the mod spawned: `agent.spawn`, `tool.call`, `turn.complete`, any spend or usage event? Give what the types and docs say, what this repo's code and tests assume (the `spawnSelf` comment, `selfDecided`, `selfIds`), and mark as unverified whatever only a live run can settle. For each unverified point, write the probe that would settle it: a hooks module of at most 40 lines, described in words and a `~~~` fenced sketch, and what output means yes and what means no.
3. Without `reviewerGuard` running, what can keep a mod-spawned reviewer from writing: a read-only built-in agent type, a tool or permission limit in the spawn input, an agent type the mod registers with a tool list, or nothing? For each candidate say whether it stops Edit and Write, and whether it stops a Bash command that writes (a redirection, a git commit).
4. How would the verdict tool answer with one final row: can a tool handler start the reviewer and wait for its `turn.complete` inside its own call, within the tool's wait limits, and what does the brain's turn do meanwhile? What happens when the reviewer outlasts the wait, fails to start, or ends without the review line? Name what must stay as today's path (the spawn block handed to the brain) as the fallback.
5. What is saved and what is lost? Saved: brain tokens per review (use your character count from the template, times three), store bytes, one Agent call per card. Lost or changed, each with its source: the reviewer's row in the brain's agent list, the effort setting, live cost, the read-only guard, resuming a reviewer, the worker-slot and one-decision-at-a-time accounting (`spawnTurns`), the re-check path (`recheckOf`).
6. Should the mod start the reviewer itself: build it now (adopt), build it behind an option or only after the probe in question 2 answers yes (adapt), or leave the brain-made call (skip)? (verdict)

## Rules for this spike

- Read and cite only. Change no file except the findings file. Spawn no process that writes anything, and make no network call except web search and web fetch.
- What you see in the types file or the repo is an answer with a `path:line`. What you infer about the engine's behaviour without a source is `⚠ Unverified:` followed by the reason.
- `## Decisions this implies` names the build card(s) to cut, or none, in one line each, and names the probe to run first if question 2 leaves a point unverified.

## Done when

- docs/spikes/MOD-430-findings.md answers the six questions as the findings gate checks them, with question 6's verdict one of adopt, adapt or skip.
- No other file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Attempts: 2

## Review

Brain review (Fable 5.2): read the findings whole at d625c99. Sound for the types file it read (written by engine 2.1.287), and honest about its limits: it flags that the public reference lists `$.agent.call` and `$.agent.limits`, which that file lacks, and asks for the types to be refreshed before a build. Verdict adapt: build behind an option, after a live probe. One correction from the brain's own read of the current types (engine 2.1.332): the doc comment on `$.agent.spawn` there says the subagent's own events reach every hook, the spawning plugin's too, with `next.origin` naming the plugin, and `turn.step` says every hook sees its steps, the spawner's too. So the Q2 and Q3 answers (the mod's `tool.call` and `turn.step` hooks stepped past its own subagent, no read-only guard, no effort, cost only at the end) describe the older engine; on the current one the mod's own guard, effort and live cost should all apply to a reviewer it starts. A live probe still has to confirm that, and an older engine still needs the fallback. Attempt 1 was refuted only for one flag written with a parenthesis before the colon. Reviewer on attempt 2: 3 confirmed, 0 refuted, 1 unverifiable. Follow-ups: run the probe on the current engine, then cut the build card.
