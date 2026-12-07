---
id: MOD-522
title: The shared constants leave hooks/register.ts for hooks/lib/regconst.ts, and a node test fails when the file passes 720,000 bytes
domain: mod
tier: standard
status: merged
issue: 748
scope: [hooks/register.ts, hooks/lib/regconst.ts, tests/node/regconst.node.mjs, tests/node/regsize.node.mjs]
forbid: [hooks/lib/version.ts, README.md, CHANGELOG.md, docs/**, .claude-plugin/**, hooks/templates/**, hooks/types/**, bin/**, tests/harness.ts, hooks/lib/taskkeys.ts]
red_test: tests/node/regconst.node.mjs: hooks/lib/regconst.ts exports K, and K.tasks('T-1') is 'delegation.tasks.T-1'
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

hooks/register.ts is about 707,000 bytes and the engine refuses a module over 1,048,576. This is the first of five small moves out of the file (constants, types, three helper groups), and it adds the test that stops the file growing back: from now on a card that would pass 720,000 bytes first moves code to the library folder. Nothing a user can see changes.

## Decided

- A new file, `hooks/lib/regconst.ts`, holds seven module-level constants that are in `hooks/register.ts` today: `PLUGIN`, `WORK_PANE`, `K`, `MIN_MS`, `HOUR_MS`, `OWED_KINDS`, `PATH_PROP`. Each moves with its leading comment, word for word, and is exported. Their values and types do not change (`as const` stays where it is).
- `K` calls `scopedId`. The new file imports it from `./taskkeys`. It imports nothing else and never imports `hooks/register.ts`: no library file does.
- `hooks/register.ts` imports the seven names from `./lib/regconst` in one import line and uses them as before. No other statement in it changes. A name drops out of one of its existing import lines only when nothing in the file uses it any more.
- `taskRepos` stays in `hooks/register.ts`: it is a map the mod writes to, and a library file holds no state. `SPEND` stays as well: it is passed to `$.state.set`, and `claude plugin validate` accepts a state reference only when its plugin and key are string literals written in the hooks module or in a const of that file. Every other constant stays too (`WORKERS`, `RELOAD`, `LAST_VERDICT`, `QUEUE`, `BRAIN`, `UPDATE_CHECK`, `DASH_PANE`, the caps and the time limits): later cards move them with the code that uses them.
- The size test is its own file, `tests/node/regsize.node.mjs`, with one test: it reads the size of `hooks/register.ts` and fails over 720,000 bytes. One comment line above it says that a card which would pass the size first moves code into `hooks/lib/`.
- The red test is its own file, `tests/node/regconst.node.mjs`. Other node tests show how a library file is imported (`await import('../../hooks/lib/<name>.ts')`) and how a test reads a file's text.

## Left to you

- The order of the seven constants in the new file.
- If a moved constant turns out to need a name that is defined in `hooks/register.ts` and is not `scopedId`, leave that one constant where it is and say so in the hand-back.

## Not in this card

- No type moves (the next card moves the shared types, with `Host`).
- No function moves.
- No change to what any constant holds.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then the whole engine suite once at the end in the foreground (about 90 seconds), and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. `tests/node/regconst.node.mjs` also checks `MIN_MS` is 60000, `HOUR_MS` is 3600000, `PLUGIN` is 'chassis-delegation', and that the text of `hooks/register.ts` has no line that starts with `const K = `.
- `hooks/lib/regconst.ts` exports exactly these seven names and no others: `PLUGIN`, `WORK_PANE`, `K`, `MIN_MS`, `HOUR_MS`, `OWED_KINDS`, `PATH_PROP`. Its only import is `scopedId` from `./taskkeys`. It does not import `hooks/register.ts`.
- `hooks/register.ts` no longer declares any of the seven names at module level and imports them from `./lib/regconst`. `taskRepos` and every other constant stay where they are.
- `tests/node/regsize.node.mjs` holds one test, "hooks/register.ts is at most 720,000 bytes", which reads the file's size and nothing else, and it passes.
- No behaviour changes. No file under `tests/` changes except the two new node test files, and, only if an existing test reads the text of `hooks/register.ts` and fails because a constant moved, the path that test reads; the hand-back names each such test.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. The expected fall is about 6,000 bytes.
- There is no CHANGELOG line: nothing a user can see changes.

## Testing

- Planned: tests/node/regconst.node.mjs: hooks/lib/regconst.ts exports K, and K.tasks('T-1') is 'delegation.tasks.T-1'
- Red test: failed before the change (.delegation/MOD-522/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2501 pass, 0 fail, 1290 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2403 pass, 0 fail, Ran 2403 tests across 131 files. [93.30s] · 1.6 min · verify pass reused at merge
- Test files changed: 2 (tests/node/regconst.node.mjs, tests/node/regsize.node.mjs); tests added: 6
- Worker ran:
  - `node bin/typecheck.mjs` on the worktree -> exit 0
  - the red run, with the module missing -> `ERR_MODULE_NOT_FOUND` for `hooks/lib/regconst.ts

## Review

Brain review (Fable 5.2): read the diff at b3d00ce. Seven constants move word for word to hooks/lib/regconst.ts with one import line in their place; the size test is added at 720,000 bytes; hooks/register.ts falls from 704,872 to 698,849 bytes. The card first named eight constants: SPEND cannot move, because the engine's validate accepts a state reference only as a literal in the hooks module, and the worker found that and left it. That was the card's error, not the work's: the card was corrected to seven and the attempt re-verified at the same sha (reviewer: 18 confirmed, 0 refuted; its 2 misreported rows are the hand-back describing the card as it read before the correction). Gates green: validate, node 2501, typecheck, engine 2403.
