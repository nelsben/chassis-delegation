// MOD-445 (#641): a gateMap key `<id>@<platform>` and a drive-letter brief path. Pure.
import { test, expect, describe } from './kit.mjs'

describe('MOD-445: findBriefPath reads a drive-letter path whole', () => {
  test('a bare drive path in the spawn prompt (the red test)', async () => {
    const { findBriefPath } = await import('../../hooks/lib/brief.ts')
    expect(findBriefPath('Your brief is the file C:\\w\\.delegation\\briefs\\T-1.brief.md.')).toBe('C:\\w\\.delegation\\briefs\\T-1.brief.md')
  })
  test('a quoted drive path may hold a space; a backticked one; a mixed one; a lower-case letter', async () => {
    const { findBriefPath } = await import('../../hooks/lib/brief.ts')
    expect(findBriefPath('Your brief is the file "C:\\My Work\\.delegation\\briefs\\T-1.brief.md".')).toBe('C:\\My Work\\.delegation\\briefs\\T-1.brief.md')
    expect(findBriefPath('Your brief is the file `C:\\w\\.delegation\\briefs\\T-1.brief.md`.')).toBe('C:\\w\\.delegation\\briefs\\T-1.brief.md')
    expect(findBriefPath('Your brief is the file C:/w\\x\\T-1.brief.md.')).toBe('C:/w\\x\\T-1.brief.md')
    expect(findBriefPath('Your brief is the file c:\\w\\T-1.brief.md.')).toBe('c:\\w\\T-1.brief.md')
  })
  test('an unquoted drive path with a single space inside a segment is read whole', async () => {
    const { findBriefPath } = await import('../../hooks/lib/brief.ts')
    expect(findBriefPath('Your brief is the file C:\\My Work\\briefs\\T-1.brief.md.')).toBe('C:\\My Work\\briefs\\T-1.brief.md')
  })
  test('a POSIX path is found as before; a relative path stays the fallback and is never a drive path', async () => {
    const { findBriefPath } = await import('../../hooks/lib/brief.ts')
    expect(findBriefPath('Your brief is the file /w/.delegation/briefs/T-1.brief.md.')).toBe('/w/.delegation/briefs/T-1.brief.md')
    expect(findBriefPath('Your brief is the file "/my work/T-1.brief.md".')).toBe('/my work/T-1.brief.md')
    expect(findBriefPath('Read .delegation/briefs/T-1.brief.md first.')).toBe('.delegation/briefs/T-1.brief.md')
    expect(findBriefPath('no brief here')).toBe(undefined)
  })
})

describe('MOD-445: resolveBriefPath and briefHanded', () => {
  test('a drive path is returned unchanged; a relative path joins onto a drive-letter cwd', async () => {
    const { resolveBriefPath } = await import('../../hooks/lib/brief.ts')
    expect(resolveBriefPath('C:\\w\\.delegation\\briefs\\T-1.brief.md', undefined, '/root')).toBe('C:\\w\\.delegation\\briefs\\T-1.brief.md')
    expect(resolveBriefPath('c:/w/T-1.brief.md', 'C:\\x', '/root')).toBe('c:/w/T-1.brief.md')
    expect(resolveBriefPath('briefs/T-1.brief.md', 'C:/w', '/root')).toBe('C:/w/briefs/T-1.brief.md')
    expect(resolveBriefPath('briefs/T-1.brief.md', 'rel', '/root')).toBe('/root/briefs/T-1.brief.md')
    expect(resolveBriefPath('/a/T-1.brief.md', undefined, '/root')).toBe('/a/T-1.brief.md')
  })
  test('briefHanded accepts a drive path, bare and in backticks', async () => {
    const { briefHanded } = await import('../../hooks/lib/brief.ts')
    const p = 'C:\\w\\.delegation\\briefs\\T-1.brief.md'
    expect(briefHanded(`Your brief is the file ${p}.`, p)).toBe(true)
    expect(briefHanded(`Your brief is the file \`${p}\`.`, p)).toBe(true)
    expect(briefHanded(`See ${p}.`, p)).toBe(false)
  })
  test('isAbsPath', async () => {
    const { isAbsPath } = await import('../../hooks/lib/brief.ts')
    for (const p of ['/x', 'C:\\x', 'c:/x']) expect(isAbsPath(p)).toBe(true)
    for (const p of ['C:x', 'x/y', '~/x', '']) expect(isAbsPath(p)).toBe(false)
  })
})

describe('MOD-445: platformOf and gateMapFor', () => {
  test('platformOf maps the engine value', async () => {
    const { platformOf } = await import('../../hooks/lib/repoconfig.ts')
    expect(platformOf({ platform: 'windows' })).toBe('win32')
    expect(platformOf({ platform: 'macos' })).toBe('darwin')
    expect(platformOf({ platform: 'linux' })).toBe('linux')
    expect(platformOf({ platform: 'wsl' })).toBe('linux')
    expect(platformOf({ platform: 'unknown' })).toBe(undefined)
    expect(platformOf({})).toBe(undefined)
    expect(platformOf(undefined)).toBe(undefined)
  })
  test('gateMapFor: the platform key replaces the plain one, in either order; the others are left out', async () => {
    const { gateMapFor } = await import('../../hooks/lib/repoconfig.ts')
    const map = { test: 'a', 'test@win32': 'b' }
    expect(gateMapFor(map, 'win32')).toEqual({ test: 'b' })
    expect(gateMapFor(map, 'darwin')).toEqual({ test: 'a' })
    expect(gateMapFor(map, undefined)).toEqual({ test: 'a' })
    expect(gateMapFor({ 'test@win32': 'b', test: 'a' }, 'win32')).toEqual({ test: 'b' })
    expect(gateMapFor({ 'lint@linux': 'l' }, 'linux')).toEqual({ lint: 'l' })
    expect(gateMapFor({ 'lint@linux': 'l' }, 'darwin')).toEqual({})
    expect(gateMapFor({ 'lint@linux': 'l' }, undefined)).toEqual({})
    expect(gateMapFor({ test: 'a', fast: 'f', _empty: 'fast' }, 'linux')).toEqual({ test: 'a', fast: 'f', _empty: 'fast' })
    expect(map).toEqual({ test: 'a', 'test@win32': 'b' })
  })
  test('mergeConfig keeps an @ key from any layer; gateMapFor runs on the merged map', async () => {
    const { parseRepoConfig, mergeConfig, gateMapFor } = await import('../../hooks/lib/repoconfig.ts')
    const repo = parseRepoConfig('{"gateMap":{"test":"node --version"}}').config
    const settings = parseRepoConfig('{"gateMap":{"test@win32":"node --help"}}').config
    const eff = mergeConfig(repo, settings)
    expect(eff.gateMap).toEqual({ test: 'node --version', 'test@win32': 'node --help' })
    expect(gateMapFor(eff.gateMap, 'win32')).toEqual({ test: 'node --help' })
  })
})

describe('MOD-445: parseRepoConfig on an @ key', () => {
  test('an unknown platform is a named error and the key is left out; a known one is kept', async () => {
    const { parseRepoConfig } = await import('../../hooks/lib/repoconfig.ts')
    const r = parseRepoConfig('{"gateMap":{"test":"node --version","test@win64":"node --help","test@linux":"node --help"}}')
    expect(r.errors).toEqual(['gateMap.test@win64: unknown platform "win64" (use win32, darwin or linux; ignored)'])
    expect(r.config.gateMap).toEqual({ test: 'node --version', 'test@linux': 'node --help' })
  })
  test('an empty id before the @ is an unknown-platform error too', async () => {
    const { parseRepoConfig } = await import('../../hooks/lib/repoconfig.ts')
    const r = parseRepoConfig('{"gateMap":{"test":"node --version","@win32":"node --help"}}')
    expect(r.errors).toHaveLength(1)
    expect(r.errors[0]).toContain('gateMap.@win32: unknown platform "win32"')
    expect(r.config.gateMap).toEqual({ test: 'node --version' })
  })
  test('_empty naming an @ key is an error and is ignored; the command check still applies to an @ key', async () => {
    const { parseRepoConfig } = await import('../../hooks/lib/repoconfig.ts')
    const r = parseRepoConfig('{"gateMap":{"test":"node --version","test@win32":"node --help","_empty":"test@win32"}}')
    expect(r.errors).toHaveLength(1)
    expect(r.errors[0]).toContain('gateMap._empty')
    expect(r.errors[0]).toContain('names no gate id in the map (ignored)')
    expect(r.config.gateMap).toEqual({ test: 'node --version', 'test@win32': 'node --help' })
    const bad = parseRepoConfig('{"gateMap":{"test":"node --version","test@win32":"sh -c x"}}')
    expect(bad.errors).toHaveLength(1)
    expect(bad.errors[0]).toContain('gateMap.test@win32')
    expect(bad.config.gateMap).toEqual({ test: 'node --version' })
  })
})
