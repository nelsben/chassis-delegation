---
id: MOD-550
title: The option autoEscalate leaves; the mod's own resume follows modResume alone and a review refute always goes to the main assistant
domain: mod
tier: standard
status: merged
issue: 791
scope: [hooks/register.ts, hooks/lib/configtable.ts, hooks/lib/regtypes.ts, hooks/lib/cleanstop.ts, hooks/lib/review.ts, .claude-plugin/plugin.json, tests/options.test.ts, tests/configcmd.test.ts, tests/hooks.test.ts, tests/hooks2-queue.test.ts, tests/hooks2-spend.test.ts, tests/hooks3-workers.test.ts, tests/hooks4-review.test.ts, tests/hooks4-verdict.test.ts, tests/onbase.test.ts, tests/automode.test.ts, tests/modresume.test.ts, tests/review.test.ts, tests/node/reviewlabel.node.mjs, docs/configuration.md, docs/contracts.md, docs/review-and-merge.md, docs/internals.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/types/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, hooks/lib/early.ts, hooks/lib/verify.ts, hooks/lib/attempts.ts, docs/cards/**, docs/spikes/**]
red_test: tests/options.test.ts: a user options value autoEscalate set to true, with no early list, loads with no error and a verdict refuted on the gate sends the worker nothing
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

Two switches now decide whether the mod resumes a worker itself: the old user option `autoEscalate`, which resumes after any failure, and `modResume` in the repo file's `early` list, which resumes only where no decision is needed. Keeping both leaves two wordings, two code paths and a way to spend a task's last attempt on a failure the main assistant should have read first. This card removes the old one.

## Decided

What leaves:

- The option `autoEscalate`, whole: its entry in `.claude-plugin/plugin.json`, its row in `hooks/lib/configtable.ts`, its field in `hooks/lib/regtypes.ts`, and the line in `hooks/register.ts` that reads it into the config.
- In `finalizeOnce`, the send test becomes the `modResume` test alone (the card before this one added it): the advice's kind is `resume`, the spawn has an agent id, the repo file's `early` names `modResume`, and the deciding function says yes. The words `(autoEscalate)` and `(autoEscalate could not deliver: …)` leave with the option; the wording under `modResume` is the only wording.
- The send after a review refute leaves with the option: the block in `hooks/register.ts` that sends `reviewResumeText` to the worker is removed, so a review refute always goes to the main assistant with the advice it carries today. The line before it that marks the attempt failed stays.
- `reviewResumeText` in `hooks/lib/review.ts` then has no caller. It is removed, with its import in `hooks/register.ts` and its tests: in `tests/review.test.ts` the assertions that call it, and in `tests/node/reviewlabel.node.mjs` the test or tests that call it. If one of those tests also checks another function, keep that part.
- Comments in `hooks/register.ts` and `hooks/lib/cleanstop.ts` that name the option are reworded to say "the mod's own resume".

What stays:

- `by: 'mod'` on a resume the mod sends, the deciding function, and everything else the card before this one built.
- `autoEscalate` is a user option, not a key of the repo file, so nothing is added to the list of retired repo-file keys. A user options value that still sets it is ignored: no error, no warning, nothing sent.

The tests. Eleven test files set or name the option (`tests/modresume.test.ts` and the ten others in scope). For each test that does, one of these, and the hand-back lists every changed or removed test with its file and its letter:

- (a) The test set the option only as setup and passes without it: drop the option, keep every assertion.
- (b) The test used it for a resume after a verdict refuted on the gate, the red test or the sha, or after a prove verdict: name `modResume` in the repo file's `early` instead, the way `tests/modresume.test.ts` does, and keep the assertions; only the two wordings above change to the `modResume` wording.
- (c) The test used it for a resume after any other failure (scope, files, a no-report, a review refute, an amend waiting for approval): it now asserts that nothing is sent and that the row carries the advice it carries without the option.
- (d) The test is about the option itself. In `tests/options.test.ts`, the case `autoEscalate: on sends a refuted worker straight back in` becomes: a user options value `autoEscalate` set to true, with no `early` list, loads with no error and a verdict refuted on the gate sends nothing. In `tests/configcmd.test.ts`, the option is the sample locked boolean: use another boolean option of the same scope that exists, name it in the hand-back, and keep the assertions.
- (e) The test used the option's resume only to reach what it checks afterwards (a later attempt, a respawn, a count), and the failure is one the mod no longer resumes: the test sends the resume itself as the main assistant would, the way the test `a resume the main assistant sends itself is recorded with no by field` in `tests/modresume.test.ts` does, with the text the row advises, and keeps its later assertions. An assertion on the old wording becomes an assertion on the advice the row carries.
- In `tests/modresume.test.ts`, tests that turn the option off need no option at all, and the test of today's wording with the option on is removed (it is named here). Test names and comments there that name the option are reworded, and an assertion that a row does not hold `(autoEscalate)` is dropped: that wording no longer exists.
- No test is dropped that is not named in this card. If a test fits none of the letters, stop and send a pause with the test's name.

The texts:

- `docs/configuration.md`: the `autoEscalate` row is removed. No other row changes.
- `docs/contracts.md`, under `### Escalation and resume`: the sentence "`autoEscalate` performs a resume, never a spawn." becomes, word for word: "Where the repo file's `early` names `modResume`, the mod sends the first resume itself for a refute on the gate, the red test or the sha and for a prove verdict; it never spawns."
- `docs/review-and-merge.md`: in the sentence on refuted rows, the bracket "(the mod does it with `autoEscalate` on)" is removed.
- `docs/internals.md`: the bullet that starts `**A resume the mod sends itself**` names the option twice (`while autoEscalate is off`, and `switched by autoEscalate alone` for a review refute). Both mentions are removed: the bullet says the resume is sent in a repo whose file names `modResume`, and that a review refute always goes to the main assistant.
- `CHANGELOG.md`, under `## Unreleased`, `### Removed`, word for word:

~~~
- **The option `autoEscalate`.** The mod's own resume is now switched by `modResume` in the repo file's `early` list, and is sent only for gate, red-test and sha failures and for a "prove it" verdict. A review refute always goes to the main assistant. (MOD-550, #791)
~~~

## Left to you

- Which letter each test gets, by the rules above.
- The replacement boolean in `tests/configcmd.test.ts`.
- Whether helpers that only the removed send used can go too; say in the hand-back what went.

## Not in this card

- Any change to when the mod resumes under `modResume`.
- Any change to `docs/upgrading.md`: the release card carries the sentence.
- Old cards under `docs/cards/` and findings under `docs/spikes/` that name the option: they are history and stay.

`claude plugin test` takes a folder, not one file: run the node suite and the whole engine suite in the foreground (about 90 seconds) once for the red run and once at the end, and `node bin/typecheck.mjs .`.

## Done when

- The red test passes. It is the only test under `tests/` that names `autoEscalate`.
- No file under `hooks/` or `.claude-plugin/` names `autoEscalate`. Under `docs/`, only files under `docs/cards/` and `docs/spikes/` name it. `CHANGELOG.md` names it only in sections already released and in this card's entry.
- With `modResume` named in `early`, a verdict refuted on the gate is resumed by the mod with the wording `resumed by the mod agent=<id>`, and a review refute sends the worker nothing. The tests in `tests/modresume.test.ts` and `tests/hooks4-review.test.ts` show both.
- `reviewResumeText` is gone from `hooks/lib/review.ts` and nothing imports it.
- Every test that set or named the option is handled by one of the letters under Decided. The hand-back lists each changed or removed test with its file and its letter, and names the boolean option that replaced it in `tests/configcmd.test.ts`.
- No existing test is deleted, weakened or inverted except the ones this card names: tests changed under letters (b), (c), (d) and (e), the reworded names and the dropped `(autoEscalate)` assertion in `tests/modresume.test.ts`, the test of the old wording in `tests/modresume.test.ts`, and the tests of `reviewResumeText` in `tests/review.test.ts` and `tests/node/reviewlabel.node.mjs`.
- The test that checks every manifest option against the config table passes with no skip list and no option left over on either side.
- `docs/configuration.md`, `docs/contracts.md`, `docs/review-and-merge.md` and `CHANGELOG.md` hold the texts given under Decided.
- The hand-back states the size of `hooks/register.ts` in bytes before and after; it does not grow.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/options.test.ts: a user options value autoEscalate set to true, with no early list, loads with no error and a verdict refuted on the gate sends the worker nothing
- Red test: failed before the change (.delegation/MOD-550/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2664 pass, 0 fail, 1496 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 3 s · verify pass reused at merge
- Gate test: pass · 2613 pass, 0 fail, Ran 2613 tests across 142 files. [114.71s] · 1.9 min · verify pass reused at merge
- Test files changed: 13 (tests/automode.test.ts, tests/configcmd.test.ts, tests/hooks.test.ts, tests/hooks2-queue.test.ts, tests/hooks2-spend.test.ts, tests/hooks3-workers.test.ts, tests/hooks4-review.test.ts, tests/hooks4-verdict.test.ts, +5 more); tests added: 41
- Worker ran:
  - `rg autoEscalate` across hooks, .claude-plugin, docs, tests -> only the red test names it, plus docs/cards, docs/spikes and released CHANGELOG sections
  - the node suite, typecheck and validate again after the last edit -> all clean

## Review

Brain review (Fable 5.2): read every changed line of hooks/, .claude-plugin/plugin.json and the docs at db8122b, and the test diffs of tests/options, hooks2-spend, hooks4-review and automode. The option autoEscalate is gone from the manifest, the config table, the Config type and the config read. The send in finalizeOnce is now switched by modResume in early alone, with the one wording; the review-refute send, reviewResumeText and the performed flag are removed, so a review refute always goes to the main assistant. Tests follow the card's letters: gate, red, sha and prove resumes name modResume; no-report and review-refute cases assert nothing sent and the plain advice; tests that only used the resume to reach later assertions send it as the main assistant. Two config counts move 65 to 64 with the removed row. One Sonnet attempt; review 19 confirmed, 2 unverifiable, 1 misreported (two store-before-rename tests changed, not three), none refuted. Gates: validate 0, node 2664, typecheck 0, engine 2613. hooks/register.ts 693,602 to 692,769 bytes.
