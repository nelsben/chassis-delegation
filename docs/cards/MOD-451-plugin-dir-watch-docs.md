---
id: MOD-451
title: "docs/install.md and docs/upgrading.md say a --plugin-dir or CLAUDE_CODE_PLUGIN_DIRS folder is watched in an interactive session, and in a session an editor or the desktop app started only with CLAUDE_CODE_PLUGIN_DIR_WATCH=1, instead of saying it never hot-reloads"
domain: mod
tier: economy
tier_reason: Docs-only edit with every sentence given word for word
status: merged
issue: 657
scope: [docs/install.md, docs/upgrading.md, CHANGELOG.md]
forbid: [hooks/**, tests/**, bin/**, README.md, .claude-plugin/plugin.json, docs/cards/**, docs/spikes/**]
red_test: none
gate: validate
budget: 2-attempts
spend: 3
---
## Why

Issue #657, from the MOD-442 spike (`docs/spikes/MOD-442-findings.md`, Q1). The engine's plugin reference for 2.1.332 says a folder named by `--plugin-dir` or `CLAUDE_CODE_PLUGIN_DIRS` is watched in an interactive session. In a long-lived session a host started (an editor extension, the desktop app, the SDK), it is watched only when `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` is set in the process environment or in the `env` block of the user settings file. Two docs say such a folder never reloads. The live check in an editor is still owed, so the window reload stays the sure path.

Released CHANGELOG sections are history and are not edited.

## Design

1. **docs/install.md**, the load table's `Every session` row. Replace its How cell, `` `CLAUDE_CODE_PLUGIN_DIRS` in your shell or the `env` block of `~/.claude/settings.json`; not a hot-reload folder ``, word for word with:

~~~
`CLAUDE_CODE_PLUGIN_DIRS` in your shell or the `env` block of `~/.claude/settings.json`; watched for changes in a terminal session, and in a VS Code or desktop session only with `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` set the same way
~~~

2. **docs/upgrading.md**, step 3 (`**Reload.**`). Replace its text after `**Reload.**`, word for word with:

~~~
This applies at every version. A folder under `~/.claude/dev-mods` reloads when the turn ends; run the pull from inside that session. A `--plugin-dir` or `CLAUDE_CODE_PLUGIN_DIRS` folder reloads after the pull in a terminal session, and in a VS Code or desktop session when `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` is set in your shell or in the `env` block of `~/.claude/settings.json` (not a project's settings). Otherwise, or if `/delegation` still shows a `code: running X, folder holds Y` line, reload the window (VS Code: Developer: Reload Window; terminal: restart `claude`).
~~~

3. **CHANGELOG.md**, under `## Unreleased`, `### Fixed`, word for word:

~~~
- **The install and upgrade docs no longer say a `--plugin-dir` or `CLAUDE_CODE_PLUGIN_DIRS` folder never reloads: it is watched in a terminal session, and in a VS Code or desktop session with `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` set.** (MOD-451, #657)
~~~

No other line changes, in these files or any other.

## Done when

The two docs passages and the CHANGELOG bullet read word for word as above, nothing else changed, and the validate gate passes.

## Testing

- Planned: none
- Red test: none
- Gate validate: pass · ✔ Validation passed · 15 s · verify pass reused at merge
- Test files changed: none

## Review

Brain review (Opus 5.5): read the whole diff. The install.md Every-session row and upgrading.md step 3 carry the card's text word for word; the window reload stays the sure path when the watch switch is off or a code: line still shows. The CHANGELOG bullet is last under Unreleased, Fixed; released sections are untouched. Three files, nothing else. Reviewer: 9 confirmed, 0 refuted, 1 unverifiable (run count). Accept.
