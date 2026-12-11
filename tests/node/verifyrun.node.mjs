// MOD-650: the verify run lives in hooks/lib/verifyrun.ts and takes the engine interface and one deps object.
// The stand-in for `$` has only the nouns the code calls; the stand-in deps object answers git by its argv and records the gate-tail writes.
import { test, expect, describe } from './kit.mjs'

const V = () => import('../../hooks/lib/verifyrun.ts')

const mk$ = (files = {}) => ({
  fs: {
    read: async p => {
      if (p in files) return files[p]
      throw new Error('ENOENT')
    },
    write: async (p, t) => void (files[p] = t),
    stat: async () => {
      throw new Error('ENOENT')
    },
    list: async () => [],
  },
  session: { root: async () => '/root' },
  ui: { log: () => undefined },
  store: { get: async () => undefined, set: async () => undefined, delete: async () => undefined },
  plugin: { root: '/plugin' },
})

const out = (stdout = '', exitCode = 0) => ({ ok: true, exitCode, stdout, stderr: '' })

const mkDeps = (over = {}) => {
  const calls = []
  const adds = []
  const drops = []
  const ledger = []
  const d = {
    run: async argv => {
      calls.push(argv.join(' '))
      return out()
    },
    allowCfg: () => ({ gateTemplates: [], domains: [], cardDir: 'docs/cards' }),
    adoptRepo: async () => undefined,
    appendLedger: async row => void ledger.push(row),
    bothLines: async () => [],
    gateTimeoutMs: () => 1000,
    inFlightHere: async () => [],
    laneOf: () => undefined,
    loadAttempts: async () => [],
    loadRepoConfig: async () => undefined,
    outsideDeps: () => ({ cardRepo: async () => 'r', sessionRootOf: async () => '/root', storeSet: async () => undefined }),
    sessionIdOf: async () => 's1',
    spawnGate: async () => out(),
    takeEngineTurn: async () => ({ release: async () => undefined }),
    unlockWorktree: async () => undefined,
    workerRepo: async (spawn, headerRepo, root) => headerRepo ?? root,
    dropGateTail: key => void drops.push(key),
    addGateTail: (key, lines) => void adds.push([key, lines]),
    cfg: () => ({ gateMap: {}, baseRef: 'origin/main', ignore: [], cardDir: 'docs/cards', applyAmends: true, scopeAmends: 'new-files' }),
    ...over,
  }
  return { d, calls, adds, drops, ledger }
}

const spawn = { task: 'T-1', subtask: 'main', attempt: 1, lineage: 1, briefPath: '/root/.delegation/briefs/T-1.brief.md' }

describe('MOD-650: runVerify', () => {
  test('a brief that cannot be read: unverified, nothing run', async () => {
    const { runVerify } = await V()
    const t = mkDeps()
    const r = await runVerify(mk$(), t.d, spawn, '', '')
    expect(r.verdict).toBe('unverified')
    expect(r.lines[0].includes('could not be read; verify skipped')).toBe(true)
    expect(t.calls.length).toBe(0)
    expect(t.drops.length).toBe(0)
  })
  test('a repo=none brief with no usable contract ends without a gate', async () => {
    const { runVerify } = await V()
    const t = mkDeps()
    const files = { [spawn.briefPath]: '[[brief v=1 task=T-1 subtask=main purpose=build repo=none]]\n\n# T-1\n' }
    const r = await runVerify(mk$(files), t.d, spawn, '', '')
    expect(r.noRepo).toBe(true)
    expect(r.verdict).toBe('refused')
    expect(t.calls.length).toBe(0)
    expect(t.adds.length).toBe(0)
  })
  test('a folder that is not a work tree is the no-repo path too', async () => {
    const { runVerify } = await V()
    const t = mkDeps({ run: async () => out('', 128) })
    const files = { [spawn.briefPath]: '[[brief v=1 task=T-1 subtask=main purpose=build]]\n\n# T-1\n' }
    const r = await runVerify(mk$(files), t.d, spawn, '', '')
    expect(r.noRepo).toBe(true)
  })
})

describe('MOD-650: patchIdOf', () => {
  test('a patch and a patch-id line give the id', async () => {
    const { patchIdOf } = await V()
    const t = mkDeps({
      run: async argv => (argv.includes('patch-id') ? out(`${'1234abcd'.repeat(5)} ${'deadbeef'.repeat(5)}\n`) : out('diff --git a/x b/x\n+x\n')),
    })
    const id = await patchIdOf(mk$(), t.d, '/repo', 'deadbeef')
    expect(id).toBe('1234abcd'.repeat(5))
  })
  test('an empty patch gives nothing', async () => {
    const { patchIdOf } = await V()
    const t = mkDeps({ run: async () => out('') })
    expect(await patchIdOf(mk$(), t.d, '/repo', 'deadbeef')).toBe(undefined)
  })
  test('PATCH_MAX is two million characters', async () => {
    const { PATCH_MAX } = await V()
    expect(PATCH_MAX).toBe(2_000_000)
  })
})

describe('MOD-650: pathsAtBase', () => {
  test('a repo=none brief says error for every path', async () => {
    const { pathsAtBase } = await V()
    const t = mkDeps()
    const m = await pathsAtBase(mk$(), t.d, spawn, '[[brief v=1 task=T-1 subtask=main purpose=build repo=none]]', undefined, ['a', 'b'])
    expect([...m.entries()]).toEqual([['a', 'error'], ['b', 'error']])
  })
  test('rev-parse exit 0 is exists and exit 1 is new', async () => {
    const { pathsAtBase } = await V()
    const t = mkDeps({
      run: async argv => {
        const last = argv[argv.length - 1]
        if (argv.includes('--verify') && last.endsWith(':have')) return out('x\n', 0)
        if (argv.includes('--verify') && last.endsWith(':new')) return out('', 1)
        return out('origin/main\n', 0)
      },
    })
    const m = await pathsAtBase(mk$(), t.d, spawn, '[[brief v=1 task=T-1 subtask=main purpose=build repo=here]]', undefined, ['have', 'new'])
    expect(m.get('have')).toBe('exists')
    expect(m.get('new')).toBe('new')
  })
})

describe('MOD-650: the small helpers', () => {
  test('GATE_TAIL_LINES keeps its name and value', async () => {
    const { GATE_TAIL_LINES } = await V()
    expect(GATE_TAIL_LINES).toBe(8)
  })
  test('readRed says a missing file does not exist', async () => {
    const { readRed } = await V()
    expect(await readRed(mk$(), '/nope')).toEqual({ exists: false })
  })
  test('statArtefact says a missing path is not there', async () => {
    const { statArtefact } = await V()
    expect(await statArtefact(mk$(), '/nope')).toEqual({ exists: false })
  })
  test('lockWorktree is true only on exit 0', async () => {
    const { lockWorktree } = await V()
    expect(await lockWorktree(mk$(), mkDeps().d, '/repo', '/wt')).toBe(true)
    expect(await lockWorktree(mk$(), mkDeps({ run: async () => out('', 1) }).d, '/repo', '/wt')).toBe(false)
  })
  test('liveNote says nothing when ps cannot be read', async () => {
    const { liveNote } = await V()
    const t = mkDeps({ run: async () => ({ ok: false, why: 'refused' }) })
    expect(await liveNote(mk$(), t.d, '/root', '/wt')).toBe(undefined)
  })
})
