import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, usage, agentResult, sessionStart, commandInput, composeInput, brainSpawn, spawnCallOf, workerCall, stepInput, STEPPED_PAST, ROOT, SCRATCH, type RunAnswer, type SpawnCall } from './harness'
import { records, argvs, delivered, resultText, MB, nativeRun } from './hookskit'
import { FIXTURE_CARD, FIXTURE_CARD_NAME } from './fixtures/sample-card'

// MOD-550: the repo file that names modResume, the one switch of the mod's own resume
const MOD_RESUME = { [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ early: ['modResume'] }) }

describe('MOD-12 (#22): the brain spawns, the mod shapes', () => {
  const TOOL = 'mcp__chassis-delegation__dispatch'
  const BRIEF = `${SCRATCH}/briefs/BE-101.brief.md`
  const PROMPT = `Your brief is the file ${BRIEF}. Read it whole, then follow it exactly.`
  const STARTS = 'The worker starts when you make this Agent call'
  const files = (): Record<string, string> => ({ [`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`]: FIXTURE_CARD })
  const dirs = { [`${ROOT}/agents/tasks`]: [FIXTURE_CARD_NAME] }
  const offered = { 'delegation.agentTypes': ['general-purpose', 'backend', 'frontend'] }
  const BRIEFS = { briefDir: `${SCRATCH}/briefs` }
  const LLM = 'app/billing/Rate*.ts'
  const onMain = (argv: string[]): RunAnswer | undefined => (argv[3] === 'rev-parse' && argv[4] === '--abbrev-ref' ? { exitCode: 0, stdout: 'main\n' } : undefined)
  const queueOf = (w: { state: Map<string, unknown> }) => (w.state.get('chassis-delegation.queue') ?? []) as Record<string, unknown>[]
  const delegationCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never

  test('the dispatch tool writes the brief, cuts the worktree and picks the tier, then spawns nothing: its result ends with the spawn block', { options: { ...BRIEFS, wakeOnVerdict: true } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, store: offered })
    await $.session.start(sessionStart)
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(argvs(w).filter(a => a[0] === 'git')).toEqual([
      ['git', '-C', ROOT, 'fetch', '-q', 'origin', 'main'],
      ['git', '-C', ROOT, 'worktree', 'add', '-q', '-b', 'agent/backend/BE-101', `${ROOT}-BE-101`, 'origin/main'],
      ['git', '-C', ROOT, 'ls-tree', '--name-only', 'origin/main', 'agents/tasks/'],
      ['git', '-C', ROOT, 'rev-parse', 'origin/main'],
    ])
    expect(w.files.has(BRIEF)).toBe(true)
    // nothing spawned: the harness saw no $.agent.spawn, from the mod or anyone
    expect(w.spawns).toHaveLength(0)
    expect(w.spawnedBy.size).toBe(0)
    expect(records(w, 'BE-101')).toEqual([])
    expect(spawnCallOf(text)).toEqual({ subagent_type: 'backend', model: 'opus', description: 'BE-101 frontier opus', prompt: PROMPT })
    const lines = text.trimEnd().split('\n')
    expect(lines.at(-1)).toContain(STARTS)
    expect(lines.at(-2)).toBe('```')
    // /dispatch is the same function: it prints the same block again
    const again = String((await $.command.run(commandInput('BE-101 --scope app/**'))).text)
    expect(spawnCallOf(again)).toEqual(spawnCallOf(text))
    expect(w.spawns).toHaveLength(0)
  })

  test("the brain's Agent call carrying the brief is tiered, takes a slot and is recorded as attempt 1 (source brief); a second spawn of the same brief while it runs is denied naming it", { options: { ...BRIEFS, maxWorkers: 1 } }, async ($, on) => {
    const w = world(on, { files: { ...files(), [`${ROOT}/.chassis-delegation.json`]: '{"explore":0}' }, dirs, store: offered, listAgents: true })
    await $.session.start(sessionStart)
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    const r = await brainSpawn($, text, { tool_use_id: 'toolu_BRAIN0001' })
    expect(r.deny).toBeUndefined()
    expect(r.agentId).toBe('agent-1')
    expect(w.spawnedBy.get('agent-1')).toBe('engine')
    // the hook kept the brain's model (it matches the tier) and set the worker in its worktree
    expect(w.spawns[0]).toMatchObject({ prompt: PROMPT, model: 'opus', cwd: `${ROOT}-BE-101` })
    expect(w.notices).toContain('tier=frontier → opus (brief) · attempt 1/2')
    expect(records(w, 'BE-101')).toHaveLength(1)
    expect(records(w, 'BE-101')[0]).toMatchObject({ task: 'BE-101', attempt: 1, kind: 'spawn', lineage: 1, tier: 'frontier', alias: 'opus', source: 'brief', verdict: 'pending', agentId: 'agent-1', toolUseId: 'toolu_BRAIN0001', briefPath: BRIEF })
    // the slot is held: with maxWorkers 1 another briefed spawn waits
    const other = await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-2 subtask=main tier=standard]]\nDo it.', tool_use_id: 'toolu_BRAIN0002' }))
    expect(other.deny).toBe('queued: T-2 — the mod will tell you when a slot frees (1 live: BE-101; 1 queued: T-2; limit: maxWorkers 1 from the host options) — queued: position 1 of 1 (maxWorkers 1 running)')
    // a second brain spawn of the same brief while attempt 1 runs
    const second = await brainSpawn($, text, { tool_use_id: 'toolu_BRAIN0003' })
    expect(second.deny).toBe('chassis-delegation: BE-101 not spawned — already running as attempt 1 (agent agent-1); wait for its hand-back')
    expect(w.spawns).toHaveLength(1)
    expect(records(w, 'BE-101')).toHaveLength(1)
    // the dispatch tool gives the same one-line reason, and no block
    const again = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(again).toContain(String(second.deny))
    expect(spawnCallOf(again)).toBeUndefined()
  })

  test('MOD-274, MOD-276: a dispatched frontier card always has a tier_reason, so it never explores even when its id draws below the explore in the repo file', { options: { ...BRIEFS, maxWorkers: 1 } }, async ($, on) => {
    const w = world(on, { files: { ...files(), [`${ROOT}/.chassis-delegation.json`]: '{"explore":0.5}' }, dirs, store: offered, listAgents: true })
    await $.session.start(sessionStart)
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    const r = await brainSpawn($, text, { tool_use_id: 'toolu_BRAIN0001' })
    expect(r.deny).toBeUndefined()
    expect(w.notices).toContain('tier=frontier → opus (brief) · attempt 1/2')
    const rec = records(w, 'BE-101')[0] as Record<string, unknown>
    expect(rec).toMatchObject({ attempt: 1, tier: 'frontier', alias: 'opus' })
    expect(rec.explore).toBeUndefined()
    for await (const chunk of $.turn.step(stepInput('agent-1', 'low'))) void chunk
    expect(w.steps).toEqual([{ agentId: 'agent-1', effort: 'high' }])
    expect(records(w, 'BE-101')[0]).toMatchObject({ effort: 'high', effortSource: 'tier', tierReason: 'cross-cutting contract change' })
    expect((records(w, 'BE-101')[0] as Record<string, unknown>).explore).toBeUndefined()
  })

  /** Another repo=here card in flight in ROOT: a pending record marked here, its brief, and the files it claimed so far. */
  const inFlight = (task: string, scope: string) => {
    const path = `${ROOT}/.delegation/briefs/${task}.brief.md`
    return {
      store: { [`delegation.tasks.${task}`]: [{ task, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'pending', at: 1, briefPath: path, here: ROOT }] },
      files: { [path]: `[[brief v=1 task=${task} subtask=main tier=standard scope=${scope} forbid= gate=node repo=here]]\nbody` },
    }
  }

  // the GH-16 consistent hand-back, with the spawn path swapped: the brain makes the spawn the dispatch handed it
  test('a hand-back from the brain-spawned worker verifies exactly as before (GH-16 repo=here)', { options: { ...BRIEFS, verdictVerbosity: 'full', gateMap: '{"G2":"npx g2","G8p":"npx g8p"}' } }, async ($, on) => {
    const gh19 = inFlight('GH-19', 'src/**')
    const PORCELAIN = [' M app/billing/RateA.ts', '?? .delegation/briefs/BE-101.brief.md', ' M src/b.ts', ''].join('\0')
    const run = (argv: string[]): RunAnswer | undefined => {
      if (argv[0] === 'npx') return { exitCode: 0, stdout: 'ok\n' }
      if (argv[3] === 'status') return { exitCode: 0, stdout: PORCELAIN }
      return onMain(argv)
    }
    const RED_HERE = { [`${ROOT}/.delegation/BE-101/red-1.txt`]: 'npx vitest run\nFAIL RateA.test.ts: expected 1 got 0\n' }
    const w = world(on, { files: { ...files(), ...gh19.files, ...RED_HERE, [`${ROOT}/.chassis-delegation.json`]: '{"review":"off"}' }, dirs, run, agentId: 'agent-h', store: { ...offered, ...gh19.store } })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput(`BE-101 --here --scope ${LLM}`))).text)
    expect(w.spawns).toHaveLength(0)
    await brainSpawn($, out)
    expect(w.spawns[0]).toMatchObject({ cwd: ROOT, model: 'opus' })
    w.store.set(`delegation.tasks.GH-19@${ROOT}`, [{ ...records(w, 'GH-19')[0], files: ['src/b.ts'] }])
    const AMEND = '[[amend v=1 ignore+=src/** reason=hide it]]'
    const REPORT = `[[report v=1 task=BE-101 subtask=main branch=main pr=none sha=HEAD gate=pass red=.delegation/BE-101/red-1.txt files=app/billing/RateA.ts]]`
    await $.turn.complete(turnInput('agent-h', `Done.\n${AMEND}\n${REPORT}`))
    const row = delivered(w)
    expect(row).toContain('chassis-delegation: verdict=consistent task=BE-101 attempt=1/2')
    expect(row).toContain('claim branch: held — main is the current branch of ' + ROOT)
    expect(row).toContain('ignored: 1 path by ignore= (.delegation/briefs/BE-101.brief.md), 1 path belonging to GH-19 (src/b.ts)')
    expect(row).toContain('claim files: held — files= matches the dirty-tree delta exactly')
    expect(row).toContain('claim red: held — .delegation/BE-101/red-1.txt')
    expect(row).toContain(`claim gate: held — gate green in the shared checkout ${ROOT} (gate=pass confirmed; repo=here: the dirty tree is allowed, the clean-tree rule does not apply)`)
    expect(row).toContain(`amend needs approval: ${AMEND} — append it to ${SCRATCH}/briefs/BE-101.brief.md and re-verify to accept it`)
    expect(w.runs.filter(x => x.argv[0] === 'npx').map(x => x.cwd)).toEqual([ROOT, ROOT])
    expect(records(w, 'BE-101')[0]).toMatchObject({ here: ROOT, files: ['app/billing/RateA.ts'], verdict: 'consistent', source: 'brief' })
    // the ledger line is the one a mod-spawned worker wrote
    const ledger = (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)
    expect(ledger.at(-1)).toMatchObject({ task: 'BE-101', attempt: 1, kind: 'spawn', verdict: 'consistent', next: 'accept' })
  })

  test('#22 evidence: a repo=here worker the brain spawned is seen by the mod — the git guard denies its `git commit` on main, and its turn usage lands on the attempt mid-run', { options: BRIEFS }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: onMain, store: offered, listAgents: true })
    // the brain's Agent call stays in flight (foreground) while its worker runs, until the test hands back
    let handBack: (said: string) => void = () => undefined
    const answered = new Promise<string>(r => {
      handBack = r
    })
    on('tool.call', { tool: 'Agent' }, async () => agentResult(await answered, 'agent-1'))
    await $.session.start(sessionStart)
    const text = String((await $.command.run(commandInput(`BE-101 --here --scope ${LLM}`))).text)
    expect(w.spawns).toHaveLength(0)
    const call = spawnCallOf(text) as SpawnCall
    const agentCall = ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Agent', tool_use_id: 'toolu_BRAINFG01', ...call } as never)
    const spawned = await brainSpawn($, text, { tool_use_id: 'toolu_BRAINFG01', background: false })
    expect(spawned.agentId).toBe('agent-1')
    expect(w.spawnedBy.get('agent-1')).toBe('engine')
    expect(w.spawns[0]).toMatchObject({ cwd: ROOT })
    const commit = await workerCall($ as never, w, 'agent-1', { tool: 'Bash', command: 'git commit -m x' })
    expect(commit.seen).toBe(true)
    expect(commit.seen ? commit.result.deny : undefined).toBe('chassis-delegation: no commit on main (BE-101); branch first (git checkout -b agent/<domain>/<id>)')
    // a turn ends mid-run (no report yet): its usage is the attempt's own cost, the attempt still pending
    await $.turn.complete(turnInput('agent-1', 'Still working.', usage('claude-opus-5-5', 10_000, 2_000)))
    expect(w.store.get('delegation.cost.agent-1')).toMatchObject({ attempt: 1, spend: { tokens: { in: 10_000, out: 2_000 }, turns: 1 } })
    expect(records(w, 'BE-101')[0]).toMatchObject({ attempt: 1, verdict: 'pending', here: ROOT })
    handBack('Done for now.')
    await agentCall
    expect(records(w, 'BE-101')[0]).toMatchObject({ attempt: 1, verdict: 'no-report' })
  })

  test('#22 evidence: a worker the mod spawns itself (the old path, kept here in a helper) is stepped past by the mod’s hooks, as the engine documents', { options: { autoDebrief: false } }, async ($, on) => {
    const w = world(on, { run: onMain, listAgents: true })
    await $.session.start(sessionStart)
    // the old path: one of the mod's own hooks calls $.agent.spawn (spawnSelf); only the debrief and eval runners still do
    const oldPath = async (): Promise<string> => {
      await $.command.run(delegationCmd('debrief'))
      return String(w.agents.at(-1)?.id)
    }
    const selfId = await oldPath()
    expect(w.spawnedBy.get(selfId)).toBe('chassis-delegation')
    expect(w.agents.find(a => a.id === selfId)?.spawnedBy).toBe('chassis-delegation')
    expect(await workerCall($ as never, w, selfId, { tool: 'Bash', command: 'git commit -m x' })).toEqual({ seen: false, why: STEPPED_PAST })
    // the brain's spawn of a brief comes from the engine: the mod sees its worker
    const brainId = String((await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-1 subtask=main tier=standard repo=here]]\nDo it.', tool_use_id: 'toolu_BRAIN0009' }))).agentId)
    expect(w.spawnedBy.get(brainId)).toBe('engine')
    const seen = await workerCall($ as never, w, brainId, { tool: 'Bash', command: 'git commit -m x' })
    expect(seen.seen ? seen.result.deny : undefined).toContain('no commit on main')
  })

  test('the queue is advice: with maxWorkers full the dispatch says queued; the hand-back that frees the slot carries the ready line; the mod spawns nothing', { options: { ...BRIEFS, maxWorkers: 1 } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, store: offered, listAgents: true })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-1 subtask=main tier=standard budget=3-attempts]]\nDo it.', tool_use_id: 'toolu_BRAIN0001' }))
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(text).toContain('queued: BE-101 — the mod will tell you when a slot frees')
    expect(spawnCallOf(text)).toBeUndefined()
    expect(queueOf(w).map(q => q.task)).toEqual(['BE-101'])
    await $.turn.complete(turnInput('agent-1', '[[report v=1 task=T-1 subtask=main branch=b pr=none sha=abc1234 gate=pass files=a]]'))
    expect(w.spawns).toHaveLength(1)
    const READY = 'ready: BE-101 — run its spawn block (/dispatch BE-101 prints it again)'
    // the verdict row that freed the slot carries it
    const row = w.appended.map(a => a.text).find(t => t.includes(READY)) ?? ''
    expect(row).toContain('chassis-delegation: T-1 attempt 1/3')
    // and so does the state section of the brain's next prompt
    const composed = await $.prompt.compose(composeInput(['Agent']))
    expect(composed.sections.find(x => x.id === 'chassis-delegation:state')?.text).toContain(`- ${READY}`)
    // /dispatch prints the block again; the brain's call takes the queued place
    const again = String((await $.command.run(commandInput('BE-101 --scope app/**'))).text)
    const r = await brainSpawn($, again, { tool_use_id: 'toolu_BRAIN0002' })
    expect(r.deny).toBeUndefined()
    expect(queueOf(w)).toEqual([])
    expect(w.spawns).toHaveLength(2)
  })

  const T4 = `${SCRATCH}/briefs/T-4.brief.md`
  const T4_HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const T4_REPORT = (sha: string) => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=pass files=a/x.ts]]`

  test('a respawn one tier up prints the next spawn block in its advice instead of spawning (modResume named)', { options: { verdictVerbosity: 'full', gateMap: '{"prettier":"npx prettier --check {files}"}' } }, async ($, on) => {
    const w = world(on, { files: { [T4]: T4_HEADER + '\nbody', ...MOD_RESUME }, run: nativeRun(), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${T4}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + T4_REPORT('1234abcd')))
    expect(w.sent).toHaveLength(1) // the resume is a message, not a spawn
    await $.turn.complete(turnInput('agent-4', 'Fixed.\n' + T4_REPORT('5678abcd')))
    expect(w.spawns).toHaveLength(1)
    const row = w.appended.map(a => a.text).find(t => t.includes('verdict=refuted task=T-4 attempt=2/3')) ?? ''
    expect(spawnCallOf(row)).toEqual({ subagent_type: 'general-purpose', model: 'opus', description: 'T-4 frontier opus', prompt: `Your brief is the file ${T4}. Read it whole, then follow it exactly.` })
    expect(row).toContain(STARTS)
    const r = await brainSpawn($, row, { tool_use_id: 'toolu_BRAIN0004' })
    expect(r.deny).toBeUndefined()
    expect(records(w, 'T-4').map(x => [x.attempt, x.kind, x.lineage, x.tier, x.source])).toEqual([
      [1, 'spawn', 1, 'standard', 'brief'],
      [2, 'resume', 1, 'standard', 'resume'],
      [3, 'spawn', 3, 'frontier', 'escalated'],
    ])
  })
})

describe('MOD-13: workers under the mod hooks', () => {
  const HEAD = (task: string, over = '') => `[[brief v=1 task=${task} subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier${over} spend=2 budget=3-attempts report=chassis.report.v1]]`
  const briefOf = (task: string) => `${SCRATCH}/briefs/${task}.brief.md`
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const onMain = (argv: string[]): RunAnswer | undefined => (argv[3] === 'rev-parse' && argv[4] === '--abbrev-ref' ? { exitCode: 0, stdout: 'main\n' } : undefined)
  const boot = async ($: Parameters<NonNullable<Parameters<typeof test>[2]>>[0], on: Parameters<NonNullable<Parameters<typeof test>[2]>>[1], task: string, header: string, agentId: string, run = onMain) => {
    const w = world(on, { files: { [briefOf(task)]: header + '\nbody' }, run, agentId })
    ;(on as unknown as (n: string, h: unknown) => void)('tool.call', async () => ({ result: 'ok' })) // the engine's tool, at the bottom
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${briefOf(task)}.` }))
    return w
  }
  const runStep = async ($: { turn: { step: (e: never) => AsyncIterable<unknown> } }, input: never) => {
    for await (const chunk of $.turn.step(input)) void chunk
  }
  const SONNET = 'claude-sonnet-5-5' // $2 in, $10 out per million
  const wrapRows = (w: { appended: { text: string }[]; logs: string[] }) => delivered(w).split('\n').filter(l => l.includes('wrap up') || l.includes('spend warning'))

  test('git guard: a repo=here worker `git push origin main` is denied naming its task; a worktree worker pushing its own branch passes', { options: { ...GM } }, async ($, on) => {
    const here = await boot($, on, 'T-7', HEAD('T-7', ' repo=here'), 'agent-7')
    const push = await workerCall($ as never, here, 'agent-7', { tool: 'Bash', command: 'git push origin main' })
    expect(push.seen ? push.result.deny : undefined).toBe('chassis-delegation: no push on main (T-7); branch first (git checkout -b agent/<domain>/<id>)')
    const commit = await workerCall($ as never, here, 'agent-7', { tool: 'Bash', command: 'git commit -m x' })
    expect(commit.seen ? commit.result.deny : undefined).toContain('(T-7)')
  })

  test('git guard: a worktree worker on its own agent/mod/X branch is untouched', { options: { ...GM } }, async ($, on) => {
    const w = await boot($, on, 'T-8', HEAD('T-8'), 'agent-8', argv => (argv[3] === 'rev-parse' && argv[4] === '--abbrev-ref' ? { exitCode: 0, stdout: 'agent/mod/T-8\n' } : undefined))
    const ok = await workerCall($ as never, w, 'agent-8', { tool: 'Bash', command: 'git push origin agent/mod/T-8' })
    expect(ok.seen ? ok.result.deny : 'unseen').toBeUndefined()
    const commit = await workerCall($ as never, w, 'agent-8', { tool: 'Bash', command: 'git commit -m x' })
    expect(commit.seen ? commit.result.deny : 'unseen').toBeUndefined()
  })

  test('spend: crossing spend= posts one warning row naming the task and the dollars; twice it denies the next tool call and the attempt reads over-spend', { options: { ...GM } }, async ($, on) => {
    const w = await boot($, on, 'T-6', HEAD('T-6'), 'agent-6', nativeRun())
    await $.turn.complete(turnInput('agent-6', 'working', usage(SONNET, 600_000, 100_000))) // $2.20
    const warned = wrapRows(w).filter(l => l.includes('T-6') && l.includes('$2.20') && l.startsWith('chassis-delegation:'))
    expect(warned).toHaveLength(1)
    expect(warned[0]).toContain('$2 ceiling')
    const fine = await workerCall($ as never, w, 'agent-6', { tool: 'Read', file_path: '/x' })
    expect(fine.seen ? fine.result.deny : 'unseen').toBeUndefined()
    await $.turn.complete(turnInput('agent-6', 'more', usage(SONNET, 1_000_000, 0))) // $4.20
    expect(wrapRows(w).filter(l => l.includes('reached its'))).toHaveLength(1) // once
    expect(records(w, 'T-6')[0]).toMatchObject({ verdict: 'over-spend' })
    const denied = await workerCall($ as never, w, 'agent-6', { tool: 'Read', file_path: '/x' })
    expect(denied.seen ? denied.result.deny : undefined).toBe('chassis-delegation: T-6 is over twice its $2 ceiling; hand back now with what you have (SubagentHandback)')
    // the hand-back itself is never refused
    const back = await workerCall($ as never, w, 'agent-6', { tool: 'SubagentHandback', message: 'done' })
    expect(back.seen ? back.result.deny : 'unseen').toBeUndefined()
    // the brain is never held to a worker's ceiling
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Read', file_path: '/x' } as never) as { deny?: string }).deny).toBeUndefined()
  })

  test('MOD-269: a fable attempt (allowFable on) over its ceiling is stopped the same way an opus one is', { options: { ...GM, allowFable: true } }, async ($, on) => {
    const w = await boot($, on, 'T-6', HEAD('T-6').replace('tier=standard model=sonnet', 'tier=premium model=fable'), 'agent-6', nativeRun())
    expect(w.spawns[0]?.model).toBe('fable')
    await $.turn.complete(turnInput('agent-6', 'working', usage(SONNET, 600_000, 100_000))) // $2.20
    expect(wrapRows(w).filter(l => l.includes('T-6') && l.includes('$2 ceiling'))).toHaveLength(1)
    await $.turn.complete(turnInput('agent-6', 'more', usage(SONNET, 1_000_000, 0))) // $4.20
    expect(records(w, 'T-6')[0]).toMatchObject({ alias: 'fable', tier: 'premium', verdict: 'over-spend' })
    const denied = await workerCall($ as never, w, 'agent-6', { tool: 'Read', file_path: '/x' })
    expect(denied.seen ? denied.result.deny : undefined).toBe('chassis-delegation: T-6 is over twice its $2 ceiling; hand back now with what you have (SubagentHandback)')
  })

  test('effort: a standard worker steps at medium, a frontier worker at high; the brain and an unrecorded agent are left alone; the attempt records it', { options: { ...GM } }, async ($, on) => {
    const w = await boot($, on, 'T-6', HEAD('T-6'), 'agent-6', nativeRun())
    await runStep($, stepInput('agent-6', 'xhigh'))
    await runStep($, stepInput(undefined, 'xhigh'))
    await runStep($, stepInput('agent-zz'))
    expect(w.steps).toEqual([{ agentId: 'agent-6', effort: 'medium' }, { effort: 'xhigh' }, { agentId: 'agent-zz' }])
    expect(records(w, 'T-6')[0]).toMatchObject({ effort: 'medium' })
  })

  test('effort: a frontier worker is rewritten to high; the tier default beats the engine own', { options: { ...GM } }, async ($, on) => {
    const w = await boot($, on, 'T-9', HEAD('T-9').replace('tier=standard model=sonnet', 'tier=frontier model=opus'), 'agent-9', nativeRun())
    await runStep($, stepInput('agent-9', 'low'))
    expect(w.steps).toEqual([{ agentId: 'agent-9', effort: 'high' }])
  })

  test('effort: the card effort: written at /dispatch wins over the tier entry', { options: { ...GM, maxEffort: 'max' } }, async ($, on) => {
    const w = await boot($, on, 'T-6', HEAD('T-6'), 'agent-6', nativeRun())
    w.store.set(`delegation.effort.T-6@${ROOT}`, 'xhigh')
    await runStep($, stepInput('agent-6', 'low'))
    expect(w.steps).toEqual([{ agentId: 'agent-6', effort: 'xhigh' }])
  })

  test('effort: effortByTier standard 0 leaves the engine default', { options: { ...GM, effortByTier: '{"standard":0}' } }, async ($, on) => {
    const w = await boot($, on, 'T-6', HEAD('T-6'), 'agent-6', nativeRun())
    await runStep($, stepInput('agent-6', 'xhigh'))
    expect(w.steps).toEqual([{ agentId: 'agent-6', effort: 'xhigh' }])
  })
})

describe('MOD-16: each worker gets its own identity in its Bash environment', () => {
  const HEAD = (task: string, over = '', subtask = 'main') => `[[brief v=1 task=${task} subtask=${subtask} purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier${over} budget=3-attempts report=chassis.report.v1]]`
  const briefOf = (task: string, subtask = 'main') => `${SCRATCH}/briefs/${task}${subtask === 'main' ? '' : '.' + subtask}.brief.md`
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const branchRun = (branch: string) => (argv: string[]): RunAnswer | undefined => (argv[3] === 'rev-parse' && argv[4] === '--abbrev-ref' ? { exitCode: 0, stdout: `${branch}\n` } : undefined)
  const PREFIX = (session: string, task: string, attempt: number) => `export CHASSIS_SESSION_ID=${session} CHASSIS_TASK=${task} CHASSIS_ATTEMPT=${attempt}; `
  type Seen = { tool: string; command?: string; file_path?: string }
  /** The engine's own tool, at the bottom: it records what reaches it, which is what would run. */
  const bottom = (on: Parameters<NonNullable<Parameters<typeof test>[2]>>[1]): Seen[] => {
    const seen: Seen[] = []
    ;(on as unknown as (n: string, h: unknown) => void)('tool.call', async (_$: unknown, e: Seen) => {
      seen.push({ tool: e.tool, ...(e.command !== undefined ? { command: e.command } : {}), ...(e.file_path !== undefined ? { file_path: e.file_path } : {}) })
      return { result: 'ok' }
    })
    return seen
  }
  const spawnBrief = ($: Parameters<NonNullable<Parameters<typeof test>[2]>>[0], path: string, id: string) => $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${path}.`, tool_use_id: id }))

  test('a recorded worker\'s Bash command reaches the tool behind the export prefix, typed text whole; its other tools are untouched', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [briefOf('T-6')]: HEAD('T-6') + '\nbody' }, run: branchRun('agent/mod/T-6'), agentId: 'agent-6' })
    const seen = bottom(on)
    await spawnBrief($, briefOf('T-6'), 'toolu_W0000006')
    await workerCall($ as never, w, 'agent-6', { tool: 'Bash', command: 'lock acquire --org one' })
    await workerCall($ as never, w, 'agent-6', { tool: 'Bash', command: 'cd /w && make test\nls' })
    await workerCall($ as never, w, 'agent-6', { tool: 'Read', file_path: '/w/a.md' })
    expect(seen).toEqual([
      { tool: 'Bash', command: PREFIX('T-6-a1', 'T-6', 1) + 'lock acquire --org one' },
      { tool: 'Bash', command: PREFIX('T-6-a1', 'T-6', 1) + 'cd /w && make test\nls' },
      { tool: 'Read', file_path: '/w/a.md' },
    ])
  })

  test('two siblings of one task are told apart: BE-101 main is BE-101-a1, its ui subtask BE-101.ui-a1', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [briefOf('BE-101')]: HEAD('BE-101') + '\nbody', [briefOf('BE-101', 'ui')]: HEAD('BE-101', '', 'ui') + '\nbody' }, run: branchRun('agent/mod/BE-101') })
    const seen = bottom(on)
    await spawnBrief($, briefOf('BE-101'), 'toolu_W0000001')
    await spawnBrief($, briefOf('BE-101', 'ui'), 'toolu_W0000002')
    await workerCall($ as never, w, 'agent-1', { tool: 'Bash', command: 'lock acquire' })
    await workerCall($ as never, w, 'agent-2', { tool: 'Bash', command: 'lock acquire' })
    expect(seen.map(s => s.command)).toEqual([PREFIX('BE-101-a1', 'BE-101', 1) + 'lock acquire', PREFIX('BE-101.ui-a1', 'BE-101', 1) + 'lock acquire'])
  })

  test('a resume moves the identity on: the worker\'s next Bash call is attempt 2', { options: { ...GM } }, async ($, on) => {
    const T4 = `${SCRATCH}/briefs/T-4.brief.md`
    const w = world(on, { files: { [T4]: HEAD('T-4') + '\nbody', ...MOD_RESUME }, run: nativeRun(), agentId: 'agent-4' })
    const seen = bottom(on)
    await spawnBrief($, T4, 'toolu_W0000004')
    await workerCall($ as never, w, 'agent-4', { tool: 'Bash', command: 'ls' })
    await $.turn.complete(turnInput('agent-4', 'Done.\n[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=1234abcd gate=pass files=a/x.ts]]'))
    expect(w.sent).toHaveLength(1) // refuted on the gate: the mod resumes the same worker (modResume)
    await workerCall($ as never, w, 'agent-4', { tool: 'Bash', command: 'ls' })
    expect(seen.map(s => s.command)).toEqual([PREFIX('T-4-a1', 'T-4', 1) + 'ls', PREFIX('T-4-a2', 'T-4', 2) + 'ls'])
  })

  test('never rewritten: the brain\'s own Bash, an ad hoc agent, an agent the mod never recorded, and a command that sets CHASSIS_SESSION_ID itself', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [briefOf('T-6')]: HEAD('T-6') + '\nbody' }, run: branchRun('agent/mod/T-6') })
    const seen = bottom(on)
    await spawnBrief($, briefOf('T-6'), 'toolu_W0000006') // agent-1, recorded
    await $.agent.spawn(spawnInput({ prompt: 'Look around and tell me what you find.', tool_use_id: 'toolu_ADHOC0002' })) // agent-2, ad hoc: no brief header
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'lock acquire' } as never) // the brain
    await workerCall($ as never, w, 'agent-2', { tool: 'Bash', command: 'lock acquire' })
    await workerCall($ as never, w, 'agent-zz', { tool: 'Bash', command: 'lock acquire' })
    await workerCall($ as never, w, 'agent-1', { tool: 'Bash', command: 'CHASSIS_SESSION_ID=mine lock acquire' })
    await workerCall($ as never, w, 'agent-1', { tool: 'Bash', command: 'export CHASSIS_SESSION_ID=mine; lock acquire' })
    expect(seen.map(s => s.command)).toEqual([
      'lock acquire',
      'lock acquire',
      'lock acquire',
      'CHASSIS_SESSION_ID=mine lock acquire',
      'export CHASSIS_SESSION_ID=mine; lock acquire',
    ])
  })

  test('the git guard still judges the command as typed: a repo=here worker\'s `git commit` on main is refused with the same text, and never reaches the tool', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [briefOf('T-7')]: HEAD('T-7', ' repo=here') + '\nbody' }, run: branchRun('main'), agentId: 'agent-7' })
    const seen = bottom(on)
    await spawnBrief($, briefOf('T-7'), 'toolu_W0000007')
    const commit = await workerCall($ as never, w, 'agent-7', { tool: 'Bash', command: 'git commit -m x' })
    expect(commit.seen ? commit.result.deny : undefined).toBe('chassis-delegation: no commit on main (T-7); branch first (git checkout -b agent/<domain>/<id>)')
    const push = await workerCall($ as never, w, 'agent-7', { tool: 'Bash', command: 'git push origin main' })
    expect(push.seen ? push.result.deny : undefined).toBe('chassis-delegation: no push on main (T-7); branch first (git checkout -b agent/<domain>/<id>)')
    expect(seen).toEqual([])
    // the guard's own log line carries the command it read: the typed one, no prefix
    expect(w.debugLogs.filter(l => l.includes('git guard:')).map(l => l.split(' — ').pop())).toEqual(['git commit -m x', 'git push origin main'])
  })

  test('the git guard passes a worker on its own branch, and the command that reaches the tool is the typed one behind the prefix', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [briefOf('T-8')]: HEAD('T-8') + '\nbody' }, run: branchRun('agent/mod/T-8'), agentId: 'agent-8' })
    const seen = bottom(on)
    await spawnBrief($, briefOf('T-8'), 'toolu_W0000008')
    const ok = await workerCall($ as never, w, 'agent-8', { tool: 'Bash', command: 'git commit -m x' })
    expect(ok.seen ? ok.result.deny : 'unseen').toBeUndefined()
    expect(seen.map(s => s.command)).toEqual([PREFIX('T-8-a1', 'T-8', 1) + 'git commit -m x'])
  })
})

describe('MOD-15: work keeps moving without the person', () => {
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const REPORT = (sha: string) => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=pass files=a/x.ts]]`
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const brief = (task: string, over = '') => `[[brief v=1 task=${task} subtask=main purpose=build tier=standard budget=3-attempts${over}]]\nDo it.`
  const report = (task: string) => `[[report v=1 task=${task} subtask=main branch=b pr=none sha=abc1234 gate=pass files=a]]`
  const queueOf = (w: { state: Map<string, unknown> }) => (w.state.get('chassis-delegation.queue') ?? []) as Record<string, unknown>[]
  type Dollar = Parameters<NonNullable<Parameters<typeof test>[2]>>[0]
  const stateOf = async ($: Dollar) => String((await $.prompt.compose(composeInput(['Agent']))).sections.find(x => x.id === 'chassis-delegation:state')?.text ?? '')
  const POSTURE = 'without asking the person'
  const postureLines = (text: string) => text.split('\n').filter(l => l.includes(POSTURE))
  /** Two briefed workers fill the house and a third waits: T-1 and T-2 run, `queued` waits. */
  const fullHouse = async ($: Dollar, w: { state: Map<string, unknown> }, queued: string, over = '') => {
    await $.agent.spawn(spawnInput({ prompt: brief('T-1'), tool_use_id: 'toolu_A0000001' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-2'), tool_use_id: 'toolu_B0000002' }))
    const denied = await $.agent.spawn(spawnInput({ prompt: brief(queued, over), tool_use_id: 'toolu_C0000009' }))
    expect(denied.deny).toContain(`queued: ${queued} — the mod will tell you when a slot frees`)
    expect(queueOf(w).map(q => q.task)).toEqual([queued])
  }

  // MOD-470: workerSpawn defaults to mod, so the fallback is reached only at 2.1.332 or later in a repo whose file says brain
  const BRAIN_REPO = { [`${ROOT}/.chassis-delegation.json`]: '{"workerSpawn":"brain"}' }
  const atFloor = (on: (name: never, fn: never) => unknown) => on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)

  test('a consistent hand-back wakes the brain once: one prompt.submit holding the verdict row and next=accept, never asUser', { options: { review: 'on-frontier', ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: nativeRun({ gate: 0 }), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    expect(w.submitted).toEqual([])
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
    expect(w.submitted).toHaveLength(1)
    const sent = w.submitted[0]
    expect(sent?.text).toContain('chassis-delegation: T-4 attempt 1/3 consistent')
    expect(sent?.text).toContain('next=accept')
    expect((sent?.origin as { asUser?: true } | undefined)?.asUser).toBeUndefined()
    // the row is in the conversation too, and a late repeat fire of the same turn neither posts nor wakes again
    expect(delivered(w)).toContain('chassis-delegation: T-4 attempt 1/3 consistent')
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
    expect(w.submitted).toHaveLength(1)
  })

  test('wakeOnVerdict false: the row is posted and nothing is submitted', { options: { ...GM, wakeOnVerdict: false } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: nativeRun({ gate: 0 }), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
    expect(delivered(w)).toContain('chassis-delegation: T-4 attempt 1/3 consistent')
    expect(w.submitted).toEqual([])
  })

  test('a refuted hand-back wakes the brain with its next action (resume), and a respawn verdict with the spawn block', { options: { verdictVerbosity: 'full', ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody', ...MOD_RESUME }, run: nativeRun(), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
    expect(w.submitted).toHaveLength(1)
    expect(w.submitted[0]?.text).toContain('verdict=refuted task=T-4 attempt=1/3')
    expect(w.submitted[0]?.text).toContain('next=resumed by the mod agent=agent-4')
    await $.turn.complete(turnInput('agent-4', 'Fixed.\n' + REPORT('5678abcd')))
    expect(w.submitted).toHaveLength(2)
    expect(w.submitted[1]?.text).toContain('verdict=refuted task=T-4 attempt=2/3')
    expect(spawnCallOf(String(w.submitted[1]?.text))).toMatchObject({ model: 'opus', description: 'T-4 frontier opus' })
  })

  test('a hand-back that frees a slot submits the ready: line, in the same one submit as its verdict row', { options: { wakeOnVerdict: true } }, async ($, on) => {
    const w = world(on, { listAgents: true })
    await fullHouse($, w, 'T-9')
    expect(w.submitted).toEqual([])
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    expect(w.submitted).toHaveLength(1)
    expect(w.submitted[0]?.text).toContain('chassis-delegation: T-1 attempt 1/3')
    expect(w.submitted[0]?.text).toContain('ready: T-9 — run its spawn block (/dispatch T-9 prints it again)')
    // said once: the second hand-back does not say ready for it again
    await $.turn.complete(turnInput('agent-2', report('T-2')))
    expect(w.submitted).toHaveLength(2)
    expect(w.submitted[1]?.text).not.toContain('ready: T-9')
  })

  test('the brain’s own --verify, in its own turn, wakes nothing', { options: { verdictVerbosity: 'full', ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const VBRIEF = `${ROOT}/.delegation/briefs/T-4.brief.md`
    const CARD_NAME = 'T-4-the-thing.md'
    const CARD = '---\nid: T-4\ntitle: The thing\ndomain: frontend\ntier: standard\nstatus: queued\nscope: [a/**]\nforbid: [b/**]\nred_test: none\ngate: prettier\nbudget: 3-attempts\n---\n## Why\nA card.\n'
    const WT = `${ROOT}-T-4`
    const HEAD = 'abcdef1' + '2'.repeat(33)
    const worker = (argv: string[]): RunAnswer | undefined => {
      if (argv[0] === 'npx') return { exitCode: 0, stdout: 'ok\n' }
      if (argv[0] !== 'git') return undefined
      const sub = argv.slice(3)
      const last = sub[sub.length - 1] ?? ''
      if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref') return { exitCode: 0, stdout: 'agent/frontend/T-4\n' }
      if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) return { exitCode: 0, stdout: `${HEAD}\n` }
      if (sub[0] === 'rev-parse' && last === 'origin/main') return { exitCode: 0, stdout: `${MB}\n` }
      if (sub[0] === 'rev-parse') return { exitCode: 0, stdout: `${HEAD}\n` }
      if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${MB}\n` }
      if (sub[0] === 'diff') return { exitCode: 0, stdout: sub.includes('--name-status') ? 'M\ta/x.ts\n' : 'a/x.ts\n' }
      if (sub[0] === 'log') return { exitCode: 0, stdout: `${'3'.repeat(40)}\n${'4'.repeat(40)}\n` }
      if (sub[0] === 'status') return { exitCode: 0, stdout: '' }
      return undefined
    }
    const w = world(on, { files: { [VBRIEF]: HEADER + '\nbody', [`${ROOT}/agents/tasks/${CARD_NAME}`]: CARD }, dirs: { [WT]: [], [`${ROOT}/agents/tasks`]: [CARD_NAME] }, run: worker, agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${VBRIEF}. Read it whole, then follow it exactly.`, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'All done.')) // no report: a verdict the mod posts in the background, so one wake
    expect(w.submitted).toHaveLength(1)
    const out = String((await $.command.run(commandInput(`T-4 --verify ${HEAD}`))).text)
    expect(out).toContain('chassis-delegation: verdict=consistent task=T-4')
    expect(w.submitted).toHaveLength(1) // the verdict the brain produced itself in its own turn wakes nobody
  })

  test('a foreground worker’s verdict rides its Agent result: no submit', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: nativeRun(), agentId: 'agent-4' })
    on('tool.call', { tool: 'Agent' }, () => agentResult('Done.\n' + REPORT('1234abcd'), 'agent-4'))
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}. Read it whole.`, tool_use_id: 'toolu_fg000001' }))
    const r = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Agent', description: 'T-4', prompt: `Your brief is the file ${BRIEF}. Read it whole.` })
    expect((r.context ?? []).join('\n')).toContain('verdict=refuted task=T-4')
    expect(w.submitted).toEqual([])
  })

  test('the delegation state carries one posture line while a row is ready, and not while it only waits or nothing is ready', async ($, on) => {
    const w = world(on, { listAgents: true })
    await fullHouse($, w, 'T-9')
    const waiting = await stateOf($)
    expect(waiting).toContain('- queued: T-9 (position 1)')
    expect(postureLines(waiting)).toEqual([])
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    const ready = await stateOf($)
    expect(ready).toContain('- ready: T-9 — run its spawn block')
    expect(postureLines(ready)).toHaveLength(1)
    expect(postureLines(ready)[0]).toContain('make a ready: row’s spawn call, a respawn block’s Agent call or a pending review block’s Agent call')
    expect(postureLines(ready)[0]).toContain('over-spend')
    expect(ready.indexOf(POSTURE)).toBeLessThan(ready.indexOf('- ready: T-9')) // right under the header
    // the brain makes the call: nothing is ready, T-2 and T-9 run
    await $.agent.spawn(spawnInput({ prompt: brief('T-9'), tool_use_id: 'toolu_D0000009' }))
    expect(postureLines(await stateOf($))).toEqual([])
  })

  test('the delegation state carries the posture line while a respawn block is pending (an owed respawn), and not for an owed resume', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const verifier = nativeRun()
    // the work is not on origin/main (MOD-4's retire check): the owed row stays
    const run = (argv: string[]): RunAnswer | undefined => (argv.includes('--is-ancestor') ? { exitCode: 1, stdout: '' } : verifier(argv))
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody', ...MOD_RESUME }, run, agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd'))) // resumed by the mod: nothing owed
    expect(postureLines(await stateOf($))).toEqual([])
    await $.turn.complete(turnInput('agent-4', 'Fixed.\n' + REPORT('5678abcd'))) // the second failure: the respawn block is the brain's to make
    const text = await stateOf($)
    expect(text).toContain('- owed: T-4: respawn at frontier')
    expect(postureLines(text)).toHaveLength(1)
    expect(w.spawns).toHaveLength(1)
  })

  test("readyFallbackMinutes 1: a ready worktree row left unclaimed is self-spawned, recorded with source fallback, and the row says its hand-back wakes this session", { options: { readyFallbackMinutes: 1 } }, async ($, on) => {
    atFloor(on)
    const w = world(on, { listAgents: true, files: BRAIN_REPO })
    await fullHouse($, w, 'T-9')
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    expect(w.spawns).toHaveLength(2)
    await w.clock.advance(30_000)
    expect(w.spawns).toHaveLength(2) // not yet
    await w.clock.advance(30_000)
    expect(w.spawns).toHaveLength(3)
    expect(String(w.spawns[2]?.prompt)).toContain('task=T-9')
    expect(w.spawnedBy.get('agent-3')).toBe('chassis-delegation')
    expect(records(w, 'T-9')).toHaveLength(1)
    expect(records(w, 'T-9')[0]).toMatchObject({ task: 'T-9', attempt: 1, kind: 'spawn', source: 'fallback', agentId: 'agent-3', verdict: 'pending', tier: 'standard' })
    expect(queueOf(w)).toEqual([])
    const row = w.appended.map(a => a.text).find(t => t.includes('T-9') && t.includes('the mod started it itself')) ?? ''
    expect(row.endsWith('Its hand-back wakes this session.')).toBe(true)
    expect(row).not.toContain("outside the mod's hooks")
    expect(row).toContain('agent-3')
    expect(w.toasts.some(t => t.includes('T-9'))).toBe(true)
    // nothing more happens on later ticks
    await w.clock.advance(5 * 60_000)
    expect(w.spawns).toHaveLength(3)
  })

  test('the fallback spawn is the whole decision: tier, budget and slot are taken, and the worker is judged at its hand-back as before', { options: { readyFallbackMinutes: 1, verdictVerbosity: 'full', wakeOnVerdict: true } }, async ($, on) => {
    atFloor(on)
    const w = world(on, { listAgents: true, files: BRAIN_REPO })
    await fullHouse($, w, 'T-9')
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    await w.clock.advance(60_000)
    expect(w.notices).toContain('tier=standard → sonnet (brief) · attempt 1/3')
    // the slot is held: a fourth briefed spawn waits
    const other = await $.agent.spawn(spawnInput({ prompt: brief('T-5'), tool_use_id: 'toolu_E0000005' }))
    expect(other.deny).toContain('queued: T-5')
    const before = w.submitted.length
    await $.turn.complete(turnInput('agent-3', report('T-9')))
    expect(records(w, 'T-9')[0]).not.toMatchObject({ verdict: 'pending' })
    expect(w.submitted.length).toBeGreaterThan(before) // its verdict wakes the brain like any other
  })

  test('a ready repo=here row is never self-spawned; after the timeout its ready line names the wait', { options: { readyFallbackMinutes: 1 } }, async ($, on) => {
    const w = world(on, { listAgents: true })
    await fullHouse($, w, 'T-8', ' repo=here')
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    const before = await stateOf($)
    expect(before).toContain('- ready: T-8 — run its spawn block (/dispatch T-8 prints it again)')
    expect(before).not.toContain('waited')
    await w.clock.advance(60_000)
    await w.clock.advance(5 * 60_000)
    expect(w.spawns).toHaveLength(2)
    expect(records(w, 'T-8')).toEqual([])
    expect(queueOf(w).map(q => q.task)).toEqual(['T-8'])
    const after = await stateOf($)
    expect(after).toContain('- ready: T-8 — run its spawn block (/dispatch T-8 prints it again)')
    expect(after).toMatch(/- ready: T-8 .* waited 6 min/)
    expect(after).toContain('repo=here')
  })

  test('a row the brain spawns before the timeout is not self-spawned a second time', { options: { readyFallbackMinutes: 1 } }, async ($, on) => {
    const w = world(on, { listAgents: true })
    await fullHouse($, w, 'T-9')
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    await $.agent.spawn(spawnInput({ prompt: brief('T-9'), tool_use_id: 'toolu_D0000009' }))
    expect(w.spawns).toHaveLength(3)
    await w.clock.advance(10 * 60_000)
    expect(w.spawns).toHaveLength(3)
    expect(records(w, 'T-9')).toHaveLength(1)
    expect(records(w, 'T-9')[0]).toMatchObject({ source: 'brief' })
  })

  test('readyFallbackMinutes 0 is off: a ready row waits for the brain however long', { options: { readyFallbackMinutes: 0 } }, async ($, on) => {
    const w = world(on, { listAgents: true })
    await fullHouse($, w, 'T-9')
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    await w.clock.advance(120 * 60_000)
    expect(w.spawns).toHaveLength(2)
    expect(queueOf(w).map(q => q.task)).toEqual(['T-9'])
    expect(await stateOf($)).not.toContain('waited')
  })

  test('readyFallbackMinutes defaults to 10', async ($, on) => {
    atFloor(on)
    const w = world(on, { listAgents: true, files: BRAIN_REPO })
    await fullHouse($, w, 'T-9')
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    await w.clock.advance(9 * 60_000)
    expect(w.spawns).toHaveLength(2)
    await w.clock.advance(60_000)
    expect(w.spawns).toHaveLength(3)
    expect(records(w, 'T-9')[0]).toMatchObject({ source: 'fallback' })
  })

  test('a row still behind a full house is not ready, so the timeout does not start it', { options: { readyFallbackMinutes: 1 } }, async ($, on) => {
    const w = world(on, { listAgents: true })
    await fullHouse($, w, 'T-9')
    await w.clock.advance(30 * 60_000)
    expect(w.spawns).toHaveLength(2)
    expect(queueOf(w).map(q => q.task)).toEqual(['T-9'])
  })

  test('a fallback spawn the engine refuses starts nothing: the row keeps its place, the toast says why, and it is tried again a full wait later', { options: { readyFallbackMinutes: 1 } }, async ($, on) => {
    atFloor(on)
    const w = world(on, { listAgents: true, files: BRAIN_REPO, spawnDeny: e => (String(e.prompt).includes('task=T-9') ? 'the engine is busy' : undefined) })
    await fullHouse($, w, 'T-9')
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    await w.clock.advance(60_000)
    expect(w.spawns).toHaveLength(2)
    expect(w.toasts).toContain('ready T-9 not started: the engine is busy')
    expect(queueOf(w).map(q => q.task)).toEqual(['T-9'])
    expect(records(w, 'T-9')).toEqual([])
    const toasts = () => w.toasts.filter(t => t.includes('ready T-9 not started')).length
    expect(toasts()).toBe(1)
    await w.clock.advance(30_000)
    expect(toasts()).toBe(1) // not before the next full wait
    await w.clock.advance(30_000)
    expect(toasts()).toBe(2)
  })

  test('an over-spend verdict wakes the brain once; the spend warning before it is not a verdict', { options: { ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const SONNET = 'claude-sonnet-5-5' // $2 in, $10 out per million
    const w = world(on, { files: { [BRIEF]: HEADER.replace(' budget=', ' spend=2 budget=') + '\nbody' }, run: nativeRun(), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'working', usage(SONNET, 600_000, 100_000))) // $2.20: the warning
    expect(w.submitted).toEqual([])
    await $.turn.complete(turnInput('agent-4', 'more', usage(SONNET, 1_000_000, 0))) // $4.20: twice the ceiling
    expect(records(w, 'T-4')[0]).toMatchObject({ verdict: 'over-spend' })
    expect(w.submitted).toHaveLength(1)
    expect(w.submitted[0]?.text).toContain('chassis-delegation: T-4 attempt 1/3 over-spend')
  })

  test('a submit the engine refuses costs nothing: the row is posted, the verdict kept, and the debug log says the brain was not woken', { options: { ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: nativeRun({ gate: 0 }), agentId: 'agent-4', skip: ['prompt.submit'] })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
    expect(delivered(w)).toContain('chassis-delegation: T-4 attempt 1/3 consistent')
    expect(records(w, 'T-4')[0]).toMatchObject({ verdict: 'consistent' })
    expect(w.debugLogs.some(l => l.startsWith('chassis-delegation: brain not woken:'))).toBe(true)
  })
})
