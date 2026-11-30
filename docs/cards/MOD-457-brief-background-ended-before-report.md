---
id: MOD-457
title: "The brief tells the worker that every background command it started has ended or been stopped before its report line, so a late background exit does not re-send the hand-back to the lead"
domain: mod
tier: economy
tier_reason: One line in the brief template, one CHANGELOG line and one node assertion beside an existing one of the same shape
status: merged
issue: 693
scope: [hooks/templates/brief.md, CHANGELOG.md, tests/node/templates.node.mjs]
forbid: [hooks/register.ts, hooks/lib/**, hooks/templates/review.md, hooks/templates/debrief.md, README.md, docs/upgrading.md, .claude-plugin/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/node/templates.node.mjs: the brief template holds the line that starts 'Before your report line, every background command you started has ended'"
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 3
---
## Why

On two cards, one worker hand-back reached the lead about six times. The session record of one shows why:
- the worker handed back while commands it had started in the background were still running;
- the mod judged that hand-back once and posted one row;
- each time one of those background commands ended, the platform woke the worker again, its turn ended again, and the platform delivered the same hand-back message (about 4,900 characters) and a task notification to the lead again. Six deliveries over four minutes.

The repeats are the platform's deliveries, not rows the mod posts: the mod's own row is already posted once per attempt (`claimPost`, `handedBackPosted` and the `verdictAttempt` guard in the worker branch of the `turn.complete` hook in `hooks/register.ts`). Each repeat still costs the lead a turn.

The brief already says to run the gate in the foreground. It does not say what must be true of background commands at the report. This card adds that line. Dropping the repeats in the mod is a separate card.

## Before you start

Read `hooks/templates/brief.md` from the line that starts `- To stop while your own background job runs` to the end of that list. Read the test in `tests/node/templates.node.mjs` that looks for `Run it in the foreground (not run_in_background)`; the new assertion has the same shape.

## Design

1. In `hooks/templates/brief.md`, add this one line directly above the line that starts `- To stop while your own background job runs`, word for word:

~~~
- Before your report line, every background command you started has ended or you have stopped it, and you start none after it. A background command that ends after the report wakes you again and re-sends your report to the lead.
~~~

2. Nothing else in the template changes. The line is unconditional: it sits outside every `{{#…}}` block.

3. **CHANGELOG.md**, under `## Unreleased`, `### Changed` (add the heading if the section has none), word for word:

~~~
- **The brief tells the worker to end or stop its background commands before the report line.** A background command that ended after the hand-back woke the worker again, and the platform re-sent the same hand-back to the lead, several times on some cards. (MOD-457, #693)
~~~

## Tests

`tests/node/templates.node.mjs`:
- the red test: the template text read from `hooks/templates/brief.md` holds the new line's first sentence;
- the new line comes before the line that starts `- To stop while your own background job runs`.

If another existing test pins the template's whole text or its line count, update that assertion and say so in the hand-back. Run `tests/node/templates.node.mjs` alone in the foreground; the verifier runs the suites.

## Left to you

Nothing beyond the test names.

## Not in this card

- Dropping a repeated hand-back delivery in the mod's `prompt.submit` hook (a separate card, held for a live probe).
- Stopping a worker's background commands from the mod.
- The lessons file's line about foreground test runs.

## Done when

- A new brief carries the line, above the pause line.
- The CHANGELOG line is in.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/node/templates.node.mjs: the brief template holds the line that starts 'Before your report line, every background command you started has ended'
- Red test: failed before the change (.delegation/MOD-457/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 8 s · verify pass reused at merge
- Gate node: pass · 2446 pass, 0 fail, 1308 skipped (engine tests: claude plugin test runs them) · 22 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/7a15e5fe1b99603c264510beeb42bb2f/plugin-authoring/types/claude-code.d.ts · 5 s · verify pass reused at merge
- Gate test: pass · 2438 pass, 0 fail, Ran 2438 tests across 120 files. [301.94s] · 5 min · verify pass reused at merge
- Test files changed: 1 (tests/node/templates.node.mjs); tests added: 2
- Worker ran:
  - node tests/node/run.mjs tests/node/templates.node.mjs -> 2 fail before the template edit, pass after

## Review

Brain review (Opus 5.5): diff read whole. The brief template line is the card's text word for word. It sits outside every block, directly above the pause line, and reads consistently with it: a pause line is not a report, so a worker that must wait on its own job still pauses. The CHANGELOG bullet is under a new ### Changed heading in Unreleased. Two node assertions pin the line and its order.
