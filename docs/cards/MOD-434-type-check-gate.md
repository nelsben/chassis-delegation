---
id: MOD-434
title: "A type-check gate: bin/typecheck.mjs type-checks a checkout or a worker's worktree against the main checkout's engine types, the gate map gains typecheck, and main's three type errors in workpane.tsx are fixed"
domain: mod
tier: standard
status: merged
issue: 623
scope: [bin/typecheck.mjs, hooks/lib/workpane.tsx, .chassis-delegation.json, CHANGELOG.md, tests/node/*.mjs]
forbid: [hooks/register.ts, hooks/lib/review.ts, hooks/lib/reviewspawn.ts, hooks/lib/dispatch.ts, hooks/templates/**, .claude-plugin/**, docs/**, tests/harness.ts]
red_test: "tests/node/typecheck.node.mjs: the plan for a worktree without its own types points at the main checkout's types"
gate: validate, node, test
budget: 2-attempts
spend: 10
---
## Why

No gate type-checks the mod. On MOD-431 an option was read from the mod's config object without being declared or mapped into it; the feature did nothing, and every gate passed (#623). A worker cannot run `tsc` in its worktree: the engine lays its types (`.claude-plugin/types/`, git-ignored) only in a folder a session has opened, which is the main checkout, never a worktree. `tsc` 6.0.3 is now on PATH on this machine. Main also has three type errors against the current engine types, all in hooks/lib/workpane.tsx, so a gate would fail today.

## Before you start

Read `.claude-plugin/types/tsconfig.json` in the main checkout (the folder that `git rev-parse --path-format=absolute --git-common-dir` names, minus its last `/.git`); the repo root's `tsconfig.json` only extends it. Run `tsc -p <main checkout> --noEmit` once to see the three errors (workpane.tsx lines near 101 and 148). Read tests/node/run.mjs to see how node suites are found (`tests/node/*.node.mjs`) and tests/node/advisorreport.node.mjs for how a node test runs a bin script.

## Design

1. **bin/typecheck.mjs** (plain Node, no dependencies), run as `node bin/typecheck.mjs [<checkout>]`, the checkout defaulting to the current folder:
   a. The types folder: `<checkout>/.claude-plugin/types` when it holds `tsconfig.json`; else the main checkout's `.claude-plugin/types` (the main checkout found as in Before you start); else exit 2 with the one line `typecheck: no engine types: open this repo in a Claude Code session once so the engine lays .claude-plugin/types`.
   b. It writes a tsconfig in a fresh folder under the OS temp folder: `extends` the types folder's `tsconfig.json` (absolute path), and `include` the checkout's `hooks` and `tests` folders (absolute paths). Nothing else.
   c. It runs `tsc -p <that file> --noEmit` with output passed through, removes the temp folder, and exits with tsc's exit code. When `tsc` cannot be started (not on PATH), exit 2 with the one line `typecheck: tsc not found on PATH`.
   d. The logic that decides the types folder and builds the tsconfig object is a pure exported function, tested without running tsc; the file runs the check only when it is the entry point.
2. **.chassis-delegation.json:** `gateMap` gains `"typecheck": "node bin/typecheck.mjs {worktree}"`. In `briefExtra`, the sentence `Type-check with tsc 5.x if one is on PATH; there is no package.json.` becomes `Type-check with node bin/typecheck.mjs . (it must exit 0); there is no package.json.` Change nothing else in the file.
3. **hooks/lib/workpane.tsx:** fix the three errors so `node bin/typecheck.mjs .` exits 0. Rules: what is drawn on every surface stays exactly as it is; no `any`, no `@ts-ignore` or `@ts-expect-error`, no cast to `unknown` and back. Where a surface's element table lacks `Input` or `Select`, read them the way the file already reads `Svg` (present on some tables only). Where a function returns `null` for "draw nothing", give it a return type that says so and keep its callers drawing the same thing.
4. **CHANGELOG.md:** add, above `## 0.9.75 — 2026-11-28`, a `## Unreleased` section with two subsections, word for word:

~~~
## Unreleased

### Added

- **A type-check gate: `node bin/typecheck.mjs <checkout>` type-checks a checkout or a worker's worktree against the main checkout's engine types; this repo's gate map names it `typecheck`.** (MOD-434, #623)

### Fixed

- **With `reviewSpawn` set to `mod`, the line a verdict row carries in place of the reviewer's spawn block names `subtask=<subtask>` when the subtask is not `main`.** (MOD-433, #621)
~~~

## Tests

Node only, in a new tests/node/typecheck.node.mjs (red first), each test name starting `MOD-434 `:
- A checkout that holds its own `.claude-plugin/types/tsconfig.json` uses its own types.
- A checkout without them uses the main checkout's types.
- Neither: the plan says there are no types (the script's exit 2 case).
- The tsconfig object extends the types folder's tsconfig.json by absolute path and includes exactly the checkout's hooks and tests folders.
- Running the script with a folder that has no types and is not in a git repo (a fresh temp folder) exits 2 with the no-engine-types line.

## Left to you

How the main checkout is found inside the pure function (pass in what git answered, or a reader), and how the three workpane errors are fixed within the rules of Design 3.

## Done when

- `node bin/typecheck.mjs .` run in your worktree exits 0; say so in a `tested:` line with the command.
- The node tests above exist and pass; they failed before the change.
- .chassis-delegation.json, workpane.tsx and CHANGELOG.md change only as Design 2, 3 and 4 say.
- validate, node and test gates are green.

## Testing

- Planned: tests/node/typecheck.node.mjs: the plan for a worktree without its own types points at the main checkout's types
- Red test: failed before the change (.delegation/MOD-434/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 5 s · verify pass reused at merge
- Gate node: pass · 2344 pass, 0 fail, 1246 skipped (engine tests: claude plugin test runs them) · 13 s · verify pass reused at merge
- Gate test: pass · 2370 pass, 0 fail, Ran 2370 tests across 111 files. [168.09s] · 2.8 min · verify pass reused at merge
- Test files changed: 1 (tests/node/typecheck.node.mjs); tests added: 5
- Worker ran:
  - node bin/typecheck.mjs . (in the worktree) -> exit 0
  - node bin/typecheck.mjs . (main checkout, read-only) -> exit 2 with its three pre-existing errors, as before the chan
  - validate gate -> Validation passed
  - node suite -> 2344 pass, 0 fail
  - engine suite (claude plugin test, run in the background after the 180 s foreground timeout) -> 2370 pass, 0 fail, exit 0

## Review

Brain review (Opus 5.5): read the whole diff. bin/typecheck.mjs keeps its logic in two pure exported functions (planTypes, buildTsconfig) and runs tsc only as the entry point; it exits 2 with the card's two lines. The workpane.tsx fixes follow the engine types (only the mobile table lacks Input and Select), draw nothing new on any surface, and use no casts or ignores. The config and CHANGELOG change word for word as the card says. Ran `node bin/typecheck.mjs .` in the worktree by hand: exit 0. Reviewer: 9 confirmed, 0 refuted. The reviewer was started by the brain, not the mod: the worker's first hand-back came while its own engine suite was still running (no-report), and after the late hand-back turned the attempt consistent the mod-started reviewer never started; its stand-in line pointed back at the verdict tool. Carded as a follow-up.
