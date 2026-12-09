// MOD-610: runVerifyDispatch and mirrorVerifyReview live in hooks/lib/verifydispatch.ts and take the engine interface and one
// deps object. Each test builds a stand-in for `$` (only the nouns the code calls) and a stand-in deps object that records calls.
import { test, expect, describe } from './kit.mjs'

const V = () => import('../../hooks/lib/verifydispatch.ts')
const SHA = 'a'.repeat(40)
const BRIEF = '[[brief v=1 task=MOD-1 subtask=main purpose=build tier=standard repo=here gate=node]]\n\n# MOD-1 — a card\n'

const $ = {
  session: { root: async () => '/repo' },
  clock: { now: async () => 1000 },
  fs: { read: async () => BRIEF, stat: async () => ({ mtimeMs: 1 }), list: async () => [] },
  store: { get: async () => undefined, set: async () => undefined },
  ui: { log: () => undefined },
}

/** A stand-in deps object: every member records its call; `over` replaces members; `store` holds what storeSet wrote. */
const deps = (over = {}) => {
  const calls = []
  const store = {}
  const d = {
    run: async () => ({ ok: true, exitCode: 0, stdout: 'agent/mod/MOD-1\n', stderr: '' }),
    loadRepoConfig: async () => void calls.push('loadRepoConfig'),
    locateTask: async () => ({ tasksDir: 'docs/cards', found: [{ name: 'MOD-1-a-card.md', card: { id: 'MOD-1', title: 'a card', domain: 'mod' } }] }),
    existingBrief: async () => '/repo/.delegation/briefs/MOD-1.brief.md',
    adoptRepo: async () => undefined,
    registerTaskRepo: () => undefined,
    workerRepo: async () => '/repo',
    loadAttempts: async () => [],
    saveAttempts: async (_r, recs) => void calls.push(`save ${recs.length}`),
    agentList: async () => [],
    gitReportFor: async () => ({ report: 'R', base: 'main' }),
    ownerFields: async () => ({}),
    finalize: async () => ({ full: 'FULL', line: 'LINE' }),
    storedSpawnByAgent: async () => undefined,
    dropSpawnCache: id => void calls.push(`drop ${id}`),
    attemptKey: async () => 'AK',
    storeSet: async (k, v) => void (store[k] = v),
    cfg: () => ({ domains: ['mod'], briefDir: '.delegation/briefs', baseRef: 'main', verbosity: 'normal', worktreeRoot: '', agentTypes: {}, tierMap: { standard: 'sonnet' } }),
    ...over,
  }
  return { d, calls, store }
}

describe('MOD-610: runVerifyDispatch', () => {
  test('a task the board cannot place answers with locateTask\'s line, after loading the repo config', async () => {
    const { runVerifyDispatch } = await V()
    const { d, calls } = deps({ locateTask: async () => 'no such repo' })
    expect(await runVerifyDispatch($, d, 'MOD-1', SHA)).toBe('no such repo')
    expect(calls).toEqual(['loadRepoConfig'])
  })

  test('no card gives the one-line refusal naming the folder', async () => {
    const { runVerifyDispatch } = await V()
    const { d } = deps({ locateTask: async () => ({ tasksDir: 'docs/cards', found: [] }) })
    expect(await runVerifyDispatch($, d, 'MOD-1', SHA)).toBe('/dispatch MOD-1 --verify ' + SHA + ': no card under docs/cards (looked for MOD-1-*.md with id: MOD-1)')
  })

  test('no brief names the dispatch-first advice', async () => {
    const { runVerifyDispatch } = await V()
    const { d } = deps({ existingBrief: async () => undefined })
    expect(await runVerifyDispatch($, d, 'MOD-1', SHA)).toContain('no brief for MOD-1')
  })

  test('a finished attempt: saves a verify attempt, finalizes, and answers with the report and the rendered text', async () => {
    const { runVerifyDispatch } = await V()
    const seen = []
    const { d, calls } = deps({ finalize: async (spawn, text) => (seen.push([spawn, text]), { full: 'FULL', line: 'LINE' }) })
    const out = await runVerifyDispatch($, d, 'MOD-1', SHA)
    expect(calls).toEqual(['loadRepoConfig', 'save 1'])
    expect(seen[0][0].key).toBe('verify-MOD-1-main-1')
    expect(seen[0][1]).toBe('R')
    expect(out).toContain('no spawn — the verifier ran on the shared checkout /repo at aaaaaaa (base main)')
    expect(out.split('\n').slice(-2)).toEqual(['synthetic report: R', 'FULL'])
  })
})

describe('MOD-610: mirrorVerifyReview, reached through runVerifyDispatch', () => {
  test('a verdict row holding the reviewer spawn block is copied to the worker record and its posted row', async () => {
    const { runVerifyDispatch } = await V()
    const worker = { key: 'w1', task: 'MOD-1', subtask: 'main', attempt: 1, verdictTurn: 5 }
    const { d, calls, store } = deps({
      storedSpawnByAgent: async () => worker,
      finalize: async () => ({ full: 'FULL SPAWN-BLOCK', line: 'LINE SPAWN-BLOCK' }),
      loadAttempts: async () => [{ task: 'MOD-1', subtask: 'main', attempt: 1, kind: 'build', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'work-present', sha: SHA, at: 1, agentId: 'ag1' }],
    })
    const held = { key: 'verify-MOD-1-main-1', agentId: 'ag1', verdictSpawn: 'SPAWN-BLOCK', verdictLine: 'L' }
    const $s = { ...$, store: { get: async k => (k === 'delegation.spawn.verify-MOD-1-main-1' ? held : undefined), set: async () => undefined } }
    await runVerifyDispatch($s, d, 'MOD-1', SHA)
    expect(calls).toContain('drop ag1')
    expect(store['delegation.spawn.w1']).toEqual({ key: 'w1', task: 'MOD-1', subtask: 'main', attempt: 1, verdictAttempt: 1, verdictLine: 'L', verdictSpawn: 'SPAWN-BLOCK' })
    expect(typeof store['delegation.postedRow.AK']).toBe('string')
    expect(store['delegation.postedRow.AK']).toBe('LINE [[spawn-block v=1]]')
  })

  test('no held spawn block: nothing is mirrored', async () => {
    const { runVerifyDispatch } = await V()
    const { d, calls, store } = deps()
    await runVerifyDispatch($, d, 'MOD-1', SHA)
    expect(Object.keys(store)).toEqual([])
    expect(calls.some(c => c.startsWith('drop'))).toBe(false)
  })
})
