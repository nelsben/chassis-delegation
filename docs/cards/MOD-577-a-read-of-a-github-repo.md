---
id: MOD-577
title: A read of a GitHub repo's visibility and default branch: one allowlist form and a pure helper
domain: mod
tier: standard
tier_reason: allowlist change with exact shapes and a merge-time branch; default tier
status: merged
judged: cbc8765fe0a25d3798223d078050ba7286bc2f94
patch: 68861fb81ece1217a3c9a066b746198c0c8ef6e9
issue: 865
fixes: []
scope: [hooks/lib/repoview.ts, hooks/lib/allow.ts, tests/harness.ts, tests/node/repoview.node.mjs, CHANGELOG.md]
forbid: [hooks/register.ts, hooks/lib/gates.ts, hooks/types/**, hooks/lib/version.ts, hooks/lib/ghguard.ts, docs/upgrading.md, README.md, .claude-plugin/**, bin/**, tests/node/regsize.node.mjs, hooks/templates/**, docs/cards/**, tests/allow.test.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs tests/node/repoview.node.mjs
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 8
---
## Why

Later changes must know whether a repo is public before the mod posts there, and setup will name the remote's default branch. This adds only the read: one exact read-only gh form and a pure helper with a caller-owned ten-minute cache, plus a test harness default so existing tests stay unchanged when callers arrive.

## Decided

Read first: in `hooks/lib/allow.ts`, the header comment's list of allowed forms, `checkArgv` (its merge-time branch and `isMergeIssueView`), `checkGh`, `ISSUE_REPO` and the `AllowConfig` fields `landRepo` and `issueRepo`; in `tests/harness.ts`, the `process.run` hook (the default answer for an unanswered command); `tests/node/ghguard.node.mjs` for the node test style.

The mod will later need to know whether a GitHub repo is public before it posts there (later cards). This card adds the read and its allowlist form only. Nothing in `hooks/register.ts` calls it yet.

1. **The allowlist form.** Exactly `gh repo view <repo> --json visibility,defaultBranchRef`, where `<repo>` equals the configured `landRepo` or the configured `issueRepo` (either one set and of `owner/name` shape). Any other `gh repo` command, another repo, other or more fields, a missing `--json`, `--web` or `-w`, or an extra argument is refused with `gh repo is not on the list: only repo view <landRepo|issueRepo> --json visibility,defaultBranchRef`. In `checkGh`, `args[0] === 'repo'` goes to this check before the `pr` test.
2. **It passes while `/delegation merge` runs.** In `checkArgv`'s merge-time branch, the same exact form is accepted ahead of the remote refusal, beside `isMergeIssueView`. Every other gh command keeps being refused there.
3. **The header comment** gains one line in the gh group: `gh repo view <landRepo|issueRepo> --json visibility,defaultBranchRef   (read-only; also while /delegation merge runs)`.
4. **A new file `hooks/lib/repoview.ts`, pure:**
   - `export type RepoView = { visibility: 'public' | 'private' | 'unknown'; defaultBranch?: string }`.
   - `export const REPO_VIEW_TTL_MS = 600_000`.
   - `export function parseRepoView(stdout: string): RepoView`: the JSON's `visibility` `PUBLIC` is `public`; `PRIVATE` and `INTERNAL` are `private`; any other value, a missing field or text that is not JSON is `unknown`. `defaultBranch` is `defaultBranchRef.name` when it is a non-empty string, else absent.
   - `export async function readRepoView(repo, at, cache, run): Promise<RepoView>`: `repo` a string, `at` the time in ms, `cache` a `Map<string, { at: number; view: RepoView }>` the caller owns, `run` a function taking an argv and answering `{ exitCode, stdout }` (or throwing).
     - A repo not of `owner/name` shape answers `{ visibility: 'unknown' }` with no run.
     - A cached entry younger than `REPO_VIEW_TTL_MS` (`at - entry.at < REPO_VIEW_TTL_MS`) is answered with no run.
     - Otherwise it runs `['gh', 'repo', 'view', repo, '--json', 'visibility,defaultBranchRef']`. Exit code 0 answers `parseRepoView(stdout)`, and that answer is cached under `repo` with `at` only when its visibility is not `unknown`. A non-zero exit or a throw answers `{ visibility: 'unknown' }` and is not cached.
     - Nothing is written to a file. The module imports nothing from the engine.
5. **The test harness default.** In `tests/harness.ts`'s `process.run` hook, an unanswered run whose argv is `gh repo view <anything> --json visibility,defaultBranchRef` answers exit code 0 with stdout `{"defaultBranchRef":{"name":"main"},"visibility":"PRIVATE"}`. A test's own `run` answer still comes first. Every other default stays to the character.

## Docs and changelog (word for word)

`CHANGELOG.md`, under `## Unreleased`, `### Added`, after the entries that are there:

~~~
- **A read of a GitHub repo's visibility and default branch.** The allowlist gains one read-only form, `gh repo view <landRepo|issueRepo> --json visibility,defaultBranchRef`, also allowed while `/delegation merge` runs. Nothing calls it yet; later changes use it before posting. (MOD-577, #865)
~~~

No other doc changes.

## Tests

- New `tests/node/repoview.node.mjs` (the red test is here; it imports `hooks/lib/repoview.ts` and `hooks/lib/allow.ts`):
  - `parseRepoView`: `PUBLIC` → public; `PRIVATE` → private; `INTERNAL` → private; `"SECRET"` → unknown; `{}` → unknown; `not json` → unknown; `defaultBranch` is `main` from `{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}` and absent when `defaultBranchRef` is null.
  - `readRepoView` with a fake `run` that counts calls: the first read runs once with the exact argv; a second read at `at + 599_999` does not run; a read at `at + 600_000` runs again; a failed run (exit 1) answers unknown and the next read runs again; a throwing run answers unknown; an `unknown` parse is not cached; `"not a repo"` answers unknown with no run.
  - `checkArgv` with `{ landRepo: 'o/land', issueRepo: 'o/issues' }`: accepts the exact form for `o/land` and for `o/issues`; refuses it for `o/other`, with `--json visibility`, with `--json visibility,defaultBranchRef,description`, with `--web`, with no `--json`, and `gh repo edit o/land`; with neither repo configured, the form is refused; the refusal reason for `gh repo edit o/land` is exactly the line of point 1.
  - Merge time: with `merge` set in the config as `tests/allow.test.ts` builds it (copy that shape), the exact form passes and `gh repo edit o/land` is refused.
- `tests/allow.test.ts` and every other test pass unchanged. No existing test changes. If one fails, stop, commit what you have and say in the report which test and why.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

- The name of the check function in `allow.ts` and where in the file it sits.
- Write one `choice:` line in the hand-back for each thing you decided that the card did not.

## Not in this card

- Any caller of `readRepoView`, the session's cache and any line that names a repo's visibility: later cards.
- `gh issue view` in any new form.
- The gh write guard (`hooks/lib/ghguard.ts`): `gh repo view` is already a read there.
- The upgrading notes (`docs/upgrading.md`): the release card writes them.

## Done when

- See the card body.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs tests/node/repoview.node.mjs
- Red test: failed before the change (.delegation/MOD-577/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 16 s · verify pass reused at merge
- Gate node: pass · 2837 pass, 0 fail, 1561 skipped (engine tests: claude plugin test runs them) · 31 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 11 s · verify pass reused at merge
- Gate test: pass · 2677 pass, 0 fail, Ran 2677 tests across 150 files. [142.81s] · 3.9 min · verify pass reused at merge
- Test files changed: 2 (tests/harness.ts, tests/node/repoview.node.mjs); tests added: 9

## Review

Brain review (Opus 5.5): the diff matches the card. repoViewOk takes exactly view <repo> --json visibility,defaultBranchRef with the repo of owner/name shape and equal to landRepo or issueRepo; checkGh sends gh repo to it with the card's refusal line; the merge-time branch accepts it ahead of the remote refusal; header line added. hooks/lib/repoview.ts is pure: parseRepoView maps PUBLIC, PRIVATE/INTERNAL, else unknown, defaultBranch from defaultBranchRef.name; readRepoView uses the caller's map with the ten-minute TTL, caches only known answers, a failed or throwing run is unknown. The harness default answers the exact six-word form as PRIVATE with default branch main, after a test's own answer. No register.ts change, no existing test changed. Review 21 confirmed, 2 unverifiable. Hygiene scan clean.
