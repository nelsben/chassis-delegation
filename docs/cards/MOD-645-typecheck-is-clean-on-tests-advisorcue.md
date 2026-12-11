---
id: MOD-645
title: Typecheck is clean on the engine tests under engine types 2.1.341
domain: mod
tier: standard
tier_reason: a type-only fix across the test files
status: merged
judged: 796084a8071894332486fb5883318a6498a6bd31
patch: 9a06b96848da664b281eb277c82f214c6ce11c66
issue: 999
fixes: []
scope: [tests/*.test.ts]
forbid: [tests/harness.ts, hooks/**, docs/**, README.md, CHANGELOG.md, .claude-plugin/**, bin/**]
red_test: node bin/typecheck.mjs .
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 4
---
## Why

With the engine types laid by Claude Code 2.1.341 on this machine, `node bin/typecheck.mjs .` fails on main with `tests/advisorcue.test.ts(154,22): error TS2589: Type instantiation is excessively deep and possibly infinite.`, at a `$.tool.call({ tool: CARD_TOOL, … } as never)` call. It was clean under the 2.1.332 types. The checker names one such site at a time: once a site is fixed, the next `$.tool.call(` site (or a helper call that takes `$`) shows the same error, so the fix runs across the test files. The typecheck gate is red for every card until it is fixed, so this card goes first.

## Tests

- The red run is the typecheck itself: run `node bin/typecheck.mjs .` before you change anything and save its output; it must show the TS2589 line. `bin/typecheck.mjs` picks the newest engine types it finds; check that its first line names 2.1.341 or newer, and say in the hand-back which version it named.
- Every changed test file must still pass as an engine test with the same tests and the same assertions: run the whole engine suite once at the end.

## Running the gates

`claude plugin test` takes a folder, not one file: run `node bin/typecheck.mjs .` for the red run, then the node suite, then the whole engine suite once at the end in the foreground (about 3 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in. The engine suite may show timeouts under machine load in files this card does not touch; name them in the hand-back with their file names and do not change those files.

## Decided

- Only the types change: type-only casts or annotations at the `$.tool.call(` sites, and at the helper calls that take `$`, across `tests/*.test.ts`, so TypeScript does not expand the whole engine tool-call type. No change to what any test does, its name or its assertions. `tests/harness.ts` is not edited.

## Left to you

Which annotation or cast. Say it in the hand-back as a `choice:` line, with why it stops the deep expansion.

## Not in this card

- Any file outside `tests/*.test.ts`: `tests/harness.ts` and `bin/typecheck.mjs` included.

## Done when

- `node bin/typecheck.mjs .` exits 0 with no error line, and its first line names engine types 2.1.341 or newer.
- Only `tests/*.test.ts` files change, `tests/harness.ts` not, and only in types: no test name, test body logic or assertion changes.
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node bin/typecheck.mjs .
- Red test: failed before the change (.delegation/MOD-645/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 13 s · verify pass reused at merge
- Gate node: pass · 3144 pass, 0 fail, 1689 skipped (engine tests: claude plugin test runs them) · 26 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.341 from .claude-plugin/types · 17 s · verify pass reused at merge
- Gate test: pass · 2805 pass, 0 fail, Ran 2805 tests across 158 files. [547.14s] · 9.1 min · verify pass reused at merge
- Test files changed: 67 (tests/adoptwait.test.ts, tests/advisorcue.test.ts, tests/advisorrule.test.ts, tests/agentmerge.test.ts, tests/automode.test.ts, tests/background.test.ts, tests/brain.test.ts, tests/brainseat.test.ts, +59 more)
- Attempts: 2

## Review

Brain review (Opus 5.5): the card first said one file; the checker names TS2589 one $.tool.call site at a time, so I widened scope to tests/*.test.ts and rewrote the card and brief to match (the first review's refute was my card text). The second reviewer normalised the diff: only the cast of $ to a minimal { tool: { call } } shape, `$ as never` on helper calls and three (c: string) annotations; no test name, body or assertion change; tests/harness.ts untouched. The red file was written by hand, but my own `node bin/typecheck.mjs .` on main reproduced TS2589 at tests/advisorcue.test.ts(154,22) with exit 2 under the 2.1.341 types. Gates green at 796084a (engine 2805 pass). Misreported counts only (67 files, not 66). Hygiene scan: only pre-existing strings in moved lines.
