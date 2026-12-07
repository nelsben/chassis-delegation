// MOD-522: the shared constants live in hooks/lib/regconst.ts, not in hooks/register.ts.
import { test, expect, describe } from './kit.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const mod = await import('../../hooks/lib/regconst.ts')
const source = readFileSync(fileURLToPath(new URL('../../hooks/register.ts', import.meta.url)), 'utf8')
const lib = readFileSync(fileURLToPath(new URL('../../hooks/lib/regconst.ts', import.meta.url)), 'utf8')

describe('MOD-522: hooks/lib/regconst.ts', () => {
  test('K.tasks builds a scoped task key', () => {
    expect(mod.K.tasks('T-1')).toBe('delegation.tasks.T-1')
    expect(mod.K.tasks('T-1', '/r/')).toBe('delegation.tasks.T-1@/r')
  })
  test('the time constants and the plugin name keep their values', () => {
    expect(mod.MIN_MS).toBe(60000)
    expect(mod.HOUR_MS).toBe(3600000)
    expect(mod.PLUGIN).toBe('chassis-delegation')
  })
  // SPEND stays in register.ts: the engine wants a state reference's literals in that file.
  test('it exports exactly the eight names', () => {
    expect(Object.keys(mod).sort()).toEqual(['DEFAULT_BUDGET', 'HOUR_MS', 'K', 'MIN_MS', 'OWED_KINDS', 'PATH_PROP', 'PLUGIN', 'WORK_PANE'])
  })
  test('its only import is scopedId from ./taskkeys', () => {
    const imports = lib.split('\n').filter((l) => /^\s*import\b/.test(l))
    expect(imports).toEqual(["import { scopedId } from './taskkeys'"])
    expect(lib).not.toContain('register')
  })
  test('hooks/register.ts no longer declares K and imports the names from ./lib/regconst', () => {
    expect(source.split('\n').filter((l) => l.startsWith('const K = '))).toEqual([])
    expect(source).toContain("from './lib/regconst'")
  })
})
