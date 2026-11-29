---
id: MOD-444
title: "Dispatch, the card tool and merge warn when another session acted as brain in the same repo within the hour; the card tool numbers past ids already used on origin/main or by a remote agent branch, and dispatch warns when the card's id is already used by another card on the base"
domain: mod
tier: standard
status: merged
issue: 640
scope: [hooks/register.ts, hooks/lib/brainseat.ts, tests/brainseat.test.ts, tests/node/*.mjs, docs/guide.md, docs/contracts.md, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/plugin.json, hooks/templates/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/brainseat.node.mjs: otherBrains names a session whose record is under 60 minutes old and is not this session's"
gate: validate, node, test, typecheck
budget: 3-attempts
spend: 10
---
## Why

Issue #640. Two sessions can sit in the brain seat of one repo at once: two editor windows, or a second conversation opened while the first is still working. Each cuts cards from the same next id, and each may cut a release. Nothing tells either one the other is there; the collision shows up at merge time as two cards with one id, or as two release cards for one version. This card adds a warning and refuses nothing.

## Before you start

Read in `hooks/register.ts`: `dispatchBody` (how it pushes `   warning: …` lines, where a dry run and a `verify=` call branch off, and the base fetch for a new worktree), `runCard` (the write path and its answer), `runMerge` (the prepare path and its answer), the `ls-tree` read near `cardNamesFromLsTree` and `cardMatches`, `rootKey`, `readText`, `now`, and where the session id is read for `K.freshSession`. Read `hooks/lib/dispatch.ts` near the `scope names` warning for the wording of an existing warning, and one file in `tests/node/` for how a node test imports a lib.

## Design

1. **Pure, new `hooks/lib/brainseat.ts`.**
   - `type BrainSeat = { at: number; action: string }` and `type BrainSeats = Record<string, BrainSeat>` (keyed by session id).
   - `parseSeats(text)` returns a `BrainSeats` from the file's JSON, `{}` for anything else; entries without a numeric `at` and a string `action` are dropped.
   - `noteSeat(seats, sessionId, action, at)` returns a new map with this session's entry set and every entry older than 24 hours removed.
   - `otherBrains(seats, sessionId, at)` returns the entries of other sessions whose `at` is under `SEAT_FRESH_MS = 60 * 60_000` old, newest first, as `{ sessionId, at, action }[]`.
   - `seatWarning(other, at)` returns, word for word, with `<id8>` the first eight characters of the session id and `<n>` whole minutes, at least 1:

~~~
warning: another session (<id8>) acted as brain in this repo <n> min ago (<action>). Two brains in one repo collide on card ids and releases: check with it before you cut a card or a release.
~~~

   - `idClashWarning(task, path, base)` returns `warning: card id <task> is already used by <path> on <base>`.
   - `clashingCard(names, task, ownName)` returns the first name in `names` that `cardMatches`-style matches the id (the name starts with the id followed by `-` or `.`) and is not `ownName`, else `undefined`. Take the matcher as an argument or re-implement the prefix test here; do not import `register.ts`.
2. **The record, `hooks/register.ts`.** The file is `<root>/.delegation/brains.json`, `root` from `rootKey($)`. One helper reads it, calls `noteSeat` with this session's id, the action and `now($)`, writes it back, and returns `otherBrains` as read before the write. It runs inside `try`/`catch`: any failure is a debug line and no warning. Two sessions may overwrite each other's entry; the next action writes it again, so nothing is locked.
3. **Where it is called**, with the action text in brackets:
   - a real dispatch of a card: not a dry run, not `verify=`, not `amend=`. A re-print of a spawn block (`dispatch <ID>` again) counts as a real dispatch: it refreshes this session's own record, and from another session it is a two-brain case to warn about (brain decision after attempt 1);
   - the card tool when it writes a card file (`card <ID>`);
   - merge at prepare, not at `finish` (`merge <ID>`).
   A worker, a reviewer or any subagent never writes a record: only a call made by the session's own model does.
4. **The warning.** When the helper returns at least one other session, the tool's answer gains `seatWarning` for the newest other session not warned in the last 30 minutes, in the same place and indent the tool's other warnings use (dispatch: with its `   warning:` lines; card and merge: one line before the answer's last line). A module map remembers when this session last warned about each other session id; the same pair is warned at most once in 30 minutes. The map is reset at `session.start`.
5. **Id already used on the base.** In `dispatchBody`, on the path that makes a new worktree and has just fetched the base (add no fetch; on the reused-worktree path and for `repo=here` or `repo=none` do nothing), list the card folder on the base with the `ls-tree` read the replay path already uses. When `clashingCard` finds a card file with this id and another file name, add `idClashWarning` to the dispatch warnings. A failed listing adds nothing.
6. **The card tool skips ids already used upstream.** Today `runCard` numbers a new card from the local card folder, the briefs and the ledger only, so a checkout whose local main is behind can pick an id that origin/main already has (seen on an adopter: the push was refused and a PR opened from the old remote branch). Add two more name sources to the `names` list, both read-only and without a fetch, each in its own `try` with a failure adding nothing: the card folder on `origin/main` (the `ls-tree` read above, run in the repo root), and the remote-tracking branches `git -C <root> for-each-ref --format=%(refname:short) refs/remotes/origin/agent/`, taking the last path part of each (`origin/agent/mod/MOD-12` gives `MOD-12`) as a name `MOD-12.branch`. A repo with no `origin/main` (repo=here mode) skips the first. `nextNumber` is unchanged; only its input grows. The dispatch check in Design 5 still catches what a stale `origin/main` ref missed.
7. **Limits to state in the docs line.** A new conversation in the same window has a new session id, so it can be warned about the one before it for up to an hour. The warning covers sessions on one machine sharing one checkout; the id check covers what has reached the base.
8. **Docs.** `docs/guide.md`: one short paragraph where it describes the brain seat or running more than one session (search `brain`), saying the three tools warn and nothing is refused, with the limits in Design 7. `docs/contracts.md`: one sentence naming `.delegation/brains.json` and what it holds, beside an existing mention of the `.delegation` folder (search `.delegation/`).
9. **CHANGELOG.md:** under `## Unreleased` (add that heading directly under `# Changelog` when it is absent), in the `### Added` subsection (add it when absent), word for word:

~~~
- **Dispatch, the card tool and merge warn when another session acted as brain in the same repo within the hour, and a dispatch warns when the card's id is already used by another card on the base. The card tool also numbers past ids already used on origin/main or by a remote agent branch. Nothing is refused.** (MOD-444, #640)
~~~

## Tests

- `tests/node/brainseat.node.mjs` (new), pure: the red test; this session's own record is never returned; a record 61 minutes old is not returned; `noteSeat` drops entries older than 24 hours and keeps the rest; `parseSeats` gives `{}` for broken JSON and drops malformed entries; `seatWarning` and `idClashWarning` pinned to exact text (`<n>` is 1 for a record 10 seconds old); `clashingCard` ignores the card's own file name and a name that only shares a prefix (`MOD-44` against `MOD-444-x.md`).
- the card tool, engine (in `tests/brainseat.test.ts`): with local cards up to `MOD-8`, `origin/main` listing `MOD-9-x.md` and a remote branch `origin/agent/mod/MOD-10`, a new card gets `MOD-11`; with both git reads failing it gets `MOD-9`.
- `tests/brainseat.test.ts` (new), engine:
  - `brains.json` holds another session's record from 5 minutes ago: a real dispatch answers with the warning and the file then holds both sessions; a second dispatch 10 minutes later carries no second warning; one 31 minutes later does when the other record was refreshed;
  - a dry run and a `verify=` call write no record and carry no warning;
  - the card tool's write and merge prepare each carry the warning and write the record with their action;
  - no file: no warning, and the file is written;
  - an unreadable file: no warning, the tool's answer is otherwise unchanged;
  - the base lists `MOD-9-other-title.md` and the dispatched card is `MOD-9-this-title.md`: the dispatch carries the id warning; with only the card's own name listed it does not.
- Do not edit `tests/harness.ts`. Use no home-folder path in a test.

Run in the foreground only the new node file and `tests/brainseat.test.ts` (however the repo's lessons say to run one engine file; if a filter does not narrow the run, say so), and `node bin/typecheck.mjs .` (must exit 0). The verifier runs the full suites.

## Left to you

The helper's name and where it sits in `register.ts`; how the session id is read (as `K.freshSession`'s caller does); the exact wording and place of the two docs additions, within Design 7 and 8.

## Done when

A real dispatch, a card write and a merge prepare each record this session in `.delegation/brains.json` and warn, at most once per 30 minutes per other session, when another session did one of them in this repo within the hour. The card tool never picks an id that origin/main's card folder or a remote `agent/` branch already holds. A dispatch that cuts a new worktree warns when another card file on the base carries the same id. No call is refused, slowed by a new fetch, or changed when the file is missing or broken. All gates pass.

## Testing

- Planned: tests/node/brainseat.node.mjs: otherBrains names a session whose record is under 60 minutes old and is not this session's
- Red test: failed before the change (.delegation/MOD-444/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 4 s · verify pass reused at merge
- Gate node: pass · 2386 pass, 0 fail, 1281 skipped (engine tests: claude plugin test runs them) · 12 s · verify pass reused at merge
- Gate test: pass · 2407 pass, 0 fail, Ran 2407 tests across 115 files. [203.79s] · 3.4 min · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 5 s · verify pass reused at merge
- Test files changed: 6 (tests/background.test.ts, tests/brainseat.test.ts, tests/hooks2.test.ts, tests/hooks3.test.ts, tests/hooks4.test.ts, tests/node/brainseat.node.mjs); tests added: 19

## Review

Brain review (Opus 5.5): read the whole diff of register.ts, brainseat.ts and allow.ts, and the four amended test files. A real dispatch, a card write and a merge prepare each write this session's record to .delegation/brains.json. Each names the newest other session that acted within the hour and was not warned about in the last 30 minutes. Nothing is refused, and a failed read or write is only a debug line. Dispatch warns when the base's card folder holds the id under another name. The card tool now numbers past the ids on origin/main and on remote agent branches, read without a fetch. allow.ts gains one exact-shape, local git for-each-ref read, with no network. The amended test lines only add those reads to expected argv lists. The first review refuted the re-print choice against the card's Design 3. I changed the card instead: a re-print counts as a real dispatch, because a re-print by another session is the two-brain case this card is for. I also worded Design 4 as the code does it. The re-check: 15 confirmed, 0 refuted. Accept.
