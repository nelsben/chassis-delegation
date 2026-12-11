// MOD-439 (#633): the workerSpawn option. With `mod` on Claude Code 2.1.332 or later a real dispatch of a worktree card starts
// the worker itself; every other case keeps the Agent call the brain makes. Every spawn here lands in the harness; nothing real runs.
import { expect, describe } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, spawnInput, turnInput, composeInput, ROOT } from './harness'
import { FIXTURE_CARD, FIXTURE_CARD_NAME } from './fixtures/sample-card'

const TOOL = 'mcp__chassis-delegation__dispatch'
type Tester = Parameters<TestBody>[0]
const cfg = (args: string) => ({ command: 'delegation', args: `config ${args}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
/** Set one option the way a person does, as options.test.ts does: the config command answers `field = value (yours)`. */
const set = async ($: Tester, field: string, value: string) => {
  const out = String((await $.command.run(cfg(`${field} ${value}`))).text)
  expect(out.startsWith(`${field} = `)).toBe(true)
  expect(out.endsWith('(yours)')).toBe(true)
}
const resultText = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
const cardFiles = () => ({ [`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`]: FIXTURE_CARD })
const cardDirs = { [`${ROOT}/agents/tasks`]: [FIXTURE_CARD_NAME] }
const offered = { 'delegation.agentTypes': ['general-purpose', 'backend', 'frontend'] }
const BRIEFS = { options: { briefDir: '/s/scratchpad/briefs' } }
const SPAWN_BLOCK = 'spawn: Agent'
const STARTED = '4. started: backend on opus · tier=frontier (brief) · attempt 1/2'

describe('MOD-439: workerSpawn mod', () => {
  test('mod at 2.1.332: a worktree dispatch starts the worker, answers 4. started with the agent id, and records startedBy mod', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, agentId: 'agent-318', store: offered })
    await $.session.start(sessionStart)
    await set($, 'workerSpawn', 'mod')
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(text).toContain(`${STARTED} · agent agent-318`)
    expect(text).toContain('To resume it, SendMessage to agent-318.')
    expect(text).not.toContain(SPAWN_BLOCK)
    expect(w.spawns).toHaveLength(1)
    expect(w.spawns[0]).toMatchObject({ cwd: `${ROOT}-BE-101`, model: 'opus' })
    const recs = (w.store.get(`delegation.tasks.BE-101@${ROOT}`) ?? []) as Record<string, unknown>[]
    expect(recs[0]).toMatchObject({ attempt: 1, kind: 'spawn', agentId: 'agent-318', startedBy: 'mod' })
  })

  test('MOD-470: with no workerSpawn set anywhere, at 2.1.332, a real dispatch of a worktree card answers 4. started with the agent id', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, agentId: 'agent-318', store: offered })
    await $.session.start(sessionStart)
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(text).toContain(`${STARTED} · agent agent-318`)
    expect(text).not.toContain(SPAWN_BLOCK)
    expect(w.spawns).toHaveLength(1)
  })

  test('brain at 2.1.332: the dispatch answers with the spawn block and calls no spawn', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, store: offered })
    await $.session.start(sessionStart)
    await set($, 'workerSpawn', 'brain')
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(text).toContain('4. spawn prepared: backend on opus')
    expect(text).toContain(SPAWN_BLOCK)
    expect(text).not.toContain('4. started:')
    expect(w.spawns).toHaveLength(0)
  })

  test('mod at 2.1.331: the dispatch answers with the spawn block and calls no spawn', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.331' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, store: offered })
    await $.session.start(sessionStart)
    await set($, 'workerSpawn', 'mod')
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(text).toContain(SPAWN_BLOCK)
    expect(text).not.toContain('4. started:')
    expect(w.spawns).toHaveLength(0)
  })

  test('mod at 2.1.332 with repo=here: the dispatch answers with the spawn block and calls no spawn', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, store: offered })
    await $.session.start(sessionStart)
    await set($, 'workerSpawn', 'mod')
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**', here: true } as never))
    expect(text).toContain(SPAWN_BLOCK)
    expect(text).not.toContain('4. started:')
    expect(w.spawns).toHaveLength(0)
  })

  test('mod at 2.1.332, a refused start: the answer keeps the spawn block and adds the could-not-start note', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, store: offered, spawnDeny: () => 'not now' })
    await $.session.start(sessionStart)
    await set($, 'workerSpawn', 'mod')
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(text).toContain('4. spawn prepared: backend on opus')
    expect(text).toContain(SPAWN_BLOCK)
    expect(text).toContain('note: the mod could not start the worker (not now); make this Agent call')
    expect(text).not.toContain('4. started:')
    expect(w.spawns).toHaveLength(0)
  })

  test('mod at 2.1.332 with dryRun: the dry run answers as it does today and calls no spawn', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, store: offered })
    await $.session.start(sessionStart)
    await set($, 'workerSpawn', 'mod')
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**', dryRun: true } as never))
    expect(text).not.toContain('4. started:')
    expect(w.spawns).toHaveLength(0)
  })
})

describe('MOD-440 (#635): a ready worktree row is started by the mod under workerSpawn mod', () => {
  const brief = (task: string) => `[[brief v=1 task=${task} subtask=main purpose=build tier=standard budget=3-attempts]]\nDo it.`
  const report = (task: string) => `[[report v=1 task=${task} subtask=main branch=b pr=none sha=abc1234 gate=pass files=a]]`
  const queueOf = (w: { state: Map<string, unknown> }) => (w.state.get('chassis-delegation.queue') ?? []) as Record<string, unknown>[]
  const records = (w: { store: Map<string, unknown> }, task: string) => (w.store.get(`delegation.tasks.${task}@${ROOT}`) ?? []) as Record<string, unknown>[]
  const rows = (w: { appended: { text: string }[] }) => w.appended.map(a => a.text).join('\n')
  const OPTS = (mode: string) => ({ options: { maxWorkers: 1, workerSpawn: mode } })
  // MOD-470: `brain` through the options means "not set" (the default is mod), so brain is said in the repo file
  const BRAIN_REPO = { [`${ROOT}/.chassis-delegation.json`]: '{"workerSpawn":"brain"}' }

  /** A runs, B waits behind the one slot; A's hand-back frees it. */
  const handBackA = async ($: Tester, w: { state: Map<string, unknown> }) => {
    await $.agent.spawn(spawnInput({ prompt: brief('T-1'), tool_use_id: 'toolu_A0000001' }))
    const denied = await $.agent.spawn(spawnInput({ prompt: brief('T-2'), tool_use_id: 'toolu_B0000002' }))
    expect(denied.deny).toContain('queued: T-2')
    expect(queueOf(w).map(q => q.task)).toEqual(['T-2'])
    await $.turn.complete(turnInput('agent-1', report('T-1')))
  }

  test('mod at 2.1.332: the verdict row says the mod starts B; after the clock fires B is spawned, a started row follows, and the record says startedBy mod', OPTS('mod'), async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { listAgents: true })
    await $.session.start(sessionStart)
    await handBackA($, w)
    expect(rows(w)).toContain('ready: T-2 — the mod starts it now (workerSpawn mod)')
    expect(rows(w)).not.toContain('run its spawn block')
    expect(w.spawns).toHaveLength(1)
    await w.clock.advance(1)
    expect(w.spawns).toHaveLength(2)
    expect(String(w.spawns[1]?.prompt)).toContain('task=T-2')
    expect(rows(w)).toContain('chassis-delegation: T-2 was ready and the mod started it (attempt 1/3')
    expect(rows(w)).toContain('agent agent-2). Its hand-back wakes this session; to resume it, SendMessage to agent-2.')
    expect(records(w, 'T-2')).toHaveLength(1)
    expect(records(w, 'T-2')[0]).toMatchObject({ attempt: 1, kind: 'spawn', agentId: 'agent-2', startedBy: 'mod' })
    expect(records(w, 'T-2')[0]).not.toHaveProperty('source', 'fallback')
    expect(queueOf(w)).toEqual([])
  })

  test('brain at 2.1.332: the verdict row carries today\'s ready line and nothing is started before readyFallbackMinutes', OPTS('brain'), async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { listAgents: true, files: BRAIN_REPO })
    await $.session.start(sessionStart)
    await handBackA($, w)
    expect(rows(w)).toContain('ready: T-2 — run its spawn block (/dispatch T-2 prints it again)')
    expect(rows(w)).not.toContain('the mod starts it now')
    await w.clock.advance(5 * 60_000)
    expect(w.spawns).toHaveLength(1)
    expect(queueOf(w).map(q => q.task)).toEqual(['T-2'])
  })

  test('mod at 2.1.332, B\'s start refused: modNotStartedRow is posted and B stays queued', OPTS('mod'), async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { listAgents: true, spawnDeny: e => (String(e.prompt).includes('task=T-2') ? 'the engine is busy' : undefined) })
    await $.session.start(sessionStart)
    await handBackA($, w)
    await w.clock.advance(1)
    expect(w.spawns).toHaveLength(1)
    expect(rows(w)).toContain('chassis-delegation: ready T-2 not started by the mod (the engine is busy) — run its spawn block (/dispatch T-2 prints it again)')
    expect(rows(w)).not.toContain('the mod started it')
    expect(queueOf(w).map(q => q.task)).toEqual(['T-2'])
    expect(records(w, 'T-2')).toEqual([])
  })

  test('mod at 2.1.331: the verdict row carries today\'s ready line and the mod starts nothing', OPTS('mod'), async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.331' } })) as never)
    const w = world(on as never, { listAgents: true })
    await $.session.start(sessionStart)
    await handBackA($, w)
    expect(rows(w)).toContain('ready: T-2 — run its spawn block')
    await w.clock.advance(60_000)
    expect(w.spawns).toHaveLength(1)
  })

  test('the fallback row at 2.1.332 with workerSpawn brain says its hand-back wakes this session', { options: { maxWorkers: 1, readyFallbackMinutes: 1 } }, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { listAgents: true, files: BRAIN_REPO })
    await $.session.start(sessionStart)
    await handBackA($, w)
    await w.clock.advance(60_000)
    expect(w.spawns).toHaveLength(2)
    const row = w.appended.map(a => a.text).find(t => t.includes('the mod started it itself')) ?? ''
    expect(row.endsWith('Its hand-back wakes this session.')).toBe(true)
    expect(row).not.toContain("outside the mod's hooks")
  })

  test('MOD-470: with no engine version set a ready worktree row left unclaimed starts no worker, posts no fallback row, and its ready line says why', { options: { maxWorkers: 1, readyFallbackMinutes: 1 } }, async ($, on) => {
    const w = world(on as never, { listAgents: true, files: BRAIN_REPO })
    await $.session.start(sessionStart)
    await handBackA($, w)
    await w.clock.advance(2 * 60_000)
    expect(w.spawns).toHaveLength(1)
    expect(rows(w)).not.toContain('the mod started it itself')
    expect(queueOf(w).map(q => q.task)).toEqual(['T-2'])
    const state = String((await $.prompt.compose(composeInput(['Agent']))).sections.find(x => x.id === 'chassis-delegation:state')?.text ?? '')
    const line = state.split('\n').find(l => l.includes('- ready: T-2')) ?? ''
    expect(line.endsWith('waited 2 min; this Claude Code is older than 2.1.332, where a worker the mod starts runs outside its hooks, so the mod does not start it')).toBe(true)
  })
})

describe('MOD-447 (#648): the mod\'s own spawn is passed through by its prompt alone', () => {
  test('mod at 2.1.332: the engine raises the mod\'s spawn hook for the worker spawn with another folder; the dispatch still answers 4. started and records startedBy mod', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, store: offered, skip: ['agent.spawn'] })
    // from 2.1.332 the engine hands a spawn the mod made back to the mod's own hook, with a folder that is not the one it passed
    let raised = 0
    ;(on as unknown as (n: string, h: unknown) => void)('agent.spawn', async (_$h: unknown, e: Record<string, unknown>, next: { origin?: { plugin?: string } }) => {
      if (next.origin?.plugin === 'chassis-delegation' && raised === 0) {
        raised += 1
        const again = await $.agent.spawn(spawnInput({ prompt: e.prompt, description: e.description, model: e.model, cwd: `${String(e.cwd)}/`, tool_use_id: '' }))
        return again
      }
      w.spawns.push({ ...e })
      return { model: String(e.model ?? ''), agentId: `agent-${w.spawns.length}` }
    })
    await $.session.start(sessionStart)
    await set($, 'workerSpawn', 'mod')
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(text).toContain('4. started:')
    expect(text).not.toContain('ran out of time')
    expect(raised).toBe(1)
    const recs = (w.store.get(`delegation.tasks.BE-101@${ROOT}`) ?? []) as Record<string, unknown>[]
    expect(recs[0]).toMatchObject({ attempt: 1, kind: 'spawn', startedBy: 'mod' })
  })
})
