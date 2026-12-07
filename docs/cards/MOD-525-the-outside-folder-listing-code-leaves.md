---
id: MOD-525
title: The outside-folder listing code leaves hooks/register.ts for hooks/lib/outside.ts and gains node tests
domain: mod
tier: standard
status: merged
issue: 752
scope: [hooks/register.ts, hooks/lib/outside.ts, tests/node/outside.node.mjs]
forbid: [hooks/lib/version.ts, README.md, CHANGELOG.md, docs/**, .claude-plugin/**, hooks/templates/**, hooks/types/**, bin/**, tests/harness.ts, tests/node/regsize.node.mjs, hooks/lib/regconst.ts, hooks/lib/regtypes.ts, hooks/lib/hosthelp.ts, hooks/lib/norepo.ts]
red_test: tests/node/outside.node.mjs: listRoot gives { root, entries: [] } for a root whose stat throws ENOENT
gate: validate, node, typecheck, test
budget: 3-attempts
spend: 10
---
## Why

hooks/register.ts must shrink (a node test caps it at 720,000 bytes). This is the fourth of five small moves: the code that lists the folders outside the repo before and after a run. Three of its functions call helpers that must stay in the main file, so they take those as one parameter; nothing a user can see changes.

## Decided

- A new file, `hooks/lib/outside.ts`, holds eight names that are in `hooks/register.ts` today, in the block headed "research cards, the folders outside the repo": the constants `OUTSIDE_MAX_ENTRIES` and `OUTSIDE_INLINE_MAX`, and the functions `listRoot`, `capListing`, `tmpDirOf`, `outsideFor`, `dropOutsideFile`, `recordOutside`.
- Each moves whole, with its leading comment and every comment inside it, word for word, and gains `export`.
- `listRoot`, `capListing`, `tmpDirOf` and the two constants move with no change at all.
- `outsideFor`, `dropOutsideFile` and `recordOutside` call three functions that stay in `hooks/register.ts` because they read or write that file's own state: `cardRepo`, `sessionRootOf` and `storeSet`. The new file declares
  `export type OutsideDeps = { cardRepo: (repo?: string) => Promise<string>; sessionRootOf: () => Promise<string>; storeSet: (key: string, value: unknown) => Promise<void> }` (the three do not take `$`: `claude plugin validate` refuses `$` passed to a function that arrives as a parameter)
  and the three functions take `d: OutsideDeps` as their second parameter, right after `$`: `outsideFor($, d, task, repo?, watched = [])`, `dropOutsideFile($, d, file)`, `recordOutside($, d, task, briefPath, reused, repo?)`. Inside them, `cardRepo($, repo)` becomes `d.cardRepo(repo)`, `sessionRootOf($)` becomes `d.sessionRootOf()`, `storeSet($, key, value)` becomes `d.storeSet(key, value)`, and `recordOutside` passes `d` on to `dropOutsideFile`. Nothing else in the bodies changes, and no call changes its place in the order.
- `hooks/register.ts` holds one module-level function, `const outsideDeps = ($: Host): OutsideDeps => ({ cardRepo: repo => cardRepo($, repo), sessionRootOf: () => sessionRootOf($), storeSet: (key, value) => storeSet($, key, value) })`, and passes `outsideDeps($)` at each call of the three functions (the file already hands a library function a closure over `$` this way, as in `p => readText($, p)`) (today: three calls of `outsideFor`, one of `dropOutsideFile`, one of `recordOutside`).
- The new file imports `storeGet`, `readText`, `exists`, `now`, `debug` and `isEnoent` from `./hosthelp`, `K` from `./regconst`, the type `Host` from `./regtypes`, and the rest (`RootListing`, `OutsideInput`, `OUTSIDE_WALK_CEILING`, `outsideRoots`, `outsideFilePath`, `isOutsideFile`, `briefContract`, `isAbsolute`) from the library files that export them today. It never imports `hooks/register.ts`.
- `statArtefact` sits in the middle of the block and stays in `hooks/register.ts`: it is not listing code. It keeps calling `isEnoent`, which `hooks/register.ts` already imports.
- A name drops out of one of the existing import lines of `hooks/register.ts` only when nothing in that file uses it any more.
- The library rule from the card before this one holds: the new file takes `$` as a parameter and passes it on, never stores it, and holds no module state.

## Left to you

- The order of the names in the new file and the wording of its header comment.
- The shape of the stand-in `$` in the node test (a plain object with `fs.stat`, `fs.list`, `clock.now` and whatever else the function under test calls).
- Which further cases the node test covers beyond the ones Done-when lists.

## Not in this card

- `cardRepo`, `sessionRootOf`, `storeSet` and `statArtefact` do not move.
- No listing rule changes: the caps, the watermark, the walk ceiling and every message text stay as they are.
- `hooks/lib/norepo.ts` is not touched, and nothing is moved into it.
- The constants file, the types file, the host-helpers file and the size test are not touched.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 90 seconds).

## Done when

- The red test passes. `tests/node/outside.node.mjs` also checks, each with a small stand-in object for the engine interface: `listRoot` of a root that is a file gives one entry with path ''; `listRoot` of a folder holding one file and one sub-folder with one file gives two entries with paths relative to the root; `listRoot` of a root whose stat throws another error gives `{ root, error }`; `capListing` cuts a listing of 201 entries to 200 and marks it `truncated: true`, and leaves a listing of 200 as it is; `outsideFor` with no task gives undefined; `tmpDirOf` gives '' when `env.get` throws.
- `hooks/lib/outside.ts` exports `OUTSIDE_MAX_ENTRIES`, `OUTSIDE_INLINE_MAX`, `listRoot`, `capListing`, `tmpDirOf`, `outsideFor`, `dropOutsideFile`, `recordOutside` and the type `OutsideDeps`. It does not import `hooks/register.ts`, and it declares no module-level `let` and no module-level Map or Set.
- `outsideFor`, `dropOutsideFile` and `recordOutside` take `d: OutsideDeps` as their second parameter, right after `$`, and call `d.cardRepo`, `d.sessionRootOf` and `d.storeSet`, without `$`, where they called `cardRepo`, `sessionRootOf` and `storeSet`. Every other line of the eight moved bodies is unchanged, and so is the order of the calls each makes.
- `hooks/register.ts` declares none of the eight names, imports them from `./lib/outside`, holds one module-level function that takes `$` and returns an `OutsideDeps` built from its own `cardRepo`, `sessionRootOf` and `storeSet`, and passes its result at every call of the three functions. `statArtefact`, `cardRepo`, `sessionRootOf` and `storeSet` stay in `hooks/register.ts`.
- No behaviour changes. No file under `tests/` changes except the new node test file.
- No existing test is deleted, weakened or inverted.
- `node bin/typecheck.mjs .` exits 0, and no `any`, `unknown` cast or `@ts-` comment is added to make it pass (the casts the moved code already holds move with it).
- The hand-back states the size of `hooks/register.ts` in bytes before and after. The expected fall is about 8,500 bytes.
- There is no CHANGELOG line: nothing a user can see changes.

## Testing

- Planned: tests/node/outside.node.mjs: listRoot gives { root, entries: [] } for a root whose stat throws ENOENT
- Red test: failed before the change (.delegation/MOD-525/red-2.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2523 pass, 0 fail, 1290 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2403 pass, 0 fail, Ran 2403 tests across 131 files. [89.44s] · 90 s · verify pass reused at merge
- Test files changed: 1 (tests/node/outside.node.mjs); tests added: 8
- Attempts: 2

## Review

Brain review (Fable 5.2): read the diff at 33dd972. Three files. The eight names moved word for word to hooks/lib/outside.ts; the file imports from the library files only, holds no module state and does not import the main file. The first attempt failed the gate because of the card, not the work: the card passed `$` to functions that arrive as a parameter, and `claude plugin validate` refuses that. The card and brief were corrected to the form the main file already uses elsewhere (closures over `$` built in the main file: `outsideDeps($)`), and the second attempt passed validate, node 2523, typecheck and engine 2403. Size 678,428 to 670,099 bytes (8,329 down). The one refuted row of the first two reviews was about the red file's number at a resume, not the code: the worker then ran the red test against the tree before the change and saved it as red-2.txt, with no tracked byte changed; the last review has 0 refuted. Its `misreported` row is the attempt number in a hand-back header.
