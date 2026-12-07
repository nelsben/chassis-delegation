# Internals

Running without the engine, known issues, the store and ledger, and developing the mod.

## Parts

| File or folder | What it does |
| --- | --- |
| `hooks/register.ts` | every `$` call, spelled `$.noun.method(...)` or passed on, never stored |
| `hooks/lib/*.ts` | pure code, except that a few take the engine interface (`$`) as a parameter and pass it on (never stored, no module state): `hooks/lib/hosthelp.ts` is the first |
| `hooks/lib/verify-native.ts` | the verifier: report and brief grammar, gate rules, `redClaim` |
| `hooks/lib/gates.ts`, `hooks/lib/allow.ts` | the gate commands; the allowlist |
| `hooks/lib/repoconfig.ts`, `hooks/lib/init.ts` | reads and scaffolds `.chassis-delegation.json` |
| `hooks/lib/gitguard.ts` | the git guard |
| `hooks/lib/dispatch.ts`, `hooks/lib/crossbrief.ts` | the card, brief and worktree; whether an existing brief is reused. `hooks/templates/brief.md` has conditional sections (`renderSections` and `stageBrief`): the red-test rule and red-evidence block only when `red_test` is not `none` (else the report says `red=none`), the spend line only with a ceiling, the output-folder and scratch lines only with `outdir=` and `scratch=`, the Lessons only when the domain has a file, and one block per mode (worktree, here, none) |
| `hooks/lib/card.ts` | the card tool's fields and the dry-run warnings (`redTestWarnings`, `forbidCollisions`); `globGapWarnings` (MOD-351) says a scope or forbid entry whose `**/` needs a folder and so misses the files directly in it, with the entry to add; nothing is refused |
| `hooks/lib/cleanstop.ts` | decides the debrief |
| `hooks/lib/work.ts` | the Work view's model (MOD-353): parsed issues and cards joined to one state per leaf; the view rows for a set of filters; the text form of `/delegation work`; the list view's layout, colours and key helpers (MOD-354); the board's lanes, columns and layout (`workBoard`, `boardColOf`, `boardLayout`, MOD-357). `register.ts` keeps `workCache`, the one `gh issue list` of the repo for five minutes, cleared at session start |
| `hooks/lib/workpane.tsx` | the Work pane's drawing (MOD-354): the toolbar, state chips and table as elements, (MOD-356) a leaf's detail beside or in place of the table, and (MOD-357) the board: a lane per epic with five columns of cards, stacked under 100 columns; no `$`. `register.ts` keeps `workUi` (toggles and filters), `workView` (list or board, back to the list at session start), `workSel` (the open leaf), `workConfirm` (the Unblock question) and `workAsked` (presses waiting on the session, ten minutes), `workReading` and `workTriedAt` (one background read at most per five minutes, started by the render hook and never awaited), and `workFail` (the last failed read, carried into the notes) |
| `hooks/lib/retention.ts` | the store prune plan |
| `hooks/types/index.d.ts` | declares `$.state` |
| `bin/chassis-hook.mjs` | the settings.json fallback: plain node, no `$`; reads the pure libraries via `bin/ts-resolve.mjs` |
| `bin/evidence.mjs` | the ledger summary (see Evidence) |
| `tests/harness.ts` | answers every `$` call from memory |
| `tests/node/bin.node.mjs` | pipes hook input into `node bin/chassis-hook.mjs` against repos under `tests/.tmp/`: consistent, refuted, no report, a commit on `main` (denied), one on `agent/x/y` (passes) |
| `tests/node/verify-native.git.node.mjs` | builds git repos under `tests/.tmp/` for each verdict case |
| `tests/selfcheck.sh` | prints the settings.json block below when the rollout switch is off |

## Without the engine: two settings.json hooks

Where the rollout switch serves off, the mod does not load. `bin/chassis-hook.mjs` offers the native verifier and git guard as `settings.json` command hooks. It needs **node 22.18 or newer**; an older node exits 1, a hook error that blocks nothing.

Merge this into the `"hooks"` block of `~/.claude/settings.json` (every project) or `.claude/settings.json` (one repo), with `<this folder>` your clone's absolute path. Use it only where the mod does not load.

    {
      "hooks": {
        "PostToolUse": [
          { "matcher": "Agent|Task", "hooks": [ { "type": "command", "command": "node \"<this folder>/bin/chassis-hook.mjs\" post-agent", "timeout": 600 } ] }
        ],
        "PreToolUse": [
          { "matcher": "Bash", "hooks": [ { "type": "command", "command": "node \"<this folder>/bin/chassis-hook.mjs\" pre-bash" } ] }
        ]
      }
    }

- **`post-agent`** takes the last `[[report …]]` of the result and prints nothing with none. It finds the brief (the `….brief.md` path, else an inline `[[brief …]]` header; none: git-only checks) and the worker's tree (the brief's `repo=`, the call's `cwd`, the report's branch worktree, the sibling `<repo>-<id>`), then prints the verdict row.
- **`pre-bash`** runs the git guard over the command, following `cd` and `git -C`, and prints a deny. It guards `main` and `master`.

Every command the wrapper runs passes `hooks/lib/allow.ts` with the gate map of `.chassis-delegation.json`; it never pushes or installs.

What differs from the engine:

- the row says `via=settings-hook` with no attempt count, so a red file reused from an earlier attempt is not caught;
- a `repo=here` or `repo=none` brief is `unverified`, and `[[amend …]]` blocks are not applied;
- gates take no turns, so two workers verified at once can time each other out.

**The red claim.** `redClaim` holds a red file that has a failure marker. A file with no marker and at most 2048 bytes (`RED_GREEN_MAX_BYTES`) is settled by the red test's own run:

1. The verifier runs the brief's `red_test` once at the worker's head, under the gate time limit. `redTestCommand` takes the words before any prose, and only an allowlisted command.
2. The result goes to `redClaim` as `green`.
3. Exit 0 with output unlike the red file's is held.
4. A failing, timed-out or unrunnable run, or the same output, stays unchecked; the advice is `check red by hand`.
5. A larger file, `red_test` of `none` and a file with a marker are unchanged.

Only the engine has tiering, the queue, `maxWorkers`, the respawn ladder, spend ceilings, the dashboard, the debrief, "Delegation state", `/delegation`, `dispatch`, `readyFallbackMinutes` and `delegateOnly`.

## Known issues

- **Rollout switch.** Where it serves off, `claude plugin test` refuses; the pure tests run under plain node.
- **A gate runs in the worker's worktree as left.** A missing tool exits 127: unchecked, not refuted.
- **`usd` marked `~`** is the session delta, approximate.
- **Waiting workers.** The mod wakes the brain once per state from `turn.complete`. A host notification the hooks never see cannot be held.
- **A worker whose turn ends with no report line** (MOD-482) is asked for it once where the repo file's `early` list names `reportAsk`: the mod sends it one message from the `turn.complete` worker branch, after the spend and wait checks and before the judge, and that turn end is not judged; the next one is the hand-back. The ask is made once per attempt (`reportAsked` on the stored spawn record holds the attempt's number, so a reload does not ask twice), only for a briefed background worker whose text has no report line, pause line, waiting words or usage-limit words and whose hand-back is not closed as merged. It is not an attempt and is not charged, and writes no verdict or row for the brain. A hand-back that still has no report line is judged no-report as ever, with the line `note: the worker was asked once for its report line and gave none`. A ledger verdict row of an asked attempt carries `reportAsked: true`. The ask is the `reportAsk` reminder: raised when it is delivered, with an outcome row (`followed` when the next judged turn end carries a report line or a pause line).
- **A worker judged from git** (MOD-548) is a worker that was asked for its report (`reportAsked` equals the attempt) and ends again with none, in a repo whose file names `gitVerify` and `reportAsk` in `early`. For a briefed build card that is not a spike, replay or `here` card, with no pause or usage-limit words, the mod probes the worktree once; when it is clean and holds a commit past the base, the mod writes the report line from the branch (the builder `--verify` uses) and judges it on the same attempt: no attempt is added, no `work-present` record is written, and the first line says `attempt=<n>/<budget> (judged from git, no report)`, so readers of the attempt and budget still find them first. A ledger row of such a verdict carries `judgedFrom: 'git'`. Where review is on (not `off`), it is always reviewed, whatever the worker's tier, and the reviewer prompt opens with a note that the report line was written by the mod. With uncommitted paths the worktree is not judged from git: the no-report row is written as before with the line `note: uncommitted changes in the worktree; not judged from git`. A late report at the same sha leaves one row and a late mark and judges nothing again (MOD-554); at a newer sha it is a resume attempt as ever.
- **A worker whose turn the host ended** (MOD-553) is a briefed background worker whose turn ends with no report line, no pause line, no waiting words and no usage-limit words while the last tool result of the run its transcript ends on (the rows after the last prompt row, read as the engine gives them: a user row's `toolResults` entry or an assistant row's answered `toolUses` entry, the last in row order) starts `Auto mode is unavailable:`, the host's permission-check stop. The mod records that attempt as blocked by the environment: the verdict is `unverified`, the first line says `blocked by environment: the host's permission check ended the turn (<the stop text>)`, the attempt carries `blocked` and is not counted against the budget, and the advice is `none` with a next step that says to resume the same agent. The worker is never asked for its report at that turn end (no `reportAsk` message, no reminder), and an attempt the `gitVerify` block judged from git is not blocked by this rule. A message from the main assistant to the worker is the next attempt, recorded as a resume; the mod sends nothing itself and does not probe whether the permission check answers again.
- **A judged worker that hands back again** (MOD-554) is a briefed background worker whose attempt is judged and whose turn ends again with a turn id other than the one its verdict came from (`verdictTurn` on its spawn record, written only where the worker branch of the `turn.complete` handler judged it). When that turn end holds a report line naming the judged commit, or the main assistant delivered a message to the worker since the verdict, and the turn is not a wait, the mod writes one row (`handed back again at the judged commit <sha> with a report line` or `with no report line`, naming `dispatch task=<ID> verify=<sha>`), one ledger row of kind `late` (no `verdict` field, keyed `late|<task>|<subtask>|<attempt>`) and marks the attempt record `late` (`report` or `none`) with `lateAt`. It changes nothing else: no verdict, no verification, no reviewer, no attempt, no charge, no reminder. The main assistant is woken (with `wakeOnVerdict` on) only when it messaged the worker since the verdict (the delivery time is kept in a map the main assistant's turn end does not empty, and is not saved across a reload of the mod: after a reload an earlier delivery is forgotten); a later hand-back of the same attempt finds the mark and adds nothing. A report line at a newer sha is a resume attempt as before, and a foreground worker's Agent result is unchanged.
- **Queue.** `maxWorkers` (2) caps briefed workers, not ad hoc agents. A spawn past the cap waits in a queue of one row per task and subtask.
  - `maxWorkersByTier` adds a lower cap per tier: a spawn needs a total slot and a slot of its own tier, and the queue plan skips a row whose tier is full, so a row of another tier behind it is ready in its place.
  - The queue is advice: the brain starts a queued task; the mod starts only a ready worktree row unclaimed for `readyFallbackMinutes`.
  - `resources=` queues a spawn too; only a running or starting worker holds one.
- **Several Agent calls in one message** are decided one at a time within the host's 10 s; a decision with under 2.5 s left is refused, so repeat the call.
- **A killed hooks worker** disconnects the MCP server: `card`, `dispatch` and `verdict` are gone until Claude Code restarts.
- **The git guard reads command text:** not a commit inside a script, nor a folder named by a variable.
- **Background runners use the session's permissions.** The built-in debrief writes under `<root>/.delegation/`; `~/.claude/commands/debrief.md` writes where it says.
- **Worker numbers update at run end** (see [Dashboard](guide.md#dashboard)).

## Store and ledger

**`<root>/.delegation/ledger.jsonl`** gets one line per judged attempt: the attempt fields plus `verdict`, `next` and `sessionId`.

- MOD-365: a worker's cost is its turn usage, which leaves the advisor out. At the verdict the mod reads the worker's transcript, `<home>/.claude/projects/<session root, non-alphanumerics as '-'>/<session id>/subagents/agent-<agentId>.jsonl` (once, no retry), and counts each `advisor_message` entry in the `iterations` of an assistant row's usage as one call, priced at that entry's model. An assistant message is written as one row per content block, each repeating the message's `message.id` and usage, so a message id counts once. Rows stamped before the attempt's `at` are skipped. The result is `advisor` on the attempt and its ledger line, and is added to `usd` only when `usd` came from the worker's own turn usage.
- A reviewer's line has `kind: review`, `verdict: reviewed` and `review: {confirmed, refuted, unverifiable}` (plus `misreported`, present only when above 0: the reviewer's fourth label, work right but a statement in the hand-back wrong, which never sends the work back). The row's `tier` and `alias` are the reviewer's; `workerTier` is the tier of the worker whose hand-back was reviewed. `handback` is `transcript` or `report-only` when the reviewer's copy of the hand-back did not come with the worker's own turn (absent otherwise, and on rows written before this version). `refutedLines` and `misreportedLines` are the refuted and misreported rows as shown under the verdict, at most 12 each, each cut to 300 characters (a key is absent when its list is empty). None of the four is on the stored attempt record, only on the ledger row.
- An older line says `verified` and is never rewritten (see [How a report is verified](contracts.md#how-a-report-is-verified)).
- A repeat of task, subtask, attempt, sha and verdict is not appended.
- MOD-534 (#765): a verdict line carries `patchId`, the stable patch id of the judged commit (40 hex characters, from `git log -1 -p` fed to `git patch-id --stable`), on a `consistent` verdict whose sha names a commit; it is left off when it could not be worked out. The store's attempt record keeps it too. The landing check uses it only when the judged commit is gone from the repo: it lists the patch ids of the target's commits from one hour before the verdict to thirty days after it (no merges, at most 300) and a commit with an equal id is a landing by the patch route.
- MOD-338: a verdict line carries `choices` (how many decisions the worker listed as left open by the card; 0 for `choice: none`; absent when it listed none) and, when `choices` is above 0, `choiceLines` (the first 12 choices, each cut to 160 characters). The lines are in the ledger only, not in the store, which is near its size limit; the store's attempt record keeps the count.
- MOD-308 (#395): a verdict line carries `briefHash`, the first 12 hex characters of the sha-256 of the brief as the judgement read it, so it can be told which brief version the attempt was judged against. A brief appended to while its worker runs (a dispatch grant, or a hand-back amend) writes an amend line right after the write: `{kind: amend, task, subtask, attempt, briefHash, tokens, source, at, sessionId}`, where `source` is `brain` (the grant) or `worker` (the hand-back), `attempt` is the open attempt (else the latest, else omitted) and `briefHash` is the hash of the file after the append. A repeat of task, subtask and briefHash is not appended. A re-render of the brief writes no amend line.
- An accept line, `{kind: accept, task, subtask, attempt, sha, at, how, sessionId}`, has `how: merged` (the sha is on the default branch, or the guard saw `gh pr merge` or `git merge agent/<domain>/<id>`; MOD-535: it then also carries `route` (`ancestor`, `patch`, `card` or `hand`, how the landing was found), `landedSha` (the sha it landed as, when the check found one) and `root` (the repo it was checked in); MOD-552: a patch landing found on a checked-out branch that is not the repo's target also carries `on`, that branch's name; a `merged` row of the merge tool's finish carries `route: tool` and `root`; a task can have both an `accept` line and a `merged` line, so a reader counts a task once; the landing sweep's second part checks up to 20 passed tasks with no `accept` or `merged` row at a sweep, held in memory, hourly after a round that finds nothing) or `how: accepted` (`/delegation accept <id>`). MOD-316: a `merged` accept row is written only for a sha that differs from the dispatch base (`baseSha`), never for a worktree head equal to the base, which is an unbuilt worktree. MOD-537: when a helper agent (one with no worker's or reviewer's spawn record, or an `adhoc` one) ran the merge command, the `merged` row also carries `by: agent` and `byAgent` (the agent's id); the brain's own row carries neither.
- A spawn line, `{event: spawn, task, subtask, attempt, lineage, budget, tier, alias, purpose, at, agentId, toolUseId, briefPath, briefHash, cwd, repo, sessionId}`, with `briefHash` the brief's hash read at the spawn, is written once per briefed spawn, not with `ledgerFile` off. It has `event`, not `kind`, and no `verdict`, so readers of judged lines skip it.
- MOD-341: a spawn line also carries `fixes` (the merged cards the card's `fixes:` names; absent when none) and `linked` (`true` when the card's `issue:` reads as an issue number, else `false`; absent for an ad hoc or replay spawn). Nothing reads them yet: they let a ledger-only reader count how often a consistent verdict was later repaired by another card, and the share of cards cut with an issue link.
- MOD-527: a reminder line, `{kind: reminder, event: raised, name, rid, audience, at, sessionId}` (plus `task`, `subtask`, `attempt` and `agentId` when the reminder is about a worker), is written each time a reminder is shown, not with `ledgerFile` off. `name` is one of the entries of the list in `hooks/lib/reminders.ts`, which also gives the `audience`; `rid` is unique in the session and joins the line to a later outcome line. It has `kind` and no `verdict`, so readers of judged lines skip it, and two lines of one reminder in one session are two lines. The four reminders that are appended as rows of their own (the repeat-command row, the fresh-session row, the own-edit warning and the review-note prompt) write one, and at most one of them is shown in a turn of the main assistant; the advisor cue keeps its own `advisor-cue` line and writes no `reminder` line yet. MOD-529: for the two lead lines, the ready line and the worker's spend warning an outcome line, `{kind: reminder, event: outcome, name, rid, followed, at, sessionId}`, joins the raised line by `rid`; an outcome is written once per raise at most and only where the mod sees it (the raises waiting for one are held in memory, so a reload or the session's end leaves them with none). MOD-530: eight of the ten reminders get an outcome line (the two lead lines, the ready line, the spend warning, the repeat-command row, the own-edit warning, the stalled-worker row and the review-note prompt), and MOD-482 adds the report ask, a ninth of eleven; only the fresh-session row and the advisor cue never do.
- MOD-342: a judged line and a `merged` line carry `brain`, `{since, usd, turns, edits}`: the brain's own spend in the session at the moment the row is written (`since` is the session start the brain record is kept under; `usd` is rounded to four places). It is a running total, so a reader takes the largest `usd` per `since` and does not add the rows. It is left off before the brain's first turn, a spawn row has it too since MOD-348, and no other row kind (accept, amend, pause, review) does. It is not part of a row's key, and the store's attempt record does not keep it.
- MOD-344: the brain record and its `brain` stamp also carry `pair` (the `<family>/<effort>` that spent the most dollars, such as `opus/medium`; `default` when the step named no effort), `window` (the context window of the session's model, in tokens, as the host reports it), `compactions` (always written; the count of compactions of the main conversation this session, not counting a precompute or a subagent's) and `compactTokens` (the context tokens the last response was answered over just before the latest compaction, the window the session really ran at). The record also keeps `byPair` (dollars and turns by pair), which the stamp does not copy.
- MOD-348: the pair is now `<family>-<major>[.<minor>]/<effort>` (`fable-5.2/high`; the bare family for an alias). A pair entry of `byPair` carries `steps` (model requests) and `ctx` (prompt tokens), so `ctx / steps` is the average context per request. The stamp carries `pairs`, the running totals of every pair, so the difference between two stamps of one `since` is what the brain spent between the two rows. A spawn row carries the stamp too. The brain's cache writes are priced at the 1-hour rate; records already stored are not repriced.
- MOD-413: a stamp made with a drive record carries `calls`, `{run, read, edit, spawn, mod, vcs, other}`: the brain's main-loop calls in the session so far, a running total per `since` like `pairs`. `run`, `read`, `edit` and `spawn` are the four kinds the `brain calls:` line counts; `mod` is a call to the mod's own tools (`mcp__chassis-delegation__*`), `vcs` a git or gh command the four skip, `other` any other tool. The three new kinds reach the record through the same debounce as the four; a subagent's calls are not counted. A stamp row without `calls` is unknown, never zero.
- MOD-350 (with MOD-339): the card match reads the state of up to six planned candidates with `gh issue view`; a state read is kept in memory for ten minutes per session (not in the store), a failed read is not kept, and the cache is cleared at session start.
- MOD-543: a verdict line carries `seen`, `{calls, reads, writes, shell, gateRuns, commits, outside}`: what the tool-call hook saw of the worker's run, kept in memory per agent and written once, at the verdict. `calls` is every call that was not refused, the hand-back left out; `reads` counts Read, Grep and Glob; `writes` the write tools; `shell` Bash; `gateRuns` the Bash commands that ran a gate; `commits` the commits that did not fail; `outside` the targets of a Bash redirect or write outside the worker's folder and the temporary folder (nothing is refused). `seen` also holds `partial: true` when the mod was loaded after the attempt started, so its counts miss the calls before the reload. A worker the hook saw no call from (its only call was the hand-back) has no `seen`. Nothing about it is stored before the verdict.

**The store** is `~/.claude/plugins/store/chassis-delegation_<id>.json`:

| Key | Holds |
| --- | --- |
| `delegation.tasks.<ID>@<repo>` | every attempt, with `here` and `files` for repo=here, `adhoc: true` for a cardless one, `requestedAlias: fable` when opus spawned, `sha` and `metrics` (the report's `metrics=`) once judged, a reviewer's `review` counts; a `work-present` attempt is kind `verify`; MOD-316: `baseSha` (the full sha of `origin/<default>` the worktree was cut from, read at dispatch; a head equal to it is never landed work) and `mergedSha` (the sha the `merged` retire marker was set on; a marker whose sha is the base is cleared at the next hand-back) |
| `delegation.recent.<session>` | the verdict lines |
| `delegation.handoff.<brief>` | the folder `/dispatch` prepared for the Agent call |
| `delegation.outside.<ID>@<repo>` | a pointer (`{ at, briefPath, file, files }`) to the listing of a research card's absolute roots, the "before" of the outside delta; the listing itself is the JSON file under the session's `.delegation/outside/` folder, so several cards in flight never fill the store (a record from an older version may still carry the roots inline, and is read as before) |
| `delegation.taskRepo.<ID>@<session repo>` | the repo `/dispatch` remembered for the id |
| `delegation.effort.<ID>@<repo>`, `.classifier.<ID>@<repo>`, `.mergePrep.<ID>@<repo>` | the card's effort, the classifier's call, the merge preparation |
| `delegation.posted.<ID>@<repo>:<lineage>:<attempt>`, `.postedRow.…` | the attempt's verdict row, posted once |
| `delegation.debrief.<session>`, `delegation.friction.<session>` | debrief and friction records |
| `$.state` | `chassis-delegation.workers`, `.status`, `.lastVerdict`, `.queue` |

**Pruning.** The host refuses a `$.store.set` past **4 MiB**. The mod prunes at session start and after each verdict via `$.store.delete`, per `hooks/lib/retention.ts`:

- a per-task record (`delegation.spawn`, `.agent`, `.agentName`, `.cost`, `.writes`, `.foreign`, `.both`, `.tasks`, `.handoff`, `.replay`, `.baseSha`, `.classifier`, `.effort`, `.tierReason`, `.effortReason`, `.cardClass`, `.posted`, `.postedRow`, `.outside`, `.taskRepo`, `.mergePrep`) goes when its newest timestamp is over **7 days** old and its task is not open.
- an open task is never touched; a `pending` attempt holds its task open for **24 hours** after its newest timestamp (MOD-514), not 7 days;
- over **3.5 MiB**, the undated pass runs first (MOD-420): records of those families with no timestamp of their own, because the task record or agent pointer they borrowed one from has aged out (an ad hoc `postedRow`, a `both` log with no `agent` pointer, a `postedRow`, `tierReason`, `effortReason`, `cardClass` or `baseSha` of a task with no record), go in key order unless their task is open or the key is the live session's, and `.both` resolves through the agent pointer as `.writes` does; then closed records younger than 7 days go, oldest first, until under **3 MiB**. Over 3.5 MiB a task whose newest dated record is under **24 hours** old loses nothing, dated or undated (MOD-514, #734); when that leaves the store at 3 MiB or more, the same holds for **1 hour** in place of 24; closed records past the floor go oldest first, as before. Below 3.5 MiB an undated record is never deleted, and session-level, ration and global keys are never in the undated pass;
- session-level keys (`delegation.recent`, `.debrief`, `.friction`, `.merged`, `.notes`, `.brain`, `.adhoc`) are kept and capped where written (`recent` 50 lines, `merged` 50, `friction` 100, `adhoc` 200); `recent`, `debrief`, `merged`, `notes` and `friction` are also aged out after **14 days** by their newest timestamp (never the live session's), while `brain`, `adhoc`, `alias` and `updateCheck` are never pruned;
- a spawn whose verdict was posted and is over **24 hours** old keeps a one-line `verdictSummary` in place of `verdictBlock`, `verdictLine` and its `postedRow` value (done in the same scan, idempotent); the inline `outside` listing fallback keeps at most 200 entries per root and is marked `truncated`, which the scope claim reads as unchecked.

A research card's listing file under `.delegation/outside/` goes with its `.outside` record (the host's file API has no delete, so the file is emptied); a failure there is a debug line, never a stop.

Sizes are measured as the host writes the store (two-space indented JSON, MOD-427), so the 4 MiB cap and the 3.5 and 3 MiB lines apply to that text. A process re-reads the shared `delegation.prune` record every 10 minutes (a newer one resets its estimate), and scans every 10 minutes while the last scan found over 2.5 MiB. When a prune starts over 3.5 MiB and cannot reach 3 MiB by deleting (open tasks hold the bytes), a posted verdict text an hour old is cut to its summary line, open tasks included, and the prune record holds the size after the cut.

A prune writes `store: pruned <n> records (<x> MiB to <y> MiB of 4 MiB)` at session start. `/delegation` shows `store: <x> MiB of 4 MiB`.

**A worker whose spawn record was refused** still counts and gets a verdict. The spawn comes from the store, else the hook's memory of this process, else the newest ledger spawn line plus its brief; the verdict tool uses that order. The row then ends with `(from memory: the store had no record)` or `(from the ledger: the store had no record)`.

**A card for another local repo.** Two repos can each have an `OPS-15`, so records are keyed by repo plus id:

- Every per-task key names the card's repo, `<ID>@<repo>` (absolute path, no trailing slash), the session repo's own cards too (MOD-117): the store is one per machine and ids restart in each repo.
- At session start, once, a bare key from an older version moves: a `tasks` row goes to the key of the `root` (or `repo`) it names, else the session repo's; any other family goes to the session repo's key (or the repo its value names), and an attempt key gets the session repo after its label. The bare key is deleted and the debug log says `store: moved <n> per-task keys to their repo's key (MOD-117)`. Retention groups the scoped keys by id.
- Doors that take only an id (the verdict tool, `/delegation accept`, merge and retire checks) read `delegation.taskRepo.<ID>@<session repo>`, else the session repo.
- `posted`, `postedRow` and the start row's `attempt n/m` use the same key. The ledger is one file per session repo, rows carrying `repo`.
- The brief is read from the session's `briefDir`. A resume (SendMessage) does not run `agent.spawn` again: Anthropic's mods reference says "your `agent.spawn` hook doesn't run again" and that a `tool.call` hook on `SendMessage` is how a mod sees it (https://code.claude.com/docs/en/plugins/mods/reference, Subagents), and the sub-agents page says a resume starts a new run under the same agent id (https://code.claude.com/docs/en/sub-agents#resume-subagents). Neither page says whether `session.send` also fires for a `SendMessage`, and the test engine fires only what a test emits, so the mod is pinned for each sequence in tests/resume.test.ts. Both a `session.send` hook and a `tool.call` hook on `SendMessage` record the resume (attempt n+1, kind `resume`, same lineage) at the send, after the same guard (a briefed spawn whose last attempt was judged failed) and the same budget check, which refuses the message when the attempts used reach the budget. The `tool.call` hook records only when `session.send` did not, so a resume is counted once whether the host fires either event or both, in either order. A second `agent.spawn` with the same id (a respawn, not a resume) is counted as the next attempt of a new lineage, kind `spawn`, escalated a tier. In practice the host fires `session.send`: in this repo's own ledger, workers resumed after a refuted hand-back are recorded as kind `resume` on the same lineage, including research lanes that handed back with `sha=none` both times, which the tool.call-only sequence would never count.
- **A resume the mod sends itself** (MOD-549) is the first resume of a lineage, sent in a repo whose file names `modResume` in `early`. The mod sends it for a verdict refuted on the gate, the red test or the sha (the first failed claim, with no amend lifting a forbid waiting for approval), and for an unverified verdict whose advice is to prove named claims; the decision is `modResumes` in `hooks/lib/verify.ts`. It never sends one for a failure on scope, files, branch or pr, for a no-report, for a consistent verdict whose report says the gate failed, for a gate failure that holds an amend lifting a forbid, or for a refuted verdict that names no failed claim; those, and a review refute (always), go to the main assistant. The advice, the resume text and the budget are unchanged: `advise` still gives the stop line at the budget, and the resume is charged like any other. A delivered send makes the row's next clause `resumed by the mod agent=<id>` and leaves no owed row; an undelivered one keeps today's advice followed by `(the mod could not deliver the resume: <reason>)` and its owed row. The `session.send` hook records the resume as for any send, and marks the attempt record `by: 'mod'` when the message came from this plugin; a resume the main assistant sends has no `by`, and the ledger row of that attempt's verdict carries the field.
- **A step-up offer** (MOD-551) is made on the stop row of a task whose counted attempts all failed on a gate, red or sha claim (or a confirmed gate=fail) and whose last counted tier is below frontier. The judged attempt's record and its ledger row carry `offer: 'step-up'` and `offerTier`. `dispatch <ID> --step-up` sets `offer: 'taken'` on that record; the spawn planned after it carries `stepUp: true`, runs at `offerTier` as an escalated pick, is never an exploratory draw, and is left out of `budgetCount`. Nothing steps up on its own.
- The delta is taken in that repo's worktree. A path outside it counts only when the scope names it as an absolute root.

**Brief reuse.** `/dispatch` compares an existing brief with the one it would write on three points: the header's `repo=`, the worktree and the card path (`hooks/lib/crossbrief.ts`).

- All agree: reused as is, keeping hand edits.
- One differs, no attempt open: rewritten.
- One differs, an attempt open: refused, nothing written.
- A point the brief does not name is not compared; a replay brief is always reused. Another repo's card takes `briefExtra` from that repo's `.chassis-delegation.json`.

## Evidence

A card's class (`<kind>/<size>`, on every spawn row) sizes the card by breadth (`cardSize` in `hooks/lib/explore.ts`): `narrow` for 0 to 2 source paths in scope, `mid` for 3 or 4, `wide` for 5 or more or any glob; docs, test and `.md` paths do not count. `liveClass` drops the older `/small` and `/large` stamps, so those rows are classed again from their card file (`classOfCardText`).

`bin/evidence.mjs` reads the `.delegation/ledger.jsonl` files named on its command
line and prints one JSON object: outcomes, cost and time, with repos labelled A, B, C
in argument order. It reads only those files, writes nothing and needs only Node.
It never emits a path, task id, sha, session id, agent id, brief path or free text,
so its output is safe to commit. Run `node bin/evidence.mjs a/ledger.jsonl b/ledger.jsonl`.
No arguments: usage on stderr, exit 2. A missing file: an error naming its position, exit 1.

`--scorecard` (anywhere among the arguments) prints a weekly scorecard as text instead of the JSON, and the JSON carries the same numbers under `scorecard: { weeks, models, brains, contexts }`. A card is one `[repo, task, subtask, lineage]`; a row's time is its `verdictAt`, else its `at`, and a row with neither is left out; a week is the ISO week of that time in UTC (`2026-W45`). Per week (`weeks`), with every key below; per model alias (`models`) the keys `cards` to `rework`, `usd`, `choicesStated` and `choicesMean`, with the same meanings (`models` also has `repaired`):

- `cards`: cards whose attempt 1 has a judged row, placed in the week of that earliest row.
- `firstTry`: of those, the cards whose newest attempt-1 row is `consistent` and that have no judged row above attempt 1.
- `firstTryStrict`: of those, the cards whose earliest attempt-1 row is `consistent` and that have no attempt above 1.
- `rework`: of those, the cards with a judged row above attempt 1.
- `usd`: the dollars of the folded judged rows in the week (a re-verify is not counted twice).
- `choicesStated`, `choicesMean`: the folded judged rows whose `choices` is a number, and their mean (`null` when none).
- `linkedKnown`, `linked`: the attempt-1 spawn rows that state `linked`, one per card (the earliest), and those that are `true`.
- `fixCards`, `escaped`: the attempt-1 spawn rows, one per card, that name `fixes`, and the distinct `[repo, id]` pairs they name.
- `merged`: distinct tasks with a `merged` row in the week.
- `repaired`: of those, the cards a later card repaired. Take the union of the `[repo, id]` pairs that attempt-1 spawn rows name in `fixes`; for each, the cards of that repo whose task is the id and whose lineage is the largest among them are repaired (an id that matches no card marks nothing; a card named twice is marked once). `fixCards` and `escaped` keep counting in the week of the repairing card.
- `brainUsd`, `brainShare`: a session is one `[repo, brain.since]`; its stamped rows are the rows with a `brain` object that has a numeric `since` and a time, in ascending `at` (file order breaks ties), every kind of row. Each such row with a numeric `brain.usd` adds that `usd` minus the `usd` of the session's previous such row (0 before the first, never below 0) to the week of its time. `brainUsd` is the sum over all sessions (`null` where no row falls in the week); `brainShare` is `brainUsd / (brainUsd + usd)`, `null` when `brainUsd` is `null`.

`brains` compares brain setups, one entry per pair (`fable-5.2/high`) that spent dollars or made requests, key-sorted. Only stamps that carry `pairs` are read, so a 0.9.55 stamp (`pair`, `window`) contributes nothing. Walk a session's stamped rows in order, keeping a base (the `pairs` and `compactions` of the last row that carried `pairs`). A row with `pairs` closes an interval when it is the session's first stamped row (the base is then all zeros) or a base exists; a row with `pairs` after stamped rows without `pairs` and before any base only becomes the base (a session that was running when the mod was upgraded); a row without `pairs` closes nothing and leaves the base alone. An interval holds, per pair in the row, the row's `usd`, `turns`, `steps` and `ctx` minus the base's (absent is 0, never below 0), and the `compactions` difference. Its top pair is the one with the most interval `usd` (ties: more `steps`, then the name that sorts first; none when no pair has `usd` or `steps`). A task is `[repo, task]` with a non-empty task id; over its intervals it has dollars per pair and the totals `usd`, `steps` and `ctx`. Its setup is the pair with the most dollars (same tie rule; none when no pair has `usd` or `steps`), and its context is `ctx / steps`. A card takes the setup and the context of its task. A grant is an `amend` row whose `source` is not `worker`; it belongs to the setup of its task. `brains` is `{}` with no interval. Each entry holds:

- `sessions`: sessions with an interval in which the pair has `usd` or `steps`.
- `brainUsd`, `turns`, `steps`, `usdPerStep`, `ctxPerStep`: exactly what was spent on the pair over all intervals (`usdPerStep` to 4 decimals, `ctxPerStep` = `ctx / steps` rounded to a whole number; both `null` with no steps).
- `compactions`: the `compactions` of the intervals whose top pair this is.
- `cards`, `firstTry`, `firstTryStrict`, `rework`, `repaired`: as above, over the cards whose task has this setup.
- `choicesMean`: the mean `choices` over the folded judged rows of those cards (`null` when none).
- `grants`: grants whose task has this setup.
- `workerUsd`: the dollars of the folded judged rows of those cards.
- `brainUsdPerCard`, `brainUsdMedian`, `stepsPerCard`, `brainShare`: over the tasks with this setup that have a card, each once: their total `usd` (all pairs) divided by `cards`, the median of the per-task totals (`nearest(sorted, 0.5)`), their total `steps` divided by `cards` (1 decimal), and total `usd / (usd + workerUsd)`; `null` when the divisor is 0 or there are none.

`contexts` groups cards by the context of their task in buckets of 50,000 tokens: the key is `<lo>-<lo+50>k` with `lo = floor(context / 50000) * 50` (`200-250k`), written in ascending order of `lo`. A card whose task has no context is in no bucket. Each entry has `cards`, `firstTry`, `firstTryStrict`, `rework`, `repaired`, `brainUsdPerCard` and `stepsPerCard`, the last two as in `brains` over the tasks in the bucket. `contexts` is `{}` with none.

The text form has a title, a header, one line per week oldest first, then one line per model, then (when `brains` is not empty) a blank line, a header and one line per pair, most cards first (`reqs` is `steps`, `ctx/req` is `ctxPerStep` in thousands, `$/req` is `usdPerStep`), then (when `contexts` is not empty) a blank line, a header and one line per bucket; the week and model lines have a `repaired` column after `escaped`; `1st try` reads `firstTry/cards` and a percent, `linked` reads `linked/linkedKnown`, and a `-` means no value. With no judged row at all it prints `no judged attempts`.

## Drawing on the editor and the desktop

These rules were read from the editor's own renderer (engine 2.1.327). They apply wherever `remote` is true in `hooks/lib/workpane.tsx`; the terminal draws as before. Keep them when you change the Work pane.

- **Rows say `nowrap`.** A Box draws as a CSS flex row, and a row's default `flex-wrap` is `wrap`, so a row that does not fit drops onto the next line. Every row Box sets `flexWrap="nowrap"` unless wrapping is the point (the terminal toolbar, the summary, the detail status).
- **A Markdown sits alone or in a fixed-width box.** A Markdown is `width: 100%`, so beside a sibling in a row it takes the whole line and pushes the sibling down. Put it alone in its Box, or in a Box with a numeric `width`.
- **Widths count in cells, but text is proportional.** A space is narrower than a cell, so padding with spaces drifts. Align labels and cells with boxes of a width, not with `fit()` or `padStart`.
- **Gaps count in lines.** `gap={1}` is one full line height, not one cell; use `0.5` for the space the terminal draws as one row.
- **Some props are not drawn.** Text `size`, `weight` and `mono`, Button `variant` and `plain`, and Box `hover` have no effect in the editor.

## Developing

    claude plugin validate <this folder>     # the gate: manifest + what the module hooks and calls
    claude plugin test <this folder>         # every test, the hook tests included (needs the rollout switch)
    tsc -p <this folder>                     # once the engine has laid .claude-plugin/types
    node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs
                                             # the pure tests and the real-git suite, under plain node

If `claude plugin test` refuses on the rollout switch, retry after a minute. Still refused: the node runner covers the pure tests, and the hook tests are owed.
