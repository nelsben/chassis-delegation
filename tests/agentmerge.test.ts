import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, ROOT, NOW, type RunAnswer, type World } from './harness'

// MOD-537 (#769): a merge command run by a helper agent (one the mod holds no card worker's or reviewer's spawn record for)
// is recorded like the brain's own: the attempt retires as merged, the owed entry clears and an accept row is written,
// marked by: agent with the agent's id. A card worker's or a reviewer's merge command is still not recorded.
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const TASKS = (task: string) => `delegation.tasks.${task}@${ROOT}`
const sha = (n: number) => n.toString(16).padStart(40, 'a')
const BASE = 'b'.repeat(40)
const record = { task: 'T-1', subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 600_000, root: ROOT, sha: sha(1), baseSha: BASE }
/** A spawn record as the mod keeps it under `delegation.spawn.<key>`, with the pointer from the agent's id. */
const spawnOf = (agentId: string, over: Record<string, unknown> = {}) => ({
  [`delegation.agent.${agentId}`]: `k-${agentId}`,
  [`delegation.spawn.k-${agentId}`]: { key: `k-${agentId}`, task: 'T-1', subtask: 'main', adhoc: false, attempt: 1, lineage: 1, tier: 'standard', alias: 'sonnet', budget: 3, purpose: 'build', description: 'd', subagentType: 'general-purpose', agentId, at: NOW - 60_000, ...over },
})
const ledgerOf = (w: World) => (w.files.get(LEDGER) ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
const accepts = (w: World) => ledgerOf(w).filter(r => r.kind === 'accept')
const git = (argv: string[]): RunAnswer | undefined => (argv[0] === 'git' ? { exitCode: 1, stdout: '' } : undefined)
const ran = () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never

const MERGE = 'gh pr merge agent/mod/T-1 --rebase'
const go = async ($: Parameters<NonNullable<Parameters<typeof test>[2]>>[0], on: Parameters<NonNullable<Parameters<typeof test>[2]>>[1], command: string, agentId: string | undefined, store: Record<string, unknown> = {}) => {
  const w = world(on, { run: git, store: { [TASKS('T-1')]: [record], ...store } })
  on('tool.call', { tool: 'Bash' }, ran)
  await $.session.start(sessionStart)
  await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command, ...(agentId ? { agentId } : {}) } as never)
  return w
}

describe('MOD-537: a merge run by a helper agent is recorded like the brain\'s own', () => {
  test('gh pr merge of a task\'s branch run by an agent with no spawn record writes an accept row with by agent', async ($, on) => {
    const owedRow = { task: 'T-1', attempt: 1, verdict: 'consistent', line: 'chassis-delegation: T-1 consistent', at: NOW - 300_000, owed: 'T-1: merge it' }
    const w = await go($, on, MERGE, 'helper-1', { 'delegation.recent.sess-1': [owedRow] })
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ task: 'T-1', subtask: 'main', attempt: 1, how: 'merged', route: 'hand', by: 'agent', byAgent: 'helper-1' })
    const recent = w.store.get('delegation.recent.sess-1') as Record<string, unknown>[]
    expect(recent).toHaveLength(1)
    expect(recent[0]).not.toHaveProperty('owed')
    const rec = (w.store.get(TASKS('T-1')) as Record<string, unknown>[])[0]
    expect(rec?.retired).toBe('merged')
  })

  test('(a) the same command from the task\'s own worker writes no row', async ($, on) => {
    const w = await go($, on, MERGE, 'worker-1', spawnOf('worker-1'))
    expect(accepts(w)).toHaveLength(0)
  })

  test('(b) the same command from a reviewer\'s agent id writes no row', async ($, on) => {
    const w = await go($, on, MERGE, 'rev-1', spawnOf('rev-1', { review: { worker: 'worker-1', sha: sha(1) }, purpose: 'review' }))
    expect(accepts(w)).toHaveLength(0)
  })

  test('(c) the same command from an agent whose spawn record is marked adhoc writes the row', async ($, on) => {
    const w = await go($, on, MERGE, 'adhoc-1', spawnOf('adhoc-1', { adhoc: true, task: 'adhoc-1' }))
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ task: 'T-1', how: 'merged', route: 'hand', by: 'agent', byAgent: 'adhoc-1' })
  })

  test('(d) the same command with no agent id writes the row with no by and no byAgent', async ($, on) => {
    const w = await go($, on, MERGE, undefined)
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ task: 'T-1', how: 'merged', route: 'hand' })
    expect(accepts(w)[0]).not.toHaveProperty('by')
    expect(accepts(w)[0]).not.toHaveProperty('byAgent')
  })

  test('(e) a command from an agent that names no branch and no pull request number writes no row', async ($, on) => {
    const w = await go($, on, 'gh pr merge --rebase', 'helper-1')
    expect(accepts(w)).toHaveLength(0)
  })

  test('a merge run by a helper agent by git merge of the branch is recorded too', async ($, on) => {
    const w = await go($, on, 'git merge agent/mod/T-1', 'helper-2')
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ by: 'agent', byAgent: 'helper-2' })
  })
})
