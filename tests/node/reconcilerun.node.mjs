// MOD-642: reconcileWith lives in hooks/lib/reconcilerun.ts and takes the engine interface and one deps object.
// The stand-in for `$` has only the nouns the code calls; the stand-in deps object records calls and the setter's arguments.
import { test, expect, describe } from './kit.mjs'

const R = () => import('../../hooks/lib/reconcilerun.ts')

const mk = (origin, over = {}) => {
  const files = { '/repo/.git/config': origin === undefined ? '' : `[remote "origin"]\n\turl = ${origin}\n` }
  return {
    session: { root: async () => '/repo/' },
    clock: { now: async () => 1000 },
    fs: { read: async p => { if (p in files) return files[p]; throw new Error('missing') }, stat: async () => ({ mtimeMs: 1 }), list: async () => [], write: async () => undefined },
    store: { get: async () => undefined, set: async () => undefined },
    ui: { log: () => undefined },
    ...over,
  }
}

const deps = (over = {}) => {
  const calls = []
  const d = {
    run: async argv => { calls.push(argv.join(' ')); return { ok: true, exitCode: 0, stdout: '{}', stderr: '' } },
    loadRepoConfig: async () => void calls.push('loadRepoConfig'),
    postBlocked: async () => undefined,
    pauseOffBudget: async () => true,
    indexedCards: async () => [],
    ledgerAt: async () => ({ text: '', rows: [], size: 0 }),
    setLandRoot: (repo, root) => void calls.push(`set ${repo} ${root}`),
    cfg: () => ({ cardDir: 'docs/cards' }),
    ...over,
  }
  return { d, calls }
}

describe('MOD-642: reconcileWith', () => {
  test('an argument error is returned as it is, before anything runs', async () => {
    const { reconcileWith } = await R()
    const { d, calls } = deps()
    expect(await reconcileWith(mk('x'), d, { error: 'usage: nope' })).toBe('usage: nope')
    expect(calls).toEqual([])
  })

  test('a remote that is not GitHub answers with the url and sets an empty repo and the trimmed root', async () => {
    const { reconcileWith } = await R()
    const { d, calls } = deps()
    expect(await reconcileWith(mk('git@example.com:a/b.git'), d, { issue: 1, confirm: false })).toBe('tree reconcile: origin is not a GitHub remote (git@example.com:a/b.git)')
    expect(calls).toEqual(['loadRepoConfig', 'set  /repo'])
  })

  test('no origin at all names no url', async () => {
    const { reconcileWith } = await R()
    const { d } = deps()
    expect(await reconcileWith(mk(undefined), d, { issue: 1, confirm: false })).toBe('tree reconcile: origin is not a GitHub remote (no url)')
  })

  test('a GitHub remote calls the setter with the repo and root, then reads the issue', async () => {
    const { reconcileWith } = await R()
    const { d, calls } = deps({ run: async argv => { calls.push(argv.join(' ')); return { ok: true, exitCode: 1, stdout: '', stderr: 'boom' } } })
    const out = await reconcileWith(mk('https://github.com/o/r.git'), d, { issue: 7, confirm: false })
    expect(out).toBe('tree reconcile: gh issue view failed: boom')
    expect(calls[1]).toBe('set o/r /repo')
    expect(calls[2]).toContain('gh issue view 7 --repo o/r')
  })

  test('confirm with a blocked post is refused', async () => {
    const { reconcileWith } = await R()
    const { d } = deps({ postBlocked: async () => 'held' })
    expect(await reconcileWith(mk('https://github.com/o/r.git'), d, { issue: 7, confirm: true })).toBe('refused: held')
  })
})
