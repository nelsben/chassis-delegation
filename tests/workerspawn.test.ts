// MOD-439 (#633): the workerSpawn option. With `mod` on Claude Code 2.1.332 or later a real dispatch of a worktree card starts
// the worker itself; every other case keeps the Agent call the brain makes. Every spawn here lands in the harness; nothing real runs.
import { expect, describe } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, ROOT } from './harness'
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
const STARTED = '4. started: backend on opus · tier=frontier (brief) · attempt 1/3'

describe('MOD-439: workerSpawn mod', () => {
  test('mod at 2.1.332: a worktree dispatch starts the worker, answers 4. started with the agent id, and records startedBy mod', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, agentId: 'agent-318', store: offered })
    await $.session.start(sessionStart)
    await set($, 'workerSpawn', 'mod')
    const text = resultText(await $.tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(text).toContain(`${STARTED} · agent agent-318`)
    expect(text).toContain('To resume it, SendMessage to agent-318.')
    expect(text).not.toContain(SPAWN_BLOCK)
    expect(w.spawns).toHaveLength(1)
    expect(w.spawns[0]).toMatchObject({ cwd: `${ROOT}-BE-101`, model: 'opus' })
    const recs = (w.store.get(`delegation.tasks.BE-101@${ROOT}`) ?? []) as Record<string, unknown>[]
    expect(recs[0]).toMatchObject({ attempt: 1, kind: 'spawn', agentId: 'agent-318', startedBy: 'mod' })
  })

  test('brain at 2.1.332: the dispatch answers with the spawn block and calls no spawn', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, store: offered })
    await $.session.start(sessionStart)
    await set($, 'workerSpawn', 'brain')
    const text = resultText(await $.tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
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
    const text = resultText(await $.tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(text).toContain(SPAWN_BLOCK)
    expect(text).not.toContain('4. started:')
    expect(w.spawns).toHaveLength(0)
  })

  test('mod at 2.1.332 with repo=here: the dispatch answers with the spawn block and calls no spawn', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, store: offered })
    await $.session.start(sessionStart)
    await set($, 'workerSpawn', 'mod')
    const text = resultText(await $.tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**', here: true } as never))
    expect(text).toContain(SPAWN_BLOCK)
    expect(text).not.toContain('4. started:')
    expect(w.spawns).toHaveLength(0)
  })

  test('mod at 2.1.332, a refused start: the answer keeps the spawn block and adds the could-not-start note', BRIEFS, async ($, on) => {
    on('session.version' as never, (() => ({ value: { version: '2.1.332' } })) as never)
    const w = world(on as never, { files: cardFiles(), dirs: cardDirs, run: () => undefined, store: offered, spawnDeny: () => 'not now' })
    await $.session.start(sessionStart)
    await set($, 'workerSpawn', 'mod')
    const text = resultText(await $.tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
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
    const text = resultText(await $.tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**', dryRun: true } as never))
    expect(text).not.toContain('4. started:')
    expect(w.spawns).toHaveLength(0)
  })
})
