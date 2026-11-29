# Lessons: mod

Rules this repo learned from earlier cards. Dispatch appends this file to every brief in the mod domain (40-line cap).

- 2026-10-11 A version-bump card keeps tests/** in scope: a test may pin the version string (0.6.1 stalled on one).
- 2026-10-11 Never forbid a path the card's own done-when must change (GH-116 forbade the manifest it asked to edit; MOD-29 now warns at dry run).
- 2026-10-11 Engine-suite gates flake on 5 s timeouts when two workers run suites at once; a timeout-only failure in a test you did not touch is a rerun, not a bug (MOD-20 reruns once).
- 2026-10-11 A card that quotes a template marker such as {{#none}} in its Why is fine: the marker scan runs on the template, not the card (MOD-28).
- 2026-10-11 Keep hooks thin: pure logic in hooks/lib/, every $ call in hooks/register.ts; a new hooks/lib file needs the engine's types read-only (type-check with `node bin/typecheck.mjs .`, which must exit 0; validate + node + claude plugin test are the gates).
- 2026-10-12 A card that adds a /config option must put .claude-plugin/plugin.json in scope (and forbid only .claude-plugin/types/**): the option has to be declared in the manifest, and GH-116 and MOD-48 both stalled on a card that forbade it.
- 2026-10-11 A card that widens a guard (a check that once skipped some cases) must name why the earlier card kept it narrow, and keep a test for that case: MOD-60 attempt 1 widened the merged check to every verdict and would have retired a refuted no-work hand-back as merged, the exact case MOD-35 had kept out.
- In a repo path `tests/**/x` does not match `tests/x` (`*` crosses folders, so `**/` needs a folder): write `tests/*.test.ts`. (MOD-351)
- 2026-11-15 Run the test suite in the foreground and hand back only after it ends. Never wait on a background run with a pgrep -f loop: the loop matches its own command line and never exits (MOD-375), and a hand-back sent while the run is still going is judged no-report (MOD-377).
