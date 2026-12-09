# MOD-593 findings: which of the instruction text the mod ships do current models no longer need, and what each cut would save

Read at `c97fc51` (branch agent/mod/MOD-593). Sources: the three templates in `hooks/templates/`, `hooks/lib/*.ts`, the `prompt.compose`, `tool.call` and reminder code in `hooks/register.ts`, `docs/contracts.md`, `docs/spend.md`, the tests under `tests/`, and the engine types file `plugin-authoring/types/claude-code.d.ts` for Claude Code 2.1.332 (the version `node bin/typecheck.mjs .` checks against). The sizes are UTF-8 bytes. I measured them by importing the lib modules with the repo's own loader (`tests/node/register.mjs`) and rendering the strings: `composeSection` for Q4, the nine tool objects for Q1, and the text builders for the reminders. Nothing was changed and no test or gate was run. The readers are as the card names them: the brain is a top-tier model; a standard worker is mid-tier; an economy worker is small. The reviewer runs one tier below the worker (`hooks/lib/tier.ts:102-106`, `hooks/lib/review.ts:346-350`), so a standard card's reviewer is the small model. Each finding names the reader it was judged for.

## Q1

Every source of instruction text the mod puts in front of a model. Bytes are the text as rendered or as written, and "schema" is the tool's `inputSchema` as JSON. The model sees the description and the parameter descriptions; the schema bytes are the upper bound. Frequency is taken from the code at the cited line.

| # | Reader | Source | `path:line` | Bytes | Sent |
| --- | --- | --- | --- | --- | --- |
| 1 | brain | `card` tool: description and 36 parameter descriptions | `hooks/lib/card.ts:84-141` | 1,372 description + 5,812 parameters (schema 8,074) | every brain request, in the tool list. Registered once per session at `hooks/register.ts:12189` |
| 2 | brain | `dispatch` tool: description and 12 parameters | `hooks/lib/dispatch.ts:770-794` | 811 + 1,526 (schema 2,136) | every brain request (`hooks/register.ts:12179`) |
| 3 | brain | `verdict` tool | `hooks/lib/verdicttool.ts:6-21` | 350 + 121 (schema 338) | every brain request (`hooks/register.ts:12184`) |
| 4 | brain | `setup` tool | `hooks/register.ts:11539-11552` | 323 + about 170 | every brain request (`hooks/register.ts:12194`) |
| 5 | brain | `merge` tool | `hooks/lib/mergecmd.ts:75-90` | 641 + 361 (schema 667) | every brain request (`hooks/register.ts:12199`) |
| 6 | brain | `land` tool | `hooks/lib/land.ts:85-106` | 501 + 923 (schema 1,535) | every brain request (`hooks/register.ts:12204`) |
| 7 | brain | `land_plan` tool | `hooks/lib/land.ts:229-271` | 911 + 962 (schema 1,945) | every brain request (`hooks/register.ts:12209`) |
| 8 | brain | `tree_import` tool | `hooks/lib/landtree.ts:219-233` | 639 + 237 (schema 451) | every brain request (`hooks/register.ts:12214`) |
| 9 | brain | `tree` tool | `hooks/lib/tree.ts:85-101` | 778 + 685 (schema 1,072) | every brain request (`hooks/register.ts:12219`) |
| 10 | brain | Delegation state section, as built | `hooks/lib/compaction.ts:157-169`, hook `hooks/register.ts:12484-12500` | 354 to 1,593 rendered (Q4) | once per brain model step (`hooks/register.ts:3236-3238`); the section is added whenever the request offers the Agent tool (`hooks/register.ts:12487`) |
| 11 | brain | feeds it: the header | `hooks/lib/compaction.ts:98` | 38 | every step |
| 12 | brain | feeds it: `PREMIUM_POSTURE` | `hooks/lib/brain.ts:212-215` | 207 | every step, Fable brain with `delegateOnly` not off (`hooks/register.ts:12492`) |
| 13 | brain | feeds it: `brainAdvisorLine` | `hooks/lib/advisor.ts:108-111` | 282 (non-Fable), 101 (Fable) | every step, always: it is always in the posture list (`hooks/register.ts:12492`), so the section is never empty (`hooks/lib/compaction.ts:165`) |
| 14 | brain | feeds it: `ACT_POSTURE` | `hooks/lib/compaction.ts:81-82` | 272 | every step while a `ready:`, respawn or review row is owed (`hooks/lib/compaction.ts:91`, `:159`) |
| 15 | brain | feeds it: `VERDICT_POSTURE` | `hooks/lib/verdicttool.ts:70-71` | 195 | every step while a worker runs or awaits its verdict, with wakes off, the default (`hooks/lib/compaction.ts:161`, `hooks/lib/configtable.ts:63`) |
| 16 | brain | feeds it: `askPosture` | `hooks/lib/findings.ts:81-82` | about 150 | every step while a debrief's post question waits (`hooks/lib/compaction.ts:163`) |
| 17 | brain | feeds it: the state lines (running with step, pending, `ready:`, held, queued, fault, owed advice, older-owed count, `waiting:`, proposals, the last 5 verdict lines, last debrief, PRs) | `hooks/lib/compaction.ts:114-138`; `readyLine` `hooks/lib/scheduler.ts:169`; `heldLine` `hooks/lib/scheduler.ts:172-173`; `waitingLine` `hooks/lib/waiting.ts:72-76`; snapshot `hooks/register.ts:3404-3470` | 80 to 130 a line | every step |
| 18 | brain | compaction instructions: `KEEP_VERBATIM` and the state | `hooks/lib/compaction.ts:102-103`, `:143-147`; hook `hooks/register.ts:12467` | 249 + the state | once per compaction |
| 19 | brain | verdict row, the verifier's lines (40 at most) and the `ready:` lines, added as context to the worker's Agent result | `hooks/lib/verify.ts:369-378`, `:410-415`; `hooks/register.ts:11889-11893` | about 150 for the first line, plus the verifier lines | once per hand-back |
| 20 | brain | "verify deferred" context line | `hooks/register.ts:11846-11848` | about 90 | once per background spawn |
| 21 | brain | dispatch result: spawn block, `SPAWN_STARTS`, `verdictRule` | `hooks/lib/dispatch.ts:764-767`, `hooks/lib/verdicttool.ts:67` | 158 + 98 + the JSON | once per dispatch |
| 22 | brain | the reviewer's spawn block: the whole reviewer prompt inside its JSON, then `REVIEW_STARTS` | `hooks/lib/review.ts:358-373` | 214 + the review prompt (4,610 template bytes and up) | once per reviewed attempt. With `reviewSpawn` brain, the default (`hooks/lib/configtable.ts:36`), the brain reads the prompt and then sends it again as its Agent call's input |
| 23 | brain | reminders appended as user rows (`appendRow`, `hooks/lib/hosthelp.ts:6-16`): driveWarn `hooks/lib/drive.ts:311-325` (about 250); freshSession `hooks/lib/drive.ts:335-338` (147); brainEdit `hooks/lib/brain.ts:209` (110); notesPrompt `hooks/lib/notes.ts:94-95` (164); spend row `hooks/lib/cost.ts:164-165` (107); advisor cue `hooks/lib/advisor.ts:114-120` (138) | as listed | as listed | each on its event. driveWarn, freshSession, brainEdit and notesPrompt show at most one per turn (`hooks/lib/reminders.ts:39-44`, `hooks/register.ts:1609-1628`) |
| 24 | brain | refusals of the brain's own calls: `DELEGATE_DENY` `hooks/lib/brain.ts:207`; `runningDeny` `hooks/lib/scheduler.ts:160`; `resourceDeny` `hooks/lib/scheduler.ts:265`; `budgetDenyMessage` `hooks/lib/verify.ts:120-121`; the over-spend row `hooks/lib/cost.ts:174-178` | as listed | 100 to 200 each | each on its event |
| 25 | worker | the brief template | `hooks/templates/brief.md:1-95` | 9,854 as written; this brief's Rules part rendered to 6,838, of which 882 is the repo's own `briefExtra` (`.chassis-delegation.json:38`) | once per attempt: the spawn prompt (`hooks/lib/dispatch.ts:749`) tells the worker to read it whole |
| 26 | worker | the advisor rule line | `hooks/lib/advisor.ts:82-85`, rendered at `hooks/register.ts:9556` | 163 (none), 361 (once) | once per attempt |
| 27 | worker | the resume | `hooks/lib/verify.ts:435-449` | about 200 + the verifier lines | once per resume |
| 28 | worker | the report ask | `hooks/lib/reportask.ts:39-41` | 386 | at most once per attempt, after a turn end with no report |
| 29 | worker | the spend warning | `hooks/lib/cost.ts:160-161`, sent at `hooks/register.ts:2992` | 111 | once per attempt, at the warning level |
| 30 | worker | the over-spend refusal | `hooks/lib/cost.ts:167-169` | 108 | every tool call past twice the ceiling |
| 31 | worker | the engine-suite refusal | `hooks/register.ts:11784` | about 120 | each background engine-suite call |
| 32 | worker | the git guard refusal | `hooks/lib/gitguard.ts:289` | about 120 | each guarded git write |
| 33 | worker | `LATCH_LINE` | `hooks/lib/identity.ts:61`, `hooks/register.ts:11742` | 148 | once per worker, when auto mode refuses a rewritten command |
| 34 | reviewer | the review template | `hooks/templates/review.md:1-45` | 4,610 as written | once per reviewed attempt |
| 35 | reviewer | the marker and `reviewKeys` | `hooks/lib/review.ts:354-355` | 215 | once per review that has a sha |
| 36 | reviewer | `outdirRule` | `hooks/lib/review.ts:247-250` | about 280 | only for a card with an output folder |
| 37 | reviewer | the gate record | `hooks/lib/review.ts:330` | varies | once per review |
| 38 | reviewer | the lesson ask | `hooks/register.ts:5205-5213` | varies | attempt 2 or later, with `lessonProposals` on |
| 39 | reviewer | the reviewer's refusal | `hooks/register.ts:2054-2073` | about 150 | each refused write |

Sources this list misses:

- **A fourth reader, the debrief agent.** It is sent `hooks/templates/debrief.md` (6,840 bytes) and the prompt `builtInDebriefPrompt` (`hooks/lib/cleanstop.ts:135-145`), which carries `MOD_FINDINGS_ASK` (712 bytes, `hooks/lib/cleanstop.ts:88-90`). It runs once per background debrief.
- **The compaction instructions** (row 18). They go to the model that writes the compaction summary, which is not the brain on a normal step.
- **Text the repo supplies and the mod renders into the brief:** `briefExtra` (`.chassis-delegation.json:38`), `briefLocal` (`hooks/register.ts:9555`) and the domain's Lessons file. The mod does not ship this text, but a worker reads it next to the Rules.
- **The two lead lines are not model text.** `hooks/lib/reminders.ts:24-25` lists `landNudge` and `parentNudge` with the audience brain. Their text (`hooks/lib/landnudge.ts:20-24`) is drawn in the band above the prompt (`hooks/register.ts:12377-12383`), and the person reads it there. ⚠ Unverified: that no other path sends the lead line to the model. A search for `landLine` in `hooks/register.ts` finds only the band.
- ⚠ Unverified: whether the model reads the slash-command descriptions and argument hints (`hooks/register.ts:12165-12174`). The engine types read here do not say.

## Q2

Each finding names its reader and pattern; bytes saved is per send. A claim that a reader "no longer needs" a sentence is an inference: no test, ledger field or code shows a model doing without it. The confidence column counts the inference: high is kept for findings the code proves (a duplicate, a contradiction, a stale name), and a finding that rests on model behaviour is medium or low.

| # | Reader | `path:line` | Quote (at most 15 words) | Pattern | Why it is dated | Confidence | Replacement | Bytes saved |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | brain | `hooks/lib/compaction.ts:126` | `- verdict: ${r.line}` (each line opens `chassis-delegation: `) | h | The plugin name repeats on each of the 5 history lines at every step, and the header (`hooks/lib/compaction.ts:98`) already names the mod | high | strip the `chassis-delegation: ` prefix from history lines | 100 a step (5 lines) |
| F2 | brain | `hooks/lib/advisor.ts:111` | "Advisor: call it only when the mod prints an advisor cue" | h | 282 bytes at every step, even when nothing runs. The cue it waits for arrives as its own row (`hooks/lib/advisor.ts:114-120`), and "Each call re-reads the whole session" describes mechanics | medium | "Advisor: call it only on an advisor cue, when the person asks, or after the same correction twice; say in your reply what it changed." | 149 a step |
| F3 | brain | `hooks/lib/verdicttool.ts:71` | "it returns the verdict once the verifier has judged it" | b | The verdict tool's own description says the same (`hooks/lib/verdicttool.ts:9`), and the posture repeats it at every step while a worker runs | medium | "Posture: when a background worker hands back, call the verdict tool with task=<id> in that turn. Nothing wakes you later." | 74 a step while a worker runs |
| F4 | brain | `hooks/lib/verdicttool.ts:67` | "When this worker hands back, call the verdict tool with task=" | b | This is the third time the brain gets the rule, after the posture (`hooks/lib/verdicttool.ts:71`) and the tool description (`:9`) | low | delete | 98 a dispatch |
| F5 | brain (compaction) | `hooks/lib/compaction.ts:103` | "(2) the release recipe pointer (session scratchpad FOLDnn scripts)" | d | One maintainer's release scripts, shipped to every repo. The pointer line is only added when `recipeDir` finds a folder (`hooks/lib/compaction.ts:144`) | high | delete item (2) and renumber | 68 a compaction |
| F6 | brain (compaction) | `hooks/lib/compaction.ts:103` | "every card held for Ben and every item owed by Ben" | d | It names one person in text every adopter's compaction reads | high | "every card held for, or item owed by, the person" | 1 a compaction |
| F7 | brain (compaction) | `hooks/lib/compaction.ts:103` | "KEEP VERBATIM:" | a | Capitals where a plain sentence would do | low | "Keep these verbatim:" | 0 |
| F8 | brain | `hooks/lib/card.ts:87` | "Any departure from the defaults is an experiment, at most one level" | b | The `effort` parameter states it again (`hooks/lib/card.ts:100`) | high | delete from the description | 109 a request (constant) |
| F9 | brain | `hooks/lib/card.ts:96` | "For research or extraction with outputs outside the repo use none or here" | b | The description says it first (`hooks/lib/card.ts:87`) | high | delete from the `repo` parameter | 107 a request (constant) |
| F10 | brain | `hooks/lib/card.ts:95` | "In a repo path * crosses folders ... so list the files" | b | The `scope` parameter has the same sentence (`hooks/lib/card.ts:94`) | high | delete from `forbid` | 148 a request (constant) |
| F11 | brain | `hooks/lib/card.ts:87` | "That line compares pairs that were given different kinds of card" | d | A caveat about one dry-run line, written into the tool description; the history line itself could carry it | medium | delete (or move it onto the history line) | 156 a request (constant) |
| F12 | brain | `hooks/lib/card.ts:87` | "Never ask the person to edit a card file." | a | A bare never with no reason | low | "The person does not edit card files: change a card with this tool." | -20 (adds) |
| F13 | brain | `hooks/lib/tree.ts:88` | "confirm runs the closes: sub-issues a merged card already did" | b | The same sentence appears in the description and, word for word, in the `confirm` parameter (`hooks/lib/tree.ts:95`) | high | delete from the description; keep it in `confirm` (Q3) | 286 a request (constant) |
| F14 | brain | `hooks/lib/dispatch.ts:764` | "the mod tiers it, records the attempt and verifies the hand-back" | g | Mechanics the brain does nothing with when it makes the call | low | delete the clause | 66 a dispatch |
| F15 | brain | `hooks/lib/review.ts:359` | "It reads the hand-back against the diff and edits nothing" | g | The reviewer's own rules, told to the brain, which only passes the JSON on | low | delete the sentence | 120 a review block |
| F16 | brain | `hooks/lib/drive.ts:304` | "(see docs/guide.md#one-client-resources)" | e | A path in the mod's own repo (`docs/guide.md:212`). In an adopter's repo, where the brain reads the row, that path does not exist | medium | the public docs URL, or delete | 41 a drive warning |
| F17 | brain | `hooks/lib/compaction.ts:116` | "since ${stamp(r.at)}${r.step ? ` · ${r.step}` : ''}" | h | The step changes about five times in a worker's run (`hooks/lib/steps.ts:45-71`: started, red saved, building, gate run n, committed) and nothing in it is the brain's to act on. Each change alters the system prompt (Q4) | medium | drop the step and since from the section (the band and dashboard still show them) | about 35 a step per running worker, and fewer prompt changes |
| F18 | worker | `hooks/templates/brief.md:36` | "Web search and web fetch are allowed." | f | Said unconditionally, yet a card can bar network calls. This card's brief says both (`.delegation/briefs/MOD-593.brief.md:12` and `:58`) | high | "Web search and web fetch are allowed unless the card says otherwise." | -37 (adds) |
| F19 | worker | `hooks/templates/brief.md:71` | "The mod already exports `CHASSIS_SESSION_ID={{id}}-a<attempt>`" | g | The only part the worker can act on is "do not set them yourself" | medium | "Do not set `CHASSIS_SESSION_ID`, `CHASSIS_TASK` or `CHASSIS_ATTEMPT` yourself." | 129 an attempt |
| F20 | worker (spike) | `hooks/templates/brief.md:38` | "The findings gate checks this form exactly: every `## Q` section" | c | It restates the format from `:37`, which the built-in findings gate enforces (`hooks/lib/spike.ts:108-213`). Judged for a standard or frontier spike worker; an economy worker may need it | medium | delete the sentence | 270 a spike attempt |
| F21 | worker | `hooks/templates/brief.md:60` | "A gate that fails only on timeouts is not a round" | b | `:50` already says to re-run a timeout once before handing back | low | delete | 82 an attempt |
| F22 | worker | `hooks/templates/brief.md:14` | "the mod recorded this attempt, sees your git commands and checks your report" | g | Mechanics; the worker's duties are set by the Rules | low | delete the clause | 77 an attempt |
| F23 | worker | `hooks/templates/brief.md:41-42` | "The mod counts them and never judges them." | g | Mechanics, said twice (Choices and Tested) | low | delete both sentences | 99 an attempt |
| F24 | worker | `hooks/templates/brief.md:5` | "Work ONLY there" | a | Capitals | low | "Work only there" | 0 |
| F25 | reviewer | `hooks/templates/review.md:25` | "Run only read-only commands: git diff, show, log and status, cat, grep, ls." | f | `:8` tells the reviewer to run `git merge-base`, which this list leaves out. A small model may refuse the step or break the rule | high | add `merge-base` to the list | -12 (adds) |
| F26 | reviewer | `hooks/templates/review.md:26` | "(about 2 minutes under a lock)" | d | The time and the lock belong to this repo's engine suite (the lock: `hooks/register.ts:11775-11784`). The template goes to every repo | high | delete the parenthesis | 31 a review |
| F27 | reviewer | `hooks/templates/review.md:44-45` with `hooks/lib/review.ts:355` | "In that last line, write attempt=... sha=... after the task" | b | Two forms of one end line. The template says "exactly", and the appended paragraph then asks for two more keys | high | put `attempt={{attempt}} sha={{sha}}` in the template's end line and drop the appended paragraph | 215 a review |
| F28 | reviewer | `hooks/templates/review.md:24` | "If the worker got something wrong, say it in a refuted row" | b | The labels at `:14` and `:18` already say what refuted and misreported rows do | medium | delete the two sentences after "no push." | 165 a review |
| F29 | reviewer | `hooks/templates/review.md:11` | "A hand-back that reports an earlier attempt's red file is not a fault" | d | Written for one incident, phrased as a general rule | low | "An earlier attempt's red file is not a fault: one proof of red holds per task." | 79 a review |
| F30 | debrief | `hooks/templates/debrief.md:4-7` | "it uses this file only when [the person's debrief command] does not exist" | g | The agent reading this file cannot act on which file was chosen (`hooks/lib/cleanstop.ts:127-128` chooses it) | high | delete the clause | 212 a debrief |
| F31 | debrief | `hooks/lib/cleanstop.ts:145` with `hooks/templates/debrief.md:49-91` | "Also add one more top-level key to the JSON you write, mod_findings" | b | The built-in prompt appends `MOD_FINDINGS_ASK`, but the template it sends already specifies `mod_findings`, with its schema and two examples | high | leave `MOD_FINDINGS_ASK` out of `builtInDebriefPrompt` only (the person's own skill still gets it, `hooks/lib/cleanstop.ts:107`) | 712 a built-in debrief |
| F32 | debrief | `hooks/templates/debrief.md:131-135` | "Append one line to `<root>/.delegation/ledger.md`" | e | No code in `hooks/` reads `.delegation/ledger.md` (searched `hooks/register.ts` and `hooks/lib/*.ts`); the mod's ledger is `.delegation/ledger.jsonl`. ⚠ Unverified: whether a person reads the file | low | delete (the owner decides; `tests/node/templates.node.mjs:131` pins it) | 259 a debrief |
| F33 | debrief | `hooks/templates/debrief.md:141` | "Write ONLY those two things" | a | A boundary in capitals; the rule stays (Q3) | low | "Write only those two things" | 0 |

The (e) check found no stale tool or option name in the tool descriptions. The waits in the verdict tool's description match the code (`hooks/lib/verdicttool.ts:15` against `:25-26`). The tier defaults in the `effort` parameter match `DEFAULT_EFFORT_BY_TIER` (`hooks/lib/tier.ts:232`). The tier-to-model words "haiku" and "opus" match the tier map (`hooks/lib/tier.ts:23-26`). The twelve surfaces in the debrief template match `MOD_SURFACES` (`hooks/lib/debriefcheck.ts:7`).

**Totals per reader** (net bytes; a finding that adds text counts as negative):

| Reader | Findings | Bytes saved |
| --- | --- | --- |
| brain | 17 (F1 to F17) | 1,538: 358 a step (F1, F2, F3, F17 at one worker), 786 constant in the tool list (F8 to F13), 394 on events (F4 to F7, F14 to F16) |
| worker | 7 (F18 to F24) | 620 an attempt (270 of it only on spike cards) |
| reviewer | 5 (F25 to F29) | 478 a review |
| debrief | 4 (F30 to F33) | 1,183 a debrief |
| all | 33 | 3,819 |

**Totals per pattern:**

| Pattern | Findings | Bytes saved |
| --- | --- | --- |
| a (shouting) | 4: F7, F12, F24, F33 | -20 |
| b (said twice) | 10: F3, F4, F8, F9, F10, F13, F21, F27, F28, F31 | 1,996 |
| c (enforced anyway) | 1: F20 | 270 |
| d (one incident) | 5: F5, F6, F11, F26, F29 | 335 |
| e (stale name) | 2: F16, F32 | 300 |
| f (contradiction) | 2: F18, F25 | -49 |
| g (mechanics) | 6: F14, F15, F19, F22, F23, F30 | 703 |
| h (unchanged every step) | 3: F1, F2, F17 | 284 |

These savings are small next to the text they come from. The brain's tool list is about 23 KB and is constant, the brief's Rules part about 6 KB, the review template 4.6 KB. The large cost is not in the bytes: it is the Delegation state section changing the system prompt (Q4).

## Q3

Text that carries a boundary or a contract. A card may reword it for plainness only if the rule stays the same.

| Text | `path:line` | What breaks without it |
| --- | --- | --- |
| Scope and forbid, and the amend lines | `hooks/templates/brief.md:40` | The verifier refutes any written path outside scope (`docs/contracts.md:30`). Without the rule and the `[[amend v=1 …]]` form (`hooks/lib/brief.ts:256`, `docs/contracts.md:149-157`), a worker that needs one more file is refuted where it could have asked |
| The report line, its fields and where it goes | `hooks/templates/brief.md:82-94` | `extractReport` (`hooks/lib/brief.ts:594`) reads the last `[[report v=1 …]]` (`docs/contracts.md:120-127`). With no report there is no verdict, only a no-report row |
| The pause line | `hooks/templates/brief.md:69` | `extractPause` (`hooks/lib/waitstate.ts:128`) tells a worker that is waiting from one that stopped; the third pause is charged (`hooks/lib/waitstate.ts:106`) |
| Commit and HOLD | `hooks/templates/brief.md:51`, `:58` | A push or merge from a worker skips the verifier. The git guard (`hooks/lib/gitguard.ts:289`, `docs/contracts.md:378-395`) refuses after the fact; the line stops the attempt beforehand |
| Spend ceiling | `hooks/templates/brief.md:62-64` | The worker gets no warning before the over-spend refusal on every call (`hooks/lib/cost.ts:160-169`, `docs/contracts.md:37`) |
| Stop rule (two rounds) | `hooks/templates/brief.md:60` | Gate-fail hand-backs move the card up a tier (`docs/contracts.md:350`). Without the rule a worker spends the ceiling on a third and fourth try |
| Red evidence and the red file | `hooks/templates/brief.md:29` | The verifier's red check refutes a missing, reused or byte-identical refused file (`tests/verifynative.test.ts:333`) |
| Spike findings format and the two flag forms | `hooks/templates/brief.md:37` | The findings gate checks this exact form; F20 removes only the restatement at `:38` |
| `choice:` and `tested:` lines | `hooks/templates/brief.md:41-42` | `CHOICE_LINE` (`hooks/lib/handback.ts:75-79`) counts choices for MOD-338; without the line the count reads "not stated" |
| The advisor rule line, word for word | `hooks/lib/advisor.ts:82-85` | `advisorRuleInBrief` matches the exact line (`hooks/lib/advisor.ts:98-103`). A reworded line reads as "no rule", so calls over the allowed number are no longer flagged (`hooks/lib/advisor.ts:92-95`) |
| `CHASSIS_*`: do not set them | `hooks/templates/brief.md:71` | The worker identity prefix (`hooks/lib/identity.ts`) is how the mod charges a worker's commands; F19 keeps this clause |
| Background commands end before the report | `hooks/templates/brief.md:68` | A command that ends after the report wakes the worker, and it sends its report again |
| The review rows and the end line with its counts | `hooks/templates/review.md:30-35`, `:44-45` | `parseReviewBlock` (`hooks/lib/review.ts:31-45`) reads the counts that set `next=`. `tests/node/templates.node.mjs:159`, `:237` pin the line. F27 moves the keys into this line and keeps the counts |
| Use refuted only when the work must change | `hooks/templates/review.md:18` | A refuted row sends the work back and costs an attempt; the small reviewer needs the bar |
| The reviewer edits nothing | `hooks/templates/review.md:24` | `reviewerGuard` (`hooks/register.ts:2054-2073`) refuses the write, but a reviewer told nothing wastes turns on refused calls |
| The reviewer's readable area | `hooks/templates/review.md:19`, `:27` | Without it, a claim about a file outside the area is labeled refuted when it should be unverifiable |
| The allowlist | `hooks/lib/allow.ts:1-8` | Code, not prompt text: every argv the mod runs with no prompt passes it. A gate command in the brief that the allowlist refuses fails at verify. No sentence may promise a command it refuses |
| `ACT_POSTURE`'s "ask only when" | `hooks/lib/compaction.ts:82` | It names the three cases the person decides: an unamendable refute, over-spend, an amend that needs approval |
| "only after the person says yes in their own words" | `hooks/lib/tree.ts:95`, `hooks/lib/land.ts:232`, `hooks/lib/landtree.ts:222` | Without it, GitHub issues are filed or closed without the person's yes. F13 keeps the `confirm` copy |
| The card tool: show the summary, dispatch on go | `hooks/lib/card.ts:87` | Without it, the brain dispatches work the person has not approved |
| The merge tool never pushes; finish stops unless `discard` | `hooks/lib/mergecmd.ts:78`, `:85` | The merge would push or delete untracked files unasked |
| The setup tool never overwrites; only the person makes a repo loose | `hooks/register.ts:11542`, `:11548` | The agreed 3.1 choice on who may loosen the rules |
| `DELEGATE_DENY` | `hooks/lib/brain.ts:207` | The refusal is what `delegateOnly deny` means |
| The report ask's "Do not redo any work" | `hooks/lib/reportask.ts:40` | A worker that is only asked for its report would otherwise start the work again |
| The debrief boundary and private sections | `hooks/templates/debrief.md:139-143`, `:15-17` | The debrief would write outside its two files, or quote a repo's private rules into a file that may be posted |
| `KEEP_VERBATIM` items (1) and (3) | `hooks/lib/compaction.ts:103` | The state and the brief and report contracts survive compaction. F5 and F6 touch only items (2) and (4) |

## Q4

**What is built and when.** On every brain model step, `prompt.compose` adds one `session`-scope section (`hooks/register.ts:12484-12500`; "once per model step of the brain", `hooks/register.ts:3236-3238`). Its snapshot is cached for 3 s (`hooks/register.ts:3240`, `:3394-3402`). The section is header + posture lines + state lines (`hooks/lib/compaction.ts:157-169`). The advisor line is always in the posture list (`hooks/register.ts:12492`), so the section is sent even when nothing runs (`hooks/lib/compaction.ts:165-166`). The engine puts every `shared` section before the cache boundary and every `session` section after it (`plugin-authoring/types/claude-code.d.ts:11753-11773`). An added section is `session` (`plugin-authoring/types/claude-code.d.ts:11797-11800`).

**Sizes**, rendered from the code with `composeSection` (Opus brain, wakes off and `delegateOnly` warn, the defaults: `hooks/lib/configtable.ts:62-63`). Verdict lines are 5 of 113 bytes each, a typical length.

| State | Lines | Bytes | Tokens (bytes / 4) | Fable brain |
| --- | --- | --- | --- | --- |
| Nothing running, fresh session | 3 | 354 | about 90 | 381 |
| Nothing running, 5 recent verdicts | 7 | 921 | about 230 | 948 |
| One worker running | 9 | 1,205 | about 300 | 1,232 |
| Two workers running, one review owed | 12 | 1,593 | about 400 | 1,620 |

⚠ Unverified: the bytes-to-tokens ratio of 4. No tokenizer was run; the token column is an estimate only.

**Reminders cost nothing per step.** Each is appended once, as a user row at the end of the conversation (`hooks/lib/hosthelp.ts:6-16`). After that it is history, read from the cache at later steps. At most one of the four limited reminders shows per turn (`hooks/lib/reminders.ts:39-44`). The ones that reach the brain are 107 to about 250 bytes each (Q1 row 23).

**What is constant and what changes.**

- Constant across steps while the state holds: the header (38), the advisor line (282, or 101 on Fable) and, on Fable, `PREMIUM_POSTURE` (207). That is 320 to 346 bytes.
- Toggles with the state: `VERDICT_POSTURE` (195) while a worker runs or awaits its verdict, and `ACT_POSTURE` (272) while a ready, respawn or review row is owed (`hooks/lib/compaction.ts:159-161`).
- Changes on events: running lines (on a spawn or hand-back), owed, `ready:` and queued lines, and verdict history (on each verdict, `hooks/lib/compaction.ts:115-131`).
- Changes inside one worker's run, with no event the brain acts on: the step suffix (`hooks/lib/compaction.ts:116`, `hooks/lib/steps.ts:45-71`). It moves from started to red saved, building, gate run n, committed and waiting.

The section is one block, so it is constant only as a whole. A change anywhere in it changes the system prompt from that section on. The engine types say, for the related `prompt.section` hook, that a changed answer "rewrit[es] the cache from the system prompt on" (`plugin-authoring/types/claude-code.d.ts:12588-12596`). The API caches a prefix in the order tools, system, messages (https://docs.claude.com/en/docs/build-with-claude/prompt-caching). So a changed section makes the next request write the whole conversation after it to the cache again, rather than read it.

⚠ Unverified: that `prompt.compose`'s `session` section sits ahead of the conversation in the request, and that a change to it rewrites the conversation's cache. The types say this for `prompt.section` and say the boundary sits between `shared` and `session`. Neither says where the messages go. The prompt-caching page was not fetched in this run (the card bars network calls), so its prefix order is cited from the page's known content, not read today.

**What a change would cost if it does rewrite.** Opus 5.5 input is $4 per million tokens, a cache write 1.25 times input and a cache read $0.20 (`docs/spend.md:84-87`); the mod prices the brain's cache writes at the 1-hour rate (`docs/internals.md:104`). At a 150K-token context, one rewrite costs about 150K × ($5 − $0.20) / 1M ≈ $0.72 at the 1.25 rate, more at the 1-hour rate. A whole 1,593-byte section read from cache costs about $0.0001. So the section's size hardly matters; how often it changes does. One worker's run alone changes the step suffix about five times, and each spawn, hand-back and verdict changes it again. ⚠ Unverified: how many brain steps actually fall between two changes. No ledger field counts section changes. The brain's record keeps `tokens.cacheWrite` and, per model pair, `ctx` and `steps` (`hooks/lib/brain.ts:29`, `:64-65`), which a trial can compare.

## Q5

The ten proposals with the largest saving or the highest risk, and the evidence that would show harm before the change ships.

| Proposal | Why it is on this list | Evidence to watch |
| --- | --- | --- |
| F17: the step suffix out of the section (and any later move of the state out of the system prompt) | Largest possible saving (Q4); unmeasured | Ledger: the brain's `tokens.cacheWrite` per step, and `byPair` `ctx / steps` (`hooks/lib/brain.ts:64-65`), before and after. Tests: `tests/compaction.test.ts:37` pins the history line form. Replay: a session that runs two standard cards at once, with and without the change |
| F31: the second `mod_findings` ask out of the built-in debrief prompt | Largest single cut (712) | `tests/debriefcheck.test.ts:37` checks that the ask lists every surface (it stays for the person's skill). Field: the count of `mod_findings` in each `.findings.json`, before and after. Replay: one built-in debrief of a saved window |
| F20: the findings-gate restatement out of the spike brief | 270 an attempt; the gate is unforgiving | Ledger: findings-gate refutes on spike cards (verdict rows whose failed claim is the findings gate). Tests: `tests/node/spikecard.node.mjs:121`, `tests/harness.ts:168` pin the sentence. Replay: one spike card on an economy and one on a standard worker |
| F27: one review end line | A change to the review contract | Tests: `tests/node/templates.node.mjs:159`, `:237`. Field: reviews matched by attempt and sha, against those matched by the orphan path (`hooks/register.ts:11861-11864`). Replay: a reviewed standard card |
| F2: the shorter advisor line | Sent at every step | Ledger: `advisor-cue` rows (`hooks/lib/advisor.ts:123-132`) and the advisor calls on verdict rows (`hooks/lib/advisor.ts:65-66`). Test: `tests/node/advisor.node.mjs:124-128` pins both lines. The brain-seat trial's checkpoint counts follow-through |
| F28: the repeated refuted/misreported rule out of the review | Small reviewer; a false refute costs an attempt | Ledger: review rows' `refuted=` counts, and refutes later judged consistent at the same sha. Test: `tests/hooks4-review.test.ts:19`. Replay: a reviewed economy-tier card |
| F3 and F4: the verdict rule said once | The brain may end a hand-back turn without the verdict call | Ledger: `noVerifierRunning` answers and verdicts posted after the turn (`hooks/lib/verdicttool.ts:60-61`). The `reportAsk`, `spendWarn` and other reminder outcome rows (`hooks/lib/reminders.ts:163-165`) show the pattern for other rules. Replay: one background standard card with wakes off |
| F19: the `CHASSIS_*` line cut to the instruction | A worker might set the variables itself | Test: `tests/node/templates.node.mjs:54` pins `already exports`. Field: a debug line from `withIdentity` (`hooks/register.ts:11734-11742`) showing a command that already carries the prefix. Replay: one auto-mode and one default-mode worker |
| F5 and F6: the compaction items | The text every compaction reads | Tests: `tests/compaction.test.ts:85` pins the whole `KEEP_VERBATIM`, `tests/background.test.ts:421` its start. Field: `brainCompacted` counts (`hooks/register.ts:12475`). Replay: a forced compaction mid-card, then check that the state and the contracts survive |
| F8 to F13: duplicates out of the `card` and `tree` tools | 786 bytes constant | Tests: `tests/card.test.ts:159`, `tests/resources.test.ts:266` pin the card description. Ledger: cards refused for a missing `tier_reason` (`hooks/lib/tier.ts:68-71`) and forbid collisions, before and after. Replay: write three cards from one plan, with and without the change |

## Q6

Verdict: adapt

The high-confidence findings the code proves are few and small: duplicates, two contradictions and stale or incident text. Together they save under 4 KB across four readers (Q2 totals), and the per-step share is about 360 bytes, roughly 90 tokens (Q2, Q4). Code proves the contradictions and stale names: `hooks/templates/review.md:8` against `:25`; `hooks/templates/brief.md:36` against a card that bars network; `hooks/lib/compaction.ts:103` naming one person; `hooks/templates/review.md:26` describing this repo's own suite. Cutting those needs no trial.

Every other cut rests on an inference that a reader no longer needs the sentence. No ledger field or test backs that, and several readers are small models (`hooks/lib/tier.ts:102-106`). Those cuts are held. The one lever large enough to measure, how often the section changes the cached system prompt (Q4), needs a count before any card changes the text.

So: card the contradictions and stale names now, and hold the rest for a measured trial. Adopt would cut sentences on inference alone. Skip would leave a contradiction in front of the small reviewer and a person's name in every adopter's compaction.

## Decisions this implies

- Card 1, reviewer: fix the review template's contradictions and stale text: F25 (`merge-base` in the read-only list), F26 (drop "about 2 minutes under a lock") and F27 (one end line carrying attempt and sha, with `tests/node/templates.node.mjs:159` and `:237` in scope). Saves 234 bytes a review; risk medium (F27 touches the review contract).
- Card 2, brain (compaction and drive row): F5 and F6 (drop the release-recipe item and the person's name from `KEEP_VERBATIM`, with `tests/compaction.test.ts:85` in scope), and F16 (the docs path in the drive warning, with `tests/drive.test.ts:155` and `:158` in scope). Saves 69 bytes a compaction and 41 a warning; risk low.
- Card 3, worker: F18, the spike line's web permission yields to the card. Adds 37 bytes a spike attempt; risk low (with `tests/harness.ts:166` in scope).
- Card 4, debrief: F30, the clause about which debrief file wins. Saves 212 bytes a debrief; risk low. F32 (`ledger.md`) goes to the owner as a question in the same card, not as a cut.
- Card 5, brain (measure only): a ledger field that counts the Delegation state section's distinct texts per brain turn, next to the brain's `cacheWrite`. This is the evidence F17, F1, F2 and F3 wait on. Saves 0 bytes; risk low.
- Card 6, brain (after card 5 reports): the per-step thinning F1, F2, F3 and F17. Saves about 358 bytes a step and some cache rewrites; risk medium.
- Card 7, brain (held to the trial): the tool-description duplicates F8 to F13 and F4, F14, F15. Saves 786 bytes in the constant tool list and 284 on events; risk low.
- Card 8, worker (held to the trial, replayed on an economy and a standard worker): F19 to F23. Saves about 657 bytes an attempt; risk medium.
- Card 9, reviewer (held to the trial): F28 and F29. Saves 244 bytes a review; risk medium.
- Card 10, debrief (held to the trial): F31. Saves 712 bytes a built-in debrief; risk low.
