---
id: MOD-526
title: The other-repo target code leaves hooks/register.ts for hooks/lib/targets.ts and gains node tests
domain: mod
tier: standard
status: merged
issue: 753
scope: [hooks/register.ts, hooks/lib/targets.ts, tests/node/targets.node.mjs]
forbid: [hooks/lib/version.ts, README.md, CHANGELOG.md, docs/**, .claude-plugin/**, hooks/templates/**, hooks/types/**, bin/**, tests/harness.ts, tests/node/regsize.node.mjs, tests/node/cut.node.mjs, hooks/lib/regconst.ts, hooks/lib/regtypes.ts, hooks/lib/hosthelp.ts, hooks/lib/outside.ts, hooks/lib/repoconfig.ts, hooks/lib/paths.ts, hooks/lib/setup.ts]
red_test: tests/node/targets.node.mjs: gateCommands gives a gate id's command from the target's gate map and leaves a one-off command as it is
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

hooks/register.ts must shrink (a node test caps it at 720,000 bytes). This is the last of five small moves: the code that reads another local repo as a card's target. Three of its functions read the session's settings or the host platform from the main file's own variables, so they take those values as parameters; nothing a user can see changes.

## Decided

- A new file, `hooks/lib/targets.ts`, holds nine functions that are in `hooks/register.ts` today, right after the `Target` type's old place: `resolveRepo`, `detectGateIn`, `loadTarget`, `reviewOptsFor`, `reviewNote`, `targetCardsDir`, `gateCommands`, `repoLine`, `oneOffGates`.
- Each moves whole, with its leading comment and every comment inside it, word for word, and gains `export`.
- `resolveRepo`, `detectGateIn`, `targetCardsDir`, `gateCommands`, `repoLine` and `oneOffGates` move with no change at all.
- Three of them read variables of `hooks/register.ts` and take the values as parameters instead:
  - `loadTarget($, path, platform)`. `platform` has the type of the main file's `hostPlatform` variable (`GatePlatform | undefined`) and is used where the body reads `hostPlatform` today (one place: the call of `gateMapFor`).
  - `reviewOptsFor($, session, platform, repo?)`. `session` is `{ review: ReviewMode; reviewSpawn: ReviewSpawnMode }` and takes the place of the local `session` object the body builds from `cfg` today; `platform` is passed on to `loadTarget`.
  - `reviewNote(t, session)`. `session` takes the place of each read of `cfg.review` and `cfg.reviewSpawn`.
- `hooks/register.ts` passes the values as they are at the moment of each call: `hostPlatform` for `platform`, and `{ review: cfg.review, reviewSpawn: cfg.reviewSpawn }` for `session`. It may hold one small local function that builds that object; it must build it at call time, never once at load, because both variables change while a session runs.
- `registerTaskRepo` and `adoptRepo` stay in `hooks/register.ts`: they write its `taskRepos` map, and a library file holds no state. They call the moved functions through the import.
- The new file imports `homeOf`, `exists`, `readText` and `debug` from `./hosthelp`, the types `Host` and `Target` from `./regtypes`, and the rest from the library files that export them today (`repoPathCheck`, `NOT_A_CHECKOUT`, `repoFolderName`, `sessionCardsFor`, `ROOT_MARKERS`, `detectGate`, `REPO_CONFIG_FILE`, `parseRepoConfig`, `mergeConfig`, `gateMapFor`, `reviewOptsOf`, `cardDirPath`, `gateCommandTemplates` and their types). It never imports `hooks/register.ts`.
- A name drops out of one of the existing import lines of `hooks/register.ts` only when nothing in that file uses it any more.
- `tests/node/cut.node.mjs` reads the text of `hooks/register.ts` and expects `setBounded(taskRepos, ` there. That line is in `registerTaskRepo`, which stays, so the test must pass unchanged; it is forbidden to edit.

## Left to you

- The order of the functions in the new file and the wording of its header comment.
- The name of the small local function in `hooks/register.ts` that builds the session's review settings, or whether to write the object out at the four call sites.
- The shape of the stand-in `$` in the node test.
- If moving one of the nine needs a change to any file other than `hooks/register.ts` and the two new files, leave that one function where it is and say so in the hand-back.

## Not in this card

- `registerTaskRepo`, `adoptRepo`, `taskRepos` and `hostPlatform` do not move.
- No rule changes: which gate is detected, which review settings win, and every message text stay as they are.
- The library files this code calls (`hooks/lib/repoconfig.ts`, `hooks/lib/paths.ts`, `hooks/lib/setup.ts`) are not touched.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 90 seconds).

## Done when

- The red test passes. `tests/node/targets.node.mjs` also checks: `repoLine` prints `config: none` and `gate: (none)` for a target with no config and no gate ids; `oneOffGates` returns nothing for an id that is in the target's gate map; and, each with a small stand-in object for the engine interface, `resolveRepo` gives an error when the folder has no `.git`, and `loadTarget` of a folder with no config file and no test markers gives `hasConfig: false`, `detected: false` and an empty gate map.
- `hooks/lib/targets.ts` exports `resolveRepo`, `detectGateIn`, `loadTarget`, `reviewOptsFor`, `reviewNote`, `targetCardsDir`, `gateCommands`, `repoLine` and `oneOffGates`. It does not import `hooks/register.ts`, and it declares no module-level `let` and no module-level Map or Set.
- `loadTarget` is `loadTarget($, path, platform)`: the third parameter takes the place of the main file's `hostPlatform` variable. `reviewOptsFor` is `reviewOptsFor($, session, platform, repo?)` and `reviewNote` is `reviewNote(t, session)`, where `session` is `{ review, reviewSpawn }` and takes the place of the reads of `cfg.review` and `cfg.reviewSpawn`. Every other line of the nine moved bodies is unchanged.
- `hooks/register.ts` declares none of the nine names, imports them from `./lib/targets`, and at each call passes `hostPlatform` and the session's `{ review: cfg.review, reviewSpawn: cfg.reviewSpawn }` as they are at the moment of the call. `registerTaskRepo` and `adoptRepo` stay in `hooks/register.ts`, and the text `setBounded(taskRepos, ` is still in it.
- No behaviour changes. No file under `tests/` changes except the new node test file.
- No existing test is deleted, weakened or inverted.
- `node bin/typecheck.mjs .` exits 0, and no `any`, `unknown` cast or `@ts-` comment is added to make it pass (the casts the moved code already holds move with it).
- The hand-back states the size of `hooks/register.ts` in bytes before and after. The expected fall is about 5,000 bytes.
- There is no CHANGELOG line: nothing a user can see changes.

## Testing

- Planned: tests/node/targets.node.mjs: gateCommands gives a gate id's command from the target's gate map and leaves a one-off command as it is
- Red test: failed before the change (.delegation/MOD-526/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2528 pass, 0 fail, 1290 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2403 pass, 0 fail, Ran 2403 tests across 131 files. [88.68s] · 89 s · verify pass reused at merge
- Test files changed: 1 (tests/node/targets.node.mjs); tests added: 5
- Worker ran:
  - node suite (full pure suite) -> 2528 pass, 0 fail
  - node bin/typecheck.mjs . -> exit 0
  - claude plugin validate -> Validation passed (it prints a README marketplace-line note; that note is pre-existing and not a gate failure)

## Review

Brain review (Fable 5.2): read the diff at af68dd9. Three files. The nine functions moved whole to hooks/lib/targets.ts with `export`; the file imports only library files, holds no module state and takes the host platform and the session's review settings as values. hooks/register.ts imports the names it still uses, builds the review settings at each call with `sessionReview()`, and passes `hostPlatform` at the five `loadTarget` sites, the three `reviewOptsFor` sites and the one `reviewNote` site. Size 670,099 to 665,312 bytes (4,787 down, as expected). The reviewer's two `misreported` rows are wording in the hand-back (the header comment is two lines, not three; the test stand-in's `exists` returns false and does not throw): the code is right and nothing has to change. Gates green: validate, node 2528, typecheck, engine 2403.
