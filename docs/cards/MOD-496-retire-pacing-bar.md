---
id: MOD-496
title: "The pacing bar goes: the ration and rationDaily options, the bar in the band and the dashboard, /delegation ration and the day records are removed"
domain: mod
tier: standard
status: merged
issue: 689
scope: [hooks/lib/ration.ts, hooks/lib/band.tsx, hooks/lib/pane.tsx, hooks/register.ts, hooks/lib/configtable.ts, hooks/lib/configcmd.ts, .claude-plugin/plugin.json, docs/spend.md, docs/guide.md, tests/ration.test.ts, tests/node/ration.node.mjs, tests/options.test.ts, tests/configcmd.test.ts, tests/node/configtable.node.mjs, CHANGELOG.md]
forbid: [hooks/lib/version.ts, README.md, docs/upgrading.md, .claude-plugin/types/**, hooks/lib/retention.ts, hooks/templates/**, hooks/types/**, bin/**, docs/cards/**, docs/spikes/**, tests/harness.ts]
red_test: "tests/options.test.ts: /delegation config ration off answers that there is no option \"ration\""
gate: validate, node, typecheck, test
budget: 2-attempts
spend: 6
---
## Hold

This is one of three cards that each retire a feature which is not about delegation: the pacing bar (this card), the model probe (MOD-497) and the live eval (MOD-498). The owner released all three on 6 December 2026.

The three share `hooks/register.ts`, `hooks/lib/configtable.ts`, `hooks/lib/configcmd.ts`, `.claude-plugin/plugin.json`, `tests/options.test.ts`, `tests/configcmd.test.ts` and `CHANGELOG.md`. Dispatch them one at a time, each after the one before it has merged.

## Why

Issue #689. The pacing bar shows how much of the plan's rate-limit window is left and whether today's use is on pace. It is drawn in the band above the prompt and under the dashboard's Spend tile, with a `/delegation ration` report and one store record a day. None of it reads or changes a card, a worker or a verdict. It costs a 191-line lib, about 130 lines of `hooks/register.ts`, two options, a store read on each redraw and two test files. A status line or a small mod of its own can show the same figures.

## Before you start

Read these:
- `hooks/lib/ration.ts`, whole (it is deleted).
- In `hooks/lib/band.tsx`: `rationRow`, `rationBandTree`, `nudgeBandTree`, `bandTree`.
- In `hooks/lib/pane.tsx`: `PaneView`'s `ration` field, `RATION_COLOR`, `RATION_ACCENT`, `rationBar`, and the one line of the Spend tile that calls it.
- In `hooks/register.ts`:
  - the import from `./lib/ration` and the import of `rationBandTree`;
  - the `ration` and `rationDaily` fields of the options type and their two parse lines;
  - the whole section headed `MOD-128: the rationing meter` (`rationCache`, the day-record fold, `rationModel`, `rationLabel`, `rationReportText`, `rationSummary`, `rationPane` and anything else in it);
  - `foldRation`, its caller with the debug line `ration not folded`, `rateNow`, and `rateLimitsShown`;
  - the `/delegation` summary's `...(await rationSummary($))`, the `arg === 'ration'` branch and the usage line;
  - the band renderer under the comment `MOD-133: the ration bar lives here`, and the `rationPane` call where the dashboard pane is built.
- The `ration` and `rationDaily` rows of `hooks/lib/configtable.ts`, the `rationDaily` case of `hooks/lib/configcmd.ts`, and their two entries in `.claude-plugin/plugin.json`.
- `docs/spend.md`, the section that describes the bar; `docs/guide.md`, the bullet that begins "The rationing health bar".

## Design

1. **Delete** `hooks/lib/ration.ts`, `tests/ration.test.ts` and `tests/node/ration.node.mjs`.

2. **The band.** `rationRow` and `rationBandTree` are deleted. `bandTree` loses its `ration` parameter and the row it drew. The band renderer in `hooks/register.ts` then draws:
   - with a live worker view (`dashboardBand` on): `bandTree`, as today without the bar row;
   - with only a nudge line: `nudgeBandTree`;
   - with neither: nothing (`next(e)`).

   So a session with `dashboardBand` off and no nudge has no band. That is the state before the bar existed.

3. **The dashboard.** `PaneView.ration`, `rationBar`, `RATION_COLOR`, `RATION_ACCENT` and the Spend tile's bar line are deleted. The Spend tile keeps its rate-limit percentages and now lists every window the host reports (item 4).

4. **`hooks/register.ts`.** Everything listed under "Before you start" goes: the imports, the two option fields and their parse lines, the whole rationing section, the summary line, the `ration` command branch and the word `ration|` in the usage line.
   - The rate-limit readings stay, because the Spend tile's `rateLimitsShown` reads them. `rateNow` and the handler that fills it (`foldRation`) are kept without the day-record read and write, `foldRation` is renamed `noteRateLimits`, and the window type it used from the deleted lib becomes a local type `{ kind: string; percentUsed: number; resetsAt: number }`. `rateSig` and `rateFirstDone` stay only if the kept code still needs them.
   - `rateLimitsShown` returns every window the host reported; there is no chosen window any more.
   - `/delegation ration` then falls through to the usage line, like any unknown word.

5. **The options.** The `ration` and `rationDaily` rows leave `hooks/lib/configtable.ts`, the `rationDaily` case leaves `hooks/lib/configcmd.ts`, and both entries leave `.claude-plugin/plugin.json`. Nothing reads a value a user still has set. `/delegation config ration …` answers with the existing `no option "ration"` text.

6. **The store.** No code deletes the old day records (`delegation.ration.<kind>.<day>`). `hooks/lib/retention.ts` is not changed: it already ages those keys out 14 days after their last write, and its constant `RATION_RETAIN_MS` also serves the session-level families.

7. **Docs.**
   - `docs/spend.md`: delete the section that describes the bar, from its heading to the line before the next heading, and any sentence elsewhere in the file that points at it.
   - `docs/guide.md`: delete the bullet that begins "The rationing health bar", and `ration` from any command list or table in the file.

8. **CHANGELOG.md**, under `## Unreleased`, `### Removed`, word for word:

~~~
- **The pacing bar is gone.** The `ration` and `rationDaily` options, the bar in the band and on the dashboard, and `/delegation ration` are removed: the bar was about the plan's rate limit, not about delegated work. Nothing needs changing; a value still set for either option is ignored, and the bar's day records leave the store on their own within 14 days. With `dashboardBand` off, the band above the prompt now shows only when the mod has a line for you, and the dashboard's Spend tile lists every rate-limit window the client reports. (MOD-496, #689)
~~~

9. **The upgrading note.** `docs/upgrading.md` is written by the release card, which copies this sentence into its step, word for word:

~~~
The pacing bar is removed (`ration`, `rationDaily`, `/delegation ration`): no action needed, a value still set for either option is ignored; if you used the bar, your client's status line can show the same rate-limit figures.
~~~

## Tests

- The red test, in `tests/options.test.ts`; delete that file's tests of `ration` and `rationDaily`.
- `tests/node/configtable.node.mjs` and `tests/configcmd.test.ts`: any pinned count or list of options goes down by two; delete the `rationDaily` in-effect case.
- If a test outside scope fails because it names the bar (a band or dashboard test that expects the bar row, or `tests/retention.test.ts` importing from the deleted lib), ask for that file with a `scope+=` line and say why. Do not keep a piece of the bar alive to satisfy a test.

Run each changed test file alone and `node bin/typecheck.mjs .` in the foreground.

## Left to you

- Whether `rateSig` and `rateFirstDone` stay (item 4).
- The order of the deletions.

## Not in this card

- `hooks/lib/retention.ts` and the name `RATION_RETAIN_MS`.
- The spend tiles, the brain-spend figures and `pauseCap`.
- A replacement status line.

## Done when

- No file under `hooks/` or `tests/` names `ration` as an option, a bar or a command (`RATION_RETAIN_MS` and the `delegation.ration.` prefix in the retention lib and its tests aside).
- The band draws for a live worker view or a nudge and not otherwise.
- `docs/guide.md` and `docs/spend.md` no longer describe the bar, and the CHANGELOG line is in. The past upgrade steps in `docs/upgrading.md` are history and stay as they are; the release card writes the new upgrade note.
- The validate, node, typecheck and test gates pass.

## Testing

- Planned: tests/options.test.ts: /delegation config ration off answers that there is no option "ration"
- Red test: failed before the change (.delegation/MOD-496/red-1.txt)
- Gate validate: pass · ✔ Validation passed · 3 s · verify pass reused at merge
- Gate node: pass · 2512 pass, 0 fail, 1310 skipped (engine tests: claude plugin test runs them) · 10 s · verify pass reused at merge
- Gate typecheck: pass · typecheck: engine types 2.1.332 from /tmp/claude-501/bundled-skills/2.1.332/1c0229260d029864bdb4c5cae0119518/plugin-authoring/types/claude-code.d.ts · 2 s · verify pass reused at merge
- Gate test: pass · 2440 pass, 0 fail, Ran 2440 tests across 132 files. [92.74s] · 1.5 min · verify pass reused at merge
- Test files changed: 4 (tests/configcmd.test.ts, tests/node/ration.node.mjs, tests/options.test.ts, tests/ration.test.ts); tests added: 2
- Worker ran:
  - claude plugin test on the red test before any source change -> 1 fail (the expected one), 2456 pass, saved as red-1.txt.
  - claude plugin test after the change -> first run 2 fails, both pinned option counts (77) in tests/configcmd.test.ts; updated to 75 -> second run 2440 pass, 0 fa
  - node bin/typecheck.mjs and the node suite re-run after the configcmd edit -> exit 0, 2512 pass.

## Review

Brain review (Fable 5.2): read the full diff stat (14 files, +29/−924) and the band renderer, pane and option hunks. The band draws the live view, the nudge alone, or nothing, as the card decided. The Removed line sits under Unreleased. The first review refuted "the docs no longer describe the bar" because two past upgrade steps in docs/upgrading.md name it; that file is in forbid and past steps are history, so the Done-when line was narrowed to docs/guide.md and docs/spend.md and the attempt re-judged at the same sha: 15 confirmed, 0 refuted, 3 unverifiable, 2 misreported (a count of strings and a label, neither a defect). Worker choices accepted: rateSig and rateFirstDone kept, debug line reworded.
