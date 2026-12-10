// MOD-544: the repo file's early list: names of behaviours that are on in that repo only.
import { test, expect, describe } from './kit.mjs'

describe('MOD-544: the early list', () => {
  test('an early list of reportAsk and nope parses to reportAsk only, with one error that names nope', async () => {
    const { parseRepoConfig } = await import('../../hooks/lib/repoconfig.ts')
    const { config, errors } = parseRepoConfig('{"early":["reportAsk","nope"]}')
    expect(config.early).toEqual(['reportAsk'])
    expect(errors).toEqual(['early: "nope" is not a known name (ignored)'])
  })
  test('a comma string gives the same config and the same error as the array', async () => {
    const { parseRepoConfig } = await import('../../hooks/lib/repoconfig.ts')
    const a = parseRepoConfig('{"early":["reportAsk","nope"]}')
    const s = parseRepoConfig('{"early":"reportAsk, nope"}')
    expect(s.config.early).toEqual(['reportAsk'])
    expect(s.config).toEqual(a.config)
    expect(s.errors).toEqual(a.errors)
  })
  test('a name is trimmed, an empty one skipped, a repeat kept once; a value that is no list is one error', async () => {
    const { parseRepoConfig } = await import('../../hooks/lib/repoconfig.ts')
    expect(parseRepoConfig('{"early":[" reportAsk ","","reportAsk"]}').config.early).toEqual(['reportAsk'])
    const bad = parseRepoConfig('{"early":5}')
    expect(bad.config.early).toBeUndefined()
    expect(bad.errors).toEqual(['early: needs a list of names (ignored)'])
    expect(parseRepoConfig('{"early":[]}').config.early).toEqual([])
  })
  test('modResume (MOD-549) is a known name: kept, with no error', async () => {
    const { parseRepoConfig } = await import('../../hooks/lib/repoconfig.ts')
    const { config, errors } = parseRepoConfig('{"early":["reportAsk","modResume"]}')
    expect(config.early).toEqual(['reportAsk', 'modResume'])
    expect(errors).toEqual([])
  })
  test('a retired name gives no error and is not kept', async () => {
    const { parseEarly } = await import('../../hooks/lib/early.ts')
    const errors = []
    expect(parseEarly(['old', 'fresh', 'nope'], errors, '', ['fresh'], ['old'])).toEqual(['fresh'])
    expect(errors).toEqual(['early: "nope" is not a known name (ignored)'])
  })
  test('earlyOn is false without a list or with an empty one, true when the list holds the name; the default is []', async () => {
    const { earlyOn } = await import('../../hooks/lib/early.ts')
    const { mergeConfig } = await import('../../hooks/lib/repoconfig.ts')
    expect(earlyOn({}, 'reportAsk')).toBe(false)
    expect(earlyOn({ early: [] }, 'reportAsk')).toBe(false)
    expect(earlyOn({ early: ['reportAsk'] }, 'reportAsk')).toBe(true)
    expect(mergeConfig({}, {}).early).toEqual([])
  })
  test('planRoutine (MOD-619) is a known name', async () => {
    const { EARLY_KNOWN } = await import('../../hooks/lib/early.ts')
    expect(EARLY_KNOWN).toContain('planRoutine')
  })
})
