---
id: MOD-524
title: Thirteen fail-open engine-call helpers leave hooks/register.ts for hooks/lib/hosthelp.ts and gain node tests
domain: mod
tier: standard
status: merged
issue: 751
scope: [hooks/register.ts, hooks/lib/hosthelp.ts, tests/node/hosthelp.node.mjs, docs/internals.md]
forbid: [hooks/lib/version.ts, README.md, CHANGELOG.md, docs/upgrading.md, docs/cards/**, docs/spikes/**, .claude-plugin/**, hooks/templates/**, hooks/types/**, bin/**, tests/harness.ts, tests/node/regsize.node.mjs, hooks/lib/regconst.ts, hooks/lib/regtypes.ts]
red_test: tests/node/hosthelp.node.mjs: storeGet returns undefined when the stand-in's store.get throws
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

hooks/register.ts must shrink (a node test caps it at 720,000 bytes), and the two moves after this one need these helpers in the library folder first. This is the third of five small moves: the small helpers that wrap one engine call each and never throw. It is the first library file whose functions take the engine interface as a parameter, which also lets the node suite test them with a stand-in.

## Decided

- A new file, `hooks/lib/hosthelp.ts`, holds these thirteen functions that are in `hooks/register.ts` today: `appendRow`, `sha256Hex`, `homeDir`, `homeOf`, `debug`, `logDebug`, `storeGet`, `hhmm`, `readText`, `exists`, `now`, `okOut`, `isEnoent`.
- Each moves whole, with its leading comment, word for word, and gains `export`. No body changes: same calls, same order, same fall-back values. `homeDir` and `homeOf` have the same body today; both move and both stay (merging them is not this card).
- The new file imports `PLUGIN` from `./regconst` (used by `debug`) and, with `import type`, `Host` and `RunOut` from `./regtypes`. It imports nothing else and never imports `hooks/register.ts`.
- `storeSet` and `storeSetOk` stay in `hooks/register.ts`: they write the module's own state (the records cache and the write counters), and a library file holds no state.
- `hooks/register.ts` imports the thirteen names in one `import { ... } from './lib/hosthelp'` statement. Every call site keeps its text.
- This is the first library file whose functions take the engine interface (`$`) as a parameter. The rule from now on: a library file may take `$` as a parameter and pass it on; it never stores it and it holds no module state. `docs/internals.md` says so in the one row this card rewrites.
- The node test builds a stand-in for `$` as a plain object with only the nouns the helper under test calls (for example `{ store: { get: async () => { throw new Error('x') } } }`), cast as the test needs. No test harness file is used or changed.
- `tests/node/runpath.node.mjs` counts the `$.process.run(` calls in `hooks/register.ts`; none of the thirteen makes that call, so that test is not affected and must still pass unchanged.

- No library file calls the engine interface today, so this card is the first to find out whether `claude plugin validate` accepts that. Move `storeGet` alone first and run `claude plugin validate .`. If it refuses an engine call made in a library file, undo the move, commit nothing, and end with one line, `[[pause v=1 task=MOD-524 reason=<validate's message, cut to one line>]]`. If it passes, move the other twelve. (The card before the last found one such rule: a `$.state` reference must be a literal in the hooks module. None of the thirteen passes a state reference.)

## Left to you

- The order of the functions in the new file and the wording of its header comment.
- Which further cases the node test covers beyond the ones Done-when lists.
- If one of the thirteen turns out to read or write a module-level variable of `hooks/register.ts`, leave that one where it is and say so in the hand-back.

## Not in this card

- No other function moves: not `run`, not `storeSet`, not the listing code that calls these helpers (that is the next card).
- No call site is reworded, and `homeDir` and `homeOf` are not merged.
- The constants file, the types file and the size test from the cards before this one are not touched.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 90 seconds).

## Done when

- The red test passes. `tests/node/hosthelp.node.mjs` also checks, each with a small stand-in object for the engine interface: `readText` returns undefined when `fs.read` throws; `exists` returns false when `fs.exists` throws; `now` returns a number when `clock.now` throws; `homeDir` returns '' when `env.get` throws; `okOut` returns the output only for a run that is ok with exit code 0; `isEnoent` is true for an error whose text holds ENOENT; `hhmm` of a time gives two digits, a colon and two digits.
- `hooks/lib/hosthelp.ts` exports exactly these thirteen names: `appendRow`, `sha256Hex`, `homeDir`, `homeOf`, `debug`, `logDebug`, `storeGet`, `hhmm`, `readText`, `exists`, `now`, `okOut`, `isEnoent`. It imports `PLUGIN` from `./regconst` and the types `Host` and `RunOut` from `./regtypes`, and it does not import `hooks/register.ts`.
- `hooks/register.ts` declares none of the thirteen names and imports them from `./lib/hosthelp`. `storeSet` and `storeSetOk` stay in `hooks/register.ts`.
- In `docs/internals.md`, the table row for `hooks/lib/*.ts` that says "pure code, no `$`" now says that the library files are pure code, except that a few take the engine interface as a parameter and pass it on (never stored, no module state), and it names `hooks/lib/hosthelp.ts` as the first. No other line of that file changes.
- No behaviour changes. No file under `tests/` changes except the new node test file, and, only if an existing test reads the text of `hooks/register.ts` and fails because a helper moved, the path that test reads; the hand-back names each such test.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. The expected fall is about 2,500 bytes.
- There is no CHANGELOG line: nothing a user can see changes.

## Testing

- Planned: tests/node/hosthelp.node.mjs: storeGet returns undefined when the stand-in's store.get throws
- Red test: failed before the change (.delegation/MOD-524/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2515 pass, 0 fail, 1290 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2403 pass, 0 fail, Ran 2403 tests across 131 files. [91.42s] · 1.5 min · verify pass reused at merge
- Test files changed: 1 (tests/node/hosthelp.node.mjs); tests added: 12
- Worker ran:
  - node --import ./tests/node/register.mjs tests/node/run.mjs (full pure suite) -> 2515 pass, 0 fail.
  - claude plugin test on the worktree (engine suite) -> 2403 pass, 0 fail, 131 files.
  - claude plugin validate after the storeGet-only move -> passed; after the full move -> passed.
  - node bin/typecheck.mjs . -> exit 0.

## Review

Brain review (Fable 5.2): read the diff at 8b3212c. Four files. The thirteen helpers moved whole to hooks/lib/hosthelp.ts with `export`; the file imports `PLUGIN` and two types and never the main file. `claude plugin validate` accepts engine calls made in a library file that takes the interface as a parameter (the card's first step tested this before the other twelve moved). hooks/register.ts imports the thirteen in one statement and keeps `storeSet` and `storeSetOk`. docs/internals.md: the one row, as the card says. Size 680,871 to 678,428 bytes (2,443 down, as expected). One reviewer row unverifiable (which tree the first validate ran on); the final validate at the head is in the gate record. Gates green: validate, node 2515, typecheck, engine 2403.
