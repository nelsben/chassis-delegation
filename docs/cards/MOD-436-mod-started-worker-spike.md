---
id: MOD-436
title: "Spike: can the mod start workers itself, as it now starts the reviewer"
domain: mod
tier: standard
status: merged
issue: 628
purpose: spike
findings: docs/spikes/MOD-436-findings.md
verdicts: [adopt, adapt, skip]
scope: [docs/spikes/MOD-436-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
red_test: none
gate: findings
budget: 2-attempts
spend: 10
---
## Why

Issue #628. Since MOD-431 (reviewSpawn mod), the mod starts the reviewer through the engine's `$.agent.spawn` inside the verdict tool, and the brain sees one verdict row instead of carrying the reviewer's prompt. Workers are still started by the brain: dispatch prints a spawn block, the brain makes the Agent call verbatim, waits for the hand-back notification and then calls the verdict tool. If the mod started the worker itself, dispatch could answer "started", a queued card could start when a slot frees with no brain turn, and the brain would only read verdicts, review diffs and merge. A worker is not a reviewer: it edits files, runs gates for minutes, may wait on its own background runs, gets resumed, and may hit a permission prompt. Before any build card we need to know what the engine gives a mod for that.

## Before you start

- docs/spikes/MOD-430-findings.md (the reviewer spike) and its card's `## Review` section in docs/cards/MOD-430-mod-spawned-reviewer-spike.md: the brain's note there says the newer engine runs the spawning mod's own hooks for its subagents.
- hooks/register.ts: `reviewViaMod`, `unstartedReview`, `spawnSelf` and the comment above it, `decideSpawn`, the dispatch tool's handler (search `runDispatch` or where the spawn block is printed), the turn.complete branch that judges a background worker's hand-back (comments `MOD-99 (#161)`, `MOD-435`), the `SubagentHandback` tool.call branch, `$.session.send` uses (the auto-escalate resume), `spawnTurns`, the worker slot and queue code (search `queued` and `maxWorkers`).
- hooks/lib/reviewspawn.ts whole; tests/latereview.test.ts and the reviewSpawn tests in tests/options.test.ts for how an engine test drives a mod-started agent.
- The engine's API types. They are git-ignored, so your worktree has none: read `.claude-plugin/types/claude-code/index.d.ts` in the main checkout this worktree was cut from (`git worktree list`, the first line). Say which engine version wrote it. Search `AgentSpawnArgs`, `AgentSpawnInput`, `AgentSpawnResult`, `'agent.spawn'`, `$.agent`, `parentId`, `cwd`, `isolation`, `permissionMode`, `background`, `effort`, `maxTurns`, `turn.complete`, `session.send`, `permission`. Cite as `.claude-plugin/types/claude-code/index.d.ts:<line>`. Never write a home-folder path into the findings file.
- Public docs on Claude Code subagents and plugin hooks modules (cite by URL). Where they and the types disagree, give both.

## Questions

1. What can a mod give a worker it starts with `$.agent.spawn` on this engine: model, effort, working folder (the card's worktree), tools, permission mode, background, turn limit? Which of these does today's brain-made Agent call give that a mod-made spawn cannot, and the other way round?
2. Which of the mod's guards apply to a worker it starts: the scope and forbid guard on writes, delegateOnly, the git guard, the per-attempt spend ceiling, the effort pick? Answer from the types and the repo's code and tests; mark live-only points `⚠ Unverified:` and write for each the probe that settles it (a hooks module of at most 40 lines, in words plus a `~~~` sketch, with what output means yes and what means no).
3. How does the worker's hand-back reach the verifier: its final text on turn.complete, a SubagentHandback, a turn that ends while its own background run goes on (MOD-435)? How does a resume reach it (`$.session.send` to its agent id, or what)? Does the agent outlive the tool call that started it?
4. What does the brain see and do: does it get a task notification for a mod-started worker, or only the mod's own notes and verdict rows? Who answers a permission prompt raised inside a mod-started worker, and what happens when nobody can?
5. What changes in dispatch, the queue and the slots: can dispatch answer "started" (or "queued, starts when a slot frees") and the mod start the next queued card on a verdict with no brain turn? What must stay as today's spawn block path as the fallback (older engine, a refused spawn, a foreground card, `repo=here`)?
6. What is saved and what is lost? Saved: brain turns and tokens per card (count today's spawn block and notification text for a typical card; say how), and wall time between cards. Lost or changed, each with its source: the brain's agent list row, live cost, resume, the explore pick, one-decision-at-a-time accounting, the brain's chance to stop a card before it starts.
7. Should the mod start workers itself: build it (adopt), build it behind an option or only after a live probe (adapt), or keep the brain-made call (skip)? (verdict)

## Rules for this spike

- Read and cite only. Change no file except the findings file. Spawn no process that writes anything, and make no network call except web search and web fetch.
- What you see in the types file or the repo is an answer with a `path:line`. What you infer without a source is `⚠ Unverified:` followed by the reason.
- `## Decisions this implies` names the build card(s) to cut, or none, in one line each, and the probe to run first if a point is unverified.

## Done when

- docs/spikes/MOD-436-findings.md answers the seven questions as the findings gate checks them, with question 7's verdict one of adopt, adapt or skip.
- No other file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - none beyond the by-hand format and path checks above
- Attempts: 2

## Review

Brain review (Opus 5.5): read Q4 to the end whole and skimmed Q1 to Q3. Verdict adapt is sound: an option `workerSpawn` (brain by default, mod), on the same 2.1.332 floor as reviewSpawn, worktree cards only, with today's spawn block as the fallback. It reuses two start paths that already exist, the reviewer start and the ready fallback's `selfSpawnReady`. The saving is modest: one brain turn per card, plus the up-to-10-minute fallback wait before a queued card starts. The 2.1.332 types settle that the mod's own hooks (guards, effort, live cost) reach an agent it spawns. A live probe still has to show three things for a worker: its permission prompts, its completion notification and its agent-list row. Attempt 1 was refuted on two ⚠ flags with a comma before the colon, and the verdict row did not name them; the brain ran the findings check by hand. Attempt 1 also read the 2.1.287 types laid in this checkout; attempt 2 re-checked the spawn and hook answers against the 2.1.332 types. Reviewer on attempt 2: 15 confirmed, 0 refuted, 4 unverifiable, 2 misreported, both about how many 2.1.287 citations remain. Follow-ups: run the probe, then the build cards need Ben's yes. The type-check gate reads this checkout's stale 2.1.287 types and needs a newer source.
