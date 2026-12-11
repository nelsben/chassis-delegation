# Guide

The first sixty seconds, what you see, the task card, the dashboard and every command.

The main model (the "brain") hands a task card to a worker with one `dispatch`
call, then makes the Agent call it gets back. The mod needs no network. The
card-to-merge flow is in [How it works](how-it-works.md).

## When you say ... run ...

Owner's words, and the step each one means. One row per phrase; the tool and the command do the same thing.

| When you say | Run | What it does |
| --- | --- | --- |
| `check this` | the `tree` tool, or `/delegation tree <n>`; `/delegation` for the status band | reads a plan issue and its sub-issues, or shows what is running, queued and owed. Read-only. |
| `file this` | the `land` tool, or `/delegation land <type> <title> [--parent <n>]` | writes the issue body and shows it. It files only with `confirm: true` after your yes, or, inside an approved feature, at once. |
| `plan this` | `tree_import` / `/delegation tree import <file> --dry-run` for a settled plan or a backlog file | shows the tree first and files nothing until you say yes, then `confirm: true` or `--confirm`. |
| `card this` | the `card` tool, or `/dispatch <ID> --dry-run` | writes the card and runs the dry run. Pass the `issue:` and `parent:` it suggests. |
| `do it` | the `dispatch` tool, or `/dispatch <ID>` | cuts the worktree and returns the spawn block; the worker starts on the Agent call it names. |
| `is it done` | the `verdict` tool, then the `merge` tool or `/delegation merge <ID>`; after the PR lands, `/delegation merge <ID> --finish` | a consistent verdict goes to merge; the finish closes the task and its ancestors below the epic. |
| `release` | a card of the release shape: `kind: release`, a scope of only `CHANGELOG.md` and the version files, and a title that starts `Release` | the release extras (tag, push) are in [Merging a card](review-and-merge.md#merging-a-card). |

## Sixty seconds

1. **Set up, then say the task.** Run `/delegation setup` once. Then tell
   Claude what you want in a sentence. Claude calls the `card` tool and shows
   the card's path, a summary and the brief header:

       wrote …/agents/tasks/OPS-1-add-a-function-that-reads.md
       OPS-1 · standard → sonnet · scope src/reader/**, tests/** · gate test · red: python3 -m unittest tests.test_reader · 2 attempts · $6 ceiling
       [[brief v=1 task=OPS-1 subtask=main purpose=build tier=standard model=sonnet …]]

2. **Say go.** Claude calls the `dispatch` tool (or `card` again with
   `dispatch: true`). Or type `/dispatch OPS-1`. The result ends with:

       spawn: Agent
       ```json
       { "subagent_type": "general-purpose", "model": "sonnet", "description": "OPS-1 standard sonnet", "prompt": "Your brief is the file …/OPS-1.brief.md. Read it whole, then follow it exactly." }
       ```

   Claude makes that Agent call verbatim; the worker starts.

3. **The worker hands back.** One row; `next=` says what to do:

       chassis-delegation: OPS-1 attempt 1/2 consistent · sonnet · $0.41 · next=accept
       chassis-delegation: OPS-1 attempt 1/2 refuted on files (files= does not match the actual delta …) · sonnet · $0.38 · next=files= is wrong, not the tree: check the paths named above … then dispatch task=OPS-1 verify=<sha> (… no attempt spent); else resume agent=agent-7 — revert the extras

   A refute on files alone means the report was wrong, not the work; check the delta and re-judge with `dispatch verify=<sha>`, which spends no attempt.

4. **`/delegation`** prints what is running, queued and owed, and the last verdicts.

## What the person sees

- The tier under each spawn, such as `tier=standard → sonnet (brief) · attempt 1/2`.
  Source: the header's `tier=`, else the caller's `model`, else the classifier.
  Log: `T-7: tier=economy picked by the brief header's tier= (no classify call)`.
- Toasts: `debrief running in the background`, `T1 63/63`, `started queued OPS-3 (waited 4 min)`.
- A glyph per model: haiku 🟢, sonnet 🔵, opus 🟣, fable 🟠, any other ⚪. It sits before the model's name on every row, leads the Agent description (the task's label and its completion notice) and marks the Worker cell of the Work pane. An editor's running-agent row shows the agent's live activity, not its description, so the glyph does not show there; open `/delegation work` to see it.

While anything runs or is owed, the system prompt carries a "Delegation state" section (at most 40 lines) that survives compaction. With `planRoutine`, the focus line comes first after the posture lines and is never the line dropped.

Every brain prompt also carries one advisor line in that section, by the brain's model family (MOD-367). A brain on the top model is told not to call the advisor tool, since a call would consult its own model; any other brain is told to call it only on an advisor cue the mod prints, when the person asks, or after the person has corrected the same thing twice, because each call re-reads the whole session. The section is therefore present for every brain prompt, whatever `delegateOnly` is.

| Rule | Behaviour |
| --- | --- |
| Owed row retires itself | The last attempt's sha is an ancestor of the configured target (`baseRef`, else `origin/main`; the local branch when the target has no copy on the remote); or its patch is on `HEAD` (`git cherry`); or the card reads `status: merged` or `status: landed`. A task for another local repo is checked in that repo, by all three routes, against that repo's own target. Consistent verdicts. Checked every 15 minutes per task at most. The record keeps `retired: merged`. Every other task in the repo's ledger whose last verdict passed and which has no `accept` or `merged` row is checked the same way, twenty tasks at a sweep. |
| `/delegation accept <id> [<id> ...] [note]` | Records each `PREFIX-N` id as `accepted` with the note and retires its row. Non-ids are the note. Both commands also reach a passed task whose attempt record is gone from the store but whose verdict is in this machine's ledger. Each also writes how the card ended into the card file: the status line of the id's card in this checkout's card folder becomes `accepted` or `set-aside` when it read queued, claimed or blocked, the id's line says so, and the answer ends with one `git` line that commits the changed card files (none when the card is git-ignored). The mod runs no commit. `accept --owed` leaves card files alone. Dispatch refuses a card with either status until a person sets it back to `queued`. `accept` also releases the blocked cards that wait on the id, as `merge --finish` does (`released: <id> (its last blocker <id> accepted)`). `setaside` leaves them blocked, since the work is not on the default branch, and names them (`still blocked by <id> (set aside): <ids>`). |
| `/delegation accept --owed [note]` | Retires every owed row of the session and says how many. |
| `/delegation setaside <id> [<id> ...] <reason>` | Closes each passed `PREFIX-N` id whose work will not be merged: records it as `set-aside` with the reason and retires its row. The reason is required. |
| `/delegation waiting` | Lists every passed card with no closing record (not merged, not accepted, not set aside), oldest first, whichever session ran it: the id, the age since its verdict, the repo, the judged sha and when the landing sweep last looked. The state section counts the ones this session does not already show as owed: `waiting: <n> passed with no closing record, oldest <age>`. The list is read from this machine's ledger. |
| `/delegation waiting --pass [--confirm]` | One pass over every passed card with no closing record that this session does not owe, with no cap. Without `--confirm` it writes nothing and prints three lines: the count, how many it would record by route (`ancestor`, `patch`, `card`), how many match only by a commit subject, how many it found nothing for and how many name a repo folder that is not there. With `--confirm` it records the ones the landing check finds, as the landing sweep would, and writes one report to `.delegation/waiting-pass-<date>-<time>.md`: the recorded cards, the cards matched only by a commit subject that holds the id (not recorded, with `accept` lines ready to run), and the rest. It uses local git only: no fetch, nothing deleted, no issue closed, no card file changed. |
| Old rows collapse | Older checked owed rows become `n older owed rows: <ids>`. |

## The card

One file per card, `agents/tasks/<ID>-<slug>.md`: YAML frontmatter, then the
spec. The `card` tool writes it. `<ID>` is `<PREFIX>-<number>[letter]`, such as `OPS-12`, `BE-101` or `FE-7b`.

    ---
    id: OPS-12
    title: One line that says what done looks like
    domain: ops                 # one of `domains`; the branch is agent/<domain>/<id>
    tier: standard              # economy | standard | frontier | premium, or haiku | sonnet | opus | fable; else standard with a warning
    tier_reason: two modules    # why this tier, one line (colons and newlines become spaces, cut to 120); required for frontier and premium (dispatch refuses without it); a card with no tier: is standard
    effort: high                # optional: low | medium | high; else the tier's level (effortByTier)
    effort_reason: ambiguous    # optional: why this effort, cleaned the same way
    advisor: once               # optional: none | once; whether the worker may call the session's advisor, once before it changes any file. Absent: none, for every tier
    status: queued              # /dispatch takes queued or claimed; others are refused
    scope: [src/feature/**, docs/feature.md]
    forbid: [src/secrets/**]
    red_test: npm test -- feature.test.ts
    gate: test                  # ids in gateMap, comma-separated
    budget: 2-attempts          # spawns + resumes before it comes back to you
    spend: 4                    # optional: dollars per attempt (else spendByTier; 0 = no ceiling)
    repo: here                  # optional: here (see repo=here) | none (see Research cards) | an absolute path (see Delegating into another repo)
    outdir: /out/results           # optional: output folder outside the repo; default the first absolute scope entry's folder
    scratch: /tmp/scratch-dir  # optional: helper files; default <system temp>/chassis-delegation/<ID>
    resources: [blender-live]   # optional: exclusive resources held while it runs
    ---
    ## Why … ## Done when …

Glob rules for `scope` and `forbid`:

- `*` crosses folders; `**` is the same as `*`;
- so `dir/**/x` needs a folder between and does not match `dir/x`: write `dir/*x` or add `dir/x`; the card tool and dispatch warn;
- `?` is one character;
- a trailing `/` means everything under the folder;
- an absolute entry (a leading `~` is the home folder) is allowed; there `*` stays inside one folder, `**` and `dir/**` span folders; the first one is the output folder (see [Research cards](contracts.md#research-cards), `repo=none`);
- no spaces in an entry.

### What the worker sees

The worker reads the brief alone: the card's header, Why and Done when, and the domain's lessons file. None of the conversation that produced the card reaches it, so the card must carry every decision the brain does not want the worker to make. A Done when line that says `sensible`, `appropriate`, `as needed` or `the existing one` leaves a judgment call the worker makes alone, and the brain reads about it in the hand-back. A detailed card costs the same to dispatch as a thin one, so name the fallback and the target.

A worker may read GitHub with `gh` but not write to it: it never closes, edits or files issues, merges or edits PRs, or writes to the Project. The mod denies those commands (`gh guard: <task> may not run …; gh writes are the brain's`) while `gitGuard` is on. Hand the brain what the issue needs and it does the write.

Before: `- Handle errors appropriately.`
After: `- A failed save returns HTTP 500 with the body {"error": "save-failed"}; a missing record returns 404 and writes nothing.`

### Dry-run warnings

The dry run and `/dispatch` print these; the card is still written.

| Line | Fires when |
| --- | --- |
| `warning: forbid artifacts/*.html matches scope artifacts/kit/**` | a `forbid` glob can name a scope entry |
| `warning: forbid covers paths done-when names: artifacts/kit/index.html (artifacts/*.html)` | a `forbid` glob covers a path-like word of a `Done when` line; a path the line says is written or changed gets its own `forbid <glob> matches <path> named in done-when` line, first |
| `fix: forbid=docs/**` | after the line above: the `forbid` list with each glob that covers a named path removed (`fix: forbid= (none left)` when every glob goes); pass it back as `--forbid` |
| `warning: scope names 8 files (and 1 globs); cost tracks the files a card touches: split it` | more than 6 literal scope entries |
| `hint: tier economy would do: 2 files in scope, 3 done-when lines, a red test` | a standard card with at most 2 literal scope entries (not `tests/` or `test/`), 3 `Done when` lines and a red test |
| `hint: done-when line 2 says "appropriately": the worker decides that alone; name the outcome` | a `Done when` line holds a hedge word (`sensible`, `as needed`, `properly`, `tidy`, `etc` and the like) outside backticks; at most three lines, then `hint: <k> more done-when lines hedge` |
| `warning: red_test is none on a card that changes code (2 source paths in scope): name a test that fails before the change` | `red_test` is none or empty, the card is not docs, release, test or spike, and the scope holds source paths (not docs, tests, `.md`, `.json`, `.yml`, `.yaml`, `.toml`); the dispatch still goes ahead |

Shrink the forbid or list the files before you say go.

A scope path that a forbid covers can never be touched, because forbid wins. When a brief is made (the card tool, `/dispatch`), each scope entry is tested against each forbid entry and glob. If the card's own forbid covers a scope entry, the brief is refused: the card tool writes no card and dispatch writes no brief, and the error is `scope .claude/skills/x/SKILL.md is under forbid .claude/** — drop the forbid, narrow it, or drop the scope path`. If the forbid came from elsewhere (the parent issue's forbid, an open sibling card's scope, repo-wide config), nothing is refused: the brief is written, the forbid wins, and the dry run prints the same line as a `warning:` with `(from sibling card <ID>)` or `(from repo config)`, so you know where to fix it.

### The brief follows the card

A brief is the card plus the dispatch flags, rendered once. Dispatch renders it again each time and compares it with the file in the folder. If the card, `--scope` or `--forbid` would change it, the file is rewritten and step 2 reads `2. brief <path> rewritten: the card changed, --scope applied, --forbid applied` (only the reasons that hold). If nothing would change it, step 2 reads `exists — reused, not overwritten`. Pass the same flags on every dispatch: a flag you leave out means the card's own value.

While a worker on the task is running, starting or waiting for its verdict, a brief that would change is not rewritten under it. Dispatch refuses before it cuts a worktree: `<ID>: a worker on <ID> is live and reads <brief path>; its brief is not rewritten under it. Wait for its hand-back, then dispatch again`. Amend blocks a worker appended are kept through a rewrite. A `budget=` you raised by hand in the brief is kept, so raising it to continue is never undone by dispatching again; the rewritten brief keeps the higher of the card's budget and the brief's own, so raising `budget:` on the card takes effect too, and the rewrite line adds `budget <old>→<new> attempts`. A base flag on an unchanged brief only sets `base=`. A brief written by hand, whose `task=` names no card, and a `repo=here` brief are reused as they are.

### Prose scope

A prose scope stops dispatch before the worktree:

    stopped: the card scope is prose; pass --scope <globs> (or scope on the tool) and dispatch again

Dispatch again with `--scope <globs>`; it replaces the card's scope in the header.

### Granting a scope

To let a worker touch a path the card did not name, call `dispatch` with `amend="scope+=<path>"` (or `/dispatch <ID> --amend scope+=<path>`): the grant is written into the brief as one `[[amend ... reason=brain grant]]` line and the header's `scope=` and `forbid=` are rewritten, because the verifier reads the brief and nothing said in a message. A `scope+=` path under a forbid entry is refused naming it; add `forbid-=<entry>` in the same `amend=` to lift it. With `verify` the grant is applied first, and a grant alone spawns no worker.

### Budget

A `budget` that is not `<n>-attempts` falls back to 2 attempts; `/dispatch` warns once:
`warning: budget "frontier-60m" is not <n>-attempts; using the default 2`.

### Stop rule

Every brief carries one fixed stop rule in its Rules: if the gate or the red test still fails after two rounds of fixes, the worker stops, does not try a third, and hands back with `gate=fail` and one `tried: <what you changed> -> <what still fails>` line per round. A `gate=fail` hand-back is what steps the card up a tier; the stop rule adds no tier of its own, and no option turns it off. The mod counts the `tried:` lines and records them as `tried: <count>` on the attempt record and the ledger row, and the verdict says `tried: 2 rounds before handing back`; the count never changes a verdict, a `next=`, an escalation or a budget.

### Who starts the reviewer

After a consistent verdict with review on, a read-only reviewer checks the hand-back (see [Review](review-and-merge.md#review)). With `reviewSpawn: brain` (the default) the reviewer's Agent call is in the verdict row for the brain to make. With `reviewSpawn: mod` the mod starts the reviewer itself on Claude Code 2.1.332 or later: the row carries one line in its place, and the verdict tool starts the reviewer, waits for it and answers with the worker's row and the review's row. An older engine, a version that cannot be read, or a refused start keeps the Agent call in the row.

The same choice exists for the worker. With `workerSpawn: brain` dispatch answers with the worker's Agent call for the brain to make. With `workerSpawn: mod` (the default), on Claude Code 2.1.332 or later, a real dispatch of a worktree card starts the worker itself, and dispatch answers with the agent id and the line `4. started:` in place of the call. A dry run, a queued card, `repo=here`, `repo=none`, an older engine or a refused start keep the Agent call.

### Spike cards

A spike is a card whose deliverable is answers, not code: it asks questions, and the worker hands back a findings file that cites its sources. Write one by hand or with the card tool (`purpose: "spike"`, with `questions`, `findings`, and optionally `sources` and `verdicts`). The card:

```yaml
purpose: spike
findings: docs/spikes/MOD-400-findings.md      # repo-relative, inside scope
sources: [docs.anthropic.com, github.com/anthropics]   # optional; absent = any source
verdicts: [adopt, adapt, skip]                  # optional; absent = any word
red_test: none
gate: findings                                  # may add gateMap ids: findings, validate
```

and a `## Questions` section in the body, `1. …`, `2. …`; a question that ends `(verdict)` wants a `Verdict:` line. The brief header gains `purpose=spike findings=… sources=… verdicts=…` and the brief gains the spike rules; web search and web fetch are allowed, and the worker changes no source, test or config file. `/dispatch` refuses a malformed spike (no findings path, a path outside the repo or the scope, `repo: none`, a gate without `findings`, a red test other than `none`, no numbered questions) before it writes a brief, the dry run alike.

The findings file has one `## Q<n>` section per question, headed with the card's number. In it: the answer, every claim cited by a URL or a repo `path:line`. A question the sources do not answer gets `Unanswered: <why>`, never a guess. A `(verdict)` question gets a `Verdict: <word>` line. A claim the worker could not confirm is flagged `⚠ Unverified: <what>`, and sources that disagree `⚠ Conflict: <what>`. The file ends with `## Decisions this implies`, one `- ` line per decision (`- none` when there is none).

The built-in `findings` gate checks the file at the worker's sha against the card's questions, one line each:

- the file exists and is not empty;
- every card question has exactly one `## Q<n>` section, and no section names a question the card lacks;
- an answered question cites a URL or `path:line`, or is marked `Unanswered:`;
- a `(verdict)` question has a `Verdict:` line, and its word is one of `verdicts` when the card lists them;
- every URL is under one of `sources` when the card lists them;
- every `⚠` flag is `⚠ Unverified:` or `⚠ Conflict:` with text;
- the `## Decisions this implies` section is there and has an item.

A spike never explores: its card kind is `spike`, and the adaptive picks leave its model and effort alone. The gate makes no network call, so a URL it accepts may still be wrong; at review the brain spot-checks a few of the cited URLs.

A card's class is `<kind>/<size>`, and the size is its breadth: the count of source paths in its scope (docs, tests and `.md` paths do not count). `narrow` is 0 to 2 source paths, `mid` is 3 or 4, and `wide` is 5 or more or any glob. The history line and the cheaper-pair suggestion work per class. A ledger row stamped with an older size (`/small` or `/large`) is classed again from its card file.

A build card can say which spike it was planned from with `spike: <ID>` (one task id, e.g. `spike: MOD-372`; the card tool takes `spike` too). Its spawn rows in the ledger carry `spike`, so first-try pass rate can be compared for cards with and without one; a value that is not a task id is warned about at dispatch and not recorded.

## Strict and loose

A repo is strict or loose: `"rules": "strict"` or `"rules": "loose"` in `.chassis-delegation.json`; unset is loose. `/delegation setup` says which, and `/delegation setup --strict` writes it. Only the person makes a repo loose, with `/delegation setup --loose`; the setup tool can make a repo strict only.

A strict repo adds rules one at a time, each listed here as it arrives:

- **A card names its issue.** The `card` tool and `/dispatch` refuse a card with no `issue:`; a release card, a `repo: none` card and a card whose whole scope sits outside the repo are exempt. The planned tasks that overlap the card's scope are listed under the refusal. A loose repo writes the card with one note instead.

## One-client resources

A live app that takes one client at a time (a running Blender, a device on a bench) is declared on the card with
`resources: [blender-live]`. The worker holds it while it runs; a second card naming it waits in the queue.
The brain waits with the `verdict` tool; the repeat-command row points here.
A worker waiting on its own background job wakes the brain once; past `waitStallMin` (default 20) it says the worker is stalled. The worker's next call ends the wait, except a hand-back call: a worker that hands back again and again while it waits is one wait, and the stalled line counts from the first. A briefed worker whose turn ends after it started a background command (`run_in_background`, or a command the platform moved to the background) or a monitor in this attempt, with no hand-back call in that turn, no report line, no pause line and no usage-limit words, is waiting too, whatever its last words say.
A worker that must stop while its own background job runs prints a pause line instead of a report: `[[pause v=1 task=<id> reason=<one line>]]`. The `verdict` row says `paused` with `next=resume` and the reason; no attempt is opened or charged, so the later real report is still that attempt. Use it only for that case: a stop with neither a report nor a pause line is charged as a `no-report`, and the third pause in one attempt is charged too (`pause cap` on the row), so a worker cannot pause forever; a pause that waits on the worker's own job (a render, a gate run, a lease, the background) gets a cap of 12 (or `pauseCap` when that is higher), so its twelfth pause is the one charged, and a hand-back with no report and no pause line whose last paragraph says it is waiting on its own run is read as a pause.

A worker whose turn is stopped from outside (interrupted) with no report line is recorded as a pause too, with the reason `stopped from outside (interrupted)` and `next=ask the person`. The mod cannot tell who stopped it, so it does not ask that worker for its report line and does not hold it as a wait: ask the person before you resume it. It counts as one of the attempt's pauses against the plain `pauseCap`, never the cap of 12, so the third pause is charged. A row for a turn that ended on an API error, the context limit or a refusal says so in a `note:` line.

A worker that hands back a report after a `no-report` on the same attempt, from the same agent, is judged on that attempt, and nothing is charged.

## Many workers on a busy machine

Engine-suite gates (`claude plugin test`) run one at a time, so nine lanes with that gate queue behind each other. When a dispatch queues or starts a lane and three or more live or queued briefed lanes have an engine gate, its result adds `<k> lanes share the engine gate; it runs one at a time: expect verdict waits`. When the verifier's gate is red or times out and the machine is loaded at that moment (the 1-minute load is at least twice the core count), the verdict adds `machine loaded (load <x> on <n> cores): may be load, not the change; re-run with /dispatch <ID> --verify <sha> once it drops`; the verdict itself is unchanged. Re-run it that way once the load drops. Workers are told to run a gate that fails with timeouts once more on its own before handing back gate=fail. The load is read with `sysctl -n vm.loadavg hw.ncpu` (macOS) or `/proc/loadavg` and `nproc` (Linux); a read that fails means no words, never a failed verdict.

### Two brains in one repo

If another session acted as brain in the same repo within the hour, a dispatch, a card write and a merge prepare each say so, once per 30 minutes per other session. A dispatch also warns when its card id is already used by another card on the base. The three tools warn; nothing is refused. Limits: a new conversation in the same window is warned for up to an hour; the record is `<root>/.delegation/brains.json`, so this covers one machine sharing one checkout; the id check covers what has reached the base, not branches nobody pushed.

## Lessons

One committed file per domain, `<cardDir>/lessons/<domain>.md`, appended to every brief in that domain under
`## Lessons (<domain>)`. Cap 40 lines: a longer file is cut with
`(n more lines not carried; prune <path>)`. Writable under `delegateOnly`.

- `/delegation lesson <domain> <text>` appends `- <YYYY-MM-DD> <text>`; a domain not in `domains` is refused.
- `/delegation lesson <domain>` prints the file.
- `/delegation lesson <domain> --pending` prints the pending file, `lessons/<domain>.pending.md`, with its lines numbered from 1.
- `/delegation lesson <domain> --approve <n>` moves pending line n into the lessons file, as `- <date> <lesson> (from <TASK>; evidence …)`; `--reject <n>` drops it. Both are noted in the ledger.
- With `lessonProposals` on, a reviewer of a card that passed after a refuted attempt may propose one lesson. The mod checks the evidence in code: the same failure class on at least two cards. A single sighting is recorded, never proposed. Nothing reads the pending file but these commands, so no brief carries a pending line until it is approved.
- Dry run and dispatch print `lessons: n lines from <path>`.

## Is the mod working?

Run `node bin/evidence.mjs --scorecard <repo>/.delegation/ledger.jsonl` (one ledger per repo, several allowed). Each week gets a line: `cards` is the cards that reached a first verdict, `1st try` is how many were consistent on the first attempt with no rework (the percent beside it is of `cards`), `strict` is the same without a re-verify rescue, `rework` counts cards that needed a second attempt, `choices` is the mean number of decisions a worker left open, `linked` is how many cards had an issue link, `escaped` is how many earlier cards a later card repaired, `repaired` is how many of that week's cards a later card had to repair, `brain` is the brain's share of the week's spend, and `usd` is the week's spend. A week that gets worse on `1st try` or `rework` is the signal to look at the verdicts that week. The model lines below the weeks give the same figures per model. When the ledger carries brain stamps that list their model-and-effort pairs, a block compares brain setups. A setup is the brain's model version and effort (`fable-5.2/high`); `reqs`, `ctx/req` and `$/req` are what the brain spent on it (model requests, average context per request, dollars per request), read from the difference between stamps, so a long session that changed model part way is split correctly. The per-card columns (`cards`, `1st try`, `strict`, `rework`, `repaired`, `brain $/card` and the rest) describe the cards run mainly on that setup. A last block groups cards by the context their brain was working at (`200-250k`): it shows whether cards cut at a larger context pass less often. Stamps from before the pair fields do not appear in these blocks. `--by-repo` adds a block after those, `brain by repo`, with one row per repo and setup (the repo shown by its letter, never a path), so you can tell a setup from the repo it ran in; the figures are the brain block's, restricted to that repo. `--all <folder>` reads every `<folder>/<name>/.delegation/ledger.jsonl` one level down, in the order of `<name>`, in place of a list of ledger files, and starts the output with `ledgers: <n>`. Example: `node bin/evidence.mjs --scorecard --by-repo --all <folder>`. When the ledger carries the brain's calls by kind (stamps from this version on), a `brain calls/card` block follows: one row per setup with a card that has calls, the calls it made per card by kind (`run`, `read`, `edit`, `spawn`, `mod` for the mod's own tools, `git/gh`, `other`, and `all`), one decimal; a setup with no such card is left out. When a ledger holds reminder rows, a last block lists each reminder the mod raised: `raised` is how often it was shown, `followed` and `not` are how often the mod then saw it acted on or passed over, and `rate` is followed over the two. Not every raise has an outcome, so the two need not add up to `raised`. `review` marks a reminder with 50 outcomes or more that was followed less than one time in three: reword it or remove it. `raised only` marks a reminder the mod cannot see an outcome for. A block `brain turns` (printed when a ledger carries brain stamps with their pairs) gives, for each repo (by letter) and each model-and-effort pair, the brain's dollars, its turns and dollars per turn, read from the running totals on the ledger rows; `--from <YYYY-MM-DD>` and `--to <YYYY-MM-DD>` limit this block, and only this block, to a window of UTC days with both ends inside (`--to` runs to the end of its day). Compare a before and an after only within one pair: dollars per turn is not comparable across pairs. The block cannot see a session that wrote no ledger row, nor anything a session spent before its first stamp.


### Advisor use across sessions

A ledger holds only a carded worker's advisor calls; the brain's own calls, ad hoc agents and sessions outside the mod are in no ledger. `node bin/advisor.mjs [--text] [--since YYYY-MM-DD] [--ledger <repo>/.delegation/ledger.jsonl]... <transcripts folder>` streams the session transcripts under the folder (any depth; a file or several folders work too) and prints one anonymized summary: calls and dollars by `sides` (main session or subagent), `callers`, `advisors`, `days` and `projects` (lettered, never named), and `self` calls, where caller and advisor are the same model family. Add each repo's ledger with `--ledger` (as many as you like) to also get `carded` (the calls and dollars the ledgers stamped on attempts), `rules` and `cues`. `unpriced` counts calls on an advisor model the script has no price for; `uncounted` above 0 means the host's transcript shape has moved and calls were made that the script could not count. `--text` prints the same numbers as plain lines. It reads only the files named and writes nothing.

The brief carries one `- Advisor:` line in its Rules, the `once` or the `none` text; the spawn and verdict rows record it as `advisorRule` (with `advisorRuleSource` `card` when the card's own word decided; rows written before MOD-468 may carry `split`). A worker that called the advisor says in its hand-back `advisor: changed <what>` or `advisor: no change`; the verdict row shows that line (`advisorSaid`, `advisorWhat` in the ledger, self-report, counted and never judged), and calls above the rule add `advisor: 1 call, the brief allowed 0` and `advisorOver`. Nothing is refused for them.

A worker that called the advisor shows it on its own verdict row: `usd=2.51 · advisor 1 call $1.01` (` $?` when the advisor model has no price in the table). The mod reads the worker's transcript file when the hand-back arrives, counts only the calls made since that attempt began (a resume does not count the first attempt's again), and adds their dollars to the attempt's `usd` when `usd` is the worker's own cost; a `~` figure taken from the session total is left alone, since it may already hold them. The attempt record and the ledger row gain `advisor: {calls, usd, in, out, models}`. The spend ceiling does not see these dollars while the worker runs: it counts the worker model's turn usage only.

The mod prints an advisor cue at two moments it can see for itself (MOD-367): the verdict of a card's second (or later) attempt when it is `refuted`, and a review that refutes a claim. The cue is one more line after the verdict's other lines, in the verdict tool's answer and the wake text alike, and says to call the advisor once if it is a model above the brain's; it is not printed for a brain on the top model, and it never changes a verdict, a `next=`, an escalation or a budget. Each cue is one ledger row, `{kind: "advisor-cue", cue: "refute2" | "review", task, subtask, attempt, at, brain, sessionId}`, with no `verdict`, so every reader of the ledger skips it; `bin/advisor.mjs` joins these rows to the transcripts for `cues`.

Read `rules` by tier: for frontier cards, compare the `once` line with the `none` line (`consistent` over `attempts`, and `usd` per attempt) to see whether the call paid for itself; `over` counts attempts that called more often than the brief allowed, and `changed` and `noChange` what the advisor's advice did. A rule set by hand on the card is left out of the split. `cues` shows, per cue, how many were `raised`, how many the brain `followed` (it made an advisor call in the same session within 15 minutes), and, for followed and not-followed cues, how many of those cards were later merged (`mergedFollowed`, `mergedNot`).

Until MOD-468 a frontier card with no `advisor:` field was split in half by its id, `once` or `none`, so the two could be compared; those rows carry `advisorRuleSource: split`. The comparison is closed: the call did not pay for itself, so a card with no `advisor:` field now gets `none` on every tier. Set `advisor: once` on a card to allow the call.

## Dashboard

| Place | Opens | Shows |
| --- | --- | --- |
| The band above the prompt | only while a worker is live, a spawn is queued or a verdict is owed | `delegation · 2 live: OPS-165, OPS-160 · 1 queued · $4.12 · ctx 11% ·`, a 30-minute sparkline and `[ details ]`; hover for the first three blocks |
| The pane | `/delegation dashboard` or `[ details ]` | all four blocks, "Across sessions" (six sparklines, 14 sessions), open items |

The band is off by default. Turn it on with `/delegation config dashboardBand on`.

The four blocks:

1. **Tiles**: live, queued, session spend, cards consistent on the first attempt (n of m).
2. **Spend over time**: cumulative dollars, a tick per spawn and verdict; Svg with a tooltip, or block glyphs in the terminal.
3. **Worktrees**: a row per task and per worktree named `<repo>-<ID>` (or under `worktreeRoot`): task, model, state (`live mm:ss`, `queued #2`, `verdict owed`), branch, tokens, cost, attempt. A `resource` column shows a held resource (`blender-live`); a queued row says `waits blender-live` (see [Exclusive resources](contracts.md#exclusive-resources-and-fan-out)).
4. **Spend by model**: haiku, sonnet, opus, "other", labelled `sonnet · $3.10 · 412k tok · 4 consistent`.

Spend samples every 15 seconds while a worker is live or queued, else every 60 (240 points kept).
Tokens, cost and by-model bars update from `turn.complete` events, when a run ends.
A screen with no mod panes (an older VS Code extension, for example) gets the blocks as markdown text.

## Work

`/delegation work` opens the Work pane: the repo's work as a tracker table, each epic and feature with a `done/leaves` count and a progress bar, each leaf issue or card with one state. `/delegation work text` prints the same listing as text, and a screen that places no panes (an older VS Code extension, for example) gets the text form.

A card whose status word the mod does not know reads as Queued, and the view's note counts those cards and their words. Map a repo's own words in the repo file with `statusMap`, for example `{"done":"merged","held":"parked"}`.

A leaf's title opens its detail: beside the table from 116 columns, in the table's place below that, with Close or Back to list to return. The detail shows the leaf's place in the tree, its status, its fields (type, card, worker, attempt, running time, cost, what blocks it, its parent) and its activity, the card's events from the ledger, newest first. A queued, to-review or blocked leaf with a card has one action: Dispatch, Review or Unblock. A press starts nothing itself: it puts one line to the session, and the item reads `Asked · waiting for the session` until its state changes or ten minutes pass. Unblock asks first and does nothing on Cancel. A card with no `issue:` is listed under `No epic`; the `card` tool says so when the card is cut.

The pane has a toolbar. It starts with a bold `Work` heading, followed by a search box that filters on Enter, an epic select when there is more than one epic, a Show done toggle and Refresh. On the desktop, the editor and the phone the toolbar is one line of links, and a Filter link opens the search box and the epic select on a line of their own (the phone has no search). Below it are a row of state chips with their counts (a chip filters the table to that state; Clear filters appears while a filter is set), and the table. Notes, such as the issue read state, fold behind one dim `N notes · show` line under the toolbar; pressing it opens them. The columns follow the width: Work and Status always; Card from 72 columns, a parent's progress bar or a leaf's card; Worker from 96; Cost from 116. Below 28 columns the status is a coloured dot. A parent's toggle opens or closes its children. Done leaves are folded under their parent, which shows `N done hidden · show`; Show done lists them all.

On the desktop, the editor and the phone a status is drawn as a rounded pill, a parent's progress as a thin bar, and a board card with a rounded border; the terminal keeps its text lozenges, cell bars and flat cards.

The List and Board buttons at the start of the toolbar switch the view (links on the desktop, the editor and the phone). The Board draws a lane per epic with five columns (Backlog, Queued, Working, To review, Done): each leaf is a card in the column of its state, and a blocked item sits in Queued with its `BLOCKED` lozenge. From 100 columns the columns sit side by side; below that they stack, each under its own heading, and a Column select picks the column each lane shows (the first column with cards at first, and a lane with no card in that column reads `None in <column>`; on the desktop, the editor and the phone the columns are a line of links) while mobile stacks every column. A lane's toggle and title share one line. Done cards stay behind `N done · show`, a column shows at most ten cards per lane (`+N more` for the rest; Done keeps the latest ten), and the search, chips, epic select and Show done filter the board as they do the table. A lane's toggle folds it. A card's title opens the same detail, whose back button reads Back to board.

- **Working**: a worker is running its card.
- **To review**: a verdict or a review is owed.
- **Queued**: it has a card that has not started (it may be waiting for a slot, or have a worktree on disk from an earlier session).
- **Blocked**: its card waits on other cards (named after `by`).
- **Backlog**: an issue with no card yet.
- **Done**: its issue is closed or its card is merged.

The issues come from one read-only `gh issue list` of the origin repo, kept five minutes; a second `/delegation work` inside that time reads nothing, and `/delegation work refresh` reads again. The list holds the newest 300 issues. A card with no issue sits under `No epic`. Without a GitHub origin, or when the read fails, the cards are listed alone with a note saying why.

## Planning on GitHub

Work can be planned as GitHub issues at six levels, and only the last of them becomes a card. The levels are optional downward: a bug or a spike can stand alone, and a task can hang straight under a feature.

| Level | What it is |
| --- | --- |
| `epic` | A body of work that spans several stories. |
| `feature` (optional) | A thing a user can do that they could not before. |
| `story` (optional) | One user-visible slice, small enough to finish in a short run of tasks. |
| `task` | The leaf: one change a worker can build and verify. Only a task becomes a card. |
| `bug` | Something that is broken; it can be a leaf itself. |
| `spike` | A question to answer, not a change to ship. |

The order is epic, feature, story, then task, bug or spike: a child ranks below its parent. It is enforced when a tree is filed (`tree_import`), and never on a tree that already exists.

An issue states what a worker may touch in two fenced blocks in its body, with the info strings `scope` and `forbid`, one repo-relative path or glob per line. When you make the task's card, pass the issue's number and its parent's: the card tool takes `issue`, `parent`, `parentScope` and `parentForbid`. Every scope glob of the card must sit inside the parent's scope, the parent's forbid is added to the card's forbid, and so is the scope of every open sibling card under the same parent; a card whose scope overlaps an open sibling is written blocked, with no brief or worktree, until that sibling merges. The exact rules are in [Parent scope](contracts.md).

A card cut for a plan item that has an `after` list (a version 2 plan file under `.delegation/plans/`) is written blocked on the cards of the items it waits for, and is released when they merge. A story's `after` covers every task under it, and a key that names a story stands for the tasks under that story. An item that is closed, and a card that is merged, do not block. An item the plan has not filed yet, or one with no card, refuses the card: `card refused: this item waits on #20 "Save format", which has no card yet; cut that card first`. The order is read only when the card is cut; dispatch does not check it, and a card written by hand is not judged by it.

When a card repairs work that already merged (a verdict passed it and it later proved wrong), pass `fixes: ["MOD-12"]` to the card tool so the ledger can count how often that happens; pass `fixes: []` when you checked and it repairs none. The tool nudges for it when the title starts `Bug` or `Fix`.

A card with `issue:` gets `Refs #n` in its `pr.md` (never Closes). GitHub is kept current by the mod: when a worker starts (or is respawned) the mod comments `attempt 1/2 started · standard sonnet · card <ID>` on the card's issue, and when its verdict lands it comments the verdict row; both bodies are written first under `.delegation/status/` and redacted. A card without `issue:` gets no comment. On a repo that is not private, with an empty `redact` list, no status comment is written or posted: one `status: comments are not posted to <repo>: …` line says so, once per session per repo (MOD-638). A failed comment adds one `status: comment on #<n> failed: <stderr>` line to the next dispatch or verdict result and is not retried. Merge finish closes the task itself with `merged in #<pr>` (or `merged at <sha7>`) and, when it was the last open task of its parent, closes the parent with `all <k> tasks done`; it then closes each ancestor above whose sub-issues are all closed with `all <k> sub-issues done`, up to four levels above the task, and prints `# parent #<n>: k of m still open` for the first one left open. It reports `closed #<n>` for each. A close that fails keeps its `gh issue close` line in the printed block, with `(close failed: <stderr>)` after it, for you to run by hand. When siblings are still open finish prints `# parent #n: k of m tasks still open`. The Project status is left to GitHub's own workflows (a linked PR is In Progress, a closed issue is Done); the mod writes nothing to the Project beyond `land`'s item-add.

`/delegation land <type> <title> [--parent <n>] [--supersedes <n>] [--paths a,b] [--note <text>] [--dry-run]` and the `land` tool (the same function) file work that comes up mid-session as a GitHub issue without starting it. It writes a redacted issue body under `.delegation/landed/` (the note, a `scope` block from `--paths`, and the open cards it was landed from), then runs `gh issue create` with the label `type:<type>` (and `--parent` when given), reads the new issue's url, adds it to the Project named by the `project` option when one is set, and writes `issue: #<n> <url>` to the end of the landed file. When no `--parent` is given and a path falls inside an open card's scope, it prints a `parent hint`. It dispatches nothing. Land files nothing without your yes: it writes the body, shows the issue (title, type, parent and the `gh` line) and ends `nothing filed: call land again with confirm: true once the person says yes`, and files only when called again with `confirm: true` after your yes (`--confirm` for the command you type). This is the same in a strict and a loose repo. One case files without `confirm`: a story, task, bug or spike given a `parent` that sits in a version 2 plan file under an epic or feature you have approved (and not changed since), when the type ranks below the parent and every path sits inside that epic or feature's paths (an owner with no paths takes any path). The issue is filed at once and the item is added under its parent in the plan file. A path outside is refused, with or without `confirm`, and nothing is written or filed; widen the owner's paths and approve it again. `--dry-run` stays a dry run: it files nothing and leaves the plan file alone. With `--dry-run` (the tool's `dryRun: true`) it keeps the old behaviour: the body is written and the one `gh issue create` line is printed for you to run, and `gh issue create` is not run; with an empty `redact` list a preview reads the repo's visibility once (`gh repo view`) and runs nothing else. Where the repo is public, or its visibility cannot be read, and the `redact` list is empty, a filing run is refused with `refused: …` and writes nothing, and a preview ends with `would be refused: …`. If `gh issue create` fails, the result names the file, the line tried and gh's error, and nothing is written back; if only the add to the Project fails, the issue is still reported as filed. The `type:*` labels below must exist in the repo, or `gh issue create` fails. To change a task's scope, land a new issue with `--supersedes <old>` (the tool's `supersedes`): the new issue's body gets a `supersedes: #<old>` line under the note, and once it is filed the old issue is closed with `superseded by #<new>: <note or title>` and the result says `closed #<old> as superseded by #<new>`. The mod never edits an issue. If that close fails the result gives the line it tried and gh's error, and the new issue is still reported as filed; with `--dry-run` the close line is printed and not run.

To land a whole settled plan at once, write a plan file under `.delegation/plans/` and run tree import on it (`/delegation tree import <file> --dry-run` first, or the `tree_import` tool): the file can carry the outcome, the acceptance lines and the order of the items.

To backfill work that already shipped, give the item the evidence: `land --closed <evidence>` (the tool's `closed`) or the `close` field of an item in a plan file. It is filed as usual and then closed with `gh issue close` and the comment `done before filing: <evidence>` (redacted like the body), and the landed file gains a `closed: <ISO time>` line; the preview shows `(filed closed: <evidence>)` and runs no gh. In a plan the tasks are closed first and a parent with `close` is closed only when every task in the plan is closed, else it stays open and the result says `#<n> left open: <k> open children`. A retry closes a reused item that is still open and leaves a closed one alone; a failed close is reported once as `close #<n> failed: ...` and not retried. The mod writes nothing to the Project; GitHub's closed-to-Done workflow moves the item.

To read a plan back, use the `tree` tool (or `/delegation tree <n>`, the same function) with the number of a feature or other parent issue. It runs one read-only `gh issue view` for this repo's origin and prints the issue as `#<n> <type>: <title> (open|closed)`, its `scope:` and `forbid:` blocks, then one row per sub-issue: `done` (closed, or its card is accepted or merged), `in flight` (an open card names it in `issue:`, and the row ends with that card's id) or `planned`, then a count line. It writes no file and files nothing. Use it at the start of a session to pick up the plan. Before cutting a task's card under a parent, call it on the parent: its last line, `parentScope for a task card: [...]`, is the JSON array to pass as the card tool's `parentScope`, together with `parent: <n>` (and `parentForbid` from the `forbid:` line).

To read what was recorded on an issue, use the `entry` tool with the issue's number and `list: true`. An entry is a comment whose first line is `Decision · <title>`, `Discovery · <title>`, `Design · <title>`, `Question · <title>`, `Scope change · <title>`, `Update · <title>` or `Link · <title>`, written by the repo's owner, a member or a collaborator, and not hidden. The tool runs one read-only `gh issue view` and prints the entries oldest first as `<id> <date> <Kind> · <title>`, with `(open)` after a question or a scope change that no later entry answers, then a counts line. A comment with a matching first line from anyone else, or a hidden one, is listed after that as not counted. It writes nothing.

To record an outcome on an issue, call the `entry` tool with `issue`, a `kind` (`decision`, `discovery`, `design`, `question`, `scope-change`, `update` or `link`) and a `title` of one line, 1 to 120 characters, and no `list` or `draft`. Optional: `body` (up to 60,000 characters), `answers` (a comment id from `entry list`; it must name an entry that counts on that issue), `blocks: true` (a question only), `url` (a link only, and a link needs one) and `dryRun`. It posts one comment whose first line is `<Kind> · <title>`; after it, set off by blank lines, come the header lines (`Answers: <url>`, `Blocks: yes`, the link's address), the body, and for an update the part `Decisions since the last update` with one `- <title> <url>` line for each decision recorded since the update before it. The text passes your redaction list first. Where the repo is not private, nothing is posted while the list is empty, nothing is posted when a listed word survives the redaction, and a design or a discovery is kept whole in a local file, `.delegation/entries/<issue>/<time>-<kind>.md`, while the comment holds its title and `Kept in a local file: <path>`. Two first lines are reserved for `/delegation plan approve` and the tool refuses them as a decision title: `Approved by the owner` and `Scope change approved by the owner`. With `dryRun: true` it prints `dry run: nothing posted to #<n>` and the text and writes and posts nothing. A posted entry returns `recorded on #<n>: <first line>` and the comment's address. The comment goes out through the `gh issue comment` shape of the status comments, its body under `.delegation/status/`.

A session can take one open epic as its focus, so that it knows which body of work it serves and so that the answer names what other sessions are on. It needs `"planRoutine"` in the repo file's `early` list. Set it with the `tree` tool (`issue` and `focus: true`) or `/delegation focus <n>`; the issue must be open and carry the `type:epic` label. The answer starts `focus: #<n> <title>`, then names the epics other sessions of this repo on this machine are on (`other sessions: #15, #20`), then prints the tree. Read it with `/delegation focus`, and clear it with the tool's `focus: false` or `/delegation focus none`. The focus is kept in `.delegation/focus.json` and lasts 24 hours from the session's last entry, land, tree import or merge finish. From then on the main assistant sees one line each turn, first after the posture lines of the state section: `- focus: #12 Checkout rework · 4 of 9 stories done · in flight: 2 · open questions: 1 · last update 3 days ago`, followed by `· other sessions: #15` when other sessions hold an epic. Its facts are read at a turn end, never while the section is composed: after the focus changes or after the session's own entry, land, tree import or merge finish, and otherwise at most every 30 minutes; a failed read keeps the old line and is tried again after 5 minutes. An epic that reads as closed has its focus cleared with one row (`focus cleared: #12 is closed`). The counts come from the issue list, which covers the newest 300 issues. A session with no focus sees `- focus: none. At the first project message, pick one: the tree tool with focus: true` while the list holds an open epic. When an update is due on the epic, the last part of the line reads `update due` in place of the age: five cards have landed under the epic (it or any issue under it) since the last Update entry, or the ledger shows work on three different days (UTC dates) in that time. `since` is the time of the last Update entry on the epic, or all of the ledger when there is none; a card counts as landed on a `merged` row or an `accept` row whose `how` is `merged` or `accepted`, not on a set-aside. The `entry` tool with `draft: true` and `kind: "update"` posts nothing and prints the facts for an Update entry on the epic in six parts: what landed since the last update, what is in flight, what is queued and blocked, the decisions since the last update, the open questions, and the worker spend since the last update, then a closing line asking you to add what it means and call `entry` with kind update.

With `planRoutine`, the state section also carries two routine lines, after the advisor line and before the focus line, with or without a focus. They give the main assistant one routine for each message from the person (place it, answer it, record the outcome on the item it concerns, file new work as backlog without starting it, amend the plan or ask for a scope change) and a rule to record outcomes, not conversation. The plugin also ships a skill, `planning`, in `skills/planning/SKILL.md`: how to interview, slice into stories, write an acceptance line and write an update. The main assistant loads it before writing a plan file or an Update entry.

With `planRoutine`, one reminder, `recordOutcome`, asks the main assistant to record an outcome. It is raised at the end of a turn whose prompt from the person describes work or states a decision (a word such as `decided`, `agreed`, `approved` or `go with`) when no `land`, `tree_import`, `card` or writing `entry` call was made in that turn. For the next turn the state section carries one line directly after the focus line, and the band shows the same text: `- lead: record this on #12 (decision, discovery or design) or say it is not project work` with the focus epic's number, or `- lead: pick a focus epic (tree tool, focus: true) and record this there, or say it is not project work` when the session has no focus. The line shows for one turn. It is followed when that turn calls `land`, `tree_import`, `card` or `entry` with a kind that is not a dry run, and not followed when it ends without one; the mod cannot see a correct "it is not project work", so that also counts as not followed and the rate is a floor. The two land reminders (`landNudge`, `parentNudge`) do not run where `planRoutine` is named.

`/delegation plan <a sentence>` prints the path of the plan file (`.delegation/plans/<the sentence's first eight words, joined by hyphens>.json`) and the seven steps of planning, and writes nothing; `/delegation plan` lists the version 2 plan files with where each stands. A plan's state is read from its file each time and is one of `not checked` (the file does not parse), `check fails (<n>)` (strict repos only: the plan check finds problems), `waits for approval`, or `filed` (every item holds an issue number); a version 1 file is not listed. Where `planRoutine` is named, the state section shows the newest three plans that are not filed, one line each directly after the outcome line: `- plan: save-resume.json · check fails (3)`. The folder is read at most once a minute for it. In a strict repo with `planRoutine`, one more posture line follows the two routine lines: a request larger than one task, with no epic, is planned first.

A plan that is not approved holds its work back. While a version 2 plan file in `.delegation/plans/` has an epic or feature that is not approved, a card with no issue whose scope overlaps one of its unfiled tasks, bugs or spikes is refused by the card tool and by dispatch, in a strict repo and a loose one alike: `refused: this card's scope overlaps "<title>" in the plan .delegation/plans/<name>, which is not approved. Ask for approval (/delegation plan approve <file>) or drop the plan (/delegation plan drop <file>)`. A card that names an issue, a replay, a card for another repo or for none, and a version 1 plan file are not held. Approval is given with `/delegation plan approve <file>` (below). `/delegation plan drop <file>` names a plan file (`save.json`, or the path under `.delegation/plans/`); it refuses a file that is missing, a file that holds an item with an issue number, and a name already taken under `dropped/`, and otherwise prints one `mkdir -p` and `mv` command for you to run, which moves the file into `.delegation/plans/dropped/`. The mod moves and files nothing itself. A plan under `dropped/` is not listed and holds no card.

`/delegation plan approve <file> [<key> ...]` records that you agreed to a version 2 plan: it writes `approved: { on, sum }` on each epic and feature (or only the ones whose keys you name) and the same record in the mod's store. Only a command typed in the session's own window approves; a command that arrives over Remote Control, from the SDK or from a plugin prints a refusal and changes nothing. Every epic and feature needs a `key`. The sum covers an item's title, outcome, acceptance lines, paths and out-of-scope list; stories and tasks added inside an approved feature leave it approved, but a change to a summed field reads `changed since approval` in `/delegation plan` until you approve again. The store is per machine, so a plan file approved on another machine reads `approval not recorded here` until you approve it here. When every epic and feature is approved the plan reads `approved, not filed`, and its cards are no longer held. In a strict repo a plan that fails its check is refused and nothing is written; in a loose repo the check block is printed with its warnings and approval goes ahead. `plan drop` removes a plan's approval records. Tree import files only approved items and posts each approval on its issue (see tree import).

A card cut with no `issue:` is matched against the planned tasks the mod has filed (MOD-287). The `card` tool, and `/dispatch`'s dry run, name each planned task whose paths overlap the card's scope, at most three, most overlapping first, with its parent when one is known and the issue to pass: `planned task #12 "export drops a row" (under #9) overlaps this scope; pass issue: 12, parent: 9`. The match reads the landed files that carry `type:` and `issue:` and no `closed:` line, and the plan files under `.delegation/plans/`, skipping a plan item with a `close:` line; the state of up to six candidates is then read with one `gh issue view` each, and a candidate read as closed is never suggested. A candidate whose state cannot be read is kept. An issue a card or a ledger row already names is not suggested. A landed item's title is its file name, so it reads in lower case without punctuation. In a strict repo the same lines follow the refusal of a card with no issue.

Imported backlogs drift, and `/delegation tree reconcile <n> [--confirm]` (the `tree` tool with `reconcile: true` and `confirm`) reports it (MOD-288). It reads the parent issue and one view per open sub-issue that has no in-flight card, at most 20 of them (the rest are listed as `not read: run again`), and matches each one's `scope` block against the merged cards (their scope from the card file, else the report's files). A card whose `status` is `merged` counts with or without a ledger row (MOD-340), so a repo whose ledger lacks merged rows still matches; a card's status is read through `statusMap` (MOD-361), so a repo's own word for merged counts once it is mapped. Six lists print, one row each: `#<n> <title> — done in <ID> (#<pr>): "<card title>"` for an open sub-issue that a merged card names in its own `issue:` (MOD-364: a card that names it only as `parent:` no longer makes it done; MOD-446: the card's title ends the row, cut to 80 characters with `…`, when the card has one); `#<n> <title> — <k> merged cards under it, none open (<ids>): check its done-when, then close it by number` for an open sub-issue that merged cards name only as `parent:`, with no sub-issue left open and no open card under it (MOD-364; `1 merged card under it` for one); `#<n> <title> — <k> cards under it still open (<ids>)` for an open sub-issue that an unmerged card names as its `parent:`, which the report never proposes to close (MOD-364; `1 card under it still open` for one); `#<n> <title> — closed, <k> children open (#a, #b)` for a sub-issue closed by hand with an open child; `#<n> <title> — open, all <k> sub-issues closed` for an open sub-issue (or the named parent itself, last, with ` once the closes above run` when its sub-issues are still to close) whose own sub-issues are all closed and that no unmerged card names as its `parent:` (MOD-362; the parent a finish would have closed, for a repo that closes its leaf issues by hand); and `#<n> <title> — no match` for an open sub-issue with no card and no overlap. MOD-446 adds three rows where they apply: `#<n> <title> — partly done in <ID> (#<pr>): the card says partial: true; left open` for an open sub-issue that a merged card marked `partial: true` names in its `issue:` (no close line, and it holds the parent open); `#<n> <title> — reopened by hand, left open (<why>)` for an open sub-issue, or the named parent last, that GitHub reports as reopened, where `<why>` is the tail the row would have had (`done in <ID> (#<pr>)`, `partly done in <ID>`, `all <k> sub-issues closed` or `<k> merged cards under it`; no close line); and `<ID>'s scope overlaps <k> of the <total> no-match rows above; not named on each`, one for each merged card whose scope overlaps three or more no-match rows and more than half of them, after the no-match rows (the no-match rows then name the first overlapping card that is not one of these). The counts line adds ` · <e> with merged cards under it`, ` · <f> with open cards under it` and ` · <r> reopened by hand` when those rows exist. An issue whose sub-issue list gh cut short (more sub-issues than one read returns) is never listed as open with every sub-issue closed. Without `--confirm` it writes no file and runs no close; it prints the `gh issue close` line for each done-elsewhere row and each open-parent row (comment `all <k> sub-issues done`), a commented `# gh issue close … --comment 'done in <ID>'` line for each merged-cards row, for you to run by hand; an open-cards, no-match, partly-done or reopened row has no close line (MOD-446: no no-match row gets a `not planned` line). The last line of the dry run, when it has a live close, says how many confirm calls the closes take: `--confirm runs this close in one call` for one, `--confirm runs these <n> closes in one call` up to 20, and `--confirm runs these <n> closes in <k> calls of up to <cap>; run it again after each stop` above it (MOD-446). With `--confirm`, after you have read the lists, it runs the done-elsewhere closes, then the closes of open sub-issues whose sub-issues are all closed, then the named parent's, which is tried only when every close it waits on ran in that run (else `#<n> left open: run again once its sub-issues are closed`), at most 20 per run and a second apart, and reports `closed #<n>` or `close #<n> failed: <why>`; a landed file that records the issue gains a `closed: <ISO time>` line and a plan file is left alone. A bare `--confirm` never closes a merged-cards row: for each part that has one it prints `<k> with merged cards under it left for you: /delegation tree reconcile <n> --confirm --only <n,n,…>`. `--only <n,n,…>` (the tool's `only`, which needs `--confirm`) closes just the numbers given, among the proposals of the run, through the same closes and landed-file write, and names each number that is no proposal (`#<n>: not a proposal of this run, nothing closed`); it is the only way the mod closes a sub-issue that merged cards name as parent. No done-when is read, and no close is inferred from one: read each such issue's done-when before you close it by number. `/delegation tree reconcile all [--confirm]` (the tool with `reconcile: true` and `all: true`) is the way to retire everything in one go: it reads the repo's open `type:epic` issues with one `gh issue list`, runs the same reconcile over each, newest epic first, under a `## #<n> <title>` heading (`nothing to reconcile` for an empty one), prints one block of every close line after the last epic, and reads every epic in one run: the read cap of 20 counts the open sub-issues viewed within one epic and starts again for the next, and a sub-issue past it shows `#<n> — not read: run /delegation tree reconcile <epic number>`. With no open `type:epic` issue it checks the repo's labels and, when none is named `type:epic`, points at `/delegation setup`. With `--confirm` runs those closes across all epics, at most 20 per run; a merged-cards row waits for `--only` in its own epic. It never closes a closed-with-children or a no-match row, and the gh guard is unchanged: a worker still cannot run the close. On a repo that is not private, `--confirm` is refused with the `refused: …` line while the `redact` list is empty (MOD-638).

### Tree import

To file a large multi-level plan (a backfill of many features, epics, stories and tasks) in one reviewed step, write it as a JSON file under `.delegation/plans/` (any other folder is refused) and run `/delegation tree import <file> --dry-run` (or the `tree_import` tool). The file is `{ "version": 1, "parent"?: <n>, "items": [ ... ] }`; each item has a `type` (feature, epic, story, task, bug or spike; a bug or spike sits at the task level), a `title`, and optional `paths`, `note`, `close` and `children`, nested up to 4 levels. The path rules hold at every level (a task needs a path; a child's paths sit inside its parent's when the parent has paths) and so does the `close` rule, and a parent with more than 100 children is refused; every error names its item, such as `items[2].children[0]`, and nothing is filed on any of them. When GitHub's rate limit stops a run, the import ends on one line (`filed <k> of <n>; GitHub rate limit hit on "<title>"; resets within the hour: run again then`, or `retry in a few minutes` for the secondary limit) and does not print the raw `gh` error. The issues filed before it stay recorded in the plan file, so run the same command again after the wait and it resumes from the first one not yet filed.

```json
{
  "version": 1,
  "parent": 12,
  "items": [
    {
      "type": "feature",
      "title": "Example feature",
      "children": [
        {
          "type": "epic",
          "title": "Example epic",
          "paths": ["src/example/**"],
          "children": [
            { "type": "task", "title": "Example task", "paths": ["src/example/a.ts"] },
            { "type": "task", "title": "Example done task", "paths": ["src/example/b.ts"], "close": "shipped before the mod" }
          ]
        }
      ]
    }
  ]
}
```

A file that says `"version": 2` may give its items more fields. Version 1 files are read as before; a version 1 file that holds one of these fields is refused with `"<field>" needs "version": 2`.

| Field | Goes on | Form |
| --- | --- | --- |
| `key` | any type | text of 1 to 40 lower-case letters, digits or hyphens, starting with a letter or digit; unique in the file |
| `outcome` | epic, feature | text, not empty |
| `acceptance` | epic, feature, story | a list of `{ "line", "check" }`, both text and not empty |
| `out_of_scope` | epic, feature | a list of text |
| `checks` | task, bug | a list of text |
| `after` | story, task, bug, spike | a list of keys |
| `approved` | epic, feature | `{ "on", "sum" }`, written by `/delegation plan approve`; the mod also writes `entry`, the url of the approval's entry on the issue |

At the top level a version 2 file may also hold two fields:

| Field | Form |
| --- | --- |
| `decisions` | a list of `{ "text", "why" }`, both text and not empty; the mod writes `entry`, the url of the posted entry, on each |
| `open_questions` | a list of `{ "text", "blocks" }`, `text` not empty, `blocks` true or false; the mod writes `entry` on each |

A version 2 file is read strictly: a field that is not named here or above is an error (`items[0]: unknown field "outcom"`), and so is a new field on a type it does not go on, a malformed value and a key used twice. A field that is absent or `null` is the same as not given, and an empty list is left off where the field goes on the item's type. The import checks what the fields hold (see The plan check), and a filed item's issue body carries its outcome, its acceptance lines as `- <line> [check: <id>]` and its out-of-scope list, above the scope block; an item already filed is not rewritten.

```json
{
  "version": 2,
  "items": [
    {
      "type": "epic",
      "key": "save-resume",
      "title": "A player can save a run and resume it",
      "outcome": "A player who quits mid-level returns to the same room with the same inventory.",
      "out_of_scope": ["Cloud sync", "Multiple save slots"],
      "paths": ["game/save/**", "game/ui/menu/**"],
      "acceptance": [
        { "line": "Quit and relaunch returns the player to the same room", "check": "person" }
      ],
      "children": [
        {
          "type": "story",
          "key": "save-on-quit",
          "title": "The game writes a save when the player quits",
          "acceptance": [
            { "line": "A save file exists after quit and loads without error", "check": "unit" }
          ],
          "children": [
            {
              "type": "task",
              "key": "save-format",
              "title": "A versioned save file format with a round-trip test",
              "paths": ["game/save/format.*", "game/save/tests/**"],
              "checks": ["unit"]
            },
            {
              "type": "task",
              "key": "write-on-quit",
              "title": "The quit handler writes the save",
              "paths": ["game/save/quit.*"],
              "checks": ["unit"],
              "after": ["save-format"]
            }
          ]
        }
      ]
    }
  ],
  "decisions": [
    { "text": "Save files carry a version number from the start", "why": "An update must be able to read old saves" }
  ],
  "open_questions": [
    { "text": "Do we keep old saves after a game update?", "blocks": false }
  ]
}
```

**The plan check**

For a version 2 file the dry run, a run without `confirm` and a filing run all print a plan check after the counts line. It says whether the plan can be built from. It reads the file as it will be filed (titles already redacted) and finds a problem when:

1. an epic has no `outcome`, or an epic has no `acceptance` line;
2. a story has no `acceptance` line;
3. an acceptance line names a check the repo does not have (the checks it has are the ids in the `gateMap`, without those that start with `_`, and `person`);
4. an acceptance line holds a hedge word such as "appropriately" or "better" outside backticks: name the outcome;
5. a task or bug lacks a check that its paths require (nothing requires one yet, so this rule finds nothing today);
6. an `after` key names no item's key, or the `after` links form a loop;
7. an open question has `blocks` set to true.

A feature needs nothing, but its acceptance lines are read by rules 3 and 4. The check also lists the acceptance lines and the order the tasks, bugs and spikes can be built in (each after the items its own `after`, and its parents' `after`, name). For the file above with one misspelt check it prints:

```
plan check (strict)
acceptance:
  save-resume: Quit and relaunch returns the player to the same room [person]
  save-on-quit: A save file exists after quit and loads without error [unti]
order:
  1. save-format  A versioned save file format with a round-trip test
  2. write-on-quit  The quit handler writes the save (after save-format)
problems (1):
  refused: items[0].children[0] "The game writes a save when the player quits": acceptance line 1 names the check "unti", which this repo does not have (it has: unit, person)
result: fails (1 problem)
```

In a strict repo (`rules` is `strict`) a plan with a problem is not filed: a run with `confirm` ends with `tree import: refused: the plan fails its check (<n> problems); nothing filed`, and no `gh` command and no file write come before it. In a loose repo each problem is a `warning:` line, the result reads `passes with <n> warnings`, and the import files as before. A version 1 file is not checked.

The dry run (and any call without `confirm`) prints the whole tree indented, with the count per type and how many items are new, may be reused and will be filed closed, and runs no `gh` (with an empty `redact` list it reads the repo's visibility once with `gh repo view`, and runs nothing else). Where the repo is public, or its visibility cannot be read, and the `redact` list is empty, a filing run is refused with `refused: …` and files nothing, and the preview ends with `would be refused: …`. Add `--confirm` (the tool's `confirm: true`) after you have read it: the import files parents before children with the same shapes `land` uses, under `parent` when the file names one, and writes each issue number back into the file as `"issue": <n>` after its create. The file is the manifest: a re-run reads it first and skips an item whose recorded issue is open or closed (closed with or without `close`; the line reads `already filed #<n> (closed) <title>`), so after a failure or a stop it files only what is missing. Each run creates at most 20 issues, at least a second apart, and then stops with `filed k of n; run again to continue`.

A version 2 file files what the owner approved. An epic or feature is filed only when it reads `approved` (see `/delegation plan approve`); a story, task, bug or spike is filed only when its nearest feature above it, or with no feature its nearest epic, is approved, and one with neither above it is filed as before. An item that waits is not filed and nothing under it is visited: the run prints `not filed: "<title>" waits for approval` and no line for what is under it. An epic or feature that is already filed and reads `changed since approval` is not closed and nothing under it is filed; the run prints `"<title>" changed since approval: record a Scope change entry on #<n> and ask the owner to approve it again`. A strict repo and a loose one are the same. The preview prints the same lines after the plan-check lines, and the last line of a run gains `, waiting for approval <w>` when items waited.

After an approved epic or feature is filed, and before what is under it, the run posts a Decision entry on its issue whose first line is `Decision · approved by the owner on <date>` and whose body holds `Approval: <sum>`, the outcome and the acceptance lines. An approved item filed in an earlier run whose `approved` has no `entry` is checked first with one `gh issue view`: an entry that already carries its sum is not posted again, and a new approval after a change is posted as `scope change approved by the owner on <date>`. The url of each posted entry is written into the plan file as `approved.entry`. At the end of a run that finishes, each decision and each open question of the file that has no `entry` is posted on the first top-level epic (else the file's `parent`) as a Decision or Question entry, a blocking question with `Blocks: yes`, and its url is written back as `entry`, so a second run posts none twice. A post refused because a word of the redaction list survives in it is printed and skipped; a post that fails stops the run.

Create the type labels once per repo, with the owner and name of your repo in place of `acme/widgets`:

```
gh label create type:feature --repo acme/widgets
gh label create type:epic --repo acme/widgets
gh label create type:story --repo acme/widgets
gh label create type:task --repo acme/widgets
gh label create type:bug --repo acme/widgets
gh label create type:spike --repo acme/widgets
```

To see the work across repos, use one GitHub Project that you own as the view. Set `/delegation config project <owner>/<number>` and `land` adds each issue it files to that Project (`gh project item-add`); nothing else of the Project is read or written, and with the option unset the mod never touches it.

While parents are in use, set `/delegation config scopeAmends within-parent`. A card cut with `parentScope` carries it into the brief as `parent_scope=`; a worker's `scope+=` then applies on its word only when every path sits inside that scope, and anything that escapes it waits for your approval. `ask` holds every scope amend instead, and a brief with no `parent_scope=` applies a block only when every path sits in a folder the card's own scope already names, and holds the rest, under `within-parent`.

### Land nudge

Two one-line leads sit in the band above the prompt, for the brain and not for you. After a prompt of yours that describes a bug, feature or idea, if the turn ends without a `land` or `card` call, the band says `lead: propose landing this as an issue (land shows it; file on the person's yes) or say it is not work`. After a merge finish whose parent issue still has open tasks, it says `lead: parent #<n> has <k> open tasks; land the next or close it`. A later land or card call clears the first; land, card or dispatch clears the second. Nothing is written to GitHub.

## Adopting the issue tree in an existing repo

The steps, in order, for a repo that has its work in a backlog or in people's heads. Each step names the command and what it prints. The levels are in [Planning on GitHub](#planning-on-github).

1. **Run setup and act on its Tree lines.** `/delegation setup` runs read-only `gh label list` and `gh issue list` reads and prints a Tree group. Act on each line it gives: a missing `type:` label (`gh label create type:<x> --repo <owner/repo>`), the GitHub Project when none is set (one per repo is the usual shape: `gh project create --owner <owner> --title "<repo>"`, then `/delegation config repo project <owner>/<number>`, or `"project": "none"` in the repo file to say none on purpose), `scopeAmends` (`/delegation config scopeAmends within-parent`) once a card has a `parent:`, and the count of open issues with no `type:` label (`gh issue edit <n> --repo <owner/repo> --add-label type:task` for the first ten). If it prints `tree checks skipped: <reason>`, fix the reason (gh not on PATH, no GitHub origin) and run setup again.

2. **Write the backlog as a plan file.** Write `.delegation/plans/<name>.json`; any other folder is refused. The items go in this order: an `epic`, then an optional `feature`, an optional `story`, then `task`, `bug` or `spike`. A child ranks below its parent, and a feature under a story is refused with the item named (`items[1].children[0]`). A task needs `paths`, and a child's paths sit inside its parent's when the parent has paths. The file has the shape in [Tree import](#tree-import).

3. **Dry run the import.** Run `/delegation tree import .delegation/plans/<name>.json --dry-run`, or the `tree_import` tool with `dryRun: true`. It prints the whole tree indented, the count per type, and how many items are new and how many are already filed. It runs no `gh`. Show the tree to the person.

4. **Confirm in batches.** After the person says yes, run `/delegation tree import .delegation/plans/<name>.json --confirm` (or `confirm: true`). Each run files at most 20 issues, a second apart, and ends `filed k of n; run again to continue`. Run it again until it reports that all are filed. A re-run prints `already filed #<n> (...)` for each item it skips.

5. **Cut every card from its issue.** From now on pass the issue's number as `issue:` and its parent's as `parent:`, with `parentScope` and `parentForbid` from `/delegation tree <parent>` (its last line is `parentScope for a task card: [...]`). A card cut with no `issue:` gets a line such as `planned task #12 "export drops a row" (under #9) overlaps this scope; pass issue: 12, parent: 9` from the `card` tool and from `/dispatch --dry-run`. In a strict repo a card with no `issue:` is refused (see Strict and loose).

6. **Retire what already shipped.** Run `/delegation tree reconcile all` to cover every open `type:epic` issue in one report (or `/delegation tree reconcile <n>` for one top-level item). It prints six lists, one row each: `done in <ID> (#<pr>)` for an open sub-issue a merged card names in its own `issue:` (MOD-446: with the card's title after it, cut to 80 characters, when the card has one), `<k> merged cards under it, none open` for an open sub-issue that merged cards name only as `parent:` (MOD-364), `<k> cards under it still open` for an open sub-issue an unmerged card names as `parent:` (MOD-364, never proposed), `open, all <k> sub-issues closed` for an open sub-issue or parent whose sub-issues are all closed (MOD-362), `closed, <k> children open` for a sub-issue closed by hand, and `no match` for an open sub-issue with no card. MOD-446 adds, where they apply, `partly done in <ID>` for an open sub-issue a merged card marked `partial: true` names (left open; the parent stays open with it), `reopened by hand, left open` for an open sub-issue or parent that GitHub reports as reopened (no close line), and one broad-overlap row per merged card whose scope overlaps three or more no-match rows and more than half of them. Read each such issue's done-when before you close it: no done-when is read for you. `all` walks the open `type:epic` issues only; a feature above the epics is reconciled by naming it: `/delegation tree reconcile <n>`. It prints a `gh issue close` line for each done-elsewhere and open-parent row, and a commented `# gh issue close … --comment 'done in <ID>'` line for each merged-cards row, for you to run by hand; a no-match row has no close line (MOD-446), and the dry run's last line says how many confirm calls the closes take. Then run the same command with `--confirm` (`tree reconcile all --confirm` retires everything in one go): it closes the done-elsewhere and open-parent rows, at most 20 per run, and reports `closed #<n>` or `close #<n> failed: <why>`. The merged-cards rows wait: close the ones you have checked with `/delegation tree reconcile <n> --confirm --only <n,n,…>`, one epic at a time. Reconcile never closes an epic (an issue with the `type:epic` label, or with sub-issues and no parent), with or without `--confirm`: it prints `# epic #<n>: all <m> children closed; it closes on the owner's yes` and the close command as a comment.

### What closes what

| Event | What closes | What prints |
| --- | --- | --- |
| The merge finish of a task (`/delegation merge <ID> --finish`) | the task, with `merged in #<pr>` or `merged at <sha7>` | `closed #<n>` |
| The task was the last open task of its parent | the parent, with `all <k> tasks done` | `closed #<n>` |
| Each ancestor above the task, up to four levels, whose sub-issues are all closed | that ancestor, with `all <k> sub-issues done` | `# parent #<n>: k of m still open` for the first one left open |
| An epic (an issue with the `type:epic` label, or with sub-issues and no parent) whose children are all closed | nothing: finish prints its close as a comment for a person to run | `# epic #<n>: all <m> children closed; it closes on the owner's yes` |
| `tree reconcile <n> --confirm` (`--only <n,n,…>` adds the sub-issues that merged cards name only as `parent:`, MOD-364) | an open sub-issue a merged card names in its `issue:`, and an open parent whose sub-issues are all closed (never an epic: its close is printed as a comment for a person to run) | `closed #<n>` |
| A parent closed by hand with open children | nothing: reconcile lists it and leaves it for the person | `closed, <k> children open (#a, #b)` |
| Two commands close an issue as a side effect of filing | `land --supersedes <old>` closes the old issue; `land --closed <evidence>` or a `close:` item files a done item and closes it | `closed #<old> as superseded by #<new>` / `done before filing: <evidence>` |

Nothing else in the mod closes an issue.

## Words on a repo that is not private

On a repo that is not private, merge prepare tests the pull request's title and `pr.md` against your redaction list before it prints the push block. When a word is found it prints one `not printed:` line that names the title or the lines of `pr.md`, and no block; fix the text and run merge again. With an empty list it prints `not printed:` with the reason, and merge finish prints no finish block or publish line and closes no issue. Commit messages, the diff and the card file are not tested.

## What was tested

A merge writes what was tested on the merged card and in the PR body (MOD-407). The card gains a `## Testing` section directly above its `## Review`, and `pr.md` gains the same lines after `## Gates`. A sample:

```
## Testing

- Planned: node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs tests/node/a.node.mjs
- Red test: failed before the change (.delegation/MOD-9/red-1.txt)
- Gate validate: pass · Validation passed · 1 s · verify pass reused at merge
- Gate node: pass · 2074 pass, 0 fail · 61 s
- Gate test: pass · 88 pass, 0 fail · 2.5 min · green on a second run
- Test files changed: 2 (tests/node/a.node.mjs, tests/b.test.ts); tests added: 7
- Worker ran:
  - tsc -> clean
  - could not run the editor (no display)
- Fix rounds before hand-back: 1
- Attempts: 2
```

`Planned` is the card's `red_test`. The red line says whether the red test failed before the change (the verifier confirmed it) or only that the worker reported a file. Each gate line has the result and time the verifier recorded, and says when the merge did not run the gate again. `Worker ran` lists the worker's own `tested:` lines from its hand-back (what it ran beyond the gate, or could not run), recorded and never judged. `Worker ran` shows only when the worker listed any. `Fix rounds` and `Attempts` show only when above 0 and 1. Test files are the branch's changed files that sit in a test folder or have a test name; `tests added` counts the test lines its diff adds.

The record outlives the worktree: the merge writes the section to `.delegation/<ID>/testing.md` in the main checkout, and copies the worker's red file (its first 64 KiB) to `.delegation/<ID>/red.txt`; `merge --finish` leaves both. The section goes on the card in a second commit with the same subject (`cards: <ID> merged`), after the gates have passed.

## Commands and tools

| Name | Who calls it | What it does |
| --- | --- | --- |
| `/delegation` | you | shows the delegation state and where the config came from |
| `/delegation setup [--strict\|--loose] [path]` | you | checks, scaffolds, asks for your first task; offers one GitHub Project per repo and says when the target branch is not the remote's default, or the remote's default looks like a worker's branch (advice lines); `--strict` or `--loose` writes the repo's rules setting (see [Setup](install.md#setup)) |
| `/delegation setup --scaffold [path]` | you | the scaffold, the sample card among it, even where a required check fails |
| `/delegation update` | you | fast-forwards the mod to origin/main and migrates config (see [Upgrading](upgrading.md#upgrading)) |
| `/delegation debrief` | you | runs the debrief on demand (see [The debrief now](configuration.md#the-debrief-now)) |
| `/delegation debrief ingest <note.md>` | you | turns the bullets under the `## For the mod owner` heading of your review note (one bullet per finding) into findings that `debrief post` lists (see [The debrief from your review note](configuration.md#the-debrief-from-your-review-note)) |
| `/delegation config [all \| <group> \| <field> [<value> \| default] \| repo <field> <value>]` | you | shows or sets options (see [/delegation config](configuration.md#delegation-config)) |
| `/delegation dashboard` | you | opens the pane (see [Dashboard](#dashboard)) |
| `/delegation work [refresh\|text]` | you | opens the Work pane: epics, features and issues joined to the cards, with one state per leaf (see [Work](#work)); `text` prints the listing instead; `refresh` reads the issues again |
| `/delegation merge <ID> [--review <text> \| --review-file <abs path>]` | you, or the brain after a consistent/accept verdict | rebases, commits the card as merged, runs the gates, writes `.delegation/<ID>/pr.md`, prints the push and PR block (see [Merging a card](review-and-merge.md#merging-a-card)) |
| `/delegation focus [<n>\|none]` | you | takes an open epic as this session's focus, prints it, or clears it; needs `planRoutine` in the repo file's `early` list |
| `/delegation plan [<a sentence>\|approve <file> [<key>...]\|drop <file>]` | you | with a sentence, prints where its plan file goes and the steps of planning; with none, lists the plan files and where each stands; `approve <file>` records your approval of the plan's epics and features (or the keys you name) in the plan file and the store; `drop <file>` checks the plan file and prints the command that sets it aside. Only `approve` writes |
| `/delegation tree import <file> [--dry-run] [--confirm]` | you | files a multi-level plan file from `.delegation/plans/`; dry run first, resumable (see [Tree import](#tree-import)) |
| `tree_import` | the brain | the same, with `file`, `dryRun` and `confirm` |
| `/delegation land <type> <title> [--parent <n>] [--paths a,b] [--note <text>]` | you | writes a redacted issue body under `.delegation/landed/` and prints the `gh issue create` line; files and dispatches nothing |
| `/delegation merge <ID> --finish` | you, or the brain after the PR landed | checks the branch is in origin, pulls, removes the worktree and branch, writes the `merged` ledger row, prints the cleanup block |
| `/dispatch <ID> [--dry-run\|--scope\|--forbid\|--replay\|--base\|--here\|--repo <abs path>\|--force-overlap]` | you | brief, worktree, tier, spawn block (see **Spawn** under [The contracts](contracts.md#the-contracts)); `--here` shares your checkout (see [repo=here](contracts.md#repohere-the-main-checkout)) |
| `/dispatch <ID> --verify <sha>` | you, or the brain after a `work present` row | runs the verifier on the worktree at that sha, spawns nothing (see **Look before you respawn** under [How a report is verified](contracts.md#how-a-report-is-verified)) |
| `/dispatch <ID> --step-up` | you, after a stop row that carries an offer | starts one more attempt one tier up, once for the task; nothing steps up on its own |
| `mcp__chassis-delegation__dispatch` | the model | the same dispatch, as a tool |
| `mcp__chassis-delegation__verdict` | the model | waits for a verdict: `task`, optional `subtask`, `waitSeconds` up to 900; returns the row and any `ready:` lines (see **Waking the brain** under [The contracts](contracts.md#the-contracts)) |
| `mcp__chassis-delegation__card` | the model | writes the card, runs the dry run, returns the summary, `card says <tier> · classifier says <tier>` (or `· classifier agrees`; off with `classifierSecondOpinion`) and the brief header. `dispatch: true` dispatches. `tierReason`, `effort` (low, medium or high) and `effortReason` are written to the card as `tier_reason:`, `effort:` and `effort_reason:`; the dry run and the dispatch print `tier standard → sonnet (<reason or default>) · effort high (<reason>)` and a `history:` line of how each model and effort pair did per confirmed card (from the ledger; a pair under 5 cards is `thin`, under 20 `low confidence`). Re-dispatching a card after its `effort:` changed runs the next attempt at the new effort; a resume of the same agent keeps the effort it started at. `repo`: `none` or `here` ([Research cards](contracts.md#research-cards)) or another checkout's path ([Delegating into another repo](contracts.md#delegating-into-another-repo)); `resources` and `lanes` ([Exclusive resources and fan-out](contracts.md#exclusive-resources-and-fan-out)); every lane card carries the shared `doneWhen`, and a lane's own `doneWhen` is added after it |
| `mcp__chassis-delegation__setup` | the model | `/delegation setup` (optional `path`, `scaffold` and `rules: "strict"`, see [Delegating into another repo](contracts.md#delegating-into-another-repo)) |
| `mcp__chassis-delegation__merge` | the model | `/delegation merge`: `task`, `finish`, `review`, `reviewFile` |
| `mcp__chassis-delegation__entry` | the model | lists the entries recorded on an issue: `issue`, `list: true`; with `draft: true` and `kind: "update"` prints the facts for an Update entry and posts nothing; with a `kind` and a `title` posts one entry as a comment (`body`, `answers`, `blocks`, `url`, `dryRun`) |

A skill or command named `delegation` or `dispatch` under `~/.claude/skills` or `~/.claude/commands` shadows the mod; remove it.
