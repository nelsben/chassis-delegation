// MOD-648: mergePrepare lives in hooks/lib/mergeprepare.ts and takes the engine interface and one deps object.
// The stand-in for `$` has only the nouns the code calls; the stand-in deps object answers git by its argv and records the setters.
import { test, expect, describe } from './kit.mjs'

const M = () => import('../../hooks/lib/mergeprepare.ts')

const $ = { fs: { read: async () => { throw new Error('missing') }, write: async () => undefined }, ui: { log: () => undefined } }

const mk = (over = {}) => {
  const calls = []
  const ctxSets = []
  const argvSets = []
  const out = (stdout = '') => ({ ok: true, exitCode: 0, stdout, stderr: '' })
  const d = {
    run: async argv => {
      calls.push(argv.join(' '))
      if (argv.includes('status')) return out(over.status ?? '')
      if (argv.includes('rev-parse')) return out('main\n')
      if (argv.includes('get-url')) return out(over.origin ?? 'not a remote\n')
      return out()
    },
    mergeWorktree: async () => ('worktree' in over ? over.worktree : { path: '/wt', branch: 'agent/x/MOD-1' }),
    cardNameIn: async () => 'MOD-1-a-card.md',
    isIgnored: async () => false,
    loadAttempts: async () => [],
    storeSet: async () => undefined,
    cardRepo: async () => 'r',
    takeEngineTurn: async () => ({ release: async () => undefined }),
    spawnGate: async () => out(),
    existingBrief: async () => undefined,
    originOwnerAt: async () => undefined,
    repoVisibility: async () => 'private',
    allowCfg: () => ({}),
    whyOf: r => (r.ok ? 'x' : r.why),
    mergeCtx: () => undefined,
    setMergeCtx: c => void ctxSets.push(c),
    setMergeCheckArgvs: a => void argvSets.push(a),
    cfg: () => ({ redact: [] }),
  }
  return { d, calls, ctxSets, argvSets }
}

const o = { root: '/repo', repo: '/repo', conf: { gateMap: {}, mergeCheckMap: {}, mergeStyle: 'rebase', finishSkip: [] }, id: 'MOD-1', baseRef: 'origin/main', def: 'main', cardDir: 'docs/cards', row: { verdict: 'consistent', next: 'accept', attempt: 1 } }

describe('MOD-648: mergePrepare', () => {
  test('no worktree: refused before the merge context is set', async () => {
    const { mergePrepare } = await M()
    const t = mk({ worktree: undefined })
    const text = await mergePrepare($, t.d, { id: 'MOD-1', finish: false }, o)
    expect(text.includes('MOD-1')).toBe(true)
    expect(t.ctxSets.length).toBe(0)
    expect(t.calls.length).toBe(0)
  })
  test('a dirty worktree is refused before the merge context is set', async () => {
    const { mergePrepare } = await M()
    const t = mk({ status: ' M file.ts\n' })
    const text = await mergePrepare($, t.d, { id: 'MOD-1', finish: false }, o)
    expect(text.includes('file.ts')).toBe(true)
    expect(t.ctxSets.length).toBe(0)
  })
  test('the card found: the context is set once, with the worktree, then a non-GitHub origin refuses', async () => {
    const { mergePrepare } = await M()
    const t = mk()
    const text = await mergePrepare($, t.d, { id: 'MOD-1', finish: false }, o)
    expect(text.includes('origin is not a GitHub remote')).toBe(true)
    expect(t.ctxSets.length).toBe(1)
    expect(t.ctxSets[0].worktree).toBe('/wt')
    expect(t.ctxSets[0].branch).toBe('agent/x/MOD-1')
    expect(t.ctxSets[0].baseRef).toBe('origin/main')
    expect(t.ctxSets[0].cardRel).toBe('docs/cards/MOD-1-a-card.md')
    expect(t.argvSets.length).toBe(0)
  })
})
