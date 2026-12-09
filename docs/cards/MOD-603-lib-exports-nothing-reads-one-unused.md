---
id: MOD-603
title: Lib exports nothing reads, one unused function and the /delegation init pointer are gone
domain: mod
tier: standard
tier_reason: A removal list across sixteen lib files and eleven test files, mechanical but wide
status: merged
judged: c416a247808f27cf44e411e0cb67b02524d5225f
patch: 0f04f634d9adaee9e0b86b0de543f5939cd7879c
issue: 916
fixes: []
spike: MOD-602
scope: [hooks/lib/dashboard.ts, hooks/lib/metrics.ts, hooks/lib/configcmd.ts, hooks/lib/dispatch.ts, hooks/lib/scheduler.ts, hooks/lib/brief.ts, hooks/lib/norepo.ts, hooks/lib/configeff.ts, hooks/lib/compaction.ts, hooks/lib/verify.ts, hooks/lib/retention.ts, hooks/lib/cost.ts, hooks/lib/live.ts, hooks/lib/tier.ts, hooks/lib/brain.ts, hooks/lib/rules.ts, hooks/register.ts, tests/brief.test.ts, tests/configcmd.test.ts, tests/consistent.test.ts, tests/dashboard.test.ts, tests/glyph.test.ts, tests/metrics.test.ts, tests/norepo.test.ts, tests/resources.test.ts, tests/scheduler.test.ts, tests/verify.test.ts, tests/hooks2-init.test.ts, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/lib/adaptive.ts, hooks/lib/classof.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/**, hooks/templates/**, docs/cards/**, docs/spikes/**]
red_test: claude plugin test . (tests/hooks2-init.test.ts: /delegation init no longer answers with the pointer text)
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

The read of the code in docs/spikes/MOD-602-findings.md (Q1, Q2, Q8) found exported names under hooks/lib that nothing in hooks/ reads, one function in hooks/register.ts with no caller, and a /delegation init answer that only points at setup --scaffold. They cost reading time and test time and do nothing. This card removes them and the tests that cover only them; nothing a person can set changes.

## Tests

These test files name the listed names today (a whole-word grep of `tests/` on main), so each needs blocks removed or rewritten:

- `tests/brief.test.ts`, `tests/configcmd.test.ts`, `tests/consistent.test.ts`, `tests/dashboard.test.ts`, `tests/glyph.test.ts`, `tests/metrics.test.ts`, `tests/norepo.test.ts`, `tests/resources.test.ts`, `tests/scheduler.test.ts`, `tests/verify.test.ts`.
- `tests/hooks2-init.test.ts`: one test pins the pointer text for `/delegation init` and `/delegation init <path>` with `toBe`. It is the red test: change it first so it asserts the pointer text is gone and that `init` gets the unknown-word answer and writes nothing, see it fail, then remove the branch.

Ten of the listed names have no test at all (`isRepoField`, `owedFrom`, `STORE_CAP_BYTES`, `CONFIG_PREFIX`, `CLEAR_COLUMNS`, `SURFACE`, `maxTier`, `DELEGATE_MODES`, `RULES_WORDS`, and the `totalTokens` const). The word `totalTokens` in `tests/harness.ts` is a fixture key of the same spelling, not this export; that file is out of scope.

Several names are common words (`dequeue`, `SURFACE`, `maxTier`, `totalTokens`). Match the exported declaration in the named file, not every use of the word.

## Running the gates

The red test is an engine test, and `claude plugin test` takes a folder, not one file: after you change the init test and before you remove the branch, run the whole engine suite once in the foreground for the red run (about 2 minutes; give the call a timeout of 300000 ms). After the change run the node suite, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground with the same timeout. If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

The design is yours. In your hand-back, list each design choice you made as a line that starts `choice:`.

## Not in this card

- `heldRun`, `adaptiveMode` and `classOfFiles`: groundwork for held work.
- `checkGateCommand` and `fillFiles`: they sit in the allowlist and gate files, which this card does not touch.
- The tool-name constants `DISPATCH_TOOL_NAME`, `VERDICT_TOOL_NAME` and `CARD_TOOL_NAME`.
- Names that are exported but read inside their own file: dropping the `export` word is not worth a change.
- Every feature removal the findings list as needing the owner's yes (lesson proposals, the dashboard band and pane, the transcript debrief), the spawn paths, and the reader for the retired verdict word.
- Moving any function out of `hooks/register.ts`.

## Done when

- None of these exported declarations exists any more, and no file under hooks/ or tests/ names one of them as that export: in hooks/lib/dashboard.ts `bandLines`, `decisionText`, `STATUS_TOOL`, `statusToolText`, `STATUS_TOOL_NAME`, `CLEAR_COLUMNS`; in hooks/lib/metrics.ts `applyMetric`, `isFalseRefute`, `noteSession`, `lastSessions`; in hooks/lib/configcmd.ts `manifestDefaults`, `CONFIG_PREFIX`; in hooks/lib/dispatch.ts `resourceOverlapRefusal`, `resourceOverlapWarning`; in hooks/lib/scheduler.ts `alreadyQueuedPart`, `dequeue`, `parseMaxWorkers`; in hooks/lib/brief.ts `sharedResource`, `scopeInsideForbid`; in hooks/lib/norepo.ts `noRepoVerdictText`; in hooks/lib/configeff.ts `isRepoField`; in hooks/lib/compaction.ts `owedFrom`; in hooks/lib/verify.ts `isWorkPresentDeny`; in hooks/lib/retention.ts `STORE_CAP_BYTES`; in hooks/lib/cost.ts the exported const `totalTokens`; in hooks/lib/live.ts `SURFACE`; in hooks/lib/tier.ts `maxTier`; in hooks/lib/brain.ts `DELEGATE_MODES`; in hooks/lib/rules.ts `RULES_WORDS`.
- Before you delete a name, grep hooks/ for it as a whole word. If anything under hooks/ other than its own definition reads it, leave that name in place and say so in the hand-back; the list above was read from main and you are the check on it.
- `issueIsOpen` and its comment are gone from hooks/register.ts. `viewIssue` and its other callers are untouched.
- The `init` branch of the /delegation command in hooks/register.ts is gone: `/delegation init` and `/delegation init <path>` now get the same answer as any word the command does not know, and write nothing. The text `init has folded into setup` appears nowhere under hooks/ or tests/.
- A helper that is not exported and is left with no reader only because of these removals is removed too, and an import left unused is removed. Nothing else is removed: an exported name that anything else under hooks/ reads stays, whatever its tests look like.
- Tests: a test block that checks only removed names is deleted. A block that checks a live name and merely uses a removed name is rewritten so its check of the live name stays. A test file is deleted whole only if every block in it checked only removed names; no file outside the scope list is deleted or changed.
- These names stay exactly as they are: `heldRun`, `adaptiveMode`, `classOfFiles`, `checkGateCommand`, `fillFiles`, `DISPATCH_TOOL_NAME`, `VERDICT_TOOL_NAME`, `CARD_TOOL_NAME`, and the fixture key `totalTokens` in tests/harness.ts.
- No option, tool, subcommand other than `init`, ledger field, stored value or printed text changes. The option count stays 48.
- docs/guide.md: the table row for `/delegation setup --scaffold [path]` no longer says that `/delegation init` points there. docs/upgrading.md is history and does not change.
- CHANGELOG.md has, under the existing `## Unreleased` heading, a `### Removed` section with an entry in your words: `/delegation init` no longer has its own pointer message (the command is `/delegation setup --scaffold`), and exported names that nothing read were removed with no change in behaviour. The `### Changed` entry already there is untouched.
- hooks/register.ts is smaller than 716,083 bytes. The hand-back gives its new size in bytes, the list of names removed, any listed name left in place and why, and each test block or file removed.

## Testing

- Planned: claude plugin test . (tests/hooks2-init.test.ts: /delegation init no longer answers with the pointer text)
- Red test: failed before the change (.delegation/MOD-603/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2876 pass, 0 fail, 1581 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2688 pass, 0 fail, Ran 2688 tests across 152 files. [107.07s] · 1.8 min · verify pass reused at merge
- Test files changed: 11 (tests/brief.test.ts, tests/configcmd.test.ts, tests/consistent.test.ts, tests/dashboard.test.ts, tests/glyph.test.ts, tests/hooks2-init.test.ts, tests/metrics.test.ts, tests/norepo.test.ts, +3 more); tests added: 3
- Worker ran:
  - `tsc --noUnusedLocals` over `hooks/` and `tests/` -> the only unused-local errors left are older ones in files unrelated to this card (`IssueOneFields`, `Classi
  - whole-word grep of every removed name and `issueIsOpen` in `hooks/` and `tests/` -> no hits

## Review

Brain review (Fable 5.2): 30 files, 27 lines added and 416 removed, all inside scope. Every listed name is gone with no reader left; the worker also removed four private helpers and three imports the removals left unread. The init test now compares the answer to an unknown word's answer. hooks/register.ts is 715,646 bytes, down 437. Two hand-back slips, neither in the work: the changelog section sits below the Changed entry, not above, and two names it called unread still have readers and were rightly left alone. First attempt, nothing sent back.
