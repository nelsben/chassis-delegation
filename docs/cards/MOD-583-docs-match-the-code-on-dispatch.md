---
id: MOD-583
title: Docs match the code on dispatch's own spawn, the local-target prepare, and the dashboardBand default
domain: mod
tier: economy
tier_reason: three word-for-word doc edits
status: merged
judged: 7eef1aa0560af466283ae201721f5203e5c19dfe
patch: e7d04342d13f08d8265c81a24230c430a60bd980
issue: 878
fixes: []
scope: [docs/contracts.md, docs/review-and-merge.md, docs/configuration.md]
forbid: [tests/**, hooks/**, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, docs/cards/**, docs/guide.md, CHANGELOG.md]
red_test: none
gate: validate, node
budget: 2-attempts
spend: 3
---
## Why

Three doc passages drifted from the code: contracts.md still says dispatch spawns nothing and a plugin-started subagent runs outside the plugin's hooks, review-and-merge.md misses that prepare removes the untracked card copy for a local target, and configuration.md gives dashboardBand's default as true where the manifest says false.

## Decided

Docs only. No code, test or CHANGELOG change.

1. `docs/contracts.md`, section `### Spawn and the queue`:
   - The sentence `` **Spawn.** `/dispatch` and the dispatch tool spawn nothing. Their result ends with the spawn block: `` becomes `` **Spawn.** With `workerSpawn: mod` (the default) on Claude Code 2.1.332 or later, dispatch starts a worktree worker itself and answers with the agent id; see [Configuration](configuration.md). Otherwise (`workerSpawn: brain`, repo=here, repo=none, a queued card, an older engine or a refused start) `/dispatch` and the dispatch tool spawn nothing, and their result ends with the spawn block: ``
   - The sentence `Because the brain made the call, the mod's hooks see the worker; a subagent a plugin starts itself runs outside that plugin's hooks.` becomes `The mod's hooks see the worker either way: when the brain makes the call, and when the mod starts the worker itself on Claude Code 2.1.332 or later.`
   - Keep the line breaks of the paragraph as they fall; rewrap only the changed paragraph's lines.
2. `docs/review-and-merge.md`: the paragraph that begins `When the target branch has no copy on origin, merge works on the local branch.` gains one last sentence: `Prepare also removes the untracked copy of the card from the main checkout, so the fast-forward does not stop on it.`
3. `docs/configuration.md`: in the `dashboardBand` row, the default cell `` `true` `` becomes `` `false` ``. Nothing else in the row changes.

## Tests

- None. `tests/node/docs.node.mjs` (links and anchors) passes unchanged; the one link added, `configuration.md`, resolves.

## Running the gates

Run `claude plugin validate .` and the node suite (`node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs`) in the foreground. The engine suite is not in this card's gate.

## Left to you

- Nothing. Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- Any other doc passage, `README.md`, `docs/upgrading.md`, `docs/guide.md`.

## Done when

- The body's Decided section holds word for word
- validate and the node suite pass

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 12 s · verify pass reused at merge
- Gate node: pass · 2842 pass, 0 fail, 1561 skipped (engine tests: claude plugin test runs them) · 25 s · verify pass reused at merge
- Test files changed: none

## Review

Brain review (Opus 5.5): three doc passages now match the code, word for word as carded: contracts.md Spawn (workerSpawn mod starts the worker on 2.1.332+, else the spawn block; the hooks see the worker either way), review-and-merge.md local-target prepare removes the untracked card copy (register.ts MOD-546 path), configuration.md dashboardBand default false as in the manifest. One Haiku attempt, $0.02; review 11 confirmed, 1 misreported (the choice line said the card was silent on wrapping when it was not; the work itself is right). Gates: validate 0, node 2842.
