---
id: MOD-637
title: No push lines while the pull request text holds a listed word
domain: mod
tier: standard
tier_reason: every rule, text and test change decided in the card; one pure function and two print sites
status: merged
judged: 83850a124e9c4367dfa782d9733f7c54099c982a
patch: 9c1fd1503b101cc348ef310077336ae84b2e4fba
issue: 984
fixes: []
scope: [hooks/lib/mergecmd.ts, tests/node/prwordhold.node.mjs, hooks/register.ts, tests/merge.test.ts, tests/finishissue.test.ts, tests/agentmerge.test.ts, tests/mergecheck.test.ts, tests/pathlog.test.ts, docs/configuration.md, docs/guide.md, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, hooks/lib/planstate.ts, hooks/lib/planorder.ts, hooks/lib/plancheck.ts, hooks/lib/landtree.ts, hooks/lib/repoview.ts, hooks/lib/redact.ts, hooks/lib/findings.ts, hooks/lib/postrule.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 12
---
## Why

The merge tool writes the pull request text from the card and prints the lines that publish it. That text is not passed through the redaction list, so a listed word in a card's title or body goes out with the push. MOD-636 added the rule for filing issues (`postRefusal` in `hooks/lib/postrule.ts`, `postBlocked` in `hooks/register.ts`); this card applies it to what merge prints and to the close merge finish runs.

## Decided

### The pure part: `hooks/lib/mergecmd.ts`

- Add `prWordHold(o: { id: string; title: string; prText: string; list: readonly string[] }): string | undefined`. Import `survivingWord` from `./findings`.
  - The title holds a word when `survivingWord(o.title, o.list)` is defined.
  - The file's lines that hold a word: split `o.prText` on `\n`; a line holds a word when `survivingWord(line, o.list)` is defined; number lines from 1.
  - With neither, return `undefined`.
  - Otherwise the parts, in this order, joined with `; `: `title` when the title holds a word; then `.delegation/<id>/pr.md line <n>` for one line or `.delegation/<id>/pr.md lines <a>, <b>, …` for more (numbers joined with `, `).
  - Return exactly: `` `the pull request text holds a word from your redaction list (${parts}). Change the card's text or the file, then run /delegation merge ${o.id} again` ``.
  - The word itself is never in the text.

### The read: `hooks/register.ts`

- Add `async function repoVisibility($: Host, cwd: string, ownerRepo: string | undefined): Promise<PostVisibility>`. With no `ownerRepo` it returns `'unknown'` and runs nothing. Otherwise it sets `landRepo = ownerRepo` (the allowlist passes the read only for `landRepo`, as finish already does for `closeRepo`), reads with `readRepoView(ownerRepo, Date.now(), repoViews, …)` through the same run wrapper `postBlocked` uses, and returns the visibility.
- Make `postBlocked` call `repoVisibility` for its read, so the two share one read path. Its behaviour does not change.

### Merge prepare: `mergePrepare`, the remote target only

- Only the `remoteBlock(REMOTE_LEAD, …)` branch changes (about line 4340). The local-target block (`localLead`, a local fast-forward) is unchanged and makes no read.
- After `pr.md` is written and before the block is built, read `vis = await repoVisibility($, repo, ownerRepo)`. This is one `gh repo view`, once per prepare run.
- **`vis` is `'private'`:** the block as today, whatever the list holds.
- **`vis` is not private and `cfg.redact` is empty:** in place of the whole block (lead, fence and `then:` line) print one line: `` `not printed: ${postRefusal(ownerRepo, vis, 0)}` ``.
- **`vis` is not private and the list holds a word:** read the `pr.md` text just written and run `prWordHold({ id, title, prText, list: cfg.redact })` with the `title` the block carries. When it returns a text, in place of the whole block print `` `not printed: ${hold}` ``. Otherwise the block as today.
- Everything else in prepare runs and prints as today: the gates, the rebase, the merged card commit, `pr.md`, the lines before the block. Running merge again after the fix prints the block.

### Merge finish: `finishRecord`

- The repo is `own`: today it is read with `git remote get-url origin` only when the card has an issue. Keep that. When the card has no issue, take it from `${root}/.git/config` with `gitConfigValue(…, 'remote "origin"', 'url')` and `ownerRepoOf`, as `landWith` does, so no new command runs.
- Read the visibility only when `cfg.redact` is empty: `vis = await repoVisibility($, root, own)`, before the closes run (before `if (plan.task && closeRepo)`). With a word in the list, finish makes no read and is unchanged.
- When the list is empty and `vis` is not private, `reason = postRefusal(own ?? 'origin', vis, 0)`, and:
  - **The closes.** No `gh issue close` runs (neither the task's nor an ancestor's). When the card has an issue and a `closeRepo`, the output gains `` `issue #${cardIssue} not closed: ${reason}` `` where the `closed #<n>` lines go. The reads of the parent and ancestors run as today.
  - **The remote block.** When there are lines for it, in place of the block print `` `not printed: ${reason}` ``.
  - **The publish line** (a local target). In place of `publishLine(def)` print `` `not printed: ${reason}` ``, unless the same `not printed:` line is already in the output; it is printed at most once.
  - The merged record, the ledger row, the release of blocked cards, the `<id> merged at <sha>` line and the release line are written and printed as today.
- With a private repo, or a word in the list, finish is unchanged.

### What is not tested, and the docs say so

Commit messages, the diff and the card file that rides in the branch are not tested.

### Docs and changelog

- **`docs/configuration.md`.** In the paragraph MOD-636 added after **The scrub**, add: on a repo that is not private, merge prints no push block, finish block or publish line and runs no issue close while the list is empty; with a list, merge tests the pull request's title and `pr.md` before it prints the push block and names where a word was found; commit messages, the diff and the card file are not tested.
- **`docs/guide.md`.** In the merge section (the paragraph that describes the block merge prepare prints), add two sentences with the same rule and the `not printed:` line.
- **`CHANGELOG.md`.** Under `## Unreleased`, `### Changed` (MOD-636 adds the section), add this bullet after MOD-636's:

~~~
- **No push lines while the pull request text holds a listed word.** On a repo that is not private, the merge tool tests the pull request's title and text against your redaction list before it prints the lines that publish them. When a word is found it prints where, and no lines. With an empty list on such a repo it prints no push lines, and merge finish closes no issue there. (MOD-637, #984)
~~~

### Tests

- **`tests/node/prwordhold.node.mjs`** (new, the red test): `prWordHold` with list `['globex']`:
  - title `Fix Globex export`, clean text: `(title)`;
  - clean title, text whose lines 4 and 9 hold `globex`: `(.delegation/T-1/pr.md lines 4, 9)`;
  - both: `(title; .delegation/T-1/pr.md line 2)`;
  - `globex` inside a longer word counts (`globexcorp`), as `survivingWord` already does;
  - nothing found: `undefined`;
  - the returned text never holds `globex` in any case.
- **`tests/merge.test.ts`**, a new `describe('MOD-637: …')`. Answer `gh repo view` with `{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}` for a public repo:
  - prepare, public, `{ options: { redact: 'globex' } }`, a card whose title holds `Globex`: the output has no ```` ```sh ```` fence, holds the `not printed:` line naming `title`, and `pr.md` exists;
  - the same with the word only in the card body: the line names `pr.md` and line numbers, not `title`;
  - the same on a private repo (the harness default): the block is printed as today;
  - a public repo with an empty list: prepare prints the whole `not printed: acme/acme-app is public and …` line (the test file's repo) and no fence; finish then runs no `gh issue close`, prints `issue #<n> not closed:` for a card with an issue, prints no fence, and the ledger holds the `merged` row;
  - a public repo, list `globex`, text that holds none of it: the block is printed as today;
  - a local-target finish on a public repo with an empty list: the last line is not `publish: git push -u origin work`, and the output holds one `not printed:` line.

### Existing tests this card changes

Prepare on a remote target now runs one `gh repo view`, and finish runs one when the list is empty. Change only these kinds of assertion, and no expected output line:

1. **Whole argv sequences** that now include the read at its place: `tests/merge.test.ts` near line 95 (prepare happy path) and near line 496 (finish happy path). Insert the one `['gh', 'repo', 'view', '<repo>', '--json', 'visibility,defaultBranchRef']` entry where it runs. The local-target prepare sequence near line 923 makes no read and stays as it is.
2. **"No gh command" assertions** across prepare and finish: `tests/merge.test.ts` near lines 742 and 1329. Make them ignore `gh repo view` and keep the rest of what they assert.
3. **A fake gh that answers every argv** in a merge test would answer the read with something that is not visibility JSON. Let `gh repo view` fall through to the harness default (return `undefined` for `argv[1] === 'repo'`). Check `tests/finishissue.test.ts`, `tests/agentmerge.test.ts`, `tests/mergecheck.test.ts` and `tests/pathlog.test.ts` for such handlers; none is known now.

If an assertion of another kind fails, say which and why in the hand-back. `tests/harness.ts` is not changed.

## Left to the worker

- Whether the title test sits in `prWordHold` or beside it, as long as the returned text is the one above.
- The name of the `describe` blocks and of any test helper.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Done when

- see the body

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-637/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 6 s · verify pass reused at merge
- Gate node: pass · 3114 pass, 0 fail, 1661 skipped (engine tests: claude plugin test runs them) · 17 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 4 s · verify pass reused at merge
- Gate test: pass · 2777 pass, 0 fail, Ran 2777 tests across 158 files. [188.84s] · 3.2 min · verify pass reused at merge
- Test files changed: 2 (tests/merge.test.ts, tests/node/prwordhold.node.mjs); tests added: 13
- Worker ran:
  - whole engine suite run 5 times in the foreground -> final run 2777 pass, 0 fail
  - could not run the `gh repo view` read against a real GitHub repo (the harness answers it)

## Review

Brain review (Opus 5.5): read the whole diff. prWordHold in mergecmd.ts gives the card's text, naming the title and the pr.md line numbers, never the word. repoVisibility is shared by postBlocked, merge prepare (remote target only, after pr.md is written) and finish (only when the list is empty), with one cached gh repo view. Finish holds the issue close and swaps the remote block or local publish line for one `not printed:` line. Docs and CHANGELOG match. Reviewer 19 confirmed, 2 unverifiable (earlier runs), 0 refuted. Hygiene scan clean.
