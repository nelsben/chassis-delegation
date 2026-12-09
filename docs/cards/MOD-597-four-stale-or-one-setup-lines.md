---
id: MOD-597
title: Four stale or one-setup lines of shipped instruction text are corrected: compaction keep-list, drive warning, the brief's web line, the debrief opening
domain: mod
tier: standard
tier_reason: Four text fixes across libs and templates with whole-value tests pinned in several files
status: merged
judged: ce7d638596900232fd4bfd26a55fbb639e2a3125
patch: 16d105e03784f6f0aa0af7275abed7f7ad64db91
issue: 905
fixes: []
spike: MOD-593
scope: [hooks/lib/compaction.ts, hooks/lib/drive.ts, hooks/templates/brief.md, hooks/templates/debrief.md, tests/compaction.test.ts, tests/background.test.ts, tests/drive.test.ts, tests/harness.ts, tests/node/templates.node.mjs, CHANGELOG.md, docs/guide.md, docs/internals.md, docs/contracts.md]
forbid: [hooks/register.ts, hooks/templates/review.md, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, docs/cards/**]
red_test: claude plugin test . (tests/compaction.test.ts: the keep-list no longer names a person or the release recipe)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

Issue #905, from the prompt audit (docs/spikes/MOD-593-findings.md, findings F5, F6, F16, F18 and F30). The compaction keep-list names one person and one maintainer's release scripts in text every adopter's compaction reads. The drive warning points to a docs path that exists only in this repo. The brief tells a spike worker that web search and web fetch are allowed, with no exception, even when the card bars network calls. The debrief prompt explains which debrief file was chosen, which its reader cannot act on.

## Tests

These pin text this card changes; they fail until you bring them in line:

- `tests/compaction.test.ts`: one assertion pins the whole `KEEP VERBATIM` string. The assertion after it, on the `Release recipe:` pointer line, must still pass unchanged.
- `tests/background.test.ts`: two assertions on how the compaction text starts (`KEEP VERBATIM: (1) the delegation state below;`); they should still pass, check them.
- `tests/drive.test.ts`: two assertions contain `see docs/guide.md#one-client-resources`.
- `tests/harness.ts`: the stand-in brief holds the spike rule's sentence.

No test pins the debrief opening; add one node assertion that the shipped template no longer holds the removed clause. Check `tests/node/templates.node.mjs` for a pin on the brief's spike rule and bring it in line if there is one.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

The design is yours. In your hand-back, list each design choice you made as a line that starts `choice:`.

## Not in this card

- The `Release recipe:` pointer line and when it is added.
- Whether the debrief template should ask for the ledger file (an open question for the owner).
- The review template, and every other finding of the audit.

## Done when

- `KEEP_VERBATIM` in hooks/lib/compaction.ts is exactly: KEEP VERBATIM: (1) the delegation state below; (2) the brief and report contracts `[[brief v=1 …]]` / `[[report v=1 …]]`; (3) every card held for the person and every item the person owes. The `Release recipe:` pointer line, and when it is added, do not change.
- The drive warning in hooks/lib/drive.ts ends `add resources for a one-client app so workers take turns (the card tool's resources option).` in place of the `(see docs/guide.md#one-client-resources)` pointer; the rest of the sentence is unchanged.
- In hooks/templates/brief.md the spike rule says `Web search and web fetch are allowed unless the card says otherwise.` in place of `Web search and web fetch are allowed.`; the stand-in brief in tests/harness.ts carries the same sentence, and nothing else in tests/harness.ts changes.
- The opening paragraph of hooks/templates/debrief.md ends at `friction.`: the clause that starts `; it uses this file only when` and ends `(that skill, when present, wins)` is gone. Nothing else in the template changes, and which debrief file is used does not change.
- CHANGELOG.md has, under `## Unreleased` (add the heading above the newest version if it is not there) and `### Fixed`, an entry or entries in your words covering the four corrections.
- Any sentence in docs/guide.md, docs/internals.md or docs/contracts.md that quotes one of the four old texts is brought in line; the guide's own section on one-client resources stays. If none quotes them, say so in the hand-back.

## Testing

- Planned: claude plugin test . (tests/compaction.test.ts: the keep-list no longer names a person or the release recipe)
- Red test: failed before the change (.delegation/MOD-597/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2892 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2704 pass, 0 fail, Ran 2704 tests across 152 files. [117.67s] · 2 min · verify pass reused at merge
- Test files changed: 4 (tests/compaction.test.ts, tests/drive.test.ts, tests/harness.ts, tests/node/templates.node.mjs); tests added: 2
- Worker ran:
  - red run of the engine suite with the old `compaction.ts` restored -> failed on the `KEEP VERBATIM` assertion (`.delegation/MOD-597/red-1.txt`)

## Review

Brain review (Fable 5.2): accepted on attempt 1. The four texts match the card word for word: the keep-list has three items and names no person, the drive warning names the card tool's resources option, the brief's spike rule allows web use unless the card says otherwise, and the debrief opening ends at "friction.". The Release recipe pointer line is untouched and its test passes unchanged. The test stand-in changed in one line only. Reviewer: 16 confirmed, 1 unverifiable (the worker said itself that the red run was taken after the source edit, by restoring the old file; the red file shows a real failure against the old text, so the evidence holds). Thin-trial card 2: two choice lines, no fixes sent back.
