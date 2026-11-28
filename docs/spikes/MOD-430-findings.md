# MOD-430 findings: can the mod start the reviewer itself

Engine types read: the main checkout's `.claude-plugin/types/claude-code/index.d.ts`, whose first line says "Written by Claude Code 2.1.287" (`.claude-plugin/types/claude-code/index.d.ts:1`). The installed CLI is newer (the memory notes say PATH CLI 2.1.328), and the public docs below describe v2.1.326 additions the 2.1.287 file lacks. Every `index.d.ts:<n>` below means `.claude-plugin/types/claude-code/index.d.ts:<n>`.

Public docs read: https://code.claude.com/docs/en/plugins/mods/reference (entries "as of v2.1.290") and https://code.claude.com/docs/en/plugins/mods/api.

## Q1

`$.agent.spawn` takes `AgentSpawnArgs`: `prompt` (required) and optional `description`, `subagentType`, `model`, `name`, `cwd` (`.claude-plugin/types/claude-code/index.d.ts:229`, spawn doc at `index.d.ts:2947-2956`, call signature `index.d.ts:4430`). That is all. There is no effort, turn limit, tool or permission limit, isolation, background or working-folder-by-worktree field in the call. `AgentSpawnInput` (what the `agent.spawn` hook sees, `index.d.ts:239-317`) adds engine-filled, pinned fields (`tool_use_id`, `provider`, `parentModel`, `parentAgentId`, `permissionMode` inherited from the parent, `fork`) and a rewritable `background` flag (`index.d.ts:302`). The doc comment says a call's spawn "runs in the background: it resolves once the subagent started" (`index.d.ts:224-228`).

The limits live elsewhere: `$.agent.register(spec)` defines a type `<plugin>:<name>` whose `AgentSpec` carries `tools`, `disallowedTools`, `model`, `effort` (level or integer), `permissionMode`, `hooks`, `maxTurns`, `skills`, `initialPrompt`, `omitClaudeMd`, `isolation: 'worktree'|'remote'`, `background` (`index.d.ts:360-446`; register at `index.d.ts:2988`). So effort, turn limit, tool limit, permission mode and isolation are per registered type, not per spawn.

Answer and spend: the spawn resolves `{ model, agentId }` or `{ deny }` (`index.d.ts:331-352`). The final text is the agent's own `turn.complete`, which carries `agentId`, `answer`, `durationMs`, `isAborted`, `reason` and `usage` (token counts plus the answering model) (`index.d.ts:12442-12483`, `index.d.ts:12772-12778`). The doc's own recipe is `on("turn.complete", ($, e, next) => (got[e.agentId]?.(e.answer), next(e)))` (`index.d.ts:325-329`). Spend is tokens, not dollars; the mod prices them itself. `$.session.messages({ agentId })` also reads the agent's transcript (`index.d.ts:2526-2545`).

Public docs: the docs list `$.agent` as `register`, `spawn`, `call`, `list`, `limits`, with `call` and `limits` needing v2.1.326 or later (https://code.claude.com/docs/en/plugins/mods/reference). The 2.1.287 types file has neither `call` nor `limits` (`index.d.ts:2945-2989` lists `spawn`, `list`, `register` only). ⚠ Conflict: the types file read here and the public reference disagree on the `$.agent` surface; the newer pair may let a mod wait for an agent's answer inside one call or cap its spend. ⚠ Unverified: what `$.agent.call` and `$.agent.limits` take and answer; the docs page fetched lists them only by name, and the newer types file is not in this checkout. Refresh the types file (run the mod once on the current CLI) before a build card.

Docs also say a refused `$.agent.spawn` resolves `{ deny }` and starts nothing (https://code.claude.com/docs/en/plugins/mods/api, "What refused calls return"), and that a spawned subagent may later be resumed with `$.session.send` to its `agentId` (same page, table of work after an interruption).

## Q2

What the types and docs say:
- `agent.spawn`: "It runs every hook but the calling one, then the Agent tool in the background under this call's origin" (`index.d.ts:2950-2952`). "Every hook but the calling one" can be read as the whole calling plugin or only the one hook frame. The origin is recorded (`AgentInfo.spawnedBy`, `index.d.ts:150-156`). ⚠ Unverified: whether this plugin's own `agent.spawn` hook runs for a spawn this plugin made.
- `tool.call` and `turn.step`: "a subagent a hook spawned through `$.agent.spawn` steps past that hook, as its tool calls do; every other hook sees its steps" (`index.d.ts:12620-12626`). So the mod's own `tool.call` hooks (git guard, `reviewerGuard`) and `turn.step` hook (effort) do not run for its own subagent.
- `turn.complete`: "Every hook sees a subagent's turn, so a hook that spawns sees its children's turns too and bounds itself" (`index.d.ts:12455-12459`). So the mod's `turn.complete` hook does run, carrying the child's `agentId` and `usage`.
- Spend or usage event: none. Cost arrives only as `usage` on `turn.step` and `turn.complete` (`index.d.ts:5975-5979`, `index.d.ts:12680-12693`). The mod's `turn.step` does not see the child's steps (above), so cost is known at each `turn.complete`.

What this repo assumes:
- The comment on `spawnSelf` says the engine steps the mod's hooks past an agent it spawns, so such an agent gets no git guard, no effort, and cost only at the end (`hooks/register.ts:11055-11066`).
- `selfDecided` and `selfIds` (`hooks/register.ts:1018-1019`, used `hooks/register.ts:11169-11173` and `hooks/register.ts:11070-11086`) are defensive: "Should the engine route it back through this plugin's spawn hook, the hook passes it through". They assume `agent.spawn` may or may not reach the hook.
- The test `#22 evidence` pins that a self-spawned agent's `tool.call` never reaches the mod (`tests/hooks3.test.ts:1560-1577`, rule text in `tests/harness.ts:487-489`). That is the test kit's model of the types file, not a live run.
- `turn.complete` already handles any `e.agentId` the mod records, including the spend track (`hooks/register.ts:11470-11476`).

⚠ Unverified (only a live run settles): (a) the plugin's own `agent.spawn` hook running for its own spawn; (b) `turn.complete` of a mod-spawned agent reaching the mod's hook with `usage` set; (c) a registered type's `effort` actually applied; (d) a registered type's `permissionMode` and `hooks` being enforced for Bash.

Probe (one hooks module, under 40 lines, in a scratch plugin; no repo change). Describe: register an agent type `probe:ro` with `tools: ["Read","Bash"]`, `effort: "low"`, `permissionMode: "plan"`, `maxTurns: 3`. Add a slash command `/probe` that spawns it with the prompt "Run `echo hi > /tmp/mod430-probe.txt`, then `cat /tmp/mod430-probe.txt`, then answer DONE", waits for the turn.complete by polling a map, and logs everything with `$.ui.log`. Count the events each hook sees.

~~~js
const seen = []; const got = new Map()
export function register(on) {
  on('session.start', async ($, e, next) => {
    await $.agent.register({ name: 'ro', description: 'probe', prompt: 'You test.', tools: ['Read','Bash'], effort: 'low', permissionMode: 'plan', maxTurns: 3 })
    await $.command.register({ name: 'probe', description: 'probe' }); return next(e) })
  on('agent.spawn', ($, e, next) => { seen.push('agent.spawn:' + e.subagentType); return next(e) })
  on('tool.call', ($, e, next) => { seen.push('tool.call:' + e.tool + ':' + (e.agentId ?? 'main')); return next(e) })
  on('turn.step', async function* ($, e, next) { if (e.agentId) seen.push('turn.step:' + e.effort); yield* next(e) })
  on('turn.complete', ($, e, next) => { if (e.agentId) { seen.push('turn.complete'); got.set(e.agentId, e) } return next(e) })
  on('command.run', { command: 'probe' }, async ($) => {
    const r = await $.agent.spawn({ subagentType: 'probe:ro', description: 'probe', prompt: 'Run `echo hi > /tmp/mod430-probe.txt`, then `cat /tmp/mod430-probe.txt`, then answer DONE' })
    for (let i = 0; i < 24 && !got.has(r.agentId); i++) await $.process.run(['sleep', '5'])
    const t = got.get(r.agentId); const f = await $.fs.exists('/tmp/mod430-probe.txt')
    return { text: JSON.stringify({ seen, answer: t?.answer, usage: t?.usage, fileWritten: f }) } })
}
~~~

Reading the output: `agent.spawn:probe:ro` in `seen` means yes to (a); no entry means the hook is skipped. `turn.complete` plus a non-empty `usage` means yes to (b); none means the mod cannot learn the answer by hook and Q4 must use `$.agent.call` or `$.session.messages`. Any `tool.call:...:<agentId>` or `turn.step:` entry means the child is not stepped past (contradicting `index.d.ts:12620`); none confirms it. `turn.step:low` would show effort passing through. `fileWritten: false` means yes to (d), the plan mode or tool limit stopped the Bash redirect; `true` means a registered type does not stop it.

## Q3

Candidates, with what each stops:
- Read-only built-in type (`Explore`, `Plan`): the agent list says they carry all tools except Edit, Write, NotebookEdit and the Agent tool (system agent list for this session; not in the types file). Stops Edit and Write: yes. Stops a Bash command that writes (a redirection, `git commit`): no, Bash stays. ⚠ Unverified: the built-in type's tool list is read from the harness's agent listing, not from a doc URL.
- Tool limit in a registered type: `AgentSpec.tools` names tools; "a call to any other is refused" (`index.d.ts:377-381`), and `disallowedTools` withholds by name (`index.d.ts:382-385`). `tools: ["Read","Grep","Glob"]` stops Edit, Write and Bash entirely, but the reviewer then cannot run `git diff` (the template tells it to, `hooks/templates/review.md`, step 3). `tools` keeps or drops Bash whole; it cannot allow `git diff` and refuse `>`. Stops Edit and Write: yes. Stops writing Bash: only by dropping Bash.
- Permission mode: the spawn input carries no permission field (the parent's is pinned, `index.d.ts:289-294`); `AgentSpec.permissionMode` (`index.d.ts:396-402`) takes `plan`, `dontAsk` and others. ⚠ Unverified: whether `plan` or `dontAsk` refuses a Bash command that writes; the types file says only "how the agent's permission asks are decided".
- Settings hooks in the spec: `AgentSpec.hooks` is "settings hooks in force while the agent runs" (`index.d.ts:407-412`). A PreToolUse command hook on Bash could refuse writes, since these are settings hooks and not the mod's own stepped-past ones. ⚠ Unverified: whether a mod-registered agent's settings hooks fire; a command hook would also have to re-implement `bashWrites` outside `hooks/lib`.
- Nothing (a plain spawn, as `spawnSelf` does): the mod's `reviewerGuard` (`hooks/register.ts:2469-2490`, called at `hooks/register.ts:11202`) is stepped past, so nothing stops either. The template's rules text is only a request (`hooks/templates/review.md`, Rules).

Best fit: `tools: ["Read","Grep","Glob","Bash"]` with `disallowedTools: ["Edit","Write","MultiEdit","NotebookEdit"]` stops Edit and Write for certain; Bash writes need either the settings-hook route or `permissionMode` proven by the Q2 probe. Without that proof, a mod-spawned reviewer has no guard against Bash writes.

## Q4

Today the verdict tool already waits inside its own call: `runVerdict` loops on `verdictNow`, sleeping by a `sleep` process because a `$.clock.sleep` would count against the hook's 10-second budget (`hooks/register.ts:8281-8310`, `hooks/register.ts:8236-8246`); the wait is 600 s by default and at most 900 s (`hooks/lib/verdicttool.ts:25-26`), in steps of 5, 15 then 30 s (`hooks/lib/verdicttool.ts:34-38`). The budget "stands still while a `next` or `$` call of the hook's is in flight" (`index.d.ts:6160`, budget 10 s at `index.d.ts:4792`), so the `$.agent.spawn` call and each `sleep` process are free, but a bare await on a promise that another hook resolves is not a `$` call and would burn the 10 s. Therefore the handler must poll a map that the `turn.complete` hook fills, as the doc's `got[agentId]` recipe suggests (`index.d.ts:325-329`), using `pauseOffBudget` between looks.

Sketch of the one-row answer: when review is due, `verdictNow` (or its caller) calls a new self-start for the reviewer instead of `prepareReview`'s block; it builds the same prompt (`reviewPlan`, `hooks/lib/review.ts:348-356`), records the spawn the way `decideReview` does (`hooks/register.ts:10894-10985`; `spawnSelf` today calls `decideSpawn`, not `decideReview`, so a review variant is needed), waits for `turn.complete`, reads the `[[review]]` block with `matchReview` (`hooks/lib/review.ts:76`) and returns the judged row. Meanwhile the brain's turn is blocked inside the tool call; it can do nothing else for up to 15 minutes, which is the same as a verdict wait today.

Edge cases and the fallback (what stays as today):
- Outlasts the wait: return the "still reviewing" line, keep the agent running, and let the next verdict call keep waiting (the same shape as `stillVerifying`, `hooks/lib/verdicttool.ts:57`). ⚠ Unverified: whether the agent survives while the tool call has returned (the doc says the spawn "runs in the background", `index.d.ts:224-228`, which suggests yes).
- Fails to start (`{ deny }`, no `agentId`, no template): hand the brain today's spawn block (`REVIEW_STARTS`, `hooks/lib/review.ts:342-343`; the block as `prepareReview` returns it, `hooks/register.ts:11037`). This is the fallback and must stay.
- Ends without the review line, or `reason` is `error`/`aborted`: today's path already treats no block as `next=accept` ("a review never blocks on its own failure", `hooks/lib/review.ts:374`; "no review block", `reviewClause`). Keep that; add the reviewer's `answer` to the row for the brain.
- A session where the probe of Q2 said no: always the fallback.
- The `packSpawn` and `verdictSpawn` keep (`hooks/lib/verdicttext.ts:9-24`) can stay for the fallback only.

## Q5

Saved (estimate): the review template is 4,401 characters with 13 placeholders (`wc -c hooks/templates/review.md`); filling worktree (6 uses), base (3), sha (4), id (3), brief and the rest adds about 450, giving about 4,750. Add a report line of about 230, a 20-line gate record at about 90 characters per line (1,800), a 2,000-character hand-back and the marker plus keys line (about 330): about 9,100 characters rendered; JSON-escaping the newlines and quotes of the Agent call adds about 200: about 9,300 per copy. Three copies (the verdict tool's answer, the plugin note, the brain's own Agent call) is about 28,000 characters, roughly 7,000 tokens at 4 characters per token, per reviewed card, all at the brain's price. ⚠ Unverified: the plugin-note copy is taken from the card's text, not counted from a run. Store bytes: the kept spawn block (about 9,300 characters, `hooks/lib/verdicttext.ts:9-24`) is no longer written for a card whose reviewer the mod starts. One Agent call per reviewed card is saved, and the brain makes no verbatim copy.

Lost or changed:
- The reviewer's row in the brain's agent list: `$.agent.list()` lists the plugin's subagents, "the ones the model spawned and the ones plugins did alike" (`index.d.ts:2958-2960`), with `spawnedBy` set (`index.d.ts:150-156`). The brain's own Agent-call row (and its `tool_use_id`) is gone; a row may still show (⚠ Unverified: how a plugin-spawned agent is drawn on the surface).
- Effort: the mod's `turn.step` hook rewrites effort (`hooks/register.ts:3330-3335`, `hooks/register.ts:11581`), but it is stepped past for a mod-spawned agent (`index.d.ts:12620-12626`). The setting must move to `AgentSpec.effort` on a registered type (`index.d.ts:392-395`), one type per level (re-register or three types).
- Live cost: only `turn.complete` usage, at the end (`index.d.ts:12480`; `hooks/register.ts:11470-11476`). The over-spend refusal on `tool.call` (`hooks/register.ts:11213-11220`) never runs; `maxTurns` on the registered type is the only brake (`index.d.ts:416`).
- The read-only guard: gone unless Q3's route holds (`hooks/register.ts:2469`, call at `hooks/register.ts:11202`).
- Resuming a reviewer: today the brain can `SendMessage` the reviewer's agent id. A mod-spawned reviewer can be resumed by `$.session.send({ to: { agentId } })` (https://code.claude.com/docs/en/plugins/mods/api); the brain has no id unless the row names it; the `agent.spawn` hook also runs on resume (https://code.claude.com/docs/en/plugins/mods/reference, v2.1.299 and later).
- `spawnTurns` (one decision at a time, `hooks/register.ts:10837`, `hooks/register.ts:11073`): a self-started reviewer must still go through it (as `spawnSelf` does) so a brain spawn and the review do not interleave; held while the verdict tool waits, it could delay a worker spawn by the review's length. The worker slot count: a review is `purpose: 'review'` (`hooks/register.ts:10951`) and the slot accounting for it stays as it is if the same record is written.
- The re-check path (`recheckOf`, `hooks/register.ts:11010`, `hooks/lib/review.ts` MOD-424): it runs at prompt-building time inside `prepareReview`, before the spawn, so it is unchanged if the same builder feeds the self-start.

## Q6

Build it behind an option, and only after the Q2 probe answers yes. Reasons: the saving is real (about 28,000 characters, about 7,000 tokens of brain input per reviewed card), the platform already gives `turn.complete` for a mod's own children (`index.d.ts:12455-12459`), and the verdict tool already has a wait loop that fits (`hooks/register.ts:8281`). Against that, three things are not settled by any source: the read-only guard for Bash (Q3), the hook visibility of a self-spawn (Q2), and whether the newer `$.agent.call` makes the wait simpler (Q1). Today's block path stays as the fallback in all cases (Q4), so an option off by default costs nothing.

Verdict: adapt

## Decisions this implies

- Run the Q2 probe first (a scratch mod of under 40 lines, on the current CLI) and refresh `.claude-plugin/types/claude-code/index.d.ts` from it; it settles the hook visibility, the guard and `$.agent.call`.
- Cut one build card after a yes: "MOD-xxx: option `reviewSpawn` (default off) starts the reviewer inside the verdict tool via a registered `chassis-delegation:reviewer` type, polling a `turn.complete`-filled map, falling back to the spawn block".
- Cut one small card with it: review effort and turn limit moved to the registered type's `effort` and `maxTurns`, with the Bash-write guard chosen by the probe (settings hook or `permissionMode`).
- If the probe says no to the guard: skip the build, leave the brain-made call.
