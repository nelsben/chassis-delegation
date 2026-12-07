---
id: MOD-581
title: The reload snapshot's declared type in hooks/types names waitSaid, and reloadstate.ts re-exports it instead of widening it
domain: mod
tier: economy
tier_reason: Two-line type move, fully specified
status: merged
judged: 25a823e9df26136bac5e233100df96f0b9c22544
patch: 27a0c1d1698437e5509d4e8688a7f6155b823ad9
issue: 874
fixes: []
scope: [hooks/types/index.d.ts, hooks/lib/reloadstate.ts]
forbid: [hooks/register.ts, tests/**, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/version.ts, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**, hooks/templates/**]
red_test: none
gate: validate, node, typecheck
budget: 2-attempts
spend: 3
---
## Why

The mod stores waitSaid in its reload snapshot but the type contract in hooks/types does not name it; reloadstate.ts widens the stored type instead (MOD-569 could not touch hooks/types). The contract should name every key the mod stores.

## Decided

1. In `hooks/types/index.d.ts`, the `ReloadSnapshot` type gains one last optional member, `waitSaid?: string[]`, with the comment `/** MOD-569: the workers whose wait was said in words (hooks/lib/reloadstate.ts). */` on the line above it.
2. In `hooks/lib/reloadstate.ts`, the import becomes `import type { ReloadSnapshot } from '../types'`, the line `export type ReloadSnapshot = StoredSnapshot & { waitSaid?: string[] }` and its MOD-569 comment above it are replaced by `export type { ReloadSnapshot }`, so `hooks/register.ts`'s import from `./lib/reloadstate` keeps working unchanged.
3. No other line changes. No behaviour changes.

## Docs and changelog

None. This is a type tidy with nothing an adopter sees; no CHANGELOG entry.

## Tests

- No test changes. `tests/node/reloadstate.node.mjs` and every other test pass unchanged.

## Running the gates

Run `claude plugin validate .`, the node suite and `node bin/typecheck.mjs .` in the foreground; the engine suite is not in this card's gate.

## Left to you

- Nothing. Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- Any other type in `hooks/types/index.d.ts`.

## Done when

- Every numbered point under Decided holds.
- Only hooks/types/index.d.ts and hooks/lib/reloadstate.ts change.
- validate, the node suite and the typecheck are green.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 2842 pass, 0 fail, 1560 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Test files changed: none
- Worker ran:
  - none beyond the gate

## Review

Brain review (Opus 5.5): hooks/types ReloadSnapshot gains waitSaid?: string[] as its last member with the MOD-569 comment; reloadstate.ts imports the type and re-exports it, the widening alias gone; register.ts unchanged. Two files, both in scope. One Haiku attempt; review 8 confirmed, 2 unverifiable (the worker's own run history), none refuted. Gates: validate 0, node 2842, typecheck 0.
