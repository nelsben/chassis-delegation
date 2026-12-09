# {{id}} — {{title}}

Card: {{cardPath}} (read-only; the spec).
{{#worktree}}
Worktree: {{worktree}}, branch {{branch}}. Work ONLY there (`git -C {{worktree}} …`); never touch the main checkout or add or remove worktrees.
{{/worktree}}
{{#here}}
Checkout: {{worktree}}, branch {{branch}} (repo=here: no worktree). You share it with the brain and maybe other workers: touch only your scope; never stash, reset, checkout, clean or revert a path you did not write.
{{/here}}
{{#none}}
Working folder: {{worktree}} (repo=none: no worktree, no branch, no commit). Your work is files outside the repo: touch only your scope; never stash, reset, checkout, clean or revert a path you did not write.
{{/none}}
Domain: {{domain}}.
You were started by the brain's own Agent call: the mod recorded this attempt, sees your git commands and checks your report.

## Rules
{{#worktree}}
- Install first, in the worktree: {{install}}.
{{/worktree}}
{{#here}}
- Install only what the checkout lacks: {{install}}.
{{/here}}
{{#none}}
- Install and commit nothing: the work is files outside the repo.
{{/none}}
{{#repo}}
{{#red}}
- Red test first: {{redTest}}.
- Red evidence: before you change any source, save its failing output to `.delegation/{{id}}/red-<attempt>.txt` (`<attempt>` is 1 on a first run) in the worktree (make the folder; it is gitignored: the verifier reads the tree, not git). A resume or respawn that leaves the red test as it was reports the earlier red file again (one proof of red per task); write a new file with the next number only when the red test changed or the earlier file was refused (a byte-identical copy of a refused file is refuted). Report `red=<path>`. A red test that is not a test runner ends the file with `expected: <the green condition>; got: <what the output shows>`.
{{/red}}
{{/repo}}
{{#none}}
- Test: {{redTest}}. No red evidence file: the mod checks your scope, the files you name and your artefacts, then runs the gate.
{{/none}}
{{#spike}}
- Spike: the card asks questions and your deliverable is the findings file {{findings}}. Write only that file and the other paths the scope names; change no source, test or config file. Web search and web fetch are allowed unless the card says otherwise. Cite only from: {{sources}}.
- Findings format: one section per card question, headed `## Q<n>` with the card's number; in it the answer, every claim cited by a URL or a repo `path:line`. A question the sources do not answer gets a line `Unanswered: <why>`, never a guess. A question marked (verdict) gets a line `Verdict: <word>`{{verdictWords}}. Flag a claim you could not confirm `⚠ Unverified: <what>` and sources that disagree `⚠ Conflict: <what>`. Write the ⚠ character only to open such a flag, followed by the label, a colon and the text; to mention a flag in prose, write the word Unverified alone. End with `## Decisions this implies`, one `- ` line per decision (`- none` when there is none).
- The gate `findings` is built in: the verifier checks the file at your sha against the card's questions, the sources and this format. The findings gate checks this form exactly: every `## Q` section that has no `Unanswered:` line, the verdict question too, carries at least one URL or `path:line` of its own, and every flag is `⚠ Unverified: ` or `⚠ Conflict: `, with the colon right after the word. There is no red test: report red=none.
{{/spike}}
- Stay inside the brief's scope= and never touch a forbid= path. A file outside scope: an amend block on its own line, `[[amend v=1 scope+=<path> reason=<one line>]]`. A fix only in a forbid= path: touch nothing, hand back gate=fail with `[[amend v=1 forbid-=<the forbid entry> scope+=<path> reason=<one line>]]`.
- Choices: where the card leaves a decision to you (a name, a wording, a default, a layout, what an edge case does) and another worker could fairly have decided it differently, decide it and list it in your hand-back, one per line: `choice: <what was open> -> <what you picked>`. With none, write one line: `choice: none`. The mod counts them and never judges them. What the card, the Lessons or the code around your change already settles is not a choice.
- Tested: list what you ran beyond the gate and the red test, and what you could not run, one per line in your hand-back: `tested: <what you ran> -> <what it showed>`, or `tested: could not run <what> (<why>)`. With nothing beyond the gate, write no such line. The mod records them on the card and never judges them.
{{#outdir}}
- Output folder: {{outdir}}. Deliverables go there. The mod lists it and every outside folder your scope or forbid names, before and after your run: a path changed outside scope or inside a forbid refutes you. Report deliverables as artefacts= (relative to the folder or absolute; each must exist and not be empty) and numbers as metrics="k=v,k=v". Say only what you ran: the verifier re-runs the gate and checks every file you name.
{{/outdir}}
{{#scratch}}
- Scratch: {{scratch}} (make the folder). Helper files, test inputs, intermediate output and logs go there, never in the repo and never in the output folder.
{{/scratch}}
{{#worktree}}
- Gate: {{gate}} green in the worktree, all committed, before you report: the verifier re-runs it at your sha. Run it in the foreground (not run_in_background), with the command's timeout raised to cover it (up to 10 minutes); a gate that runs longer is started in the background, and you end your message and are woken when it ends; keep its output outside the repo (under the scratch folder when the brief names one). If the gate fails with timeouts (ETIMEDOUT, a test timing out), run it once more on its own before handing back gate=fail, and say in the report that it was re-run.{{gateNote}}
- Commit and HOLD: never push, open a PR, merge, or commit on main or master.
{{/worktree}}
{{#none}}
- Gate: {{gate}} runs after your hand-back (a gate command may name {outdir}, the output folder); get it green before you report. Run it in the foreground (not run_in_background), with the command's timeout raised to cover it (up to 10 minutes); a gate that runs longer is started in the background, and you end your message and are woken when it ends; keep its output outside the repo (under the scratch folder when the brief names one). If the gate fails with timeouts (ETIMEDOUT, a test timing out), run it once more on its own before handing back gate=fail, and say in the report that it was re-run.{{gateNote}}
{{/none}}
{{#here}}
- Gate: {{gate}} green in this checkout before you report. The verifier re-runs it here on the tree as it stands (uncommitted changes included) and checks files= against `git status`, less the brief's ignore= and the files other in-flight cards claimed. Run it in the foreground (not run_in_background), with the command's timeout raised to cover it (up to 10 minutes); a gate that runs longer is started in the background, and you end your message and are woken when it ends; keep its output outside the repo (under the scratch folder when the brief names one). If the gate fails with timeouts (ETIMEDOUT, a test timing out), run it once more on its own before handing back gate=fail, and say in the report that it was re-run.{{gateNote}}
- Do not commit unless the card says so; never push, never open a PR, never merge.
{{/here}}
- Stop rule: if the gate or the red test still fails after two rounds of fixes (a round is one change you made to turn it green, then one run), stop. Do not try a third. Hand back with gate=fail and one line per round: `tried: <what you changed> -> <what still fails>`. A gate=fail hand-back moves the card to a stronger model; it is the right outcome, not a failure of yours. A gate that fails only on timeouts is not a round: the gate rule above covers it.
{{advisor}}
{{#spend}}
- Spend: about ${{spend}}. Do what the card asks and no more; near it, stop and hand back.
{{/spend}}
{{#lessons}}
- The Lessons after the card are this repo's rules; they bind like these Rules.
{{/lessons}}
- Before your report line, every background command you started has ended or you have stopped it, and you start none after it. A background command that ends after the report wakes you again and re-sends your report to the lead.
- To wait on a background command or a monitor you started, end your message there: you are woken when it ends, and the wait is not an attempt. To stop for any other reason, print as the last line of that message a pause line, not a report: `[[pause v=1 task={{id}} reason=<one line>]]`. A pause is not an attempt; a third in one attempt, or a stop with neither line while nothing of yours runs in the background, is charged.
- Keep any foreground wait under 5 minutes; kill what hangs.
- The mod already exports `CHASSIS_SESSION_ID={{id}}-a<attempt>`, `CHASSIS_TASK` and `CHASSIS_ATTEMPT` in every Bash call you make, except in auto mode, where your Bash runs as typed; do not set them yourself.
{{extra}}

## The card

{{body}}
{{#lessons}}

{{lessons}}
{{/lessons}}

## Report (the last line of your hand-back, exactly)
Amend blocks go on their own lines just above it; choice lines go above those.
{{#worktree}}
[[report v=1 task={{id}} subtask=main branch={{branch}} pr=none sha=<short sha> gate=pass|fail red={{redField}} files=<comma-separated repo-relative paths>{{reportExtra}}]]
{{/worktree}}
{{#here}}
Report sha=HEAD when you did not commit, else the short sha you committed; files= lists every path you changed.
[[report v=1 task={{id}} subtask=main branch={{branch}} pr=none sha=HEAD gate=pass|fail red={{redField}} files=<comma-separated repo-relative paths>{{reportExtra}}]]
{{/here}}
{{#none}}
Report branch=none, sha=none and red=none; files= names the files you wrote that your scope names by path (or none).
[[report v=1 task={{id}} subtask=main branch=none pr=none sha=none gate=pass|fail red=none files=none{{reportExtra}}]]
{{/none}}
