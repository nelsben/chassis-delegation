---
id: MOD-566
title: The reviewer's tier and effort are fixed and the reviewTier and reviewEffort options are removed
domain: mod
tier: standard
tier_reason: A removal with every place and every test named in the card; no design left
status: merged
judged: 640a69a75e6b27871467c8107f3f464eba9741ac
patch: 48461790012b4d9b542f0708285800599726a08c
issue: 844
fixes: []
scope: [.claude-plugin/plugin.json, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/lib/configcmd.ts, hooks/lib/repoconfig.ts, hooks/lib/tier.ts, hooks/lib/review.ts, hooks/register.ts, tests/options.test.ts, tests/effortcap.test.ts, tests/hooks4-review.test.ts, tests/review.test.ts, tests/repoconfig.test.ts, tests/configcmd.test.ts, docs/configuration.md, docs/review-and-merge.md, CHANGELOG.md]
forbid: [tests/harness.ts, tests/node/regsize.node.mjs, tests/tier.test.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/types/**, bin/**, hooks/templates/**, docs/cards/**]
red_test: node --test tests/node/configtable.node.mjs (fails once the two manifest entries are deleted and the table rows are still there)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

Step 1.9 of the build order fixes options that no adopter needs to turn. The reviewer always runs one tier below the worker's and steps at medium effort, which is what both options did when unset. Fewer options means a smaller manifest, a smaller config surface and less code in the review path.

## Decided

Read first: `reviewerTier`, `reviewEffortFor` and `effortText` in `hooks/lib/tier.ts`; `reviewerPick`, `ReviewPlanInput` and `reviewPlan` in `hooks/lib/review.ts`; `RETIRED_REPO_KEYS`, `REPO_KEYS` and the two parser cases in `hooks/lib/repoconfig.ts`; every line of `hooks/register.ts` that names `reviewTier`, `reviewEffort`, `reviewerPick`, `reviewEffortFor` or `effortText` (eleven lines).

1. **What is fixed.** The reviewer always runs one tier below the worker's, never below economy (what an unset `reviewTier` did). A reviewer always steps at `medium`, held to `maxEffort` (what an unset `reviewEffort` did). Nothing can change either.
2. **Both options leave** `.claude-plugin/plugin.json` (the two entries), `hooks/lib/configtable.ts` (the two rows), `hooks/lib/regtypes.ts` (the two fields), `hooks/lib/configcmd.ts` (the two `inEffect` cases) and `hooks/lib/repoconfig.ts` (the two fields in both types, both names in `REPO_KEYS`, the two parser cases, the two merge lines).
3. **The retired list.** `RETIRED_REPO_KEYS` gains `'reviewTier', 'reviewEffort'` at its end, in that order (seven names). A repo file that still sets either key, with any value, an empty string included, gets no error line and the value is ignored.
4. **`hooks/lib/tier.ts`.**
   - `reviewerTier(workerTier: Tier): Tier`: the `override` parameter and its line go.
   - `reviewEffortFor = (cap: Effort) => clampEffort(DEFAULT_REVIEW_EFFORT, cap)`. `DEFAULT_REVIEW_EFFORT` stays.
   - `effortText(table, cap = DEFAULT_MAX_EFFORT)`: the middle parameter goes; the line prints `review medium` from `DEFAULT_REVIEW_EFFORT`.
   - The source text for `review` becomes `"one tier below the reviewed worker's"`. The comments that name either option are corrected.
5. **`hooks/lib/review.ts`.** `ReviewPlanInput.override` goes. `reviewerPick(workerTier, tierMap, allowFable?)`.
6. **`hooks/register.ts`.** The two config-read lines go. The two `reviewEffortFor` calls take `cfg.maxEffort` alone. `effortText(cfg.effortByTier, cfg.maxEffort)`. The `/delegation` review line always says `reviewer one tier below the worker's` (the `reviewer at <tier>` branch goes). `reviewerPick(worker?.tier ?? reviewed?.tier ?? 'standard', cfg.tierMap, cfg.allowFable)`. The `override` line in the `reviewPlan({…})` call goes. The two comments that name an option are corrected.
7. **Three manifest descriptions that name the options** (in `.claude-plugin/plugin.json`), each changed by exactly this:
   - `maxEffort`: `effortByTier and reviewEffort are clamped to it` becomes `effortByTier and the reviewer's effort are clamped to it`.
   - `allowFable`: `a caller's model of fable, or reviewTier premium)` becomes `or a caller's model of fable)`.
   - `review`: `one tier below the worker's (see reviewTier), never edits` becomes `one tier below the worker's, never edits`.
8. **A reviewer can still reach fable** only through a `tierMap` entry of fable for its tier, under `allowFable`. That path does not change.

## Docs and changelog (word for word)

`docs/configuration.md`:

- The `reviewTier` row and the `reviewEffort` row are removed.
- `59 options` becomes `57 options` and `all 59 at their defaults` becomes `all 57 at their defaults`.
- In the `allowFable` row, ``a caller's `model` of fable, `reviewTier` `premium`)`` becomes ``a caller's `model` of fable)``.
- In the `maxEffort` row, `` `effortByTier` and `reviewEffort`. `` becomes `` `effortByTier` and the reviewer's `medium`. ``

`docs/review-and-merge.md`: the sentence `` `reviewTier` pins the reviewer's tier; unpinned, it is one below the worker's, economy at the floor. `` becomes:

~~~
The reviewer runs one tier below the worker's, economy at the floor, and steps at `medium` effort, held to `maxEffort`; `/delegation` shows `effort: … · review medium · cap high`.
~~~

`CHANGELOG.md`, under `## Unreleased`, `### Removed`, after the entries that are there:

~~~
- **The `reviewTier` and `reviewEffort` options are removed.** The reviewer runs one tier below the worker's, never below economy, and steps at `medium` effort held to `maxEffort`, as it did with both unset. A repo file that still sets either key gets no error line and the value is ignored; a name still set in the user options file is named there as `no such option`. A repo that pinned the reviewer's tier or effort now gets the built-in ones. (MOD-566, #844)
~~~

## Tests

Every test that names either option is listed here with what becomes of it. No other test is expected to change.

- `tests/options.test.ts`:
  - The cases `reviewEffort: high steps a reviewer at high` and `reviewTier: frontier puts the second checker on opus (one tier below a standard worker is haiku)` are deleted (their fields leave the manifest; `tests/node/configtable.node.mjs` allows no case for a field the manifest lacks).
  - In the case `allowFable: off rewrites fable to opus (card, caller, reviewer) …`, the line `await set($, 'reviewTier', 'premium')` becomes `await set($, 'tierMap', 'economy=fable')`. Every expectation of the case stays. If the two reviewer expectations (`w.spawns[2]`, `w.spawns[5]`) cannot hold by that route, delete the two reviewer spawns with their expectations, renumber the later indexes, change `(card, caller, reviewer)` in the title to `(card, caller)`, and say so in the hand-back.
- `tests/effortcap.test.ts`:
  - The two `effortText` lines of `the /delegation effort line shows the reviewer level and the cap` become `effortText(table, 'high')` with `… · review medium · cap high` and `effortText(table, 'max')` with `… · review medium · cap max`.
  - `a reviewer's step is rewritten to reviewEffort (medium by default)`: the title becomes `a reviewer's step is rewritten to medium`; its body stays.
  - `an empty reviewEffort keeps the engine default for a reviewer` is replaced by `a repo file that still sets reviewEffort and reviewTier changes nothing`: the repo file is `{ reviewEffort: 'max', reviewTier: 'frontier' }`, the step given `xhigh` comes out `[{ agentId: 'agent-r', effort: 'medium' }]`.
  - `a reviewEffort above the cap is clamped to it` is replaced by `the reviewer's medium is held to a lower cap`: no repo file, `{ options: { maxEffort: 'low' } }` as the test's second argument (as the `raising maxEffort to max` test in the same file does), the step given `xhigh` comes out `[{ agentId: 'agent-r', effort: 'low' }]`.
- `tests/hooks4-review.test.ts`: the test `reviewTier overrides the tier below the worker` is deleted. In the title `the reviewer runs where the worker ran and steps at reviewEffort (medium); …`, `steps at reviewEffort (medium)` becomes `steps at medium`; its body stays.
- `tests/review.test.ts`:
  - `the reviewer is one tier below the worker, the floor is economy, and reviewTier overrides`: the title loses `, and reviewTier overrides` (`…the worker and the floor is economy`); the two lines that pass a second argument to `reviewerTier` are deleted.
  - `the tier map decides the alias; reviewTier overrides the tier; fable is never spawned`: the title becomes `the tier map decides the alias; fable is never spawned`; the `plan({ override: 'frontier' })` line is deleted; `plan({ override: 'premium' })` becomes `plan({ tierMap: { ...TIER_MAP, economy: 'fable' } })` with the same two expectations (alias `opus`, tier `frontier`).
  - `MOD-269: reviewTier premium with allowFable on is fable at the premium tier; off it stays opus`: the title becomes `MOD-269: a tierMap entry of fable for the reviewer's tier is fable with allowFable on; off it stays opus`. `p` is `plan({ tierMap: { ...TIER_MAP, economy: 'fable' }, allowFable: true })`: alias `fable`, tier `economy`, `call.model` `fable`. The same map with `allowFable: false` gives alias `opus`. The last line becomes `plan({ workerTier: 'premium', allowFable: true }).alias` is `opus`.
  - `reviewTier defaults to none; a tier sets it; a word that is no tier is named and dropped` is deleted.
- `tests/repoconfig.test.ts`, the `MOD-519 (#743)` test: the repo file of the test also sets `reviewTier: 'frontier'` and `reviewEffort: ''`; `errors` stays `[]` and `config` stays `{ gateMap: { test: 'npm test' } }`; the list expectation ends `…, 'effortNudge', 'reviewTier', 'reviewEffort']`.
- `tests/configcmd.test.ts`:
  - `59` becomes `57` in the test title `all 59 at their defaults` and in the strings `59 options, 0 set` and `59 options, 3 set`.
  - `expect(await say($, 'reviewTier')).toContain('unused (review is off)')` becomes `expect(await say($, 'reviewTier')).toBe(unknownName('reviewTier', TABLE_FIELDS))`.
  - The lines `expect(shownValue('reviewTier', 'sonnet')).toBe('sonnet')` and `expect(inEffect('reviewTier', v({ review: 'on', reviewTier: '' }))).toBe('one tier below the worker')` are deleted.
- Unchanged and expected to pass: `tests/tier.test.ts` (its two one-argument `effortText` calls), `tests/effortcap.test.ts` line `expect(out).toContain('effort: economy low · standard medium · frontier high · review medium · cap high')`, `tests/hooks4-review.test.ts` (the rest), `tests/node/configtable.node.mjs`, every `tests/node/review*.node.mjs`.
- If a test not named here fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Whether the `'tier'` member of `Render` in `hooks/lib/configtable.ts` and its handling stay: no option uses it after this card. Remove it if type-check stays clean and no test pins it; say which you did.
- Code that handled a reviewer effort of `undefined` (the engine's default) and can no longer be reached: remove it where that is a line or two, leave it where removing it widens the diff.
- An import left unused by the removals goes.

## Not in this card

- `tierMap`, `allowFable`, `maxEffort`, `effortByTier`, `review`, `reviewSpawn`: unchanged.
- The upgrading notes (`docs/upgrading.md`): the release card writes them. `docs/upgrading.md` and `CHANGELOG.md` history below `## Unreleased` still name both options on purpose.

## Done when

- `reviewTier` and `reviewEffort` are named in no file under `hooks/`, in no entry of `.claude-plugin/plugin.json`, and in `docs/configuration.md` and `docs/review-and-merge.md` not at all, except the two names in `RETIRED_REPO_KEYS` in `hooks/lib/repoconfig.ts`. `CHANGELOG.md` names them only in the new entry and in history below `## Unreleased`; `docs/upgrading.md` is not touched.
- `RETIRED_REPO_KEYS` in `hooks/lib/repoconfig.ts` ends `'effortNudge', 'reviewTier', 'reviewEffort'`, and the `MOD-519 (#743)` test in `tests/repoconfig.test.ts` sets both keys in its repo file, expects no error line and pins the seven names.
- In `hooks/lib/tier.ts`, `reviewerTier` takes the worker's tier alone, `reviewEffortFor` takes the cap alone and `effortText` takes the table and the cap; in `hooks/lib/review.ts`, `reviewerPick` takes no override and `ReviewPlanInput` has no `override`.
- The `/delegation` review line in `hooks/register.ts` always says `reviewer one tier below the worker's`.
- The three manifest descriptions (`maxEffort`, `allowFable`, `review`) and the docs sentences read as the card's Decided point 7 and Docs section give them, word for word, and the `CHANGELOG.md` entry under `### Removed` is the card's, word for word.
- `docs/configuration.md` and `tests/configcmd.test.ts` say 57 where they said 59 (the option count).
- Each test the card's Tests section names is changed, replaced or deleted as it says, and no other existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after, which of the Left-to-you choices were taken, and whether the `allowFable` case kept its reviewer expectations.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: node --test tests/node/configtable.node.mjs (fails once the two manifest entries are deleted and the table rows are still there)
- Red test: failed before the change (.delegation/MOD-566/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2804 pass, 0 fail, 1553 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2674 pass, 0 fail, Ran 2674 tests across 150 files. [126.84s] · 2.1 min · verify pass reused at merge
- Test files changed: 6 (tests/configcmd.test.ts, tests/effortcap.test.ts, tests/hooks4-review.test.ts, tests/options.test.ts, tests/repoconfig.test.ts, tests/review.test.ts); tests added: 9
- Worker ran:
  - node suite -> 2804 pass, 0 fail
  - engine suite, first run -> 1 fail (the `allowFable` case above); after the fix, 2674 pass, 0 fail
  - the gate was not re-run for timeouts, since nothing timed out

## Review

Brain review (Fable 5.2): read the whole diff against the card. Both options are gone from the manifest, the table, the types, the config command and the repo-file parser; the two names join the retired repo keys; the tier and effort functions have the signatures the card gives; the three manifest descriptions, the docs sentences and the changelog entry are word for word. The worker took the card's named fallback in the allowFable options case (the reviewer spawns and their expectations are deleted, the title says card and caller): the engine-level route to a fable reviewer is now covered only by the pure plan test in tests/review.test.ts. The tier render kind was removed (no user left). Reviewer: 23 confirmed, 0 refuted, 3 unverifiable (runs that left no record). Gates pass at 640a69a; hooks/register.ts 706,782 to 706,461 bytes.
