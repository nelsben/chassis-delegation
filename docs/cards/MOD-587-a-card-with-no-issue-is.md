---
id: MOD-587
title: A card with no issue is refused in a strict repo; issueLink and issueMatch leave
domain: mod
tier: standard
tier_reason: every decision is in the card; one change of meaning across config, card tool and dispatch
status: merged
judged: 1d8b8ebaac6842dbc3f48d6d00ffe5ed5c351717
patch: 20f4fea1379ada727e6a61f6bd6f79827bbf0137
issue: 887
fixes: []
scope: [hooks/lib/issuematch.ts, hooks/lib/repoconfig.ts, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/register.ts, .claude-plugin/plugin.json, .chassis-delegation.json, tests/node/issuelink.node.mjs, tests/node/issuematch.node.mjs, tests/node/nogatecap.node.mjs, tests/issuematch.test.ts, tests/repoconfig.test.ts, tests/options.test.ts, tests/configcmd.test.ts, docs/configuration.md, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, docs/spikes/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

The first rule that is tighter in a strict repo. Two options decide today what happens to a card that names no issue; the repo's strict or loose setting replaces both, and this repo becomes strict.

## Decided

Read first: `hooks/lib/issuematch.ts` (all of it); `hooks/lib/rules.ts` (`repoRules`); in `hooks/lib/repoconfig.ts`, `REPO_KEYS`, `RETIRED_REPO_KEYS`, `RepoConfig`, `Effective`, the `issueMatch` and `issueLink` cases of `layerOf`, and `mergeConfig`; `Config` in `hooks/lib/regtypes.ts`; in `hooks/register.ts`, where `cfg` is built from the effective config (it copies `issueMatch` and `issueLink`), `plannedFor`, the MOD-287 and MOD-359 blocks in dispatch and in the card tool's run, and the `ISSUE_LINK_HINT` push after the cards are written; the `issueMatch` and `issueLink` rows in `hooks/lib/configtable.ts` and `.claude-plugin/plugin.json`; `tests/issuematch.test.ts` (its `cardRun` and `linkWorld` helpers), `tests/node/issuelink.node.mjs`, `tests/node/issuematch.node.mjs`, `tests/options.test.ts` (the two option tests) and `tests/configcmd.test.ts` (the two count strings).

1. **Strict refuses.** In a strict repo (`repoRules` of the session repo's config answers `strict`), the card tool and dispatch refuse a card that names no issue. This is today's `issueLink: require`: the same exemptions (`issueLinkExempt`), the same lanes refusal, not on a replay.
2. **Loose notes.** In a loose repo the card is written or dispatched with the one note, as under today's `hint`, and, as today, no note when a planned task matched (its lines already say which issue to pass).
3. **The planned-task lines in both.** The match always runs as under today's `suggest`: `plannedFor` loses its `off` test. In a strict repo, when planned tasks overlap a card with no issue, the refusal is the refusal line, then each candidate's suggestion line (the line the card tool prints today under `suggest`), each on its own line, in the order the match gives. A strict repo refuses a card whose only candidate is closed with the refusal line alone (a closed candidate is never a candidate).
4. **What leaves.** The `issueMatch` `require` refusal and its two branches (dispatch and the card tool), `refusalLine`, `ISSUE_MATCH_MODES`, `IssueMatchMode`, `issueMatchOf`, `issueLinkOf` and the `off` mode. `ISSUE_LINK_MODES` becomes `['hint', 'require']`. `issueLinkCheck` keeps its shape; each caller passes `require` where `repoRules` answers `strict` and `hint` where it answers `loose`. Whether its mode type keeps its name is yours.
5. **`Config` gains the setting.** `Config` in `hooks/lib/regtypes.ts` loses `issueMatch` and `issueLink` and gains `rules: Rules` (from `hooks/lib/rules.ts`), copied from the effective config where `cfg` is built; the callers read it through `repoRules`.
6. **The three texts lose the option's name.**
   - note: `note: this card names no issue; pass issue: <n> so the Work view lists it under its parent (file one with the land tool)`
   - refusal: `this card names no issue and this repo is strict; file one with the land tool and pass issue: <n>`
   - lanes: `lanes cannot name an issue and this repo is strict; cut one card per issue with issue: <n>`

   The prefixes stay as today (`card refused: `, `/dispatch <id>: refused — `).
7. **The options leave** the manifest (`.claude-plugin/plugin.json`, 51 options to 49), the config table, `REPO_KEYS`, `RepoConfig` and `Effective`.
8. **A repo file that still holds them.**
   - `issueMatch` joins the end of `RETIRED_REPO_KEYS` and is skipped with no line.
   - `issueLink` does not join that list. It keeps a `case` in `layerOf` that sets nothing. For the value `require` (trimmed, any case) in a file that does not also hold `"rules": "strict"`, and only in the repo file's layer (`layerOf`'s own `strict` parameter true), it adds the one line `issueLink: this option has left; this repo refused a card with no issue and now does so only when it is strict: /delegation setup --strict (ignored)`. Any other value, and `require` beside `"rules": "strict"`, gives no line.
   - `issueLink: require` is not read as strict.
9. **A person's own options file** that still sets either gets the line every removed option gets, `<name>: no such option (ignored)`, from the existing check.
10. **The mod's own repo file.** In `.chassis-delegation.json`, the `"_issueLink"` note and `"issueLink": "require"` go, and in their place `"_rules": "Strict: a card with no issue is refused (a release card, a repo none card and a card whose whole scope is outside the repo apart); docs/guide.md, Strict and loose, lists every rule."` and `"rules": "strict"` arrive. No other key changes.
11. **No check at merge.** The dispatch refusal is what stops a card with no issue from landing; a card dispatched while the repo was loose lands after it is made strict.
12. **Bytes.** `hooks/register.ts` must end smaller than it starts.

## Docs and changelog (word for word)

`docs/configuration.md`: the `issueMatch` and `issueLink` rows are deleted.

`docs/guide.md`:

- In `## Strict and loose`, `A strict repo adds rules one at a time, each listed here as it arrives. None yet.` becomes:

~~~
A strict repo adds rules one at a time, each listed here as it arrives:

- **A card names its issue.** The `card` tool and `/dispatch` refuse a card with no `issue:`; a release card, a `repo: none` card and a card whose whole scope sits outside the repo are exempt. The planned tasks that overlap the card's scope are listed under the refusal. A loose repo writes the card with one note instead.
~~~

- In the commands table row for `/delegation setup`, `` `/delegation setup [--strict|--loose] [path]` `` becomes `` `/delegation setup [--strict\|--loose] [path]` `` (a pipe inside a table cell must be escaped, even in a code span).
- In the Work section, `A card with no \`issue:\` is listed under \`No epic\`; the \`issueLink\` option says so when the card is cut.` becomes `A card with no \`issue:\` is listed under \`No epic\`; the \`card\` tool says so when the card is cut.`
- In the planned-task paragraph (it begins `A card cut with no \`issue:\` is matched against the planned tasks`), the last sentence, from `The \`issueMatch\` option sets this:` to the end of the paragraph, becomes `In a strict repo the same lines follow the refusal of a card with no issue.`
- In step 5 of the adopting list (`**Cut every card from its issue.**`), the two sentences from `With \`/delegation config issueMatch require\`` to the end of the step become `In a strict repo a card with no \`issue:\` is refused (see Strict and loose).`

`CHANGELOG.md`, under `## Unreleased`, under `### Changed` (add the heading after `### Added` if it is missing):

~~~
- **A card with no issue is refused in a strict repo, and the `issueLink` and `issueMatch` options are removed.** A strict repo (`"rules": "strict"` in the repo file) refuses a card that names no issue at the card tool and at dispatch, with the exemptions `issueLink: require` had, and lists the overlapping planned tasks under the refusal. A loose repo adds one note and goes on. Planned-task suggestions are printed in both. `issueLink: off` and `issueMatch: require` have no replacement. A repo file that still says `"issueLink": "require"` is not read as strict; the mod says so in one line. This repo is now strict. (MOD-587, #887)
~~~

## Tests

- `tests/node/issuelink.node.mjs` (the red test is here): the three new texts; `ISSUE_LINK_MODES` is `['hint', 'require']`; no `off` case.
- `tests/issuematch.test.ts`:
  - The MOD-359 describe: `linkWorld`'s repo-file fixture takes `"rules": "strict"` where it took `"issueLink": "require"` (and nothing where it took nothing); `HINT` and `REFUSAL` hold the new texts; the lanes expectation holds the new lanes text. The tests are otherwise as they are.
  - The two `issueMatch: 'require'` tests (about lines 32 and 92) and `cardRun`'s `require` argument are rewritten for a strict repo (`"rules": "strict"` in the fixture): the card with an open overlapping planned task is refused with exactly `card refused: <refusal>` then `\n` then the candidate's suggestion line, and writes nothing; the card whose only candidate is closed is refused with exactly `card refused: <refusal>`. Rename both tests to say strict.
  - New: a strict repo where a planned task overlaps, at dispatch's dry run: refused, the refusal line then the suggestion line.
- `tests/node/issuematch.node.mjs`: the `refusalLine` and mode-list cases go.
- `tests/repoconfig.test.ts`, the existing `RETIRED_REPO_KEYS` expectation (line 47) gains `'issueMatch'` at the end; additions: a file with `"issueLink": "require"` gives exactly the one line of point 8 and a config with no `issueLink`; the same file with `"rules": "strict"` gives no error line; `"issueLink": "off"` gives no error line; `{"issueMatch": "require"}` gives no error line.
- `tests/node/nogatecap.node.mjs`: its test `RETIRED_REPO_KEYS ends with maxConcurrentGates` changes to say the list ends with `issueMatch`, with `maxConcurrentGates` just before it.
- `tests/options.test.ts`: the `issueMatch` and `issueLink` tests are replaced by one test: `/delegation config issueLink require` sets nothing (its answer does not hold `issueLink = require`), and an options file that sets `issueLink` gives `issueLink: no such option (ignored)`.
- `tests/configcmd.test.ts`: both count strings say `49 options`, and `all 51 at their defaults` says `all 49`.
- An engine test, additions only: in a loose repo (no `rules`) a card with no issue is written with the new note, at the card tool, and at dispatch's dry run the dry run carries the note.
- Every other test passes unchanged. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- Whether `issueLinkCheck`'s mode type keeps its name.
- How the refusal and the suggestion lines are joined inside the code (the printed result is fixed above).
- Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- `landAuto` and `landNudge` (the next card).
- Any other rule for a strict repo.
- A check at merge.
- `docs/spikes/**`, the older CHANGELOG entries and `docs/upgrading.md`: they keep their history lines (the release card writes the upgrading notes).

## Done when

- A strict repo refuses a card with no issue at the card tool and dispatch with the new texts and the planned-task lines; a loose repo notes it, as the card's Decided section says
- issueLink and issueMatch are gone from the manifest, the config table, the repo keys and the types; a repo file that still says issueLink require gets the one line
- This repo's .chassis-delegation.json says rules strict with its note
- The docs and changelog edits are made word for word
- The tests named in the card pass, and every other test passes unchanged

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-587/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2864 pass, 0 fail, 1573 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2695 pass, 0 fail, Ran 2695 tests across 150 files. [109.38s] · 1.8 min · verify pass reused at merge
- Test files changed: 7 (tests/configcmd.test.ts, tests/issuematch.test.ts, tests/node/issuelink.node.mjs, tests/node/issuematch.node.mjs, tests/node/nogatecap.node.mjs, tests/options.test.ts, tests/repoconfig.test.ts); tests added: 19
- Worker ran:
  - `claude plugin validate`, node suite (2864 pass), `node bin/typecheck.mjs .`, and `claude plugin test` (2695 pass, 0 fail) -> all green
  - `parseRepoConfig` and `settingsLayer` cases for `issueLink` and `issueMatch` -> the one line only for `require` without strict, none for `off`, `hint`, `issueMa

## Review

Brain review (Opus 5.5): read the diff of register.ts, repoconfig.ts, issuematch.ts and the repo file. Both doors call issueLinkCheck with require in a strict repo and hint in a loose one, through repoRules on Config.rules; the refusal joins the candidates' suggestion lines; plannedFor always matches; the issueMatch require branches and readers are gone; the issueLink case sets nothing and speaks only for require in the repo layer without rules strict. The repo file swaps the issueLink pair for the rules pair and nothing else. The guide's table cell pipe from MOD-586 is escaped. The worker's choices (the raw-object strict test, the lanes candidates, the removed off tests) are sound. The misreported count of points is a slip in the hand-back only.
