---
id: MOD-503
title: "Spike: can the platform itself keep a worker out of the main checkout, so the mod's own guard for worktrees can shrink"
domain: mod
tier: standard
status: merged
issue: 673
purpose: spike
findings: docs/spikes/MOD-503-findings.md
verdicts: [adopt, adapt, skip]
scope: [docs/spikes/MOD-503-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
red_test: none
gate: findings
budget: 2-attempts
spend: 10
---
## Why

Issue #673. The mod cuts each worker's worktree itself (`git worktree add`, branch `agent/<domain>/<ID>`, base `origin/main`) and starts the worker with that folder as its `cwd`. Nothing in the platform is told the folder is an isolated copy. So the mod guards the main checkout on its own: the git guard refuses `commit`, `merge`, `cherry-pick`, `rebase` and `push` on a guarded branch, and a write outside the worktree is only caught afterwards, by the write log and the scope check at verify time.

The platform's native worktree isolation does more for the agents it isolates: its public docs say it blocks edits and Bash aimed at the main checkout. The engine's types for 2.1.332 add a `vcs.isolate` event a mod can answer with its own folder (`{ path, vcs }`), after which "the copy is this mod's". If either route makes the native block apply to a worktree the mod cut, part of the mod's guard is the platform's job and can shrink.

This spike answers that from the sources and the code, and writes the live probe the brain will run.

## Before you start

- The engine's plugin-authoring reference and types for the newest engine on this machine. `node bin/typecheck.mjs .` prints the types file it found (`…/plugin-authoring/types/claude-code.d.ts`); `reference.md` sits one folder above `types/`. Say which engine version they are for. Cite them as `plugin-authoring/reference.md:<line>` and `plugin-authoring/types/claude-code.d.ts:<line>`. Never write a home-folder or temp-folder path into the findings file.
  - In the types: the `vcs.isolate`, `vcs.status` and `vcs.release` events; `$.vcs` (`isolate`, `list`, `status`, `release`); the `agent.spawn` event and the input of `$.agent.spawn` (`isolation`, `cwd`); `worktreePath` in the classic hook output; every "Experimental" mark on these.
- Public docs, cited by URL: https://code.claude.com/docs/en/worktrees (the section on how isolation is enforced) and https://code.claude.com/docs/en/hooks (WorktreeCreate and WorktreeRemove). Where they and the types disagree, give both.
- `docs/worktrees.md`, whole, with its "Why the mod cuts its own" list.
- `docs/contracts.md`: "The git guard", "repo=here: the main checkout" and "Spawn and the queue".
- In `hooks/register.ts`: the block headed `part 5D: the git guard` with `bashCwd` and `branchOf`; `noteWrites` and `noteWriteEvent`; every call of `$.agent.spawn` and the spawn block the dispatch tool prints (search `subagent_type`); where the worktree is cut (search `worktree add`).
- `docs/spikes/MOD-430-findings.md` and `docs/spikes/MOD-436-findings.md`: what earlier spikes found about hooks reaching agents the mod spawns.

## Questions

1. What does the platform enforce for an agent it isolated in a worktree? From the public docs and the types: which tools are blocked when aimed at the main checkout (edits, Bash), how the target is decided, what the agent is told on a block, and which starts get it (the Agent tool with `isolation: "worktree"`, a workflow's `agent()`, `$.agent.spawn` with `isolation`, a session started in a worktree). Mark each point the sources do not settle `⚠ Unverified:`.
2. Does any of that apply to a folder the mod prepared? Today the worker is started with `cwd` set to a worktree the mod cut, with no `isolation`. Do the sources say a `cwd`-only agent gets the block? Does the engine notice that the `cwd` is a Git worktree of the session's repo?
3. The `vcs.isolate` route. If the mod started the worker with `isolation: "worktree"` and answered `vcs.isolate` with `{ path, vcs }` naming its own worktree: does the native block then cover the main checkout; what must the mod answer at `vcs.status` and `vcs.release`; does the engine ever remove or change the folder; what happens to the branch name and the base the mod chose; does a second attempt in the same worktree (a resume) raise the event again; and what do the "Experimental" marks put at risk. Say what `$.vcs.isolate` adds, if anything.
4. The classic route. Can a WorktreeCreate hook that returns the mod's path do the same, can a plugin's hooks module answer it, and how does it differ from question 3 for the Agent-tool spawn block the brain makes under `workerSpawn` brain?
5. What does the mod guard today, and what would the platform cover? One table, a row per protection: the git guard on guarded branches; the same switch's guard on `gh` writes; the write log (`noteWrites`); the scope and forbid check at verify time; the `repo=here` case with no worktree; anything in the reading above that notices a write outside the worker's worktree. Columns: what it stops, where it is (`path:line`), and whether the native block covers it fully, in part or not at all.
6. `docs/worktrees.md` gives five reasons the mod cuts its own worktrees. For each: does the route in question 3 or 4 keep the reason satisfied, break it, or make it moot?
7. Write the live probe for the brain to run as a dev mod, as numbered steps with what output means yes and what means no: (a) a worker started with `cwd` only tries an edit and a Bash write aimed at the main checkout; (b) the same with `isolation: "worktree"` and a `vcs.isolate` answer naming a worktree cut beforehand; (c) after (b), is the folder still there with its branch once the agent ends. The probe is written here and not run.
8. Should the mod hand main-checkout protection to the platform: the block already applies or one small answer makes it apply, so document it and shrink the guard (adopt); only for part of the guard, or only after the probe passes (adapt); or keep the mod's guard as it is (skip)? (verdict)

## Rules for this spike

- Read and cite only. Change no file except the findings file. Start no agent, cut no worktree and change no settings: the live probe is the brain's to run. Make no network call except web search and web fetch.
- What you see in the reference, the types, the public docs or the repo is an answer with a `path:line` or a URL. What you infer without a source is `⚠ Unverified:` followed by the reason.
- `## Decisions this implies` names the build cards to cut, one line each, in the order to run them, with the paths each would change and what the live probe must show first. If the verdict is skip, it says what would have to change in the platform for the answer to differ.

## Done when

- docs/spikes/MOD-503-findings.md answers the eight questions as the findings gate checks them, with question 8's verdict one of adopt, adapt or skip.
- No other file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - could not run the findings gate (the verifier runs it at my sha)
- Attempts: 2

## Review

Brain review (Opus 5.5): findings read by the brain, since the attempt-2 review covered only the two-line citation fix (attempt 1 was refuted on the findings gate before a review: Q7 cited nothing). Q1 quotes the public docs for the four isolation checks and which starts get them; the two facts the answer needs (a cwd-only worker, a copy answered through vcs.isolate) are flagged Unverified, not claimed. Verdict adapt is supported: add the platform block as a second layer only after the Q7 probe passes, keep the git guard, gh guard, write log and verify checks. The decisions are ordered probe first, then an option default off, a start-side card and a docs card; nothing shrinks before a live period. Reviewer misreport (one line said, two added with the blank) is trivial.
