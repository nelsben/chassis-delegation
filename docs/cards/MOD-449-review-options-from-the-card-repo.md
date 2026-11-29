---
id: MOD-449
title: "A card dispatched into another repo uses that repo's own review and reviewSpawn when its config sets them, else the session's, and the dispatch names the settings when they differ from the session's"
domain: mod
tier: standard
status: merged
issue: 651
scope: [hooks/register.ts, hooks/lib/repoconfig.ts, docs/configuration.md, CHANGELOG.md, tests/node/*.mjs, tests/reviewrepo.test.ts]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, hooks/lib/review.ts, hooks/lib/reviewspawn.ts, hooks/templates/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/reviewrepo.node.mjs: reviewOptsOf takes review and reviewSpawn from the target's own settings when set, and the session's for each one the target leaves unset"
gate: validate, node, test, typecheck
budget: 3-attempts
spend: 10
---
## Why

Issue #651. A card dispatched with `repo=<another local checkout>` takes its gate map, domains, spend and card folder from that repo's `.chassis-delegation.json`. But `review` and `reviewSpawn` are read from `cfg`, the session's own repo config. An adopter set `"reviewSpawn": "mod"` in the other repo, and the verdict tool still handed back the reviewer's spawn block, with no note. docs/configuration.md lists both options with scope `repo`, which reads as the card's repo.

Brain decision: the card's repo wins. For a card that works in another repo, `review` and `reviewSpawn` come from that repo's config when it sets them; an option it does not set falls back to the session's value. `reviewTier` and every other review option are not part of this card and stay the session's.

## Before you start

Read in `hooks/register.ts`: the `Target` type, `loadTarget`, `registerTaskRepo` and `adoptRepo`; `reviewByMod` and its three callers; the verdict path that sets `review: reviewDue(cfg.review, spawn.tier) …` (search `reviewDue(cfg.review`); how a `SpawnRecord`'s `repo` is set for a card of another repo; and where `dispatchBody` prints the `repo:` line (`repoLine`) for such a card. Read `parseRepoConfig` and `mergeConfig` in `hooks/lib/repoconfig.ts`, and how `review` and `reviewSpawn` are parsed there. For an engine test with a second checkout, read the `repo=` set-up in `tests/dispatch.test.ts` or `tests/gatespawn.test.ts`.

## Design

1. **Pure, `hooks/lib/repoconfig.ts`.** Export `reviewOptsOf(target: { review?: ReviewMode; reviewSpawn?: ReviewSpawnMode }, session: { review: ReviewMode; reviewSpawn: ReviewSpawnMode }): { review: ReviewMode; reviewSpawn: ReviewSpawnMode }`. Each field is the target's when it is set, else the session's.
2. **The target's own values.** `Target` gains `review?` and `reviewSpawn?`. `loadTarget` sets each only when the repo's own parsed config has the key (a value the parse refuses counts as unset, with the parse's existing error line). With no config file, both are unset.
3. **Where they apply.** A spawn whose record names a repo (another checkout, not the session root) resolves its options with `reviewOptsOf`, from that repo's `Target` read through `loadTarget`. A read that fails falls back to the session's values and writes one debug line. A spawn with no repo, a `repo=here` card and a `repo=none` card use the session's values, as today. The resolved values replace `cfg.review` in the verdict's `reviewDue` call and `cfg.reviewSpawn` in `reviewByMod` for that spawn's verdict (give `reviewByMod` an optional mode argument; every caller without a spawn keeps `cfg.reviewSpawn`). The `/delegation` status line stays the session's.
4. **The dispatch note.** A real dispatch or a dry run of a card for another repo prints one line after the `repo:` line, only when either resolved value differs from the session's, word for word:

~~~
note: this card uses <folder name>'s review settings: review <a>, reviewSpawn <b> (this session's: review <c>, reviewSpawn <d>)
~~~

   `<folder name>` is the target's `name`.
5. **docs/configuration.md.** In the `review` row and the `reviewSpawn` row, append: ` For a card dispatched into another repo (\`repo=<path>\`), that repo's own value applies when its config sets one; else this session's.`
6. **CHANGELOG.md**, under `## Unreleased`, `### Fixed`, word for word:

~~~
- **A card dispatched into another repo uses that repo's own `review` and `reviewSpawn` when its config sets them, else the session's, and the dispatch says so when they differ.** (MOD-449, #651)
~~~

## Tests

- `tests/node/reviewrepo.node.mjs` (new), pure: the red test; both unset gives the session's; one set and one unset mixes.
- `tests/reviewrepo.test.ts` (new), engine: a second checkout whose config sets `"reviewSpawn": "mod"` while the session's is `brain`, engine version mocked at 2.1.332. Its card's dry run prints the note line. A consistent hand-back for that card starts the reviewer through the mod (the verdict tool's answer carries the reviewer row, not a reviewer spawn block). A second checkout with no config prints no note and keeps the session's behaviour.
- Do not edit `tests/harness.ts`. Use no home-folder path in a test.

Run in the foreground only the new node file and `tests/reviewrepo.test.ts` (`claude plugin test --file <file> <dir>` narrows the run), and `node bin/typecheck.mjs .` (must exit 0). The verifier runs the full suites.

## Left to you

How the resolved options reach the verdict path (a field on the spawn record or a read at verdict time); whether the target read is cached for the verdict; the test fixture's shape.

## Done when

For a card of another repo, the verdict path uses that repo's `review` and `reviewSpawn` where its config sets them and the session's otherwise; the dispatch prints the note only when they differ; a card of the session's own repo behaves as before; the two docs rows and the CHANGELOG line are in; all gates pass.

## Testing

- Planned: tests/node/reviewrepo.node.mjs: reviewOptsOf takes review and reviewSpawn from the target's own settings when set, and the session's for each one the target leaves unset
- Red test: failed before the change (.delegation/MOD-449/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 5 s · verify pass reused at merge
- Gate node: pass · 2414 pass, 0 fail, 1301 skipped (engine tests: claude plugin test runs them) · 12 s · verify pass reused at merge
- Gate test: pass · 2427 pass, 0 fail, Ran 2427 tests across 118 files. [159.69s] · 2.7 min · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 6 s · verify pass reused at merge
- Test files changed: 2 (tests/node/reviewrepo.node.mjs, tests/reviewrepo.test.ts); tests added: 8
- Worker ran:
  - `claude plugin test --file tests/reviewrepo.test.ts` -> 5 pass
  - engine suite run once in the foreground, it took 245 s and moved to the background after 180 s -> 2427 pass, 0 fail, no timeouts, so no re-run

## Review

Brain review (Opus 5.5): read the whole diff of register.ts, repoconfig.ts, configuration.md and CHANGELOG.md. reviewOptsOf takes each option from the card's repo when its config sets it, else the session's. loadTarget sets the two fields only when the repo file has the key. reviewOptsFor resolves from the spawn record's repo, falls back to the session's on a failed read with a debug line, and is used at the verdict's reviewDue, the reviewer-start check and the verdict tool's reviewByMod. The /delegation status line still shows the session's. The dispatch note prints after the repo: line only when a value differs, word for word as the card says. Nit, not a defect: the local reviewLine in dispatchBody shadows the imported quiet.ts reviewLine inside that block. Reviewer: 20 confirmed, 0 refuted, 2 unverifiable (the worker's own run logs). Accept.
