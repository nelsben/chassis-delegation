// MOD-577: a read of a GitHub repo's visibility and default branch: the parser, the cached read and the one allowlist form. Pure.
import { test, expect, describe } from './kit.mjs'

const R = () => import('../../hooks/lib/repoview.ts')
const AL = () => import('../../hooks/lib/allow.ts')

const FORM = (repo, fields = 'visibility,defaultBranchRef') => ['gh', 'repo', 'view', repo, '--json', fields]
const LINE = 'gh repo is not on the list: only repo view <landRepo|issueRepo> --json visibility,defaultBranchRef'

describe('MOD-577: parseRepoView', () => {
  test('visibility', async () => {
    const { parseRepoView } = await R()
    expect(parseRepoView('{"visibility":"PUBLIC"}').visibility).toBe('public')
    expect(parseRepoView('{"visibility":"PRIVATE"}').visibility).toBe('private')
    expect(parseRepoView('{"visibility":"INTERNAL"}').visibility).toBe('private')
    expect(parseRepoView('{"visibility":"SECRET"}').visibility).toBe('unknown')
    expect(parseRepoView('{}').visibility).toBe('unknown')
    expect(parseRepoView('not json').visibility).toBe('unknown')
  })
  test('defaultBranch', async () => {
    const { parseRepoView } = await R()
    expect(parseRepoView('{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}')).toEqual({ visibility: 'public', defaultBranch: 'main' })
    const v = parseRepoView('{"visibility":"PUBLIC","defaultBranchRef":null}')
    expect(v.visibility).toBe('public')
    expect('defaultBranch' in v).toBe(false)
    expect('defaultBranch' in parseRepoView('{"visibility":"PUBLIC","defaultBranchRef":{"name":""}}')).toBe(false)
  })
})

describe('MOD-577: readRepoView', () => {
  const fake = answers => {
    const calls = []
    const run = async argv => {
      calls.push(argv)
      const a = answers.shift()
      if (a instanceof Error) throw a
      return a
    }
    return { calls, run }
  }
  const PUB = { exitCode: 0, stdout: '{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}' }

  test('a first read runs once with the exact argv; the cache answers until the ttl', async () => {
    const { readRepoView, REPO_VIEW_TTL_MS } = await R()
    expect(REPO_VIEW_TTL_MS).toBe(600_000)
    const f = fake([PUB, PUB])
    const cache = new Map()
    expect(await readRepoView('o/r', 1000, cache, f.run)).toEqual({ visibility: 'public', defaultBranch: 'main' })
    expect(f.calls).toEqual([FORM('o/r')])
    expect((await readRepoView('o/r', 1000 + 599_999, cache, f.run)).visibility).toBe('public')
    expect(f.calls.length).toBe(1)
    await readRepoView('o/r', 1000 + 600_000, cache, f.run)
    expect(f.calls.length).toBe(2)
  })
  test('a failed run, a throwing run and an unknown parse answer unknown and are not cached', async () => {
    const { readRepoView } = await R()
    const f = fake([{ exitCode: 1, stdout: '' }, new Error('boom'), { exitCode: 0, stdout: '{"visibility":"SECRET"}' }, PUB])
    const cache = new Map()
    expect(await readRepoView('o/r', 0, cache, f.run)).toEqual({ visibility: 'unknown' })
    expect(await readRepoView('o/r', 1, cache, f.run)).toEqual({ visibility: 'unknown' })
    expect(await readRepoView('o/r', 2, cache, f.run)).toEqual({ visibility: 'unknown' })
    expect(f.calls.length).toBe(3)
    expect(cache.size).toBe(0)
    expect((await readRepoView('o/r', 3, cache, f.run)).visibility).toBe('public')
    expect(f.calls.length).toBe(4)
    expect(cache.get('o/r')).toEqual({ at: 3, view: { visibility: 'public', defaultBranch: 'main' } })
  })
  test('a repo not of owner/name shape answers unknown with no run', async () => {
    const { readRepoView } = await R()
    const f = fake([PUB])
    expect(await readRepoView('not a repo', 0, new Map(), f.run)).toEqual({ visibility: 'unknown' })
    expect(await readRepoView('a/b/c', 0, new Map(), f.run)).toEqual({ visibility: 'unknown' })
    expect(f.calls.length).toBe(0)
  })
})

describe('MOD-577: the allowlist form', () => {
  const A = { landRepo: 'o/land', issueRepo: 'o/issues' }
  test('the exact form passes for landRepo and issueRepo', async () => {
    const { checkArgv } = await AL()
    expect(checkArgv(FORM('o/land'), A)).toEqual({ ok: true })
    expect(checkArgv(FORM('o/issues'), A)).toEqual({ ok: true })
    expect(checkArgv(FORM('o/land'), { landRepo: 'o/land' })).toEqual({ ok: true })
    expect(checkArgv(FORM('o/issues'), { issueRepo: 'o/issues' })).toEqual({ ok: true })
  })
  test('every other form is refused', async () => {
    const { checkArgv } = await AL()
    const no = argv => expect(checkArgv(argv, A).ok).toBe(false)
    no(FORM('o/other'))
    no(FORM('o/land', 'visibility'))
    no(FORM('o/land', 'visibility,defaultBranchRef,description'))
    no([...FORM('o/land'), '--web'])
    no([...FORM('o/land'), '-w'])
    no([...FORM('o/land'), 'extra'])
    no(['gh', 'repo', 'view', 'o/land'])
    no(['gh', 'repo', 'view', 'o/land', '--web'])
    no(['gh', 'repo', 'edit', 'o/land'])
    no(['gh', 'repo'])
    expect(checkArgv(FORM('o/land'), {}).ok).toBe(false)
    expect(checkArgv(FORM('o/land'), { landRepo: '' , issueRepo: ''}).ok).toBe(false)
    expect(checkArgv(FORM('o/land'), { landRepo: 'bad' }).ok).toBe(false)
  })
  test('the refusal reason', async () => {
    const { checkArgv } = await AL()
    expect(checkArgv(['gh', 'repo', 'edit', 'o/land'], A)).toEqual({ ok: false, reason: LINE })
    expect(checkArgv(FORM('o/other'), A)).toEqual({ ok: false, reason: LINE })
  })
  test('while /delegation merge runs the exact form passes and the rest is refused', async () => {
    const { checkArgv } = await AL()
    const R0 = '/r'
    const MERGE = { ...A, root: R0, merge: { root: R0, worktree: `${R0}-MOD-1`, branch: 'agent/mod/MOD-1', baseRef: 'origin/main', id: 'MOD-1' } }
    expect(checkArgv(FORM('o/land'), MERGE)).toEqual({ ok: true })
    expect(checkArgv(FORM('o/issues'), MERGE)).toEqual({ ok: true })
    expect(checkArgv(['gh', 'repo', 'edit', 'o/land'], MERGE).ok).toBe(false)
    expect(checkArgv(FORM('o/other'), MERGE).ok).toBe(false)
    expect(checkArgv(FORM('o/land', 'visibility'), MERGE).ok).toBe(false)
    expect(checkArgv(['gh', 'pr', 'list'], MERGE).ok).toBe(false)
  })
})
