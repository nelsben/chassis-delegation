---
id: MOD-445
title: "A gateMap key `<id>@win32`, `<id>@darwin` or `<id>@linux` replaces `<id>` on a host of that platform, and a drive-letter path (`C:\\…`) counts as absolute wherever a brief path or a brief's `repo=` is read"
domain: mod
tier: standard
status: merged
issue: 641
scope: [hooks/lib/brief.ts, hooks/lib/repoconfig.ts, hooks/lib/dispatch.ts, hooks/register.ts, docs/configuration.md, CHANGELOG.md, tests/node/*.mjs, tests/platform.test.ts, tests/brief.test.ts]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, hooks/templates/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/platform.node.mjs: findBriefPath('Your brief is the file C:\\\\w\\\\.delegation\\\\briefs\\\\T-1.brief.md.') returns the drive-letter path whole"
gate: validate, node, test, typecheck
budget: 3-attempts
spend: 10
---
## Why

Issue #641, from an adopter whose brain seat runs on Windows.

1. The verifier runs a gateMap command on the host. A repo whose tests are POSIX-only fails or skips them on Windows, so every card dispatched from that host is refuted on its gate. There is no way to give one gate id a different command per platform.
2. `findBriefPath` and `resolveBriefPath` in `hooks/lib/brief.ts` treat a path as absolute only when it starts with `/`. A brief path such as `C:\w\.delegation\briefs\T-1.brief.md` falls to the relative branch and is joined onto the session root, so the spawn records no attempt ("no attempt recorded" on three cards there).

## Before you start

Read in `hooks/lib/brief.ts`: `findBriefPath`, `briefHanded`, `resolveBriefPath`. Read in `hooks/lib/repoconfig.ts`: `stringMap` (the gateMap branch and the `_empty` check), `mergeConfig`. Read in `hooks/register.ts`: `readConfig` (where `gateMap` and `gateTemplates` are set from `eff.gateMap`), its four callers, `loadTarget`, `setupGateMap`, `engineVersionOnce` (the read-once pattern), and the session.start hook that loads the config. Read `hooks/lib/dispatch.ts` near the `findings: must be a path inside the repo` refusal. Read `tests/workerspawn.test.ts` for how an engine test answers `session.version`; answer `session.info` the same way. Look up `info: () => Promise<SessionInfo>` and `platform?:` in the engine types.

## Design

1. **Pure, `hooks/lib/repoconfig.ts`.**
   - `GATE_PLATFORMS = ['win32', 'darwin', 'linux'] as const`.
   - `platformOf(info)`: maps the engine's `platform` to one of these: `windows` → `win32`, `macos` → `darwin`, `linux` and `wsl` → `linux`; `unknown`, absent or anything else → `undefined`.
   - `gateMapFor(map, platform)`: returns a new map. Every key without `@` is copied. A key `<id>@<p>` with `p === platform` sets `<id>` to its command (it wins over a plain `<id>`, whichever order the keys are in, and it adds `<id>` when there is no plain one). Every other `@` key is left out. With `platform` undefined, every `@` key is left out. `_empty` is copied as is.
   - In `stringMap`, for `gateMap` only: a key with `@` whose part after the last `@` is not in `GATE_PLATFORMS`, or whose part before it is empty, is a config error, word for word `gateMap.<key><where>: unknown platform "<suffix>" (use win32, darwin or linux; ignored)`, and is left out. A `_empty` value that names a key with `@` is a config error in the existing `_empty` wording (it names no gate id usable on every host) and is ignored. The command check (`checkGateEntry`) applies to `@` keys as to any other.
   - Maps keep merging key by key across layers, so a `test@win32` in any layer reaches the merged map unchanged; `gateMapFor` runs on the merged map only.
2. **Where it applies, `hooks/register.ts`.**
   - A module variable holds the host platform, read once with `await $.session.info()` and `platformOf`, in the session.start hook before the first config load of that hook. A throw leaves it undefined and writes one debug line.
   - `readConfig` sets `gateMap` to `gateMapFor(eff.gateMap, <platform>)` and builds `gateTemplates` from that same resolved map. `loadTarget` resolves its `gateMap` the same way (before the detected-gate fallback, which stays as it is). `setupGateMap` resolves too.
   - Nothing else changes: `gateCommands`, the not-in-map warning, the verifier, merge gates, `_empty` and the `/delegation` gate map line read the resolved map, so on Windows a card's `test` runs the `test@win32` command and every row names it `test`.
3. **Pure, `hooks/lib/brief.ts`.**
   - `isAbsPath(p)`: `true` when `p` starts with `/` or matches `^[A-Za-z]:[\\/]`.
   - `findBriefPath`: the quoted, the plain absolute and the spaced patterns each accept a drive letter, `:` and `\` or `/` where they now accept the leading `/`. In the spaced pattern a space is never followed by `/` or `\`. A path may mix `\` and `/`. The relative fallback never returns a path that `isAbsPath` accepts (the absolute patterns are tried first).
   - `resolveBriefPath`: a path that `isAbsPath` accepts is returned unchanged; a `cwd` counts as usable when `isAbsPath` accepts it.
   - `briefHanded` needs no change; add a test that it accepts a drive-letter path, bare and in backticks.
4. **Other absolute checks.** In `hooks/register.ts`, every `startsWith('/')` that decides whether a brief path or a brief header's `repo=` value is absolute uses `isAbsPath` (at least `adoptRepo`, the `named0` repo key in the spawn decision, and the two `repo?.startsWith('/')` spreads after it; search `repo?.startsWith('/')` and `.repo` near `startsWith('/')`). The two `findings=` refusals (in `hooks/lib/dispatch.ts` and `register.ts`) also refuse a path `isAbsPath` accepts. Every other `startsWith('/')` stays. Name each site you changed in the hand-back.
5. **Docs, `docs/configuration.md`,** at the end of the `gateMap` row: ` A key \`<id>@win32\`, \`<id>@darwin\` or \`<id>@linux\` replaces \`<id>\` on a host of that platform (WSL counts as linux) and is left out on any other; a card names the plain id.`
6. **CHANGELOG.md:** under `## Unreleased`, `### Added`, after the existing bullets, word for word:

~~~
- **A gateMap key `<id>@win32`, `<id>@darwin` or `<id>@linux` replaces `<id>` on a host of that platform, so a Windows brain seat can run its own test command. A drive-letter brief path (`C:\…`) is now read as absolute.** (MOD-445, #641)
~~~

## Tests

- `tests/node/platform.node.mjs` (new), pure:
  - the red test;
  - `findBriefPath` with a quoted drive path holding a space, a backticked one, a mixed `C:/w\x\T-1.brief.md`, and a lower-case drive letter; a POSIX path is still found as today;
  - `resolveBriefPath` returns a drive path unchanged, and joins a relative path onto a drive-letter `cwd`;
  - `briefHanded` with a drive path, bare and in backticks;
  - `isAbsPath`: `/x`, `C:\x`, `c:/x` true; `C:x`, `x/y`, `~/x` false;
  - `platformOf` for each engine value, `unknown` and `undefined`;
  - `gateMapFor`: `{ test: 'a', 'test@win32': 'b' }` gives `{ test: 'b' }` for `win32` and `{ test: 'a' }` for `darwin` and for `undefined`; a lone `lint@linux` adds `lint` on `linux` only; `_empty` is kept;
  - `parseRepoConfig` with `test@win64` gives the exact error and leaves the key out; `_empty: "test@win32"` is an error.
- `tests/platform.test.ts` (new), engine: a repo config `{ "gateMap": { "test": "<a>", "test@win32": "<b>" } }` with `session.info` answering `platform: 'windows'`: the dispatch line for a card with `gate: test` names command `<b>`; with `platform: 'macos'` it names `<a>`; with `session.info` throwing it names `<a>`. Use commands the allowlist takes (`node --version` style); no home-folder path.
- Do not edit `tests/harness.ts`. Edit `tests/brief.test.ts` only if an existing test there breaks, and say why.

Run in the foreground only the new node file and `tests/platform.test.ts` (however the repo's lessons say to run one engine file; if a filter does not narrow the run, say so), and `node bin/typecheck.mjs .` (must exit 0). The verifier runs the full suites.

## Left to you

The module variable's name and where in the session.start hook it is read, as long as it is before that hook's first config load; how the three `findBriefPath` patterns are rewritten, within Design 3; the engine test's exact commands.

## Done when

On a host whose engine reports `windows`, a gateMap `test@win32` command runs wherever the card names `test`, and on any other host the plain `test` runs; an unknown suffix is a named config error. A drive-letter brief path is found whole in the spawn prompt, resolved as absolute and matched as handed, and a drive-letter `repo=` counts as another repo. POSIX behaviour is unchanged. All gates pass.

## Testing

- Planned: tests/node/platform.node.mjs: findBriefPath('Your brief is the file C:\\w\\.delegation\\briefs\\T-1.brief.md.') returns the drive-letter path whole
- Red test: failed before the change (.delegation/MOD-445/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2399 pass, 0 fail, 1284 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate test: pass · 2410 pass, 0 fail, Ran 2410 tests across 116 files. [155.73s] · 2.6 min · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 5 s · verify pass reused at merge
- Test files changed: 2 (tests/node/platform.node.mjs, tests/platform.test.ts); tests added: 16
- Worker ran:
  - `tests/platform.test.ts` alone, from a scratch copy of the repo holding only that test file, because `claude plugin test` has no file filter -> 3 pass.
  - `node tests/node/run.mjs tests/node/platform.node.mjs` -> 13 pass.

## Review

Brain review (Opus 5.5): read the whole diff. gateMapFor resolves `<id>@<platform>` keys once, at readConfig, loadTarget and setupGateMap, from a host platform read once from session.info (windows→win32, macos→darwin, linux and wsl→linux); an own-platform key overrides the plain one and other platforms' keys are dropped. An unknown suffix and an `_empty` naming an `@` key are named config errors. isAbsPath covers drive-letter brief paths, repo= and findings=. The card's own red test passed before the change (the old relative fallback returned a bare drive path whole); the worker's other red tests failed first, as the red file shows. Review: 18 confirmed, 0 refuted, 2 unverifiable. Accept.
