---
id: MOD-618
title: The scorecard prints the brain's dollars, turns and dollars per turn for each repo and model-and-effort pair, inside an optional window of days
domain: mod
tier: standard
tier_reason: One report script and its node tests with every rule decided in the card and only the layout left open
status: merged
judged: 920e48f6e8fa7c92a1030919ed0876ddf3a6287d
patch: c6276e0bc96e87ea320bb43ddfa30628e082c4bd
issue: 947
fixes: []
scope: [bin/evidence.mjs, tests/node/evidenceturns.node.mjs, tests/node/evidence.node.mjs, tests/node/evidencerepo.node.mjs, tests/fixtures/evidence/ledger-h.jsonl, docs/guide.md, docs/internals.md, CHANGELOG.md]
forbid: [hooks/**, tests/harness.ts, tests/*.test.ts, tests/node/regsize.node.mjs, tests/fixtures/evidence/ledger-a.jsonl, tests/fixtures/evidence/ledger-b.jsonl, tests/fixtures/evidence/ledger-c.jsonl, tests/fixtures/evidence/ledger-d.jsonl, tests/fixtures/evidence/ledger-e.jsonl, tests/fixtures/evidence/ledger-f.jsonl, tests/fixtures/evidence/ledger-g.jsonl, bin/typecheck.mjs, bin/ts-resolve.mjs, bin/chassis-hook.mjs, bin/evidence-charts.mjs, README.md, docs/upgrading.md, docs/evidence.md, docs/cards/**, docs/spikes/**, .claude-plugin/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs (tests/node/evidenceturns.node.mjs: the scorecard of the two-session fixture prints each pair's dollars, turns and dollars per turn; fails now because the script prints no such block)
gate: validate, node
budget: 2-attempts
spend: 8
---
## Why

Issue #947. A later step adds work to every turn of the brain, and its cost has to be read for a week before and a week after; no report gives dollars per turn or looks at one stretch of days. The figures can come from the running totals that spawn, verdict and merged rows already carry, so no ledger field is needed.

## Decided

Read `bin/evidence.mjs` first: the flag parsing at the top (`argv`, `scorecardMode`, `byRepo`, the `--all` value, `files`, `usage()`), `when(row)`, the per-repo `brain` list that every stamped row is pushed onto, `scorecardOf`, `scorecardText` and `byRepoRows`. A row's brain stamp is its `brain` object: `since` (the session's start, the session key the script already uses), `usd` and `turns` (running totals), and `pairs`, an object keyed `<model>/<effort>` (for example `fable-5.2/high`) whose values carry that pair's own running `usd` and `turns`.

1. **Two flags.** `--from <YYYY-MM-DD>` and `--to <YYYY-MM-DD>`. Each may sit anywhere among the arguments and takes the next argument as its value; that value is not a ledger file. Both are days in UTC, and both ends are inside the window: `--from` starts at 00:00:00.000 UTC of its day and `--to` ends at 23:59:59.999 UTC of its day. Either may be given alone. Each of these is a usage error (the usage line on stderr, exit 2): either flag without `--scorecard`; a flag with no value or with a value that starts `--`; a flag given twice; a value that is not `YYYY-MM-DD` or is not a real calendar day (`2026-02-30`); `--from` later than `--to`.
2. **The usage line** becomes exactly `usage: node bin/evidence.mjs [--scorecard [--by-repo] [--from <YYYY-MM-DD>] [--to <YYYY-MM-DD>]] (<ledger.jsonl>... | --all <folder>)`.
3. **Which stamps count.** Only a row whose `brain.since` is a number and whose `brain.pairs` is an object. The stamp's time is the script's `when(row)`; a row with no time is left out. Per repo, group the stamps by `since`, and order a session's stamps by time, ties by `brain.usd`.
4. **One session's difference.** The end stamp is the session's last stamp whose time is inside the window; a session with none gives nothing. The base stamp is the session's last stamp before the window's start, or, when there is none, its first stamp inside the window. When the end and the base are the same stamp the session gives nothing (there is no difference to take). For each pair key on the end stamp: dollars are the end's `usd` for that pair minus the base's, turns likewise, each floored at 0; a pair the base does not carry counts as 0 there. Without the flags the window is every row, so the base is always the session's first stamp.
5. **Per repo and pair.** Sum the dollars and the turns over the repo's sessions. A pair whose two sums are both 0 gives no line. Dollars per turn is dollars over turns; with 0 turns print `-` in its place.
6. **The block.** Text scorecard only. Its first line is exactly `brain turns are counted only in sessions that wrote a ledger row; a session that only talked is not here`. Then one header line naming the columns in this order: repo, pair, brain dollars, turns, dollars per turn. Then one line per repo and pair, the repo's letter first and the pair key second, ordered by repo letter and then by pair key, both as text. The block sits after the context block and before the `brain by repo` block (when that prints) and the reminder block, with one blank line around it like the other blocks. With no line to print the block is not printed at all, with one exception: when `--from` or `--to` was given, print the first line and then `no brain stamps in the window`.
7. **Nothing else moves.** The flags change no other block. The JSON summary (no `--scorecard`) gains no key, at the top level or under `scorecard`.
8. **Docs.** docs/guide.md, in the paragraph under `## Is the mod working?` that describes the scorecard's blocks: what the new block shows, the two flags (UTC days, both ends inside, the new block only), that a before and an after are compared only within one pair, and what it cannot see (a session that wrote no ledger row; anything a session spent before its first stamp). docs/internals.md, next to the `--scorecard` description: one or two sentences giving rule 3 and rule 4. Do not touch docs/evidence.md (its pasted scorecard is dated and stays as it is).
9. **Changelog**, under `## Unreleased`, `### Added`, after the entry already there, word for word:

~~~
- **Brain dollars per turn in the scorecard.** `node bin/evidence.mjs --scorecard` prints, for each model and effort the main assistant ran on, its dollars, its turns and dollars per turn. `--from` and `--to` limit it to a window. (MOD-618, #947)
~~~

## Tests

New file tests/node/evidenceturns.node.mjs, run the script the way tests/node/evidence.node.mjs does (`spawnSync` on the script, never an import). New fixture tests/fixtures/evidence/ledger-h.jsonl: two sessions (two `since` values), two pairs, stamps on several different UTC days, one session with a single stamp, and at least one judged verdict row so the scorecard prints at all (a ledger with no judged attempt prints only `no judged attempts`). Model its rows on tests/fixtures/evidence/ledger-e.jsonl. Every id in it is made up; no real session id, path, task id or name.

- No flags: each pair's dollars, turns and dollars per turn (the red test).
- `--from` and `--to` leave out a session whose stamps are all outside the window.
- A session with a stamp before the window and one inside is measured from the stamp before.
- The one-stamp session gives no line and adds nothing to a sum.
- Both ends are inside: a stamp at 00:00:00.000 UTC on the `--from` day and one at 23:59:59.999 UTC on the `--to` day both count.
- Each usage error of rule 1.
- Flags given and nothing inside: the first line and `no brain stamps in the window`.
- Two ledgers: lines for `A` and for `B`; with `--by-repo` the block comes before the `brain by repo` line.
- The JSON summary of the fixture has the same top-level keys as before and no new key under `scorecard`.

Existing tests this change meets (read each before you change the script):

- tests/node/evidence.node.mjs, the unknown-flag test (`toContain('usage: node bin/evidence.mjs …')`) and tests/node/evidencerepo.node.mjs, the `toBe('usage: …\n')` line: both pin the usage text. Change those two strings to the new usage line and nothing else in those two files.
- tests/node/evidence.node.mjs, the test that compares the whole scorecard of ledger-c with a list of lines: ledger-c's stamps carry no `pairs`, so rule 3 leaves the block out and the test must pass untouched.
- tests/node/evidence.node.mjs, the reminder-block test: it finds the line that starts `reminder ` and wants a blank line before it and its seven lines after.
- tests/node/evidence.node.mjs, the test that the scorecard of ledger-a holds no `sessions`: the new first line holds that word, so the block must not print for a ledger with no usable stamp.
- tests/node/evidence.node.mjs, the test that pins the JSON's top-level key list.
- tests/node/evidencerepo.node.mjs, the `brain by repo` test: it counts the lines after that heading that start `A ` and `B `, which is why the new block goes before it. Its `--all` test wants the output after the `ledgers:` line to equal the by-file output.
- tests/node/braincalls.node.mjs: it reads the `brain calls/card` rows up to the next blank line.

## Running the gates

This card changes no hooks file and no engine test, so its gates are `validate` and the node suite. Run `node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs` for the red run and again at the end, in the foreground. Do not run `claude plugin test`.

## Left to you

- choice: the header line's column words, the column widths and the number formats (follow the block whose header starts `brain sessions`).
- choice: where the new code sits in the script (inside `scorecardOf` and `scorecardText`, or in functions of its own), as long as the JSON summary gains no key.
- choice: the helper that reads a `YYYY-MM-DD` value.

## Not in this card

- A new ledger field, and any change under hooks/.
- A window for the other blocks or for the JSON summary.
- A total line across repos or across pairs.
- Any change to docs/evidence.md or to the charts script.

## Done when

- `node bin/evidence.mjs --scorecard <ledger>` prints the block described under Decided: its first line is exactly `brain turns are counted only in sessions that wrote a ledger row; a session that only talked is not here`, then one header line, then one line per repo and pair with the pair's dollars, turns and dollars per turn.
- Over the new fixture (two sessions, two pairs) each printed figure equals the figure worked out by hand in the test.
- `--from` and `--to` leave out a session whose stamps are all outside the window, and a session with a stamp before the window is measured from that stamp.
- A session with one usable stamp only gives no line.
- Every usage error listed under Decided prints the new usage line on stderr and exits 2.
- With `--from` or `--to` given and nothing inside the window, the block is the first line and `no brain stamps in the window`.
- The scorecard of tests/fixtures/evidence/ledger-c.jsonl is unchanged (its whole-output test passes untouched), and the JSON summary gains no key.
- docs/guide.md and docs/internals.md describe the block, the two flags and what the block cannot see; CHANGELOG.md has the entry given under Decided.
- The hand-back lists every choice made under Left to you.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs (tests/node/evidenceturns.node.mjs: the scorecard of the two-session fixture prints each pair's dollars, turns and dollars per turn; fails now because the script prints no such block)
- Red test: failed before the change (.delegation/MOD-618/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 6 s · verify pass reused at merge
- Gate node: pass · 2986 pass, 0 fail, 1589 skipped (engine tests: claude plugin test runs them) · 16 s · verify pass reused at merge
- Test files changed: 4 (tests/fixtures/evidence/ledger-h.jsonl, tests/node/evidence.node.mjs, tests/node/evidencerepo.node.mjs, tests/node/evidenceturns.node.mjs); tests added: 10
- Worker ran:
  - ledger-e plus ledger-h with `--by-repo` -> the block comes before `brain by repo`. B's `opus/medium` pair never moves after its first stamp, so it has no line.

## Review

Brain review (Fable 5.2): read the whole diff of bin/evidence.mjs and the doc sentences, and ran the new script over this repo's own ledger with and without a window. The block prints after the context block, one line per repo and pair, from the difference between a session's end stamp and its base stamp; stamps with no pairs are left out, so a ledger from before pairs prints no block. The two flags are refused without --scorecard, twice, without a value, with a day that does not exist and when the window is back to front. The JSON summary is unchanged. Two existing tests changed, one usage string each. Reviewer: 17 confirmed, 2 unverifiable (both statements about what the worker ran). One departure from the design draft, decided on the card: the block is described in docs/guide.md and docs/internals.md, not docs/evidence.md, whose pasted scorecard is dated.
