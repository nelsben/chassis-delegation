---
id: MOD-615
title: The gates run when the repo path has a space
domain: mod
tier: standard
tier_reason: two guard files with the rule and the code written out on the card
status: merged
judged: 566e8245145502f2e22e476777adbf46108add85
patch: a9986f46f842e40e64d63dd195c673c977ee750e
issue: 940
fixes: []
spike: MOD-611
scope: [hooks/lib/allow.ts, hooks/lib/gates.ts, tests/node/gateroot.node.mjs, tests/allow.test.ts, CHANGELOG.md]
forbid: [tests/harness.ts, hooks/register.ts, hooks/lib/paths.ts, hooks/lib/repoconfig.ts, hooks/lib/dispatch.ts, hooks/types/**, hooks/lib/version.ts, docs/**, README.md, .claude-plugin/**, bin/**, hooks/templates/**, tests/node/regsize.node.mjs, tests/norepo.test.ts, tests/gaterun.test.ts, tests/merge.test.ts, tests/research.test.ts, tests/paths.test.ts]
red_test: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
gate: validate, node, typecheck, test
budget: 3-attempts
spend: 8
---
## Why

From a repo folder with a space in its path no gate can run: `claude plugin validate|test <worktree>` is refused as not an absolute folder, and a gate-map command that names `{worktree}` or `{files}` is refused as not on the list (issue #923; docs/spikes/MOD-611-findings.md, Q3, Q5 and Q7 card 4). Every gate command is an argv with no shell and a placeholder is filled inside one word, so a space in a path cannot change which command runs or how many arguments it gets. The owner agreed on 2026-12-09 to trust the characters of the engine-supplied session root and nothing else.

## Decided

- The rule: a path passes where an absolute path is wanted if it fits today's plain class, or if it starts with a trusted prefix as exact text and what follows the prefix is nothing, or starts with `/` or `-` and fits the plain class (a path under the folder, or the worktree beside it as `<folder>-<id>`; never a sibling folder whose name merely begins with the same text, such as `<folder>2`). The no-`..`-segment rule reads the whole path in both cases.
- The trusted prefixes are built inside the allowlist from what `AllowConfig` already carries (`root`, `worktreeRoot`); nothing new is passed in and `hooks/register.ts` does not change:
  1. the session root (trailing slashes dropped), when it starts with `/` and holds no control character;
  2. `<worktreeRoot>/<last segment of the root>`, only when the worktree root itself fits the plain class. This is where a worktree sits when a worktree root is configured, and its only odd characters are the root's own.
- Not trusted: a worktree root that holds a space, a task's other repo, a scratch folder outside the root, `{outdir}` text. Their values pass only as today.
- `hooks/lib/gates.ts`, the helper and the two signatures (the bodies otherwise as today):

  ~~~ts
  /** MOD-615: under a trusted prefix: the prefix as exact text, then only plain characters. */
  export const underTrusted = (path: string, trusted: readonly string[] = []): boolean =>
    trusted.some(p => p.startsWith('/') && !/[\x00-\x1f\x7f]/.test(p) && path.startsWith(p) && /^([/-][A-Za-z0-9._@%+=:,/-]*)?$/.test(path.slice(p.length)))

  const isAbs = (path: string, trusted: readonly string[] = []): boolean => (ABS_PATH.test(path) || underTrusted(path, trusted)) && !path.split('/').includes('..')

  export function matchesTemplate(argv: readonly string[], template: readonly string[], trusted: readonly string[] = []): boolean
  export const matchesAnyTemplate = (argv: readonly string[], templates: readonly (readonly string[])[], trusted: readonly string[] = []): boolean
  ~~~

  Inside `matchesTemplate` the last line becomes `m.slice(1).every(v => isAbs(v, trusted))`. The class in `underTrusted` is the class of `ABS_PATH` after a first character that must be `/` or `-`; do not change `ABS_PATH`.
- `hooks/lib/allow.ts`:

  ~~~ts
  /** MOD-615: the prefixes whose own characters are trusted: the session root, and <worktreeRoot>/<the root's last segment> when the worktree root is itself plain. */
  const trustedPrefixes = (allow: AllowConfig): string[] => {
    const r = (allow.root ?? '').replace(/\/+$/, '')
    if (!r.startsWith('/')) return []
    const wr = (allow.worktreeRoot ?? '').replace(/\/+$/, '')
    return [r, ...(wr !== '' && ABS_FOLDER.test(wr) ? [`${wr}/${r.slice(r.lastIndexOf('/') + 1)}`] : [])]
  }
  ~~~

  `checkArgv` calls `checkClaude(rest, trustedPrefixes(allow))` and `matchesAnyTemplate(argv, allow.gateTemplates ?? [], trustedPrefixes(allow))`. `checkClaude` takes the list as a second argument and its folder test becomes: refused unless `ABS_FOLDER.test(folder) || underTrusted(folder, trusted)`, and refused on any `..` segment, as today.
- `checkGateEntry` (config load) keeps calling `checkArgv` with no root, so config load is as strict as today.
- The two refusal texts are in Done when. The plugin one keeps the words `not an absolute folder` so the `; write {worktree}` ending at config load still attaches.
- Changelog entry, word for word, as the last entry under `### Fixed`:
  - `From a repo folder with a space in its path, the gates now run: claude plugin validate and claude plugin test on the worktree, and gate-map commands that name {worktree} or {files}. A path may hold the space only as part of the repo folder's own path: the folder, a path under it, or a worktree beside it. Any other path with a space is still refused, and the refusal now says so.`

## Tests

- `tests/allow.test.ts`: the `GH-11: {worktree} in a gate-map command` block builds a gate map, calls `resolveGateRuns` with an `allowed` made from `checkArgv`, and pins the config-load text `gateMap.validate: claude plugin validate . is not an absolute folder; write {worktree} (ignored)`. The `claude plugin validate|test <absolute folder>` test sits above it. Add your cases there; leave every existing line as it is (they use an older example root).
- `tests/norepo.test.ts` lists `['claude', 'plugin', 'test', '/a b']` as refused with no root. It must stay refused and that file is out of scope.
- The red run is the node suite with the new `tests/node/gateroot.node.mjs` failing before the change. Node tests that already import these files, for the import form: `tests/node/repoview.node.mjs` (the allowlist), `tests/node/engineruns.node.mjs` (the gate reader).
- In every line you add, use made-up roots such as `/w/Acme Project`; do not write a home-folder path in a test, a comment or the hand-back.

## Running the gates

`claude plugin test` takes a folder, not one file: run the node suite for the red run, then `node bin/typecheck.mjs .`, then the whole engine suite once at the end in the foreground (about 2 minutes; give the call a timeout of 300000 ms). If the platform moves that command to the background, do not hand back yet: end that turn with exactly this last line, `Waiting for the engine suite running in the background.`, and hand back with the report line only after its result is in.

## Left to you

Nothing by design. If you had to make a choice the card did not make, list it in your hand-back as a line that starts `choice:`. If you find a third place that refuses a root-derived path with a space (beyond the plugin folder check and the template matcher), do not change it: name it in the hand-back.

## Not in this card

- A card's `repo` field with a space (`hooks/lib/paths.ts`): it stays refused.
- A worktree root, a scratch folder or an output folder with a space.
- A bare `gate=claude plugin validate <path with a space>` in a brief header: the header splits on spaces; write `{worktree}`.
- The body-file check (`bodyUnder`), which the card before this one changed.

## Done when

- The change is the one written under Decided: a helper `underTrusted` and an optional `trusted` argument in `hooks/lib/gates.ts`; `trustedPrefixes`, `checkClaude` and the two refusal texts in `hooks/lib/allow.ts`. `ABS_PATH`, `ABS_FOLDER`, `WORD`, `splitCommand`, `bodyUnder`, every `git` and `gh` shape, `hooks/lib/paths.ts` and `hooks/register.ts` are untouched.
- With `root: '/w/Acme Project'` these pass `checkArgv`: `['claude','plugin','validate','/w/Acme Project-MOD-1']`, the same with `test`, and with the worktree's `-replay` form.
- With `root: '/w/Acme Project'` and the gate map `{ t: 'node --test {worktree}/tests', f: 'cat {files}' }`, `resolveGateRuns` with the worktree `/w/Acme Project-MOD-1` and the files path `/w/Acme Project/.delegation/MOD-1/files.txt` gives the runs `['node','--test','/w/Acme Project-MOD-1/tests']` and `['cat','/w/Acme Project/.delegation/MOD-1/files.txt']` with nothing in `notRerun`, and `checkArgv` accepts both.
- With `root: '/w/Acme Project'` and `worktreeRoot: '/trees'`, `/trees/Acme Project-MOD-1` passes as a plugin folder and as a `{worktree}` value. With `worktreeRoot: '/my trees'` it is refused: a worktree root with a space is not trusted.
- Still refused with `root: '/w/Acme Project'`, each as its own assertion: a path with a space that is not under a trusted prefix (`/other dir/x`); a sibling folder whose name only begins with the root's text (`/w/Acme Project2`, `/w/Acme Project2/x`, and `/trees/Acme Project2` with `worktreeRoot: '/trees'`); a trusted prefix followed by a space, `;`, `$`, a quote or a newline (`/w/Acme Project-MOD-1/a b`); any `..` segment (`/w/Acme Project-MOD-1/../x`); the root with its space dropped when the rest then holds a space; a relative path; `claude plugin test` with an extra argument.
- With no root, or a root that does not start with `/` or holds a control character, nothing with a space passes: the results equal today's. Every existing assertion in `tests/allow.test.ts`, `tests/norepo.test.ts` (it lists `/a b` as refused with no root), `tests/gaterun.test.ts`, `tests/merge.test.ts` and `tests/research.test.ts` passes unedited.
- A plugin folder that starts with `/`, holds a space and is not under a trusted prefix is refused with `claude plugin <verb> <folder> is not an absolute folder (a path with a space passes only under this session's repo folder)`. Every other plugin-folder refusal keeps today's text exactly, so the config-load text `claude plugin validate . is not an absolute folder; write {worktree}` is unchanged.
- The last refusal of `checkArgv` (`<cmd> is not on the list (not git, gh, claude plugin, nor a gate-map command word for word)`) gains the ending ` A path with a space passes only under this session's repo folder.` when, and only when, an argv word after the first starts with `/` and holds a space. Otherwise it is today's text exactly.
- A new node test file `tests/node/gateroot.node.mjs` holds the cases above (through `checkArgv`, `resolveGateRuns` and `matchesTemplate`); `tests/allow.test.ts` gains a spaced-root case in its `GH-11` block and beside the `claude plugin validate|test <absolute folder>` test.
- `CHANGELOG.md` gains, under the existing `## Unreleased` / `### Fixed`, the entry given under Decided, word for word, as the last entry there.
- The hand-back states the new `underTrusted`, `trustedPrefixes` and `checkClaude` in full, and lists every caller of `matchesTemplate` and `matchesAnyTemplate` you found.
- The four gates pass: validate, node, typecheck, test.

## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
- Red test: failed before the change (.delegation/MOD-615/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2958 pass, 0 fail, 1583 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2696 pass, 0 fail, Ran 2696 tests across 152 files. [121.63s] · 2 min · verify pass reused at merge
- Test files changed: 2 (tests/allow.test.ts, tests/node/gateroot.node.mjs); tests added: 9
- Attempts: 3

## Review

Brain review (Fable 5.2): read the whole diff against the merge base at 566e824. The owner agreed to this guard-file change on 2026-12-09 (the session's repo folder is trusted for every character; everything after it stays strict). `underTrusted` in hooks/lib/gates.ts takes a trusted prefix as exact text, then nothing, or `/` or `-` followed by plain characters only; `..` is refused before it is consulted. `trustedPrefixes` in hooks/lib/allow.ts gives the session root and, only when the worktree root is itself plain, the worktree root joined with the root's last segment. `checkArgv` passes them to `checkClaude` and `matchesAnyTemplate`; the config-load check still runs with no root, so its refusal text is unchanged. Three attempts. Attempt 1 built the card's rule as written, and the reviewer showed that rule let a sibling folder pass whose name only begins with the root's text; the card's rule was tightened to the boundary form and attempt 2 added the refused cases and the corrected changelog sentence. A re-judge of attempt 2 then found the new refusal ending was also given to a `..` refusal under the trusted prefix, against the card's Done-when; attempt 3 made the ending conditional on the folder not being under a trusted prefix and added the refusal-text assertions. No existing test line was edited (tests/allow.test.ts: additions only). Gates at 566e824: validate, node 2958 pass, typecheck, engine suite 2696 pass. Reviewer on attempt 3: 10 confirmed, 2 unverifiable (not pushed, checked by hand: no remote branch; the worker's note that it ran no separate red pass for the last fix), 0 refuted.
