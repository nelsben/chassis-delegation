// MOD-615: the gates run when the repo path has a space: the session root's own characters are trusted, nothing else.
import { test, expect, describe } from './kit.mjs'

const AL = () => import('../../hooks/lib/allow.ts')
const GT = () => import('../../hooks/lib/gates.ts')

const ROOT = '/w/Acme Project'
const WT = '/w/Acme Project-MOD-1'
const MAP = { t: 'node --test {worktree}/tests', f: 'cat {files}' }
const FILES = '/w/Acme Project/.delegation/MOD-1/files.txt'

describe('MOD-615: checkArgv with a spaced root', () => {
  test('claude plugin validate|test on the worktree, and its replay form', async () => {
    const { checkArgv } = await AL()
    const a = { root: ROOT }
    for (const verb of ['validate', 'test']) {
      for (const p of [WT, `${WT}-replay`, ROOT]) expect(checkArgv(['claude', 'plugin', verb, p], a).ok, `${verb} ${p}`).toBe(true)
    }
  })
  test('gate-map commands naming {worktree} and {files}', async () => {
    const { checkArgv } = await AL()
    const { gateTemplatesOf, resolveGateRuns } = await GT()
    const a = { root: ROOT, gateTemplates: gateTemplatesOf(MAP) }
    const allowed = argv => checkArgv(argv, a).ok
    for (const id of ['t', 'f']) {
      const g = resolveGateRuns(id, MAP, allowed, FILES, WT)
      expect(g.notRerun).toEqual([])
      expect(g.runs.map(r => r.argv)).toEqual([id === 't' ? ['node', '--test', `${WT}/tests`] : ['cat', FILES]])
    }
    expect(checkArgv(['node', '--test', `${WT}/tests`], a).ok).toBe(true)
    expect(checkArgv(['cat', FILES], a).ok).toBe(true)
  })
  test('a worktree root: plain is trusted, one with a space is not', async () => {
    const { checkArgv } = await AL()
    const p = '/trees/Acme Project-MOD-1'
    expect(checkArgv(['claude', 'plugin', 'test', p], { root: ROOT, worktreeRoot: '/trees' }).ok).toBe(true)
    expect(checkArgv(['claude', 'plugin', 'test', '/my trees/Acme Project-MOD-1'], { root: ROOT, worktreeRoot: '/my trees' }).ok).toBe(false)
    const { gateTemplatesOf } = await GT()
    const a = { root: ROOT, worktreeRoot: '/trees', gateTemplates: gateTemplatesOf(MAP) }
    expect(checkArgv(['node', '--test', `${p}/tests`], a).ok).toBe(true)
  })
  test('still refused', async () => {
    const { checkArgv } = await AL()
    const { gateTemplatesOf } = await GT()
    const a = { root: ROOT, gateTemplates: gateTemplatesOf(MAP) }
    const no = argv => expect(checkArgv(argv, a).ok, JSON.stringify(argv)).toBe(false)
    for (const p of ['/other dir/x', `${WT}/a b`, `${WT};x`, `${WT}$x`, `${WT}'x`, `${WT}"x`, `${WT}\nx`, `${WT}/../x`, '/wAcmeProject/a b', 'Acme Project-MOD-1']) {
      no(['claude', 'plugin', 'validate', p])
      no(['cat', p])
    }
    no(['claude', 'plugin', 'test', WT, 'extra'])
    for (const p of ['/w/Acme Project2', '/w/Acme Project2/x']) {
      no(['claude', 'plugin', 'validate', p])
      no(['node', '--test', `${p}/tests`])
      no(['cat', p])
    }
    expect(checkArgv(['claude', 'plugin', 'test', '/trees/Acme Project2'], { root: ROOT, worktreeRoot: '/trees' }).ok).toBe(false)
    expect(checkArgv(['claude', 'plugin', 'test', ROOT], a).ok).toBe(true)
    expect(checkArgv(['cat', FILES], a).ok).toBe(true)
  })
  test('no root, a relative root or a control-character root: today', async () => {
    const { checkArgv } = await AL()
    for (const root of [undefined, 'w/Acme Project', '/w/Acme\nProject']) {
      const p = root === '/w/Acme\nProject' ? '/w/Acme\nProject-MOD-1' : WT
      expect(checkArgv(['claude', 'plugin', 'test', p], { root }).ok).toBe(false)
    }
    expect(checkArgv(['claude', 'plugin', 'test', '/a b']).ok).toBe(false)
  })
  test('refusal texts', async () => {
    const { checkArgv } = await AL()
    const r = checkArgv(['claude', 'plugin', 'test', '/other dir/x'], { root: ROOT })
    expect(r.reason).toBe("claude plugin test /other dir/x is not an absolute folder (a path with a space passes only under this session's repo folder)")
    expect(checkArgv(['claude', 'plugin', 'test', 'rel'], { root: ROOT }).reason).toBe('claude plugin test rel is not an absolute folder')
    expect(checkArgv(['cat', '/o p'], { root: ROOT }).reason).toBe("cat is not on the list (not git, gh, claude plugin, nor a gate-map command word for word) A path with a space passes only under this session's repo folder.")
    const dd = (verb, p) => checkArgv(['claude', 'plugin', verb, p], { root: ROOT })
    expect(dd('test', '/w/Acme Project-MOD-1/../x').ok).toBe(false)
    expect(dd('test', '/w/Acme Project-MOD-1/../x').reason).toBe('claude plugin test /w/Acme Project-MOD-1/../x is not an absolute folder')
    expect(dd('validate', '/w/Acme Project/../x').ok).toBe(false)
    expect(dd('validate', '/w/Acme Project/../x').reason).toBe('claude plugin validate /w/Acme Project/../x is not an absolute folder')
    expect(dd('test', '/w/Acme Project2').reason).toBe("claude plugin test /w/Acme Project2 is not an absolute folder (a path with a space passes only under this session's repo folder)")
    expect(checkArgv(['cat', 'o p'], { root: ROOT }).reason).toBe('cat is not on the list (not git, gh, claude plugin, nor a gate-map command word for word)')
  })
})

describe('MOD-615: matchesTemplate', () => {
  test('trusted prefixes', async () => {
    const { matchesTemplate, underTrusted } = await GT()
    const t = ['node', '--test', '{worktree}/tests']
    expect(matchesTemplate(['node', '--test', `${WT}/tests`], t)).toBe(false)
    expect(matchesTemplate(['node', '--test', `${WT}/tests`], t, [ROOT])).toBe(true)
    expect(matchesTemplate(['node', '--test', `${WT}/a b/tests`], t, [ROOT])).toBe(false)
    expect(underTrusted('/x/y', ['/x'])).toBe(true)
    expect(underTrusted('/x/y', [])).toBe(false)
    expect(underTrusted('/x y/z', ['x y'])).toBe(false)
  })
})
