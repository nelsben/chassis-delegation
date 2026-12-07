---
id: MOD-523
title: Twenty-seven shared types leave hooks/register.ts for hooks/lib/regtypes.ts, the host type among them
domain: mod
tier: standard
status: merged
issue: 749
scope: [hooks/register.ts, hooks/lib/regtypes.ts, tests/node/regtypes.node.mjs]
forbid: [hooks/lib/version.ts, README.md, CHANGELOG.md, docs/**, .claude-plugin/**, hooks/templates/**, hooks/types/**, bin/**, tests/harness.ts, tests/node/regsize.node.mjs, hooks/lib/regconst.ts]
red_test: tests/node/regtypes.node.mjs: hooks/lib/regtypes.ts exists and its text exports each of the 27 type names
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

hooks/register.ts is the mod's one large module and must shrink (a node test caps it at 720,000 bytes). This is the second of five small moves. It takes the shared type declarations out, about 18,000 bytes, and it puts the `Host` type in the library folder so that later moves of helper functions can name it without importing the main file. Nothing a user can see changes.

## Decided

- A new file, `hooks/lib/regtypes.ts`, holds these 27 module-level types that are in `hooks/register.ts` today: `Host`, `DebriefRecord`, `FrictionRecord`, `HereFields`, `IssueOneFields`, `ClassifierFields`, `HereRecord`, `SpawnRecord`, `Config`, `LoadedTemplates`, `RunOut`, `Target`, `HostLimit`, `Live`, `RecentRow`, `CostRecord`, `CardClassRecord`, `LedgerState`, `MergePrep`, `NotesRecord`, `LatestProposals`, `TaskRef`, `LookFor`, `Measured`, `VerdictNow`, `SpawnEvent`, `SpawnPlan`.
- Each moves whole, with its leading comment and every comment inside it, word for word, and gains `export`. No field is added, removed, renamed or retyped.
- `Host` is `EngineInterface` from `'claude-code'`. The new file imports it with `import type`, as `hooks/lib/pane.tsx` already imports engine types.
- The other types these 27 name (`Tier`, `Alias`, `AttemptRecord`, `Spend`, `LedgerRow` and the like) come from library files. The new file imports each from the library file that exports it, with `import type`. One of them, `LatestProposals`, uses `typeof parseProposals`: that is a type-only use of a library function and `import type` covers it.
- `LiveModel` stays in `hooks/register.ts`: it is built from a function that lives there, and a library file never imports the main file.
- `hooks/register.ts` imports the 27 names in one `import type { ... } from './lib/regtypes'` statement. A name drops out of one of its existing import lines only when nothing in the file uses it any more.
- The other module-level types in `hooks/register.ts` (about ten, each used by one group of functions) stay: they move later with their functions.

## Left to you

- The order of the types in the new file.
- If one of the 27 turns out to need a name that is defined in `hooks/register.ts` (a function, a constant or one of the types that stay), leave that one type where it is and say so in the hand-back. The red test then lists 26, and the hand-back says why.

## Not in this card

- No function or constant moves.
- No change to any type's shape.
- The constants file from the card before this one (`hooks/lib/regconst.ts`) and the size test are not touched.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 90 seconds).

## Done when

- The red test passes. `tests/node/regtypes.node.mjs` reads the text of the two files only: it checks that `hooks/lib/regtypes.ts` has an `export type` or `export interface` line for each of the 27 names, and that `hooks/register.ts` has no line starting with `type <name> ` or `interface <name> ` for any of them.
- `hooks/lib/regtypes.ts` holds types only: no function, no constant, no value export. It does not import `hooks/register.ts`. Every import in it is an `import type`.
- `hooks/register.ts` imports the 27 names from `./lib/regtypes` with `import type` and declares none of them. `LiveModel` stays in `hooks/register.ts`.
- `node bin/typecheck.mjs .` exits 0, and no `any`, `unknown` cast or `@ts-` comment is added to make it pass.
- No behaviour changes. No file under `tests/` changes except the new node test file.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. The expected fall is about 18,000 bytes.
- There is no CHANGELOG line: nothing a user can see changes.

## Testing

- Planned: tests/node/regtypes.node.mjs: hooks/lib/regtypes.ts exists and its text exports each of the 27 type names
- Red test: failed before the change (.delegation/MOD-523/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2503 pass, 0 fail, 1290 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2403 pass, 0 fail, Ran 2403 tests across 131 files. [92.04s] · 1.5 min · verify pass reused at merge
- Test files changed: 1 (tests/node/regtypes.node.mjs); tests added: 2
- Worker ran:
  - node suite before any source change (red run) -> 2 fail (the two new regtypes tests), all others pass
  - node suite after the change -> 2503 pass, 0 fail
  - identifier usage checked with the TypeScript compiler API (not regex) before pruning imports -> 19 import names dropped from register.ts, all unused there; no c

## Review

Brain review (Fable 5.2): read the diff at 7a77914. Three files. The 27 types moved word for word to hooks/lib/regtypes.ts with `export`; every import there is `import type`; the file does not import the main file. hooks/register.ts imports the 27 names in one statement and keeps `LiveModel`. Size 698,849 to 680,871 bytes (17,978 down, as expected). The reviewer's one `misreported` row is a count in the hand-back (20 import names pruned, not 19; four of them were unused before this card): the removals are right and nothing has to change. Gates green: validate, node 2503, typecheck, engine 2403.
