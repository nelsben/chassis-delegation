---
id: MOD-438
title: "The type-check gate uses the newest engine types it can find (the checkout's, the main checkout's, folders or files named in CHASSIS_TYPES, the single file the engine writes for the plugin-authoring skill) and prints the version and source it used"
domain: mod
tier: standard
status: merged
issue: 631
scope: [bin/typecheck.mjs, tests/node/typecheck.node.mjs, CHANGELOG.md]
forbid: [hooks/**, .claude-plugin/**, .chassis-delegation.json, docs/**, tests/harness.ts, tests/*.test.ts]
red_test: "tests/node/typecheck.node.mjs: with the main checkout's types at 2.1.287 and a plugin-authoring single file at 2.1.332, the plan picks the 2.1.332 file"
gate: validate, node, test, typecheck
budget: 2-attempts
spend: 8
---
## Why

`bin/typecheck.mjs` (MOD-434) uses the checkout's own `.claude-plugin/types`, else the main checkout's. The engine rewrites those only in a folder it loads the mod from, and the mod is not loaded from a development checkout, so the types there can be many engine versions old: in this repo they say 2.1.287 while the engine is 2.1.332. The gate then checks the code against an API that no longer matches the running engine, and nothing says so (#631). The engine also writes one up-to-date single-file copy of its types each time the plugin-authoring skill loads, under the engine's temp folder.

## Before you start

Read `bin/typecheck.mjs` and `tests/node/typecheck.node.mjs` in full. Read the first 110 lines of a plugin-authoring single file: they live at `/tmp/claude-<uid>/bundled-skills/<version>/<hash>/plugin-authoring/types/claude-code.d.ts` (`<uid>` is `process.getuid()`); `ls` that folder to see one. Its first line is `// Written by Claude Code <version>.`, the same first line as `<types folder>/claude-code/index.d.ts`. Lines 75 to 85 give the compiler options that fit a hooks module. Main type-checks clean against the 2.1.332 single file today (the brain ran it), so no source file needs to change.

## Design

1. **Candidates.** The script gathers these, in this order (the order breaks ties):
   a. the checkout's own `.claude-plugin/types` folder, when it holds `tsconfig.json` (kind `folder`);
   b. the main checkout's `.claude-plugin/types` folder, found as now, when it holds `tsconfig.json` (kind `folder`);
   c. each entry of the environment variable `CHASSIS_TYPES`, split on the platform's path-list separator (`path.delimiter`), empty entries skipped: an entry that ends in `.d.ts` and exists is kind `file`; any other entry that holds `tsconfig.json` is kind `folder`; an entry that is neither is skipped;
   d. every `/tmp/claude-<uid>/bundled-skills/*/*/plugin-authoring/types/claude-code.d.ts` that exists (kind `file`). Missing folders mean no candidates here, never an error. When `process.getuid` is not a function (Windows), there are none.
2. **Version.** A candidate's version comes from the first line of its declarations file (`<folder>/claude-code/index.d.ts` for a folder, the file itself for a file), matched by `/^\/\/ Written by Claude Code (\d+)\.(\d+)\.(\d+)\b/`. Versions compare numerically part by part. A candidate whose first line does not match has no version.
3. **The pick.** The candidate with the highest version wins; on equal versions, the earlier in the order above. A candidate with no version is picked only when none has one, and then the first such. No candidates at all: exit 2 with the existing no-types line, unchanged.
4. **The tsconfig.** For a folder: as now (`extends` its `tsconfig.json`, `include` the checkout's `hooks` and `tests`). For a file: no `extends`; `compilerOptions` exactly `{ target: 'es2023', lib: ['es2023'], types: [], module: 'esnext', moduleResolution: 'bundler', strict: true, noUncheckedIndexedAccess: true, noEmit: true, skipLibCheck: true, jsx: 'react', jsxFactory: 'h', jsxFragmentFactory: 'Fragment' }`, `files: [<the file>]`, and `include` the checkout's `hooks` and `tests`.
5. **The line it prints.** Before tsc runs, one line to stderr: `typecheck: engine types <version> from <path>` (the folder or file picked), or `typecheck: engine types of unknown version from <path>` when the pick has none. Nothing else new is printed.
6. **Pure and tested.** Gathering, versioning and picking take their file reads as arguments (for example `exists`, `firstLine`, and a function that lists the plugin-authoring files) so the node tests run with no real files, no environment and no tsc; `buildTsconfig` takes the picked candidate. Keep the script's entry-point guard and the existing exit-2 lines. The names and argument shapes are yours; the old `planTypes` may change shape, and its tests change with it.
7. **CHANGELOG.md:** add above `## 0.9.76 — 2026-11-28`, word for word:

~~~
## Unreleased

### Fixed

- **The type-check gate uses the newest engine types it can find (the checkout's, the main checkout's, the folders or files named in `CHASSIS_TYPES`, and the single file the engine writes for the plugin-authoring skill) and prints the version and source it used.** (MOD-438, #631)

~~~

## Tests

In `tests/node/typecheck.node.mjs`, keep the MOD-434 tests passing (rewritten for a new shape where needed) and add:

- the red test: the main checkout's folder at 2.1.287 and a plugin-authoring file at 2.1.332: the 2.1.332 file is picked;
- two candidates at the same version: the earlier in the order wins;
- versions compare numerically (2.1.332 beats 2.1.40; 2.10.0 beats 2.9.99);
- a `CHASSIS_TYPES` entry ending in `.d.ts` is a file, one holding `tsconfig.json` is a folder, an entry that is neither and an empty entry are skipped;
- a candidate whose first line does not match ranks below any versioned one, and is picked when it is the only one;
- the file-kind tsconfig equals the object in Design 4 exactly;
- the existing child-process test still exits 2 with the no-types line (run it with an environment holding no `CHASSIS_TYPES`, and make the plugin-authoring listing come up empty there, for example by passing the child an environment the script reads its temp root from only in tests, or by making the test not depend on that folder; your call, but the test must not pass or fail by what is on the machine).

Run only `node --no-warnings --import ./tests/node/register.mjs tests/node/typecheck.node.mjs` and `node bin/typecheck.mjs .` (it must exit 0 and print the new line) in the foreground; the verifier runs the full suite.

## Left to you

Function names and argument shapes; how the plugin-authoring files are listed (a `readdirSync` walk of the two wildcard levels is enough); how the child-process test is kept independent of the machine.

## Done when

`node bin/typecheck.mjs .` in a worker's worktree prints `typecheck: engine types <newest version on the machine> from <path>` and exits 0; the new and old node tests pass; CHANGELOG has the Unreleased entry word for word; nothing outside scope changes.

## Testing

- Planned: tests/node/typecheck.node.mjs: with the main checkout's types at 2.1.287 and a plugin-authoring single file at 2.1.332, the plan picks the 2.1.332 file
- Red test: failed before the change (.delegation/MOD-438/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 5 s · verify pass reused at merge
- Gate node: pass · 2357 pass, 0 fail, 1253 skipped (engine tests: claude plugin test runs them) · 13 s · verify pass reused at merge
- Gate test: pass · 2377 pass, 0 fail, Ran 2377 tests across 112 files. [162.80s] · 2.7 min · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Test files changed: 1 (tests/node/typecheck.node.mjs); tests added: 8
- Worker ran:
  - `node bin/typecheck.mjs .` -> picked the 2.1.332 plugin-authoring file, prints the new line, exits 0
  - `tests/node/run.mjs tests/node/typecheck.node.mjs` alone -> 12 pass

## Review

Brain review (Opus 5.5): read the full diff of bin/typecheck.mjs. Candidate order, numeric compare, tie-break and the unversioned rule match the card; the file-kind tsconfig matches the engine's own header options; the child test is kept independent of the machine through CHASSIS_TYPECHECK_TMP_ROOT. The reviewer's one misreport (four vs five kept MOD-434 tests) is a count in the hand-back, not a defect. Accept.
