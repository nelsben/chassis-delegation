---
id: MOD-605
title: Spike: which large functions can move out of the hooks module into hooks/lib, what each move needs, and in what order
domain: mod
tier: standard
tier_reason: A read of one large file with a checkable table per question
status: merged
judged: 698629925fb436cf0cfc2758d5d9ca25ac07874a
patch: ecf54bba6c2264c0538ec1a1cbab0a7eb7252d84
issue: 920
fixes: []
scope: [docs/spikes/MOD-605-findings.md]
forbid: [hooks/**, bin/**, tests/**, docs/cards/**, .claude-plugin/**, README.md, CHANGELOG.md]
purpose: spike
findings: docs/spikes/MOD-605-findings.md
verdicts: [adopt, adapt, skip]
red_test: none
gate: findings
budget: 2-attempts
spend: 12
---
## Why

hooks/register.ts is about 715,600 bytes against a ceiling of 720,000 (tests/node/regsize.node.mjs), and docs/spikes/MOD-602-findings.md found that removing unused code frees almost nothing because the large code in that file is live. The room has to come from moving code into hooks/lib with no change in behaviour. The owner wants the moves explored before any is built.

## Questions

1. What are the 25 largest function declarations in hooks/register.ts (top-level or nested in register), by bytes? For each: lines, bytes, how many call sites, and whether it is declared at the top level of the file or inside another function.
2. For each of those 25, what does it depend on that lives in hooks/register.ts: module-level variables it reads or writes, other functions of that file it calls (count and the names), and values it takes from an enclosing function's scope? Which of the 25 depend on nothing but their parameters, the host object and hooks/lib imports?
3. What must stay in the hooks module file for the plugin to load, validate and type-check: hook registrations, tool registrations, literal tool or command names, calls on the host object, state keys? Cite the repo's docs, code comments or the validator's own output for each, and flag what no source in the repo settles.
4. How do the lib files that already hold logic taking the host object do it today (how the host and shared state reach them, how their tests reach them)? Name three examples with path:line, and say which pattern a moved function should follow.
5. Which tests exercise each of the ten largest movable functions, and would any test, type file or doc need to change if the function moved to hooks/lib with a thin call left in its place? Name any test that pins where a function lives or the size of a file other than tests/node/regsize.node.mjs.
6. What is the largest file in hooks/lib today, and is there any limit, convention or cost in the repo (load time, validate, type-check, test boot) that a move into hooks/lib would run into? What does the 720,000-byte ceiling protect, according to the repo?
7. Which move-out cards should be cut, in what order: for each, what moves, to which new or existing lib file, the bytes it frees in hooks/register.ts net of what stays behind, what has to be passed in, the risk, and the tests that would show behaviour is unchanged (verdict)

## Before you start

- Read `docs/spikes/MOD-602-findings.md` first, sections Q2 and Q8: it names four large once-called functions and gives their sizes. Check those figures against the file as it is now; do not copy them.
- `hooks/register.ts` is too large to read whole in one pass. Work from scripts: list declarations with their line spans and byte sizes, then read only the functions you size up.
- The comment in `tests/node/regsize.node.mjs` is the repo's only statement of what the ceiling is for unless you find another.

## Rules for this spike

- Read only. The findings file is the one file you write. Throwaway scripts go in your scratch folder, not in the repo.
- Count a dependency only when you can point at the line: a name the function reads that is declared outside it in `hooks/register.ts`.
- A move is a move: no behaviour change, no renamed option, no changed text. If a function cannot move without one, it belongs under `## Not movable`.
- Do not propose removing a feature, an option or a guard. That ground is covered by `docs/spikes/MOD-602-findings.md`.
- Cards that all change `hooks/register.ts` run one after the other; say so in the order, and keep each card small enough to review as a diff of moved lines.
- No home or temp paths in the findings file, and no ledger row text.
- Every test result you quote must come from a command you ran; this spike runs no test suite, so quote none.

## Done when

- docs/spikes/MOD-605-findings.md answers every question in its own `## Q<n>` section, each with `path:line` evidence from this repo.
- Q7 gives an ordered list of move-out cards. Each names what moves, the lib file it moves to, bytes freed in hooks/register.ts net of the call left behind, what is passed in, risk (low, medium or high), the files a card would need in scope, and the tests that show behaviour is unchanged. It ends with the total bytes freed by the low-risk cards and by all cards, and the headroom to 720,000 after each.
- The findings say which functions should not move and why, in a section headed `## Not movable`.
- The findings end with a section headed `## Decisions this implies`: what the owner has to decide, including whether raising the ceiling would be a sound alternative according to what the repo says the ceiling is for.
- Every claim that no source in the repo settles carries a line that starts `⚠ Unverified: ` with the reason.
- No code, test, config or doc other than the findings file changes.

## Testing

- Planned: none
- Red test: none
- Gate findings: pass · verify pass reused at merge
- Test files changed: none
- Attempts: 2

## Review

Brain review (Fable 5.2): one findings file, 226 lines, no source change. Attempt 1 was confirmed but carried seven wrong figures (two counts, three line or call-site lists, a file count and the subtotals); attempt 2 corrected all seven and the review confirmed each. Verdict adapt: fifteen move-out cards in risk order, about 41,800 bytes freed by the five low-risk ones. Every byte figure is an estimate; no move was built.
