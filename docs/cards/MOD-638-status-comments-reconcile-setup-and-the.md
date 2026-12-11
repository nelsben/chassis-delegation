---
id: MOD-638
title: Status comments, reconcile, setup and the state line follow the empty-list rule
domain: mod
tier: standard
tier_reason: every rule, text and test change decided in the card; four small callers of one helper
status: merged
judged: 2770ba4fae041c7d2be2ff26d9be63f41f9c9198
patch: 1086461ad1dce3ae70452494b93970690f56b3da
issue: 985
fixes: []
scope: [hooks/register.ts, hooks/lib/setup.ts, tests/node/setuptarget.node.mjs, tests/verdicttool.test.ts, tests/reconcile.test.ts, tests/reconcileall.test.ts, tests/setup.test.ts, tests/compaction.test.ts, tests/focus.test.ts, docs/configuration.md, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/planstate.ts, hooks/lib/planorder.ts, hooks/lib/plancheck.ts, hooks/lib/landtree.ts, hooks/lib/repoview.ts, hooks/lib/redact.ts, hooks/lib/findings.ts, hooks/lib/postrule.ts, hooks/lib/mergecmd.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

MOD-636 refuses filing on a repo that is not private while the `redact` list is empty (`postRefusal` in `hooks/lib/postrule.ts`, `postBlocked` in `hooks/register.ts`). The mod posts in three more places and gives no standing sign that it is holding posts back. This card applies the same rule to status comments and tree reconcile, and adds the setup advice line and the state section's fault line.

## Decided

### One remembered answer: `hooks/register.ts`

- Add a module-level `let postFault: { repo: string; reason: string } | undefined`.
- In `postBlocked`, after the read: when it returns a reason, set `postFault = { repo: ownerRepo, reason }`; when the read says `private`, and `postFault?.repo === ownerRepo`, clear it. When the list holds a word, `postBlocked` makes no read and leaves `postFault` as it is.
- In `setupTargetView`, after its existing `readRepoView` call, do the same with `postRefusal(ownerRepo, view.visibility, cfg.redact.length)`. Setup makes no extra read.

### Status comments: `commentOnCardIssue`

- After `issue` is known (about line 8584) and before the status file is read or written, call `blocked = await postBlocked($, root, ownerRepo)`. Set `landRepo = ownerRepo` before the call, as the function already does further down.
- When `blocked` is set:
  - no file is written under `.delegation/status/` and no `gh issue comment` runs;
  - keep a module-level `Set<string>` of repos already told; the first time for this `ownerRepo`, return one line: `` `status: comments are not posted to ${ownerRepo}: ${blocked}` ``; every later time return `[]`.
  - The comment is never sent later. A reload starts the set again, so the line may show once more after one.
- The line goes where a failed comment's line goes today (the next dispatch or verdict result).

### Tree reconcile: `reconcileWith`

- After the not-a-GitHub-remote return (about line 5745), when `a.confirm` is true, call `postBlocked($, root, ownerRepo)`. When it returns a reason, return exactly `` `refused: ${reason}` ``: no issue is read and nothing is closed.
- Without `confirm`, reconcile is unchanged and makes no read.

### Setup: `hooks/lib/setup.ts`

- `SetupProbe` gains `postFault?: string`, the reason text. `register.ts` fills it from `setupTargetView`'s read, only when `postRefusal` returned a text.
- In `setupChecks`, directly after the target line (`if (tl) adv(tl)`), add `if (p.postFault) adv(p.postFault)`. It is advice, never a required check. The rules line stays last.

### The state section's fault line

- Where the snapshot sets `s.faults` (about line 3446), after that line: when `cfg.redact.length === 0` and `postFault !== undefined` and `postFault.repo === landRepo`, add `postFault.reason` to `s.faults` (keep any target fault first).
- The state section makes no gh call. So the line appears after setup, after a refusal, or after a status comment was held, and goes once the list is set.

### What stays as today

- With a list of one word or more, every post runs as today.
- On a private repo an empty list changes nothing.
- The debrief post keeps its own refusal.

### Docs and changelog

- **`docs/configuration.md`.** In the paragraph MOD-636 added after **The scrub**, add: status comments are not posted (one line says so, once per session per repo), `tree reconcile --confirm` is refused, setup gives one advice line, and the state section shows a `- fault:` line.
- **`docs/guide.md`.** Where the guide describes status comments on a card's issue, and in the tree reconcile paragraph (the one that starts `Imported backlogs drift`), add one sentence each.
- **`CHANGELOG.md`.** Under `## Unreleased`, `### Changed`, reword MOD-636's bullet to this text (keep its place):

~~~
- **Nothing is posted to a public repo while your redaction list is empty.** The mod asks GitHub whether the repo is public. Where it is, or where GitHub does not answer, filing an issue (`land`, `tree import`), a card's status comments and `tree reconcile --confirm` are refused until the `redact` option holds at least one word. A preview ends with the line that says so, setup gives one advice line, and the state section shows it as a fault. A private repo is unchanged. (MOD-636, MOD-638, #983, #985)
~~~

### Tests

- **`tests/node/setuptarget.node.mjs`** (the red test): `setupChecks` with `postFault: 'x is public and …'` has an advice line with that text directly after the target line, and the rules line is still last; without `postFault` no such line.
- **`tests/verdicttool.test.ts`**, near the MOD-200 status comment tests: answer `gh repo view` with `{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}`, empty list. Two attempts of one card: no `gh issue comment` runs, no file under `.delegation/status/`, and the `status: comments are not posted to o/r:` line appears exactly once across the results. The same with `{ options: { redact: 'globex' } }`: comments run as today.
- **`tests/reconcile.test.ts`**: `--confirm` on a public repo with an empty list returns the whole `refused: …` line and runs no `gh issue view` or `gh issue close`; without `--confirm` the output is as today.
- **`tests/compaction.test.ts`** or **`tests/focus.test.ts`** (the worker picks the file that already renders the state section in an engine test): after a refused `land` call on a public repo with an empty list, the state section holds `- fault: <the reason>`; after the list is set (a test with `{ options: { redact: 'globex' } }` and the same refusal-free run) it does not.
- **`tests/setup.test.ts`**: a setup run that answers the read as public with an empty list prints the advice line.

### Existing tests this card changes

The read now runs before every status comment and every `reconcile --confirm` while the list is empty. Change only these kinds of assertion, and no expected output line:

1. **A fake gh that answers every argv**: let `gh repo view` fall through to the harness default (return `undefined` for `argv[1] === 'repo'`). Candidates: `tests/verdicttool.test.ts` the `boot` helper near line 246; `tests/reconcile.test.ts` `ghRun` near line 24, the handler near line 143 and `run364` near line 219 (their `argv[2] === 'view'` branch also catches `gh repo view`); `tests/reconcileall.test.ts` near line 16.
2. **Whole gh lists**: `tests/verdicttool.test.ts` `ghComments` (near line 239) now also sees the read; make it ignore `gh repo view`.
3. **`tests/setup.test.ts`** tests that answer the view as `PUBLIC`: they now print the advice line. Add the line to the expected output only there, or give that test `{ options: { redact: 'globex' } }` when the test is about something else; say which in the hand-back.

If an assertion of another kind fails, say which and why in the hand-back. `tests/harness.ts` is not changed.

## Left to the worker

- The name of the set of repos told, and of any test helper.
- Which engine test file holds the fault line test, as above.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Done when

- see the body

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-638/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 17 s · verify pass reused at merge
- Gate node: pass · 3116 pass, 0 fail, 1669 skipped (engine tests: claude plugin test runs them) · 33 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 13 s · verify pass reused at merge
- Gate test: pass · 2785 pass, 0 fail, Ran 2785 tests across 158 files. [275.43s] · 7.6 min · verify pass reused at merge
- Test files changed: 5 (tests/compaction.test.ts, tests/node/setuptarget.node.mjs, tests/reconcile.test.ts, tests/setup.test.ts, tests/verdicttool.test.ts); tests added: 10
- Worker ran:
  - no assertion of another kind failed, so no existing expected output line was changed.

## Review

Brain review (Opus 5.5): read the whole source and docs diff. postBlocked and setupTargetView record the refusal in postFault (cleared on a private read for the same repo, no extra read in setup). Status comments check postBlocked before the status file is touched and say so once per repo. Reconcile refuses only on --confirm, and a dry run makes no visibility read. Setup puts the advice line after the target line, and the state section adds the fault only while the list is empty and for landRepo. Reviewer 10 confirmed, 1 misreported (the report under-counts the reconcile test handlers changed; all fall through, as the card allows), 1 unverifiable (run order; the verifier's engine run covers the final tree). Nit, not held: the helper is spelled notepostFault. Hygiene scan clean.
