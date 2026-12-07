// MOD-526: the other-repo target helpers in hooks/lib/targets.ts, run against a stand-in engine interface. Pure.
import { test, expect, describe } from './kit.mjs'

const T = () => import('../../hooks/lib/targets.ts')

// A target with a gate map: the id `test` names a command; `lint` is a one-off command.
const target = (over = {}) => ({
  path: '/work/other',
  name: 'other',
  hasConfig: true,
  gateMap: { test: 'npm test' },
  refusedGates: {},
  detected: false,
  domains: [],
  cardDir: '.delegation/cards',
  spendByTier: {},
  baseRef: 'main',
  briefExtra: '',
  briefLocal: '',
  ...over,
})

// A stand-in for the engine's $: a folder listing in `files`, env in `env`, and a debug log in `logs`.
const stand = (files = {}, env = {}) => {
  const logs = []
  const $ = {
    env: { get: async k => env[k] },
    fs: {
      read: async p => {
        if (p in files) return files[p]
        throw new Error(`ENOENT ${p}`)
      },
      exists: async p => p in files,
      list: async () => {
        throw new Error('ENOENT')
      },
    },
    session: { root: async () => '/work/session' },
    ui: { log: (text) => logs.push(text), toast: () => {} },
  }
  return { $, logs }
}

describe('MOD-526: targets.ts holds the other-repo target helpers', () => {
  test('gateCommands gives a gate id\'s command from the target\'s gate map and leaves a one-off command as it is', async () => {
    const { gateCommands } = await T()
    const t = target({ gateMap: { test: 'npm test', lint: 'npm run lint' } })
    expect(gateCommands(t, ['test'])).toBe('npm test')
    expect(gateCommands(t, ['test', 'pytest -q'])).toBe('npm test, pytest -q')
    expect(gateCommands(t, ['lint', 'test'])).toBe('npm run lint, npm test')
  })

  test('oneOffGates returns nothing for an id that is in the target\'s gate map', async () => {
    const { oneOffGates } = await T()
    const t = target({ gateMap: { test: 'npm test' } })
    expect(oneOffGates(t, ['test'])).toEqual([])
  })

  test('repoLine prints config: none and gate: (none) for a target with no config and no gate ids', async () => {
    const { repoLine } = await T()
    const t = target({ hasConfig: false, gateMap: {} })
    expect(repoLine(t, [])).toBe('repo: /work/other (config: none, gate: (none))')
  })

  test('resolveRepo gives an error when the folder has no .git', async () => {
    const { resolveRepo } = await T()
    const { $ } = stand({})
    const r = await resolveRepo($, '/work/other', '/work/session')
    expect('error' in r).toBe(true)
    expect(r.error).toContain('is not a git checkout')
  })

  test('MOD-545: loadTarget of a folder with no config gives the merge defaults: rebase, no leftover paths, no merge check', async () => {
    const { loadTarget } = await T()
    const { $ } = stand({})
    const t = await loadTarget($, '/work/other', undefined)
    expect(t.mergeStyle).toBe('rebase')
    expect(t.finishSkip).toEqual([])
    expect(t.mergeCheckMap).toEqual({})
  })

  test('loadTarget of a folder with no config file and no test markers gives hasConfig false, detected false and an empty gate map', async () => {
    const { loadTarget } = await T()
    const { $ } = stand({})
    const t = await loadTarget($, '/work/other', undefined)
    expect(t.hasConfig).toBe(false)
    expect(t.detected).toBe(false)
    expect(t.gateMap).toEqual({})
  })
})
