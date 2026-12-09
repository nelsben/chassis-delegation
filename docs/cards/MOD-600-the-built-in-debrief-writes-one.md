---
id: MOD-600
title: The built-in debrief writes one file: its prompt no longer asks for a line in a markdown ledger that nothing reads
domain: mod
tier: standard
tier_reason: Small template change with a pinned test, standard by default
status: merged
judged: d90d5b83c6d442fe2c2356e68cb940f8730dc4e6
patch: fc92e7a9da9185478b57efe067535a5c69e437d6
issue: 911
fixes: []
spike: MOD-593
scope: [hooks/templates/debrief.md, tests/node/templates.node.mjs, CHANGELOG.md, docs/guide.md, docs/internals.md]
forbid: [hooks/register.ts, hooks/lib/**, hooks/templates/review.md, hooks/templates/brief.md, tests/harness.ts, hooks/types/**, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, docs/cards/**, docs/spikes/**]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

Issue #911, from the prompt audit (docs/spikes/MOD-593-findings.md, finding F32). The debrief prompt tells its agent to append a summary line to `<root>/.delegation/ledger.md`. No code in hooks/ reads that file; the mod's ledger is `.delegation/ledger.jsonl`, and the debrief's JSON file already holds the counts the line repeats. The owner does not know of anyone who reads it.

## Tests

This pins text the card changes; it fails until you bring it in line:

- `tests/node/templates.node.mjs`, the `5E` debrief describe block: one assertion expects the template to contain `.delegation/ledger.md`.

No other test names the file. The stand-in debrief template in `tests/harness.ts` does not mention it and is out of scope.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

The design is yours. In your hand-back, list each design choice you made as a line that starts `choice:`.

## Not in this card

- Any other wording in the debrief template (the other audit findings on it stay held).
- The mod's own ledger, `.delegation/ledger.jsonl`.
- Removing ledger files that exist.

## Done when

- hooks/templates/debrief.md no longer contains the text `ledger.md`: the instruction to append a line, and the table-row example under it, are gone from the `## Then` section.
- The `## Then` section still ends with the sentence `End your answer with the path of the JSON file you wrote, on its own line.`
- The `## The boundary` section says the agent writes one thing only, the new JSON file under `<root>/.delegation/debriefs/`, and changes nothing else (no code, no config, no cards, no memory files); proposals still go in the JSON for a person to review. The wording is yours; it must not mention a ledger line or two things.
- Nothing else in the template changes: the JSON schema, the surfaces list and where the JSON file is written stay as they are.
- The node test that pins `.delegation/ledger.md` in the template now asserts the template does not contain `ledger.md`, and that it still names `.delegation/debriefs/YYYY-MM-DD-<slug>.json`.
- No code deletes or reads an existing `.delegation/ledger.md`; a repo that has one keeps it untouched.
- CHANGELOG.md has, under `## Unreleased` (add the heading above the newest version if it is not there) and `### Changed`, an entry in your words: the built-in debrief no longer appends a line to `.delegation/ledger.md`; an existing file is left alone.
- Any sentence in docs/guide.md or docs/internals.md that says a debrief writes a ledger line is brought in line; if none does, say so in the hand-back.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-600/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2892 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2704 pass, 0 fail, Ran 2704 tests across 152 files. [114.56s] · 1.9 min · verify pass reused at merge
- Test files changed: 1 (tests/node/templates.node.mjs)

## Review

Brain review (Fable 5.2): accepted on attempt 1. The debrief template's Then section no longer asks for a line in the markdown ledger and still ends with the path sentence; the boundary names one file to write. The pinned node assertion is flipped. No code reads or deletes the file, so a repo that has one keeps it. Reviewer: 10 confirmed, 1 unverifiable (whether anything was pushed; nothing was). Thin-trial card 3: two choice lines, no fixes sent back.
