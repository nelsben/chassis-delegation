---
id: MOD-584
title: The commit line after accept and setaside quotes the checkout and card paths where they need it
domain: mod
tier: economy
tier_reason: one function uses an existing quote helper, one node test
status: merged
judged: f7e7f67ae095d7cc491a1321e7ad931b7b379165
patch: 2e5f12ec8c8ba230bef4a925d722348ebb12998f
issue: 881
fixes: []
scope: [hooks/lib/waiting.ts, tests/node/waiting.node.mjs, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, hooks/lib/identity.ts, hooks/register.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, docs/cards/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck
budget: 2-attempts
spend: 3
---
## Why

The printed commit line puts paths in unquoted, so it does not run as printed where a path holds a space. shellQuote already exists in the mod; the line should use it.

## Decided

1. In `hooks/lib/waiting.ts`, `commitLine` passes the root and each card path through `shellQuote` from `hooks/lib/identity.ts` (import it; do not copy it). Each path is quoted on its own; the joined list stays space-separated. The commit message (`'cards: <ids> <word>'`) does not change.
2. A path `shellQuote` leaves plain prints exactly as today, so every existing expectation stays.
3. No other printed line changes.

## Docs and changelog (word for word)

`CHANGELOG.md`, under `## Unreleased`, under `### Fixed` (add the heading after any `### Added` section and before `### Changed` if it is missing):

~~~
- **The commit line after `accept` and `setaside` runs where a path holds a space.** The checkout and card paths are quoted where they need it. (MOD-584, #881)
~~~

## Tests

- `tests/node/waiting.node.mjs` (the red test is here), additions only, in the describe `MOD-558: cardEnded and commitLine`: `commitLine('/my repo', [{ id: 'T-4', rel: 'docs/my cards/T-4-x.md' }], 'accepted')` is exactly `commit: git -C '/my repo' add -- 'docs/my cards/T-4-x.md' && git -C '/my repo' commit -m 'cards: T-4 accepted' -- 'docs/my cards/T-4-x.md'`.
- Every other test passes unchanged; `tests/setaside.test.ts` and the two existing `commitLine` tests among them.

## Running the gates

Run `claude plugin validate .`, the node suite (`node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs`) for the red run and after, and `node bin/typecheck.mjs .`, all in the foreground. The engine suite is not in this card's gate.

## Left to you

- Nothing. Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- Any other printed command line.
- `hooks/register.ts`.

## Done when

- The body's Decided, Docs and changelog, and Tests sections hold, word for word where they say so
- validate, node and typecheck pass

## Review

Brain review (Opus 5.5): commitLine quotes the root and each card path through the existing shellQuote (imported, not copied); plain paths print as before, so the setaside engine tests hold; one node test added with the card's string; CHANGELOG Fixed entry word for word. One Haiku attempt, $0.02; review 13 confirmed, 1 unverifiable (the pre-change baseline count). Gates: validate 0, node 2848, typecheck 0.
