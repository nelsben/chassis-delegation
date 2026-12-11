---
id: MOD-644
title: Setting the redaction list says what it dropped and warns on short words
domain: mod
tier: standard
tier_reason: a small answer change with the exact text decided
status: merged
judged: 37db6ef2a511a0f73edb81893a97ca58d41a37b1
patch: 1e2ca51baa48515d6cad5620ef3b6db0b03d4c51
issue: 998
fixes: []
scope: [hooks/lib/redact.ts, hooks/register.ts, tests/node/redactnote.node.mjs, tests/configcmd.test.ts, docs/configuration.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/findings.ts, hooks/lib/mergecmd.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

`/delegation config redact <words>` (and `/config`) replaces the whole redaction list. A person who runs it with one or two new words, meaning to add them, silently loses every word set before; the answer, `redact = <the new list> (yours)`, does not say that anything left. Separately, the post check and the merge check (`survivingWord` in `hooks/lib/findings.ts`) find a listed word inside longer words, in any case, by design. So a short entry, such as a three-letter id prefix, holds ordinary text: every pull request text that says "import" is held by an entry made of its first three letters. Both happened in use. This card changes only the answer to a set: it names the words a new list drops and warns on short entries. How the list is matched does not change.

## Tests

- Write the node test for the new pure function first (a new file, `tests/node/redactnote.node.mjs`) and run the node suite before you change any source: it fails until the function exists. Save that output as the red run. The runner finds every `*.node.mjs` in `tests/node` by itself.
- Add engine tests to the end of `tests/configcmd.test.ts` (new tests only; do not edit the ones there): one that sets a list over an earlier one and gets the dropped note, one that sets a short word and gets the short note, and one that sets `redact default` over a list and gets the dropped note.
- These pinned answers must pass without an edit, and the Decided rules keep them unchanged: `tests/configcmd.test.ts` near line 89 (`'redact = acme, big corp (host)'`, set from an empty list) and near line 402 (`'redact = acme, big corp (yours)'`, set from an empty list).
- `tests/compaction.test.ts`, `tests/entry.test.ts` and `tests/hooks3-debrief.test.ts` set `redact` through options, not the command; they must pass without an edit.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 3 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Decided

- A pure function in `hooks/lib/redact.ts`, `redactSetNotes(before: readonly string[], after: readonly string[]): string[]`, returns the note lines; both lists are word lists as `parseRedactList` gives them. `runConfig` in `hooks/register.ts` reads the list before the write from the view it already loads, and after a successful set or reset of `redact` (the host path, the options-file path and the `default` path) appends the lines, each on its own line, after the usual answer. A refused or failed set gets no note.
- The dropped note, when one or more words of the earlier list are not in the new one (compared trimmed and in any case), is exactly: `note: this replaced the whole list; <n> of its <m> earlier words left it: <words>. Set the list again with them in it to keep them.` `<words>` is the dropped words, as they were written, joined by `, `, in their earlier order. With n = 1 it still says `words`.
- The short note, once for each word of the new list with fewer than 4 characters after trimming, in list order, is exactly: `note: "<word>" has fewer than 4 characters; the post and merge checks find a listed word inside longer words too, in any case, so it may hold ordinary text. A longer form, such as "<word>-", holds less.`
- With an empty earlier list and no word under 4 characters there is no note, so the two pinned answers named under Tests stay as they are. The dropped note comes before any short note.
- `docs/configuration.md`, in the `redact` row of the table: add that setting it replaces the whole list, and that the answer names the words dropped and warns on words under 4 characters. The option count does not change.
- `CHANGELOG.md` has no `## Unreleased` section now: add `## Unreleased` above `## 0.9.90 — 2026-12-10`, with a `### Changed` heading and one line for this change.

## Left to you

How `runConfig` gets the field name on each path and where it joins the lines. List each choice you make in the hand-back as a `choice:` line.

## Not in this card

- How the list is matched (`survivingWord`, the scrub, the merge check): unchanged.
- An add form of the command (for example `redact + <word>`): not in this card.
- Any other option's answer.

## Done when

- `redactSetNotes` is exported from `hooks/lib/redact.ts` and returns the dropped note and the short notes in the exact text and order the Decided section gives.
- After a successful set or reset of `redact` (host path, options-file path, `default`), the command answer is the usual line followed by the note lines, each on its own line; a refused or failed set gets no note.
- Setting a list over an empty one, with no word under 4 characters, answers exactly as before: the pinned answers near lines 89 and 402 of `tests/configcmd.test.ts` pass unedited.
- The new node test `tests/node/redactnote.node.mjs` covers: nothing dropped and no short word gives no line; a dropped word (compared in any case) gives the dropped note with n, m and the words in earlier order; a three-character word gives the short note; both together give the dropped note first.
- Three new engine tests at the end of `tests/configcmd.test.ts` cover the dropped note on a set, the short note on a set, and the dropped note on `redact default`; no existing test there is edited.
- How a listed word is matched does not change: `hooks/lib/findings.ts` and `hooks/lib/mergecmd.ts` are not edited.
- The `redact` row of `docs/configuration.md` says that setting it replaces the whole list and that the answer names the dropped words and warns on words under 4 characters; `CHANGELOG.md` has `## Unreleased` above `## 0.9.90 — 2026-12-10` with a `### Changed` line for this.
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-644/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 8 s · verify pass reused at merge
- Gate node: pass · 3157 pass, 0 fail, 1692 skipped (engine tests: claude plugin test runs them) · 23 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.341 from .claude-plugin/types · 9 s · verify pass reused at merge
- Gate test: pass · 2808 pass, 0 fail, Ran 2808 tests across 158 files. [232.71s] · 3.9 min · verify pass reused at merge
- Test files changed: 2 (tests/configcmd.test.ts, tests/node/redactnote.node.mjs); tests added: 7
- Attempts: 2

## Review

Brain review (Opus 5.5): redactSetNotes in hooks/lib/redact.ts gives the dropped note then the short-word notes in the card's exact text; runConfig reads the list before the write and appends the notes after a successful set on the host, options-file and default paths; refused or failed sets get none; the two pinned answers are unchanged; docs row and CHANGELOG Unreleased entry added. Attempt 2 only renamed the fixture word to a neutral one for repo hygiene. Reviewer attempt 1: 14 confirmed; attempt 2: 6 confirmed, 1 misreported (choice: none, while the choices were made in attempt 1; the work is fine). Gates green (node 3157, engine 2808). Hygiene scan clean.
