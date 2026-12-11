# Upgrading

`/delegation update`, and what to do at each version. The detail of every change is in [CHANGELOG.md](../CHANGELOG.md).

## Upgrading

1. **Update.** Between turns, with no worker running, type `/delegation update`. It runs `git fetch origin main` then `git merge --ff-only origin/main` in the loaded folder (the `loaded from` line of `/delegation`), prints the CHANGELOG sections newer than yours, and adds any missing default key to `.chassis-delegation.json`. A dirty tree, a non-fast-forward or a folder that is not a clone refuses and changes nothing.
2. **By hand, if that fails.** Run `git -C <folder> pull --ff-only origin main`. On "unrelated histories" (a clone made before 2026-10-05), delete the folder and run `git clone https://github.com/nelsben/chassis-delegation.git <folder>`.
3. **Reload.** This applies at every version. A folder under `~/.claude/dev-mods` reloads when the turn ends; run the pull from inside that session. A `--plugin-dir` or `CLAUDE_CODE_PLUGIN_DIRS` folder reloads after the pull in a terminal session, and in a VS Code or desktop session when `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` is set in your shell or in the `env` block of `~/.claude/settings.json` (not a project's settings). Otherwise, or if `/delegation` still shows a `code: running X, folder holds Y` line, reload the window (VS Code: Developer: Reload Window; terminal: restart `claude`).
4. **Check the version.** `/delegation` prints `mod: chassis-delegation <version> loaded from <folder>`. A `code: running X, folder holds Y` line means a reload is still owed. Then run `/delegation setup` in the repo: in a set-up repo it changes no file.
5. **Read your step** below for what to do.
6. **From this version on, the mod reads your step to the session.** The first prompt after a repo's session loads a newer version, the brain is shown the step for each version since the one that repo last ran (the newest twelve), and tells you what is owed. The last version a repo ran is kept in `.delegation/seen-version`.

### From 0.9.91 to 0.9.92

Nothing to do. The merge prepare, the merge finish and the verify run moved out of the hooks module into files of their own, with no change in behaviour.

### From 0.9.90 to 0.9.91

Nothing to do. `/delegation config redact <words>` still replaces the whole list; its answer now names any earlier words the new list dropped, so you can set the list again with them in it, and warns on a word under 4 characters, since the post and merge checks find a listed word inside longer words too.

### From 0.9.89 to 0.9.90

If you post to a public repo, set your redaction list before you upgrade: `/delegation config redact <words>`, the product, customer, employer and repo names you must never publish. With an empty list the mod refuses to file an issue, comment on one or close one there. The merge tool also prints no push lines there until the list is set. Tree import now files an epic or feature of a version 2 plan file only once you approve it (`/delegation plan approve <file>`), and work only under an approved one; a version 1 file files as before.

### From 0.9.88 to 0.9.89

The `land_plan` tool is gone. To file a feature with its tasks, write a plan file under `.delegation/plans/` and run tree import on it. Issues it filed before are untouched. Nothing else to set: the planning routine stays off unless a repo file's `early` list names `planRoutine`.

### From 0.9.87 to 0.9.88

Nothing to set. A repo folder whose path has a space now works: the gates run, land, the land plan, a debrief post and the status comments reach GitHub, the debrief file is found, and the command lines the mod prints for you to paste quote such a path. The space may sit only in the repo folder's own path (the folder, a path under it, or a worktree beside it): a card's `repo` field, a configured worktree root and an output folder with a space are still refused. Five functions moved out of the hooks module into files of their own, with no change in behaviour.

### From 0.9.86 to 0.9.87

Nothing to set. `/delegation init` no longer has its own pointer message: it gets the same answer as any word the command does not know, so a skill, a brief or a note of yours that still types it should say `/delegation setup --scaffold`. The built-in debrief no longer appends a line to `.delegation/ledger.md`; a file that already exists is left alone, and nothing in the mod reads it. Exported names inside the plugin that nothing read were removed, with no change in behaviour.

### From 0.9.85 to 0.9.86

Nothing to set. The changes are to text the mod sends. The review prompt now gives one form of its last line, with `attempt=` and `sha=` in it, and lists `git merge-base` among the commands a reviewer may run. The compaction keep-list no longer names a person or a maintainer's release scripts. The drive warning names the card tool's `resources` option in place of a docs path. A spike brief now says web search and web fetch are allowed unless the card says otherwise.

### From 0.9.84 to 0.9.85

Nothing to set. A worker whose turn is stopped from outside now gets a row that says so, with `next=ask the person`, where it got a no-report row; a session that reads rows by hand sees the new wording. One option is new, `lessonProposals`, off by default: with it on, a reviewer may propose one lesson after a refuted attempt, and no brief carries it until you approve it with `/delegation lesson <domain> --approve <n>`. Reload each window once so it runs 0.9.85. Detail: [CHANGELOG 0.9.85](../CHANGELOG.md).

### From 0.9.83 to 0.9.84

A repo is now strict or loose; one that sets nothing is loose, which is how every repo ran before. If a repo file sets `"issueLink": "require"`, run `/delegation setup --strict` in that repo, or put `"rules": "strict"` in the file; until you do, the repo is loose: a card with no issue gets a note and is not refused, and the mod says so in one line each time it reads the file. A strict repo will gain more rules in later releases; each is named in the changelog when it arrives. If a repo file sets `issueLink` to `hint` or `off`, or sets `issueMatch`, the key is ignored with no line; delete it when you next edit the file (`off` has no replacement: the note is printed). If your options file (`~/.claude/chassis-delegation/options.json`) or `/config` sets `issueLink`, `issueMatch`, `landAuto` or `landNudge`, delete the line; until you do the mod prints `<name>: no such option (ignored)`. If you had `landAuto` on, land now shows the issue first and files on `confirm`. If you had `landNudge` off, the two land reminders are shown again; a later release replaces them with one. Reload each window once so it runs 0.9.84. Detail: [CHANGELOG 0.9.84](../CHANGELOG.md).

### From 0.9.82 to 0.9.83

The `init` tool is removed. Where you ran `/delegation init`, run `/delegation setup --scaffold`; a skill, a brief or a note of yours that calls the `init` tool calls the `setup` tool with `scaffold: true` instead. `/delegation init` now answers one line that points there. Run `/delegation setup` in a repo to see its new advice lines: one GitHub Project per repo, and the target branch against the remote's default. No action needed for the rest; reload each window once so it runs 0.9.83. Detail: [CHANGELOG 0.9.83](../CHANGELOG.md).

### From 0.9.81 to 0.9.82

Run `/delegation waiting --pass` once in each repo, then again with `--confirm`: it records the passed cards the landing check finds merged and lists the rest with `accept` lines ready to run; it deletes nothing. If you set `briefTemplate` from `/config` or the user options file, move it to `.chassis-delegation.json`: it is read from the repo file only now. Twelve options are removed: `loadThrottle`, `maxFrontierShare`, `effortNudge`, `treeImportBatch`, `defaultBudget`, `reviewTier`, `reviewEffort`, `modelGlyphs`, `driveWarn`, `driveWarnTokens`, `freshSessionTokens` and `maxConcurrentGates`. Each now works as it did at its default; a name still set in the user options file is named there as `no such option` and ignored, and you may delete it from `.chassis-delegation.json`. A repo that pinned the reviewer's tier or effort, set its own glyphs, turned off the repeat-command or fresh-session rows, or capped its gates now gets the built-in behaviour. A card or brief with no budget line now gets 2 attempts, not 3; write `budget: 3-attempts` on a card that needs more. `accept` and `setaside` now set the card file's status line to `accepted` or `set-aside` and print one `git` line that commits it; the mod does not commit. `accept` releases the blocked cards that wait on the id; `setaside` leaves them blocked and names them. A worker waiting on its own background work is held as a wait, and a pause while that work runs is not charged. No action needed for the rest; reload each window once so it runs 0.9.82. Detail: [CHANGELOG 0.9.82](../CHANGELOG.md).

### From 0.9.80 to 0.9.81

Two defaults changed. The `review` default is now `on`: every consistent hand-back gets the read-only reviewer. Set `"review": "on-frontier"` in `.chassis-delegation.json` for the old behaviour, or `"review": "off"` for none. The `workerSpawn` default is now `mod`: on Claude Code 2.1.332 or later the mod starts a dispatched worker itself. Set `"workerSpawn": "brain"` in `.chassis-delegation.json` for the old behaviour. On an older Claude Code the brain still starts every worker, and a ready row left unclaimed now waits for the brain: the mod no longer starts it after `readyFallbackMinutes`. `autoEscalate` is gone: if you had turned it on, add `"early": ["modResume"]` to the repo file instead; the mod now resumes only for gate, red-test and sha failures and for a "prove it" verdict. A frontier card no longer gets the advisor call unless it says `advisor: once`. Epics are no longer closed automatically when their last sub-issue closes: close an epic yourself with the printed `gh issue close` line when it is done. The eval runner is removed (`autoEval`, `evalCommand`, `evalIdleMinutes`, `evalAgent`, `evalLive`, `evalLiveCommand`, `evalLiveMaxUsd`, `sessionUsdCap`): you may delete the `_evalCommand`, `evalCommand`, `autoEval` and `evalLiveCommand` lines from `.chassis-delegation.json`; if you ran an eval this way, run it from your own script or CI. The merge tool's block is now one joined line that also deletes the remote branch; permission rules that allow `git push`, `gh pr create` and `gh pr merge` one by one still match. If a repo's `baseRef` names a branch that exists only locally, merges there now finish locally; publish the branch (`git push -u origin <branch>`) to return to merging through a pull request. Three new behaviours stay off until the repo file's `early` list names them: `reportAsk`, `gitVerify` (needs `reportAsk` in the same list) and `modResume`. No action needed for the rest; reload each window once so it runs 0.9.81. Detail: [CHANGELOG 0.9.81](../CHANGELOG.md).

### From 0.9.79 to 0.9.80

No action needed; reload each window once so it runs 0.9.80. A store over 3.5 MiB no longer loses the records of a task judged moments ago: a task whose newest record is under 24 hours old keeps its records through any session's prune, and an attempt that never got a verdict holds its task for 24 hours, not 7 days. A reviewer block rebuilt after a lost store record carries the gate results. The ledger records `wouldApply`, the pair the adaptive rule would have picked, and a cheaper pair is suggested only on a clear cost gap. Under `scopeAmends: new-files` a file another card merged before the worker rebased counts as existing, so its amend is held. A spike brief says the findings gate checks its form exactly. Detail: [CHANGELOG 0.9.80](../CHANGELOG.md).

### From 0.9.78 to 0.9.79

No action needed; reload each window once so it runs 0.9.79. A plugin reload keeps the mod's held wakes and holds, and `/delegation update` knows a watched folder reloads on its own. A task waiting on its review or its merge keeps its records through a store prune. After a lost store record the next attempt is numbered from the ledger, and an attempt numbered past its budget prints as `attempt 4 (budget 2)`, not `4/2`; a script of yours that reads the attempt out of a row should take both forms. Merge finish leaves the issue of a card marked `partial: true` open. The red_test scope warning skips quoted sample text, and a findings-gate refute names its first problem. The brief tells the worker to end its background commands before the report line. The stored per-worker path lists are deleted when their task is merged or accepted. Detail: [CHANGELOG 0.9.79](../CHANGELOG.md).

### From 0.9.77 to 0.9.78

No action needed; reload each window once so it runs 0.9.78. From this version on, the brain is shown these steps for each new version at the first prompt after the load. A gateMap key may carry a platform (`test@win32`, `test@darwin`, `test@linux`) for a host of that platform. A card dispatched into another repo uses that repo's own `review` and `reviewSpawn` when its config sets them. With `workerSpawn` set to `mod`, the mod starts the worker itself again, without the "spawn decision ran out of time" refusal. An owed row retires once its card is merged. Detail: [CHANGELOG 0.9.78](../CHANGELOG.md).

### From 0.9.76 to 0.9.77

No action needed. A new `workerSpawn` option (default `brain`, which keeps today's behaviour): set to `mod` on Claude Code 2.1.332 or later, a real dispatch of a worktree card starts the worker itself, and a queued worktree card is started as soon as a slot frees. The type-check gate now uses the newest engine types it can find and prints which. Detail: [CHANGELOG 0.9.77](../CHANGELOG.md).

### From 0.9.75 to 0.9.76

No action needed. With `reviewSpawn` set to `mod`, a verdict the mod cannot start the reviewer for now carries the reviewer's spawn block and a note, in place of a line that pointed back at the verdict tool, and a `dispatch verify=<sha>` re-judge starts the reviewer as a hand-back does. A worker whose turn ends while an agent it started is still running is held as waiting, not judged no-report. Detail: [CHANGELOG 0.9.76](../CHANGELOG.md).

### From 0.9.74 to 0.9.75

No action needed. A new option, `reviewSpawn` (default `brain`), decides who starts the reviewer when `review` is on. Set it to `mod` in a session on Claude Code 2.1.332 or later and a verdict row carries one line in place of the reviewer's spawn block: call the verdict tool, and it starts the reviewer, waits for it and answers with the worker's row and the review's row. On an older engine, or when the engine refuses the start, the spawn block comes back as before and the brain makes the call. The `mod` setting is new: try it in one repo first. Detail: [CHANGELOG 0.9.75](../CHANGELOG.md).

### From 0.9.73 to 0.9.74

Reload every open session: the store is shared by all of them, and a session still on an older version keeps writing the larger records. A verdict's spawn block is now kept once in the store and dropped when its reviewer starts, a verdict line that lists changed paths names 20 and counts the rest, and no verdict line runs past 2,000 characters. The store's size is measured as the host writes it, so `store: <x> MiB of 4 MiB` reads about 8% higher than before for the same store; it is re-checked every 10 minutes while over 2.5 MiB, and under pressure a posted verdict an hour old keeps only its summary line (`dispatch task=<ID> verify=<sha>` gives a fresh spawn block if one was still wanted). A store write refused because another session holds the store's lock is now tried again three times before it is given up. Detail: [CHANGELOG 0.9.74](../CHANGELOG.md).

### From 0.9.72 to 0.9.73

No action needed. When a review refuted rows and you then verify by hand at another sha, the review that follows is a re-check: the reviewer's prompt lists those rows under "Refuted before" and asks for rows only on them and on the change since that review, so a fix is checked as a fix and the whole card is not audited again. The reviewer's first line carries `recheck=<n>`, the row says `re-check:` where it said `review:`, and the ledger review row carries `recheck`. A custom `review.md` needs no change. Detail: [CHANGELOG 0.9.73](../CHANGELOG.md).

### From 0.9.71 to 0.9.72

No action needed. A pause that waits on the worker's own job, a lease, the GPU lock or the gate gets a pause cap of 12 per attempt (or your `pauseCap` when higher), so it may pause 11 times before the twelfth is charged, and a hand-back with no report that says it is waiting on its own run is now a pause, not a no-report; other pauses keep the cap of 3. When a brief names an output folder (`outdir=`), the reviewer is told it may read it, images included, and never write there, and its copy of the hand-back is cut at 40,000 characters (was 6,000); a custom `review.md` keeps working and can use the new keys `{{readable}}` and `{{outdirrule}}`. A tree import plan may now hold `bug` and `spike` items, filed like tasks with their own `type:` label (create the `type:bug` and `type:spike` labels if your repo lacks them). Detail: [CHANGELOG 0.9.72](../CHANGELOG.md).

### From 0.9.70 to 0.9.71

No action needed, but reload every session soon: the plugin store is shared by every session, and only a session running this version prunes the records that filled it. Over 3.5 MiB the prune now also deletes records that carry no timestamp of their own and whose task is closed or gone, and it knows the tierReason, effortReason, cardClass, baseSha and both records; below 3.5 MiB nothing changes. An ad hoc agent's spawn record now carries its time. Detail: [CHANGELOG 0.9.71](../CHANGELOG.md).

### From 0.9.69 to 0.9.70

No action needed. A reviewer has a fourth label, `misreported`: the work at the sha is right and a statement in the hand-back about it is wrong. Only `refuted` rows send the work back. After a `--verify` the reviewer is given the worker's own hand-back when the worker's transcript holds one for the same sha. A review's ledger row gains `workerTier`, `handback`, `refutedLines` and `misreportedLines`, and every brain stamp gains `calls` by kind; rows written before this version carry none of them. A worker that ends a turn saying its own run is still in the background is shown as waiting, not as no-report. Detail: [CHANGELOG 0.9.70](../CHANGELOG.md).

### From 0.9.68 to 0.9.69

No action needed. A merged card and its PR now carry a `## Testing` section: the planned test, the red test's result, each gate's result line and time, and what the worker ran. Dispatch warns when a card that changes code has no red test; it still goes ahead. A card's class is now sized narrow, mid or wide by the source paths in its scope, so the history line starts again per new class. Detail: [CHANGELOG 0.9.69](../CHANGELOG.md).

### From 0.9.67 to 0.9.68

No action needed. On the desktop, the editor and the phone the Work pane is redrawn: its rows stay on one line, its controls sit on lines of links, statuses are pills and progress is a thin bar. The terminal draws as before. Detail: [CHANGELOG 0.9.68](../CHANGELOG.md).

### From 0.9.66 to 0.9.67

No action needed. From engine 2.1.323 on, `claude plugin validate` type-checks the mod's hooks and tests, and it now reports no type error. Nothing changes at runtime. Detail: [CHANGELOG 0.9.67](../CHANGELOG.md).

### From 0.9.65 to 0.9.66

No action needed. The Work pane's toolbar starts with a bold Work heading, and its notes fold behind one dim `N notes · show` line. Below 100 columns the board shows one column per lane, picked with a Column select (Working at first); mobile still stacks every column. On the desktop, the editor and mobile, each item type is drawn as a small coloured icon; the terminal keeps its glyphs. Detail: [CHANGELOG 0.9.66](../CHANGELOG.md).

### From 0.9.64 to 0.9.65

No action needed. On the desktop, the editor and mobile, the Work pane's titles, toggles, show links, Clear filters, Show done, the List/Board switch and the detail's back control are now links instead of boxed buttons, and on the desktop and the editor the pane closes from its own ✕. Progress bars are drawn as coloured boxes, a stacked board heading counts its folded cards, and a state chip with a count of 0 is dim. The terminal draws as before, apart from the bars and counts. Detail: [CHANGELOG 0.9.65](../CHANGELOG.md).

### From 0.9.63 to 0.9.64

No action needed. The findings gate no longer reads a ⚠ inside backticks as a flag, and a malformed flag's problem line now quotes what it found. The Work pane draws the model badge (🟢 🔵 🟣) beside the worker in the list, the board and the detail; `modelGlyphs off` restores the dot. The list's Progress and Card columns are now one Card column, so Worker shows from 96 columns, and below 28 columns the status is a coloured dot. Board titles take two lines and the column headers carry counts. The chips and the List/Board switch keep their width when pressed, and a selected row has a blue bar. Detail: [CHANGELOG 0.9.64](../CHANGELOG.md).

### From 0.9.62 to 0.9.63

No action needed. A new repo option, `maxConcurrentGates` (0 to 16, default 0, no cap), caps how many gate commands the verifier and merge run at once in a session; the rest wait in line and the wait does not count against `gateTimeoutMinutes`. Set it to 1 or 2 in a repo whose gate slows down when several run together. A worker that hands back a report after a `no-report` on the same attempt is now judged on that attempt, uncharged. Merge now refuses a `baseRef` that is a local branch with no copy on origin and says to push it first, where before it went on toward main. Detail: [CHANGELOG 0.9.63](../CHANGELOG.md).

### From 0.9.61 to 0.9.62

No action needed. A card can now be a spike: `purpose: spike` with a `findings:` file in scope, a `## Questions` list, `red_test: none` and `gate: findings`; the worker writes a cited findings file and the built-in `findings` gate checks it at verify and at merge (see Spike cards in the guide). A build card's `spike: <ID>` records the spike it came from on its ledger rows. Every gate command now runs with `CHASSIS_GATE_DEADLINE`, the whole seconds until `gateTimeoutMinutes`, so a long gate can stop its own children and exit before the ceiling; a gate stopped at the ceiling names its last output in the verdict. A refute on `files=` alone with the gate green now advises `dispatch verify=<sha>`, which spends no attempt. A folder outside the repo that grows past 10000 files during a run is now judged at hand-back, not left unchecked. Detail: [CHANGELOG 0.9.62](../CHANGELOG.md).

### From 0.9.60 to 0.9.61

Read the reconcile dry run again before you confirm. `tree reconcile` now proposes a sub-issue as done elsewhere only when a merged card names it in its own `issue:`. A sub-issue that merged cards name only as `parent:` gets its own row, `<k> merged cards under it, none open (<ids>)`, with a commented close line; a bare `--confirm` leaves it open and prints the `--only` line that closes it once you have checked its done-when. A sub-issue with an open card under it is listed as `<k> cards under it still open` and never proposed, and the named parent waits while either row is present. `--confirm --only <n,n,…>` (the `tree` tool's `only`) closes just the numbers given. Detail: [CHANGELOG 0.9.61](../CHANGELOG.md).

### From 0.9.59 to 0.9.60

No action needed. Every brief now carries two more rules: an advisor line (a frontier card is allowed one advisor call before it changes any file on half its cards, chosen by the card id, and every other card none; a card's `advisor: none|once` overrides it) and a stop rule (after two rounds of fixes on a failing gate the worker hands back `gate=fail` with a `tried:` line per round, which steps the card up a tier). A worker's advisor calls are now counted in its attempt's dollars and shown on the verdict row, with calls over its brief's rule flagged. The brain's delegation state gains one advisor line, and a second refuted attempt or a review that refutes raises an advisor cue, written to the ledger. `node bin/advisor.mjs <transcripts folder> --ledger <repo>/.delegation/ledger.jsonl` reports advisor use across sessions. A brief written before this version is reused as it is and carries neither rule. Detail: [CHANGELOG 0.9.60](../CHANGELOG.md).

### From 0.9.58 to 0.9.59

No action needed for a repo whose cards carry the mod's own status words. Two things change. A card's status is now read by its first word, lower-cased: `Merged` and `merged (PR 27)` read as merged, and `queued (waiting)` reads as queued and can be dispatched. A new option `statusMap` maps a repo's own status words onto queued, merged or parked, for example `{"done": "merged", "held": "parked"}` in `.chassis-delegation.json`; no card file is rewritten, and the Work view says how many cards carry a word the mod does not know. `tree reconcile` gains a fourth list: an open sub-issue whose own sub-issues are all closed, and the named parent once its sub-issues are closed, each with a live close line in place of the commented `not planned` one. `--confirm` now runs those closes too, the named parent last, so read the dry run before you confirm. Detail: [CHANGELOG 0.9.59](../CHANGELOG.md).

### From 0.9.57 to 0.9.58

No action needed. The Work pane gains a detail panel and a Board. A leaf's title opens its detail (its fields and its activity from the ledger) with one action, Dispatch, Review or Unblock: a press starts nothing itself, it puts one line to the session. The List and Board buttons switch to a board with a lane per epic and a column per state. Two rules change. Under `scopeAmends within-parent`, a card with no parent scope no longer holds every amend: a `scope+=` whose every path sits in a folder the card's scope already names is applied, and the rest still wait for you; set `scopeAmends ask` to keep every amend waiting. A new option `issueLink` (off, hint, require; default hint) adds one note to the card tool's reply and to the dispatch dry run for a card with no issue; `require` refuses such a card, release cards and cards with no repo work apart. Detail: [CHANGELOG 0.9.58](../CHANGELOG.md).

### From 0.9.56 to 0.9.57

No action needed. `/delegation work` is new: it opens the Work pane, a tracker table of the repo's epics, features and leaf issues joined to their cards, with one state per leaf, state chips, search and Show done. A screen that places no panes gets the same listing as text, and `/delegation work text` always prints it. The view makes one new read-only call, `gh issue list` on the repo's own issues, at most once every five minutes; a repo whose origin is not on GitHub shows its cards alone. Detail: [CHANGELOG 0.9.57](../CHANGELOG.md).

### From 0.9.55 to 0.9.56

No action needed. Brain dollars recorded from this version on read about 30% higher than before for the same work: the host's main loop writes 1-hour cache entries, which were priced at the 5-minute rate. Stored records are not repriced, so a chart of brain spend steps up at the upgrade. A brain pair now names the model version (`fable-5.2/high`), and the scorecard's `brains` and `contexts` blocks read only sessions on this version or later. The card tool and dispatch warn about a scope or forbid glob such as `tests/**/x`, which here needs a folder between and misses `tests/x`. Detail: [CHANGELOG 0.9.56](../CHANGELOG.md).

### From 0.9.54 to 0.9.55

No action needed. Ledger rows gain fields (a worker's `choices`, a spawn row's `fixes` and `linked`, and `brain` on judged and merged rows), and `node bin/evidence.mjs --scorecard <ledger>` prints a scorecard by week, by worker model and by brain setup; a ledger written before this version reads as before, with those columns empty. Detail: [CHANGELOG 0.9.55](../CHANGELOG.md).

### From 0.9.53 to 0.9.54

No action needed. A card cut under a parent whose scope overlaps an open sibling is now written blocked instead of refused, and `merge --finish` of its last blocker releases it to queued; set `status: queued` on the card by hand to dispatch it sooner. Detail: [CHANGELOG 0.9.54](../CHANGELOG.md).

### From 0.9.52 to 0.9.53

No action needed. A task whose attempt predates 0.9.51 and was wrongly marked merged is cleared at its next hand-back, spend history no longer double-counts a re-verified attempt, and a repo whose workers pause on long runs may set `pauseCap` in its repo file. Detail: [CHANGELOG 0.9.53](../CHANGELOG.md).

### From 0.9.51 to 0.9.52

No action needed. A worker's Bash now runs as typed whenever the session is in auto mode at the time of the call, not only when it was in auto mode at spawn. A host refusal the hooks never saw still latches the worker, and an uncommitted hand-back then reads `blocked by environment`. Detail: [CHANGELOG 0.9.52](../CHANGELOG.md).

### From 0.9.50 to 0.9.51

No action needed. The merge union-resolves an add-only rebase conflict (both sides only added lines to one file), and `merge` keeps both sides and continues the rebase. Two repo-file keys are new: `mergeStyle` (`rebase`, `merge` or `squash`) picks the flag on the `gh pr merge` line, and `finishSkip` adds per-repo paths `merge --finish` never stops on. `merge --finish` works on a worktree that is already gone, and the dispatch base never counts as landed. A red gate on a hand-back that claimed `gate=pass` is run once more before the verdict says red. The verdict row notes live processes on the worker's worktree, and each ledger row carries the brief hash. Detail: [CHANGELOG 0.9.51](../CHANGELOG.md).

### From 0.9.49 to 0.9.50

No action needed. `/delegation tree reconcile all [--confirm]` runs reconcile over every open `type:epic` issue in one report, so stale trees need one command instead of one per epic. A by-hand `dispatch verify=<sha>` no longer spends an attempt of `budget=`, and a worker resumed after one is judged on its hand-back. The verdict tool says `attempt <n> pending, no verifier running; dispatch verify=<sha>` when nothing is verifying. Detail: [CHANGELOG 0.9.50](../CHANGELOG.md).

### From 0.9.48 to 0.9.49

No action needed. A rebased head no longer opens an attempt: a rebase onto the same tree is reported as `rebased to <sha>`, and new commits on another tree charge nothing until a verify runs. A merged task reports merged with its accept row, even when its head is on origin/main. Dispatch takes `amend=` for brain grants, so `/dispatch <ID> --amend scope+=<path> forbid-=<glob>` appends the grant to the brief for the verifier to see. Detail: [CHANGELOG 0.9.49](../CHANGELOG.md).

### From 0.9.47 to 0.9.48

Run `/delegation setup` once in each repo that uses the issue tree, and act on its Tree lines. The `issueMatch` option defaults to `suggest` (set `off` to silence it, `require` to refuse a card with no `issue:` that does not match a planned task). Trees filed from now on must be in the order epic, feature, story, task (existing trees are untouched). Finish now closes ancestors too, so run `tree reconcile <n>` once on stale trees. Detail: [CHANGELOG 0.9.48](../CHANGELOG.md).

### From 0.9.46 to 0.9.47

No action needed. A worker whose Bash fails for an ordinary reason (a permission error, a failed push) is judged and charged as before; only an attempt whose every Bash call the host refused as changed is shown as blocked by environment. Engine tests written for this repo import test from tests/harness.ts, which gives each a 20-second timeout. Detail: [CHANGELOG 0.9.47](../CHANGELOG.md).

### From 0.9.45 to 0.9.46

In auto mode a recorded worker's Bash is no longer prefixed with `export CHASSIS_SESSION_ID=…` (the host refuses a command a hook changed), so a lock keyed on that variable sees the inherited id for that worker; other modes are unchanged. A host-refused attempt now ends `blocked by environment` with `next=stop` and is not charged. Detail: [CHANGELOG 0.9.46](../CHANGELOG.md).

### From 0.9.44 to 0.9.45

An existing frontier or premium card without a `tier_reason:` is now refused at dispatch until one is added (one line saying why the card is not standard), or its tier is dropped to standard. A card with no `tier:` is still standard. The new repo option `maxFrontierShare` is off (0) until set.

A config that already asks for `xhigh` or `max` (a card's `effort:`, `effortByTier`) is now clamped to `high` unless you raise `maxEffort` (`/delegation config maxEffort max`); the started row says `effort high (capped from max)`. Reviewers now step at `reviewEffort` (default `medium`) instead of the engine's default; set `"reviewEffort": ""` in `.chassis-delegation.json` to keep the engine's.

New: frontier and premium workers need a reason, a share of first tries runs one step cheaper (explore, default 0.2) so the ledger learns what each class of card needs, and the dispatch dry run may suggest a cheaper model and effort (adaptive, default suggest). allowFable (default off) lets a card or reviewer that asks for fable run on it.

Detail: [CHANGELOG 0.9.45](../CHANGELOG.md).


### From 0.9.43 to 0.9.44

Nothing needs doing to upgrade.
Fixed: a reviewer hand-back with no spawn record, caught at a turn's end, now shows its review line in the conversation once.
Detail: [CHANGELOG 0.9.44](../CHANGELOG.md).

### From 0.9.42 to 0.9.43

Nothing needs doing to upgrade.
Fixed: a file a sibling worker wrote while a repo=here or outside-root worker's command ran is no longer charged to that worker; a file whose owner cannot be told is listed in the verdict as changed while both ran.
Detail: [CHANGELOG 0.9.43](../CHANGELOG.md).

### From 0.9.41 to 0.9.42

Nothing needs doing to upgrade.
Changed: a repo=here or outside-root worker's script-written files count as its own; `/delegation config` notes a `project` the repo file overrides.
Fixed: the band no longer shows a review as owed after a review accepted the attempt.
Detail: [CHANGELOG 0.9.42](../CHANGELOG.md).

### From 0.9.40 to 0.9.41

Nothing needs doing to upgrade. The first session start after it slims the stored spawn records (posted verdict text older than a day is dropped) and cuts old `merge-gates.txt` files to their tails, once.
Added: the `loadThrottle` option (off by default: on a loaded machine, half the worker slots, at least 1).
Changed: a smaller store and merge-gates.txt, merge skipping gates already green on the same tree, a worker's own engine-suite run taking the engine lock, fewer git, sleep and store calls, cached config, card, ledger and live-model reads, and a shorter brief.
Fixed: an Agent spawn that only names a closed task's brief runs ad hoc instead of counting as an attempt.
Detail: [CHANGELOG 0.9.41](../CHANGELOG.md).

### From 0.9.39 to 0.9.40

Nothing needs doing to upgrade, except that `gateTimeoutMinutes` now defaults to 30 and takes 1 to 120: a value already set in a repo file or in /config is kept.
Added: busy-machine words on a red or timed-out gate and at dispatch; the `[[pause v=1 …]]` line a worker prints instead of a report while its own background job runs.
Changed: the verifier's gate runs with no 10-minute host cap, up to `gateTimeoutMinutes`.
Fixed: merge takes a review that accepts; a review read after compaction; the polling row ignores heredocs and quoted text; a scope/forbid clash refuses the card.
Detail: [CHANGELOG 0.9.40](../CHANGELOG.md).

### From 0.9.38 to 0.9.39

Nothing needs doing to upgrade.
Fixed: tree import reuses a recorded issue that is closed (with or without `close`); the queue position for a lane held by the total `maxWorkers` cap; `/delegation config` shows the repo file's `project` (including `none`) as the value in effect.
Detail: [CHANGELOG 0.9.39](../CHANGELOG.md).

### From 0.9.37 to 0.9.38

Nothing needs doing to upgrade. A scope refute now charges only the paths the worker wrote.
Added: land_plan `parent` and pathless feature, epic and story items with zero tasks; `land --closed` and land_plan `close`; `/delegation tree import` with the `treeImportBatch` option; the repo-level `project` (including `none`) with `project: false` and `--no-project`; `issue:` and `parent:` accepting `#12` and an issue URL, with the `parked` status.
Fixed: scope charged only for the worker's writes, and `.delegation/**` out of every delta; redaction leaves dotfolder segments and the target repo name alone; the dispatch wording (no outside-scope warning for red_test paths, queue position for a tier-capped lane, `gate reused (recorded pass, not re-run)` in the verdict row).
Detail: [CHANGELOG 0.9.38](../CHANGELOG.md).

### From 0.9.36 to 0.9.37

Land now shows the issue first and files only on confirm by default; `/delegation config landAuto on` restores filing at once.
Fixed: land_plan retry keyed to the plan, land_plan preview runs no gh, land confirm reuses its preview and resumes, gh repo clone and view are reads, the land nudge stays quiet on dispatch/verdict/merge turns, a malformed report is matched to its task and named malformed instead of fabrication.
Changed: `landAuto` now defaults to off.
Documentation: `Fields the GitHub sync reads` in docs/contracts.md.
Detail: [CHANGELOG 0.9.37](../CHANGELOG.md).

### From 0.9.35 to 0.9.36

Land still files at once by default; `/delegation config landAuto off` makes it show the issue first and file only on confirm.
Fixed: the gh guard reads the verb past `-R`/`--repo`, land titles redacted, bodies list only overlapping cards, land_plan retry matches by open issue, status comments not re-posted after a reload.
Added: `landAuto`, the option that holds a land until the person says yes.
Detail: [CHANGELOG 0.9.36](../CHANGELOG.md).

### From 0.9.34 to 0.9.35

Merge `--finish` now closes the task's issue itself (and the parent when it is the last open task), and dispatch and the verdict comment on the card's issue.
Added: status comments, finish closes, `land --supersedes`, the land nudge and its `landNudge` option.
See the guide's Planning on GitHub section.
Detail: [CHANGELOG 0.9.35](../CHANGELOG.md).

### From 0.9.33 to 0.9.34

`/delegation land` now files the issue itself (use `--dry-run` for the old print-only behaviour), and workers can no longer run gh writes.
Added: the `land` tool and filing, the `project` option, `land_plan`, `tree`, the parent close line at finish, `scopeAmends` within-parent, the gh guard, and the `land_plan` resume.
See the guide's Planning on GitHub section.
Detail: [CHANGELOG 0.9.34](../CHANGELOG.md).

### From 0.9.32 to 0.9.33

Nothing changes for a card that names no issue or parent.
Added: the card tool takes `issue`, `parent`, `parentScope` and `parentForbid`; a card with `issue:` gets `Refs #n` in its PR body and a printed `gh issue close` line at finish; `/delegation land` writes an issue body under `.delegation/landed/` without starting work.
See the guide's Planning on GitHub section.
Detail: [CHANGELOG 0.9.33](../CHANGELOG.md).

### From 0.9.31 to 0.9.32

Nothing changes for a repo that never uses `repo=none` cards. A research card dispatched before the update still verifies.
Fixed: a `repo=none` card's outside listing is kept in a file under `.delegation/outside/`, not in the store, so research cards in flight no longer fill the store's cap. The outside check also ignores the mod's and the lead's own writes in the session checkout.
Detail: [CHANGELOG 0.9.32](../CHANGELOG.md).

### From 0.9.30 to 0.9.31

Nothing to do.
Added: an engine test pins what fires when a `SendMessage` resume arrives, and the internals page states it.
Changed: a `tool.call` hook on `SendMessage` counts a resume once, whichever events the host fires.
Detail: [CHANGELOG 0.9.31](../CHANGELOG.md).

### From 0.9.29 to 0.9.30

Nothing to do, unless a repo wants the new `scopeAmends` option.
Added: `scopeAmends` decides whether a worker's `scope+=` amend applies on its word. The default, `apply`, keeps today's behaviour, so nothing changes on update unless a repo sets `new-files` or `ask`.
Changed: `/delegation merge` prints each amend the card carried, and the README and docs/alignment.md map the mod onto Anthropic's guidance.
Fixed: a budget raised on the card now reaches its rewritten brief, and the README's front-door section fits its limit again.
Detail: [CHANGELOG 0.9.30](../CHANGELOG.md).

### From 0.9.28 to 0.9.29

Changed: `review` now defaults to `on-frontier` and `delegateOnly` to `warn`, so frontier and premium cards get a fresh-context review and the brain guard shows one warning per turn. To turn either off, write `"review": "off"` or `"delegateOnly": "off"` in `.chassis-delegation.json`.
Changed: the README's Why section cites Anthropic's delegation guidance and corrects three stale figures.
Fixed: the price table matches the live pricing page (Sonnet 5 at $2/$10; Sonnet 5.5 cache reads at $0.10 per million tokens).
Fixed: with `lanes`, a lane's own `doneWhen` is added to the shared one instead of replacing it.
Fixed: a `repo=none` hand-back's gate runs in the checkout the worker ran in, not the output folder.
Detail: [CHANGELOG 0.9.29](../CHANGELOG.md).

### From 0.9.27 to 0.9.28

Nothing to do.
Changed: while the verifier judges a hand-back the worker's worktree is locked, so `git worktree remove --force` refuses it; land after the verdict (`git worktree unlock <path>` frees one left behind).
Optional: a repo can set `gateTimeoutMinutes` (whole minutes; 1 to 120, default 30 since MOD-229) for a long gate.
Detail: [CHANGELOG 0.9.28](../CHANGELOG.md).

### From 0.9.26 to 0.9.27

Nothing to do.
Changed: `/delegation merge --finish` stops when the worktree holds untracked or ignored files the merge does not carry; copy what you need, or pass `--discard`. Dispatch now rewrites a brief the card or `--scope`/`--forbid` changed, so a stale brief no longer needs deleting by hand.
Optional: a card can name a `merge_check:` command (or a repo `mergeCheckMap` entry per gate id) that merge runs before it rebases.
Detail: [CHANGELOG 0.9.27](../CHANGELOG.md).

### From 0.9.25 to 0.9.26

Nothing to do.
Optional: the clean-stop debrief now defaults to `debriefMode notes` (a one-line prompt to write a review note, then `/delegation debrief ingest <note.md>`); `/delegation config debriefMode transcript` keeps the background transcript pass.
Detail: [CHANGELOG 0.9.26](../CHANGELOG.md).

### From 0.9.24 to 0.9.25

Nothing to do.
Optional: the ration bar now sits in the band above the prompt whenever the window has a reading; `/delegation config ration off` hides it, `dashboardBand on` adds the worker line under it.
Detail: [CHANGELOG 0.9.25](../CHANGELOG.md).

### From 0.9.23 to 0.9.24

Nothing to do.
Optional: `maxWorkersByTier` caps each tier under the `maxWorkers` total, e.g. `{"frontier": 2}` with `maxWorkers` 6 runs up to six workers of which at most two are frontier; unset, nothing changes.
Detail: [CHANGELOG 0.9.24](../CHANGELOG.md).

### From 0.9.22 to 0.9.23

Nothing to do.
Optional: the footer meter reads the seven-day window by default; `/delegation config ration off` hides it, `ration five_hour` reads the five-hour window, `rationDaily <points>` fixes the daily share. The status line above the prompt is gone and the band is off; `/delegation config dashboardBand on` brings the band back.
Detail: [CHANGELOG 0.9.23](../CHANGELOG.md).

### From 0.9.21 to 0.9.22

Nothing to do.
Detail: [CHANGELOG 0.9.22](../CHANGELOG.md).

### From 0.9.20 to 0.9.21

Nothing to do.
Optional: rules a worker needs but the repo must not hold go in a gitignored file named by `briefLocal`; a card's `allow: [id]` pulls that file's `### allow: <id>` block in as an exception, shown on the verdict row.
Detail: [CHANGELOG 0.9.21](../CHANGELOG.md).

### From 0.9.19 to 0.9.20

Nothing to do, unless two repos on this machine reuse card ids: the store splits per-task keys by repo on the first session start; check that `/delegation` shows attempt 1/N on a fresh card.
Optional: the effort nudge now reads your card folder by default, so an `effortNudge.cards` set only to match `cardDir` can go.
Optional: `gateMap._empty` names a gate id to run when a hand-back changes no files.
Detail: [CHANGELOG 0.9.20](../CHANGELOG.md).

### From 0.9.18 to 0.9.19

Nothing to do.
Optional: the effort nudge reads `cards/**` by default; if your cards live elsewhere (the default `cardDir` is `agents/tasks`), set `effortNudge` in `.chassis-delegation.json`, e.g. `{"effortNudge": {"cards": "agents/tasks/**"}}`; `"cards": ""` turns it off.
Detail: [CHANGELOG 0.9.19](../CHANGELOG.md).

### From 0.9.17 to 0.9.18

Nothing to do.
Optional: chart your own ledgers with `node bin/evidence.mjs <ledger.jsonl>... > summary.json`, then `node bin/evidence-charts.mjs summary.json <outdir>`.
Detail: [CHANGELOG 0.9.18](../CHANGELOG.md).

### From 0.9.16 to 0.9.17

Nothing to do.
Use `/dispatch <ID> --verify <sha>` for a gate that hit the verifier's time limit, and `/delegation accept <ids>` or `--owed` for owed rows.
Optional: set `waitStallMin` (default 20, 0 = off).
Detail: [CHANGELOG 0.9.17](../CHANGELOG.md).

### From 0.9.15 to 0.9.16

What to do: if the debrief stops, run `/delegation debrief` by hand.
Detail: [CHANGELOG 0.9.16](../CHANGELOG.md).

### From 0.9.14 to 0.9.15

Nothing to do.
Detail: [CHANGELOG 0.9.15](../CHANGELOG.md).

### From 0.9.13 to 0.9.14

What to do: for an outside scope root, forbid the narrowest folder that matters.
Detail: [CHANGELOG 0.9.14](../CHANGELOG.md).

### From 0.9.12 to 0.9.13

What to do: move any bookmark to an old README anchor to the docs page of the same heading.
Detail: [CHANGELOG 0.9.13](../CHANGELOG.md).

### From 0.9.11 to 0.9.12

Nothing to do.
Detail: [CHANGELOG 0.9.12](../CHANGELOG.md).

### From 0.9.10 to 0.9.11

What to do: `/delegation config modelGlyphs off` turns the glyphs off; `alias=glyph` pairs such as `sonnet=🟦` change them.
Detail: [CHANGELOG 0.9.11](../CHANGELOG.md).

### From 0.9.9 to 0.9.10

What to do: merge a consistent card with `/delegation merge <ID>`, then run the printed block and `/delegation merge <ID> --finish`.
Detail: [CHANGELOG 0.9.10](../CHANGELOG.md), [Merging a card](review-and-merge.md#merging-a-card).

### From 0.9.8 to 0.9.9

What to do: to set a personal option on the VS Code extension, run `/delegation config <field> <value>`; `modelGlyphs` changes the glyphs.
Detail: [CHANGELOG 0.9.9](../CHANGELOG.md).

### From 0.9.7 to 0.9.8

Nothing to do.
Detail: [CHANGELOG 0.9.8](../CHANGELOG.md).

### From 0.9.6 to 0.9.7

Nothing to do.
Detail: [CHANGELOG 0.9.7](../CHANGELOG.md).

### From 0.9.5 to 0.9.6

What to do: set options with `/delegation config <field> <value>`.
Detail: [CHANGELOG 0.9.6](../CHANGELOG.md).

### From 0.9.4 to 0.9.5

What to do: to keep the old wakes, run `/delegation config wakeOnVerdict true` (or the `/config` menu in a terminal).
Detail: [CHANGELOG 0.9.5](../CHANGELOG.md).

### From 0.9.3 to 0.9.4

Nothing to do.
Detail: [CHANGELOG 0.9.4](../CHANGELOG.md).

### From 0.9.2 to 0.9.3

Nothing to do.
Detail: [CHANGELOG 0.9.3](../CHANGELOG.md).

### From 0.9.1 to 0.9.2

What to do: nothing is required; run `/delegation config freshSessionTokens 0` (or the `/config` menu in a terminal) to turn the fresh-session row off.
Detail: [CHANGELOG 0.9.2](../CHANGELOG.md).

### From 0.9.0 to 0.9.1

What to do: nothing is required; run `/delegation config driveWarn false` (or the `/config` menu in a terminal) to silence the warn row (`driveWarnTokens` sets its threshold).
Detail: [CHANGELOG 0.9.1](../CHANGELOG.md).

### From 0.8.3 to 0.9.0

What to do: to delegate into another local repo, run `setup` with its absolute path first when it has no `.chassis-delegation.json`.
Detail: [CHANGELOG 0.9.0](../CHANGELOG.md).

### From 0.8.2 to 0.8.3

Nothing to do.
Detail: [CHANGELOG 0.8.3](../CHANGELOG.md).

### From 0.8.1 to 0.8.2

What to do: run `/delegation config redact <words>` (or the `/config` menu in a terminal) before any session posts, and set `postFindings` to `auto` only after that.
Detail: [CHANGELOG 0.8.2](../CHANGELOG.md).

### From 0.8.0 to 0.8.1

What to do: reload the window after `/delegation update`; `/delegation` says so itself when the folder is ahead of the code running.
Detail: [CHANGELOG 0.8.1](../CHANGELOG.md).

### From 0.7.0 to 0.8.0

What to do: a script that parses an old row should accept both `verified` and `consistent`. Optional: set `"review": "on"` in the repo file (`/config` wins) for a reviewer; `readyFallbackMinutes` turns the fallback off.
Before posting any debrief finding, run `/delegation config redact <words>` or `post` refuses. Set `issueRepo` only to post elsewhere than the mod's tracker; remove `"issueRepo": ""` from the repo file to allow posting.
Nothing else in `.chassis-delegation.json` has to change. See [Review](review-and-merge.md#review) and [Research cards](contracts.md#research-cards).
Detail: [CHANGELOG 0.8.0](../CHANGELOG.md).

### From 0.6.1 to 0.7.0

What to do: make the Agent call that `/dispatch` prints (verbatim `subagent_type`, `model`, `prompt`); `/dispatch <id>` prints it again. Optionally set `effortByTier`.
Nothing else in `.chassis-delegation.json` has to change.
Detail: [CHANGELOG 0.7.0](../CHANGELOG.md).

### From 0.6.0 to 0.6.1

What to do: optionally set `issueRepo` (`owner/name`) to post debrief findings; it is off until set. Nothing else in `.chassis-delegation.json` has to change.
Detail: [CHANGELOG 0.6.1](../CHANGELOG.md).

### From 0.5.0 to 0.6.0

What to do: a session on 0.5.0 has no `/delegation update`: follow the by-hand steps above once. Nothing in `.chassis-delegation.json` has to change.
Optional: `dashboardBand` turns the band on (off by default since 0.9.23), `classifierSecondOpinion` the second opinion, `delegateOnly` guards the brain; `/dispatch <ID> --verify <sha>` re-judges an attempt.
Detail: [CHANGELOG 0.6.0](../CHANGELOG.md).

### From 0.4.0 to 0.5.0

What to do: give cards with a prose scope glob scopes, or pass `--scope <globs>`. A brief already written has no spend ceiling: delete `<root>/.delegation/briefs/<ID>.brief.md` before the next dispatch of a task not yet started.
Optional: set `spend:` on a card or `spendByTier` in the repo file (`0` = no ceiling). Run `/dispatch <ID> --verify <sha>` for finished work found in a worktree.
Detail: [CHANGELOG 0.5.0](../CHANGELOG.md).

### From 0.3.0 or earlier

What to do: clone again (step 2 above: the history changed), then read [CHANGELOG.md](../CHANGELOG.md) from your version up.
