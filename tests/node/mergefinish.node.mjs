// MOD-649: mergeFinish lives in hooks/lib/mergefinish.ts and takes the engine interface and one deps object.
// The stand-in for `$` has only the nouns the code calls; the stand-in deps object answers git by its argv and records the setters.
import { test, expect, describe } from './kit.mjs'

const M = () => import('../../hooks/lib/mergefinish.ts')

const $ = { fs: { read: async () => { throw new Error('missing') }, write: async () => undefined }, ui: { log: () => undefined }, store: { get: async () => undefined, set: async () => undefined, delete: async () => undefined }, plugin: { root: '/plugin' } }

const mk = (over = {}) => {
  const calls = []
  const ctxSets = []
  const landSets = []
  const parentSets = []
  const out = (stdout = '') => ({ ok: true, exitCode: 0, stdout, stderr: '' })
  const d = {
    run: async argv => {
      calls.push(argv.join(' '))
      if (argv.includes('rev-parse')) return out('abcdef0123456789abcdef0123456789abcdef01\n')
      if (argv.includes('--is-ancestor')) return { ok: true, exitCode: 1, stdout: '', stderr: '' }
      return out()
    },
    appendLedger: async () => undefined,
    brainStampNow: async () => undefined,
    cardNameIn: async () => 'MOD-1-a-card.md',
    cardRepo: async () => 'r',
    clearOwed: async () => undefined,
    dropPathLogs: async () => undefined,
    isIgnored: async () => false,
    ledgerAt: async () => ({ text: '' }),
    loadAttempts: async () => [],
    loadAttemptsRaw: async () => [],
    saveAttempts: async () => undefined,
    mergeWorktree: async () => ('worktree' in over ? over.worktree : { path: '/wt', branch: 'agent/x/MOD-1' }),
    originOwnerAt: async () => undefined,
    raiseReminder: async () => undefined,
    settleReminders: async () => undefined,
    readRecent: rows => [...rows],
    redraw: () => undefined,
    releaseBlocked: async () => [],
    repoVisibility: async () => 'private',
    sessionIdOf: async () => '',
    storeSet: async () => undefined,
    unlockWorktree: async () => undefined,
    splitLabel: l => ({ task: l, subtask: 'main' }),
    whyOf: r => (r.ok ? 'x' : r.why),
    setMergeCtx: c => void ctxSets.push(c),
    setLandRepo: r => void landSets.push(r),
    setParentLine: l => void parentSets.push(l),
    cfg: () => ({ redact: [], ledgerFile: false }),
  }
  return { d, calls, ctxSets, landSets, parentSets }
}

const o = { root: '/repo', repo: '/repo', conf: { gateMap: {}, mergeCheckMap: {}, mergeStyle: 'rebase', finishSkip: [] }, id: 'MOD-1', def: 'main', cardDir: 'docs/cards', discard: false }

describe('MOD-649: mergeFinish', () => {
  test('no worktree and nothing recorded: refused, the context is set only on the gone path after a candidate', async () => {
    const { mergeFinish } = await M()
    const t = mk({ worktree: undefined })
    const text = await mergeFinish($, t.d, o)
    expect(text.includes('MOD-1')).toBe(true)
    expect(text.includes('nothing to merge')).toBe(true)
    expect(t.ctxSets.length).toBe(0)
  })
  test('a worktree whose head is not on origin: the merge context is set, then refused', async () => {
    const { mergeFinish } = await M()
    const t = mk()
    const text = await mergeFinish($, t.d, o)
    expect(text.includes('is not in origin/main yet')).toBe(true)
    expect(t.ctxSets.length).toBe(1)
    expect(t.ctxSets[0].worktree).toBe('/wt')
    expect(t.ctxSets[0].branch).toBe('agent/x/MOD-1')
    expect(t.ctxSets[0].baseRef).toBe('origin/main')
    expect(t.landSets.length).toBe(0)
    expect(t.parentSets.length).toBe(0)
  })
  test('a failed fetch is refused after the context is set', async () => {
    const { mergeFinish } = await M()
    const t = mk()
    const d = { ...t.d, run: async argv => (argv.includes('fetch') ? { ok: true, exitCode: 1, stdout: '', stderr: 'boom' } : t.d.run(argv)) }
    const text = await mergeFinish($, d, o)
    expect(text.includes('git fetch origin failed')).toBe(true)
    expect(t.ctxSets.length).toBe(1)
  })
})
