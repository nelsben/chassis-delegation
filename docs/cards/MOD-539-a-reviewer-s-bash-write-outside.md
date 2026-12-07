---
id: MOD-539
title: A reviewer's Bash write outside the temporary folder is refused
domain: mod
tier: standard
status: merged
issue: 772
scope: [hooks/lib/brain.ts, hooks/lib/review.ts, hooks/register.ts, hooks/templates/review.md, tests/node/outsidewrites.node.mjs, tests/hooks4-review.test.ts, docs/review-and-merge.md, CHANGELOG.md, tests/brain.test.ts]
forbid: [tests/harness.ts, hooks/lib/allow.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, tests/gaterun.test.ts, hooks/lib/outside.ts, hooks/templates/brief.md, docs/guide.md, docs/contracts.md, docs/internals.md]
red_test: tests/node/outsidewrites.node.mjs: bashWrites lists an absolute redirect target outside the root in outside, and paths stays empty
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 10
---
## Why

A reviewer is meant to change nothing, but its Bash check only looks for writes under its worktree and the session's repo: a redirect to an absolute path anywhere else runs. One reviewer left a file in a person's own folder that way. The write scanner already resolves such a target and then drops it; this card keeps it in a second list and has the reviewer's guard refuse it unless it is in the temporary folder.

## Decided

The scanner (`scan` in `hooks/lib/brain.ts`):

- `scan` returns a third list, `outside`: each write target it resolved to an absolute path that is not under the root and is not one of the device targets it skips today (`SKIP_TARGET`), normalised, once each. It is filled in `add`, at the point where a resolved target that is not under the root is dropped today.
- `paths` and `commits` are built exactly as today.
- `scan` and `bashWrites` take an optional fourth argument, `tmp`: the value of the `TMPDIR` environment variable. `$TMPDIR` and `${TMPDIR}` in a target resolve to it, as `$HOME` resolves to `home`. A `TMPDIR=` assigned a literal earlier in the command wins over the argument. With neither, the target is unknown, as today.
- `bashWrites` returns `{ paths, commit, outside }`. `bashCommits` is unchanged.
- A target the scanner cannot resolve (a variable set by a command, such as `f=$(mktemp)`) stays unknown and is in neither list. The scanner's comment says it is an accident tripwire, not adversary-proof; that stays true and the comment gains one sentence for `outside` and `$TMPDIR`.

The temporary folder (a new exported pure function in `hooks/lib/brain.ts`):

- `inTempFolder(path: string, tmp?: string): boolean` is true when the normalised path is, or is under, one of: `/tmp`, `/private/tmp`, `/var/tmp`, the `tmp` value with its trailing slashes cut, and that value's twin across `/private` (a value that starts `/var/` also counts as `/private/var/...`; one that starts `/private/var/` also counts as `/var/...`).
- An empty or absent `tmp` adds nothing. A folder whose name only starts the same (`/tmpx`, `/tmp-old`) is not the temporary folder.

The reviewer's guard (`reviewerGuard` in `hooks/register.ts`):

- It reads `TMPDIR` with `tmpDirOf($)`, imported from `hooks/lib/outside.ts`, and passes it to `bashWrites`.
- Today's check runs first and is unchanged: for each of the two folders, a write under the folder or a commit is refused with today's line.
- When both folders pass, it reads `outside` from the scan against the folder the reviewer runs in (`spawn.cwd ?? root`). The first entry for which `inTempFolder` is false is refused with the new line, naming that path. A command whose every outside target is in the temporary folder runs.
- The `catch` stays as it is: a scan that throws is logged with `debug` and the command runs.
- No worker rule and no brain rule changes.

The new line (`hooks/lib/review.ts`, beside `reviewerDeny`), one line, exactly:

```ts
export const reviewerOutsideDeny = (label: string, path: string): string =>
  `chassis-delegation: a reviewer never edits (${label} review): Bash refused, it writes ${path}, outside the temporary folder. Write scratch files under $TMPDIR or /tmp, or write none, and hand back.`
```

The texts:

- `hooks/templates/review.md`, in the rule that starts `- Edit nothing, and never fix anything`: replace `no Bash command that writes a file,` with `` no Bash command that writes a file outside the temporary folder (`$TMPDIR` or `/tmp`), ``. Nothing else in the template changes.
- `docs/review-and-merge.md`, in the paragraph under `### What the review must check`, directly after the sentence that ends `never write it.`, add: ``The mod refuses a reviewer's Edit, Write, MultiEdit and NotebookEdit calls, and a Bash command that writes under its worktree or the session's repo, commits there, or writes a path outside the temporary folder (`/tmp`, `/private/tmp`, `/var/tmp` or `$TMPDIR`). The Bash check is a tripwire for accidents: a target it cannot resolve, such as a variable set by `mktemp`, is not refused.``
- `CHANGELOG.md`, under `## Unreleased`, `### Fixed`:

```
- **A reviewer's Bash write outside the temporary folder is refused.** A reviewer's command that sent output to an absolute path outside its worktree and the session's repo used to run. It is now refused with a line that names the temporary folder (`$TMPDIR` or `/tmp`), where a scratch file still passes. Nothing needs changing. (MOD-539, #772)
```

## Left to you

- The order of the checks inside `inTempFolder` and the names of local variables.
- Whether the engine test is one `test` or two, and where in `tests/hooks4-review.test.ts` it sits. The harness sets `TMPDIR` to `/tmp/td`, `HOME` to `/home/u` and the root to `/repo/acme-app`.
- `tests/gaterun.test.ts` is forbidden on purpose: it is named above only because it must stay as it is and pass.

## Not in this card

- No count or refusal of a worker's write outside its worktree (a later card counts them).
- No refusal of a target the scanner cannot resolve.
- No Windows temporary paths.
- No check of the worktree's head or status before and after a review.

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 90 seconds).

## Done when

- The red test passes. `tests/node/outsidewrites.node.mjs` loads `hooks/lib/brain.ts` and checks that `bashWrites('echo x > /elsewhere/a.txt', '/repo/root', '/home/u')` has `outside` equal to `['/elsewhere/a.txt']` and `paths` equal to `[]`.
- The same node file checks, each by name: `git log -3 2>/dev/null` gives an empty `outside` and empty `paths`; a redirect to `/tmp/a`, to `/private/tmp/a` and to `$TMPDIR/a` (with the fourth argument `/var/folders/ab/T/`) is listed in `outside` and `inTempFolder` is true for each listed path; `f=$(mktemp); git diff > "$f"` gives an empty `outside`; `tee /elsewhere/b`, `cp a /elsewhere/c` and `> ~/notes.txt` (home `/home/u`) are listed; a target under the root is in `paths` and not in `outside`; `inTempFolder` is false for `/tmpx/a` and `/home/u/tmp/a` and true for `/private/var/folders/ab/T/x` when its second argument is `/var/folders/ab/T/`.
- `tests/hooks4-review.test.ts` gains one test: a reviewer's `echo x > /elsewhere/notes.txt` is refused with one line that contains `outside the temporary folder`, the path and the task label; `git log --oneline -3 2>/dev/null`, `git show 1234abcd:a/x.ts > /tmp/x.txt`, a redirect to `$TMPDIR/x.txt` and `f=$(mktemp); git diff > "$f"` are not refused; the same `/elsewhere` command from the worker is not refused by this rule.
- In `hooks/lib/brain.ts`, `paths` and `commits` are built exactly as before: in `tests/brain.test.ts` the only change is that the five tests that compare a whole `bashWrites` result with `toEqual({ paths, commit })` (three under GH-113, two under MOD-20) gain the `outside` list that command gives (`outside: []` where it writes nothing outside the root); no other line of that file changes and every test in it passes, and the brain's guard and the worker's scope check in `hooks/register.ts` are not changed.
- The reviewer's refusals that exist today keep their line word for word: a write tool, a Bash write under its worktree or the session's repo, a commit.
- `hooks/templates/review.md` and `docs/review-and-merge.md` carry the sentences the card gives. `CHANGELOG.md` has the line the card gives under `## Unreleased`, `### Fixed`.
- No existing test is deleted, weakened or inverted.
- The hand-back states the size of `hooks/register.ts` in bytes before and after. It may grow by up to 600 bytes: the import of `tmpDirOf` and `inTempFolder`, and the reviewer guard's second check.

## Testing

- Planned: tests/node/outsidewrites.node.mjs: bashWrites lists an absolute redirect target outside the root in outside, and paths stays empty
- Red test: failed before the change (.delegation/MOD-539/red-2.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2541 pass, 0 fail, 1291 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2404 pass, 0 fail, Ran 2404 tests across 131 files. [90.16s] · 1.5 min · verify pass reused at merge
- Test files changed: 3 (tests/brain.test.ts, tests/hooks4-review.test.ts, tests/node/outsidewrites.node.mjs); tests added: 12
- Worker ran:
  - node suite (tests/node/run.mjs) -> 2541 pass, 0 fail.
  - node bin/typecheck.mjs . -> exit 0.
  - claude plugin validate -> passed.
  - claude plugin test (whole engine suite, foreground) -> 2404 pass, 0 fail (88 s).
- Attempts: 2

## Review

Brain review (Fable 5.2): read the diff at f01be6f. Nine files. The scanner keeps a third list, `outside`, filled where a resolved target outside the root was dropped before; `paths` and `commits` are built as before. `$TMPDIR` resolves from a fourth argument unless the command assigns it; a name assigned a value the scanner cannot resolve is now recorded as unknown and still reads as unresolved, as before. `inTempFolder` covers /tmp, /private/tmp, /var/tmp, the TMPDIR value and its twin across /private. The reviewer's guard runs its old check first, unchanged, then refuses the first outside target that is not in the temporary folder, with the card's line. The first attempt failed its gate because the card forbade tests/brain.test.ts while five tests there compare the whole `bashWrites` result: a card fault, corrected, and the second attempt added `outside: []` to those 14 assertions and nothing else. hooks/register.ts 665,312 to 665,694 bytes (+382, under the 600 allowed). Review: 17 confirmed, 2 unverifiable (a timing and the steps behind the red file), 0 refuted. Gates green: validate, node 2541, typecheck, engine 2404.
