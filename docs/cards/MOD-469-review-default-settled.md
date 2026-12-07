---
id: MOD-469
title: "The built-in review default becomes on: every consistent hand-back gets the read-only reviewer unless the repo file says otherwise"
domain: mod
tier: standard
tier_reason: a wide test edit across many files, so no cheaper draw on the first attempt
status: merged
issue: 668
scope: [hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, .claude-plugin/plugin.json, docs/configuration.md, docs/review-and-merge.md, CHANGELOG.md, tests/review.test.ts, tests/node/configtable.node.mjs, tests/*.test.ts, tests/node/*.node.mjs]
forbid: [hooks/register.ts, hooks/lib/review.ts, hooks/lib/tier.ts, hooks/lib/version.ts, hooks/templates/**, hooks/types/**, bin/**, README.md, docs/upgrading.md, .claude-plugin/types/**, docs/cards/**, docs/spikes/**, tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, tests/node/regsize.node.mjs, .chassis-delegation.json]
red_test: "tests/review.test.ts: mergeConfig({}, {}).review is 'on', and a settings layer that says off still gives 'on'"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

Issue #668. With `on-frontier`, only a frontier or premium card's consistent hand-back gets the second, read-only check. Most cards are economy or standard, so most hand-backs are never read against their diff by anyone but the main assistant. A trial ran `"review": "on"` in several repos to see whether reviews of the cheaper cards catch real defects at a cost worth paying. They did, so this card makes `on` the built-in default.

## Decided

The read (7 December 2026; reviews of economy and standard cards since 27 November, six repos):

| Repos | Reviews | Refuted a claim | A later attempt then passed | Reviewer usd | Worker usd | Share |
| --- | --- | --- | --- | --- | --- | --- |
| all six | 363 | 94 | 59 (1 in 6.2) | 9.35 | 214.93 | 4.4% |
| this repo | 115 | 25 | 15 (1 in 7.7) | 2.94 | 57.41 | 5.1% |
| the two other repos with 20 reviews or more | 232 | 63 | 39 (1 in 5.9) | 5.87 | 145.62 | 4.0% |

The test was: over at least 40 reviews, at least 1 in 20 refuted a claim that a later attempt fixed, and the reviewers cost under 15% of the workers. It holds on the total and in each repo with 20 reviews or more. So the built-in default becomes `on`.

The reviewer tier: every one of those reviews ran on an economy reviewer, 245 of 7,022 labelled lines misreported (3.5%); standard reviewers, on frontier cards, 31 of 590 (5.3%). Economy reviewers do not misreport more, so the reviewer tier rule does not change and nothing is pinned.

What exists (read first):

- In `hooks/lib/repoconfig.ts`: the `review` parse case (the `strict || v.trim() !== 'off'` test: `off` in `/config` means "not set here"), and the line `review: pick('review', 'on-frontier')`.
- The `review` row in `hooks/lib/configtable.ts` and in `docs/configuration.md`.
- The `review` entry of `userConfig` in `.claude-plugin/plugin.json`. Its `default` is `off` and stays `off`: that value is the "not set" mark.
- `docs/review-and-merge.md`, section `## Review`, down to `### What the review must check`.
- `tests/review.test.ts`: the test named `review defaults to on-frontier; the repo file and /config set it; /config off is unset but a repo-file off wins; a bad value is named and dropped`.

The change:

1. `hooks/lib/repoconfig.ts`: `review: pick('review', 'on')`. The parse case is unchanged: `off` in `/config` or the host settings still means "not set here", and `"review": "off"` in the repo file still turns it off. The doc comment that says `default on-frontier` says `default on`.
2. `hooks/lib/configtable.ts`: the `review` row's default becomes `'on'`.
3. `.claude-plugin/plugin.json`, the `review` description only: `else on-frontier` becomes `else on`. Nothing else in the file changes.
4. `docs/configuration.md`: the `review` row's default cell becomes `` `on` ``. Nothing else in the row changes.
5. `docs/review-and-merge.md`: in the table, `(default)` moves from the `on-frontier` row to the `on` row. The sentence that starts `The default is` becomes, up to its first semicolon, word for word:

~~~
The default is `on`. Set it in the repo file (`"review": "on-frontier"`), by `/delegation config review on-frontier` or in `/config`;
~~~

6. `CHANGELOG.md`, under `## Unreleased`, `### Changed`, word for word:

~~~
- **Every consistent hand-back gets the read-only reviewer by default.** The `review` default is now `on`, not `on-frontier`: in the trial, reviews of economy and standard cards caught defects at a cost worth paying. Set `"review": "on-frontier"` in the repo file for the old behaviour, or `"review": "off"` for none. (MOD-469, #668)
~~~

The tests:

- `tests/review.test.ts`: in the test named above, every `on-frontier` that is the expected default becomes `on`, and the test's name says `review defaults to on`. The red test's two assertions are added if they are not already there in that form. The lines that parse `{"review":"on-frontier"}` from a repo file keep `on-frontier`.
- `tests/node/configtable.node.mjs`: its `resolved` sample holds `review: 'on-frontier'`; change it only if the test fails because it reads the row's default.
- Every other test that fails for the new default. Many engine tests reach a consistent verdict on an economy or standard card without setting `review`, and expect `next=accept` (or no reviewer, no review block, no owed review row). With the new default they get `next=review`. Each keeps its meaning by pinning the old default: add `review: 'on-frontier'` to its options, or to the shared options constant its file uses. No assertion of such a test changes.
- How to find them: after the change in item 1, run the whole engine suite and the node suite and read the failures; searching `tests/*.test.ts` for `next=accept` and `next: 'accept'` finds most of them beforehand. A test that sets `review` itself, or writes `"review"` into a repo config file, is left alone.
- A test whose title says the default is `on-frontier` (one in `tests/hooks4-review.test.ts`) keeps its body; its title may be reworded to say `on`.

## Left to you

- Whether a file pins the old default in a shared options constant or test by test.
- The order of work; the hand-back lists every test file changed and how many tests in each gained the pin.

## Not in this card

- `.chassis-delegation.json`: this repo's file gets no `review` line; the default covers it.
- The reviewer tier rule (`reviewerTier` in `hooks/lib/tier.ts`), `reviewTier`, `reviewSpawn`, `reviewEffort` and the reviewer prompt.
- `docs/upgrading.md`: the release card carries the paragraph.
- `hooks/lib/review.ts` and `hooks/register.ts`: `reviewDue` already handles `on`.

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 2 minutes; give each engine call a timeout of 300000 ms) once for the red run, once after the change to list the failures, and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes: `mergeConfig({}, {}).review` is `on`, and a settings layer that says `off` still gives `on`.
- `hooks/lib/repoconfig.ts`, `hooks/lib/configtable.ts`, `.claude-plugin/plugin.json`, `docs/configuration.md`, `docs/review-and-merge.md` and `CHANGELOG.md` hold the changes given under Decided, and nothing else in those files changes.
- No engine or node test fails for the new default. Every test that needed it carries `review: 'on-frontier'` in its options and no changed assertion; the hand-back lists them by file with a count.
- No existing test is deleted, weakened or inverted. The only assertions that change are the expected default in the named test of `tests/review.test.ts` and, if it reads the default, the sample in `tests/node/configtable.node.mjs`. If a test can only pass by changing what it asserts, stop and send an amend that names the test and its file.
- `.chassis-delegation.json` is not changed.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/review.test.ts: mergeConfig({}, {}).review is 'on', and a settings layer that says off still gives 'on'
- Red test: failed before the change (.delegation/MOD-469/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2676 pass, 0 fail, 1503 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2620 pass, 0 fail, Ran 2620 tests across 143 files. [114.72s] · 1.9 min · verify pass reused at merge
- Test files changed: 11 (tests/hooks.test.ts, tests/hooks2-spend.test.ts, tests/hooks3-workers.test.ts, tests/hooks4-review.test.ts, tests/hooks4-store.test.ts, tests/hooks4-verdict.test.ts, tests/node/configtable.node.mjs, tests/patchid.test.ts, +3 more); tests added: 15
- Worker ran:
  - the full engine suite before any source change (red run) -> 1 fail, the named review default test
  - the full engine suite after the source change -> 17 fails, all `next=review` from the new default, all fixed by the pins
  - could not run `claude plugin test` on its own again after the title-only edit to `tests/hooks4-review.test.ts` before committing -> I re-ran the whole suite aft

## Review

Brain review (Fable 5.2): read every changed line at d4f6e26. The built-in review default is on in mergeConfig and in the config table; the manifest description, the configuration row, the review-and-merge table and sentence and the changelog entry are as the card gives them. The named default test in tests/review.test.ts now expects on (three lines of that one test); the node config-table sample follows the row's default; one title in tests/hooks4-review.test.ts was reworded. Every other test change is an added review: on-frontier option with no assertion changed: 17 test instances across eight files (the hand-back's table counted the five-case loop in tests/patchid.test.ts as one, which the reviewer marked misreported; the code is right). The repo's own trial config is untouched. Rows chosen from the 7 December 2026 read: 363 reviews of economy and standard cards, 94 refuted, 59 then fixed, reviewer spend 4.4% of worker spend. One Sonnet attempt; review 14 confirmed, 2 unverifiable, 1 misreported, none refuted. Gates: validate 0, node 2676, typecheck 0, engine 2620.
