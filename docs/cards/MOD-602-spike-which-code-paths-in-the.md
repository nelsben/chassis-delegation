---
id: MOD-602
title: Spike: which code paths in the mod are redundant or unused, and what would removing each free
domain: mod
tier: standard
tier_reason: A cross-reference audit with checkable evidence rules set on the card
status: merged
judged: cfda6bf699f4e7ed1e4ffca24f88728f76f0c3a2
patch: ebccc6c56fd0fac47f1495c592a892a6fb2208c4
issue: 914
fixes: []
scope: [docs/spikes/MOD-602-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
purpose: spike
findings: docs/spikes/MOD-602-findings.md
verdicts: [adopt, adapt, skip]
red_test: none
gate: findings
budget: 2-attempts
spend: 12
---
## Why

Issue #914. The main hooks file is within 4,000 bytes of its size ceiling, so the next feature needs room, and the owner asked which redundant or unused paths could go. Features have been added for two months and several jobs now have an older and a newer path. A removal needs evidence that nothing reaches the code, and a statement of what a user of it would lose.

## Questions

1. Which exported names in the files under `hooks/lib/` are imported by no file under `hooks/` other than their own? Give each with its file, the lines it spans, its bytes, and whether a test imports it (a test is not a use).
2. Which functions, constants and hook handlers defined inside `hooks/register.ts` have no reference in that file besides their definition? Same columns.
3. For every option in the config table (`hooks/lib/configtable.ts`), every `/delegation` subcommand and every registered tool: what code runs only when it is set or called, how many bytes of `hooks/register.ts` and of `hooks/lib/` that is, whether the default leaves that code unreached, and how many times this repo's ledger shows it used?
4. Which jobs does the mod do in two ways: two code paths with the same outcome, such as a spawn the brain makes and one the mod makes, a pane and a text form of the same view, two panes with overlapping content, or a built-in fallback beside a platform feature? For each: which path is the default, which is documented, what the lesser path costs in bytes, and what a user of it would lose.
5. Which code exists only for an older engine or plugin-API version: a version check, a feature probe with a fallback, a `try` around an API that may be absent? For each: the fallback's bytes, and the lowest engine version that would make it dead, where the code or docs say.
6. Which ledger row kinds, verdict words and `next=` words that the code can write have a count of zero in this repo's ledger, and which code writes only those?
7. Which test files or describe blocks cover only code listed under questions 1 to 6?
8. Which removals should be carded, in what order, and what does each free and risk? (verdict)

## Before you start

- `hooks/register.ts` is over 700,000 bytes: search it and script over it, do not read it whole. Write a small throwaway script in your scratch folder (not in the repo) for the cross-reference work of questions 1 and 2: list the names, count their references, print the zero and one-reference ones.
- `hooks/lib/configtable.ts` for the options, `docs/configuration.md` and `docs/guide.md` for what is documented, `docs/internals.md` and `docs/upgrading.md` for the engine versions the mod has supported and what earlier releases already removed.
- The repo's ledger is the file `ledger.jsonl` in the folder that holds your brief's folder (it is not in your worktree). Read it with a script, line by line; count rows by their kind and their verdict and `next` words. It covers this one repo, so a count of zero is evidence that this repo never used a path, not that no one does: say so wherever you use it.
- Open cards the mod already has on this ground, so you do not propose them again: an engine floor in the manifest and the removal of older engine paths behind it (both held by the owner), and dropping a repeated hand-back delivery (parked behind a probe). Name them where your findings touch them.

## Rules for this spike

- Change no file in the repo except the findings file. This card removes nothing: it proposes.
- Read only. Run no test and no gate but the findings gate. Make no network call. Install nothing.
- An answer is what you read in the repo, with its `path:line`. What you infer without a source is `⚠ Unverified:` followed by the reason. "Nothing references it" needs the search you ran, stated so a reader can run it again; a name built from a string, reached through a table or called from a template counts as a reference, so check for those before you call something dead.
- A guard is not a candidate because it never fired. Do not propose removing or weakening the command allowlist, the scope and forbid checks, the verifier, the delegate-only rule, the review, or any refusal: list them under `## Not candidates`.
- Never write a home-folder or temp-folder path into the findings file, and no row text from the ledger: counts and kinds only.
- Bytes are of the source as it stands; give them from a count, not an estimate, and say how you counted.

## Done when

- The findings file answers the eight questions in order, each claim with its `path:line`, and each table sorted largest bytes first.
- Every candidate for removal carries: what reaches it today (or the search that found nothing), its bytes in `hooks/register.ts` and in `hooks/lib/`, the tests that would go with it, what a user who relies on it would lose, and whether removing it changes an option, a command, a tool or a contract line (a breaking change that needs an upgrading note).
- The answer to question 8 is a ranked list of removal cards, one line each, in the order to run them: what goes, bytes freed in `hooks/register.ts`, risk (low, medium or high), and whether it needs the owner's yes because it removes something a user can see. It ends with the total bytes the low-risk cards free in `hooks/register.ts`.
- A section `## Not candidates` lists what you looked at and ruled out, one line each with the reason, so the same ground is not searched twice.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Attempts: 2

## Review

Brain review (Fable 5.2): one findings file, 305 lines, no source change. Attempt 1 was sent back for two refuted points (three wrong test-import cells; Q8 items without their tests and lib bytes) and six wrong figures; attempt 2 fixed all eight. Two small wording nits stay in the file: the adaptiveMode row says two test files where one names it, and a test fixture key is described as a property read. Neither changes a conclusion. Verdict adapt: almost nothing in the hooks module is dead (280 bytes), 37 lib exports are (13,435 bytes), and real headroom needs either owner-approved feature removals or a move-out refactor.
