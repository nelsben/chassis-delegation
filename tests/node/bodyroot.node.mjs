// MOD-614: body files under a repo root that holds a space or other plain-text characters pass the allowlist; the part the mod builds after the root stays strict. Pure.
import { test, expect, describe } from './kit.mjs'

const AL = () => import('../../hooks/lib/allow.ts')

const ROOT = '/w/Acme Project'
const A = (root = ROOT) => ({ issueRepo: 'o/issues', landRepo: 'o/land', root })
const land = file => ['gh', 'issue', 'create', '--repo', 'o/land', '--title', 'T', '--label', 'type:task', '--body-file', file]
const debriefCreate = file => ['gh', 'issue', 'create', '--repo', 'o/issues', '--title', 'T', '--body-file', file]
const debriefComment = file => ['gh', 'issue', 'comment', '3', '--repo', 'o/issues', '--body-file', file]
const status = file => ['gh', 'issue', 'comment', '3', '--repo', 'o/land', '--body-file', file]
const MERGE = (cfg) => ({ ...cfg, merge: { root: cfg.root, worktree: `${cfg.root}-MOD-1`, branch: 'agent/mod/MOD-1', baseRef: 'origin/main', id: 'MOD-1' } })

describe('MOD-614: a root with a space', () => {
  test('landed, debriefs and status files under it pass', async () => {
    const { checkArgv } = await AL()
    expect(checkArgv(land(`${ROOT}/.delegation/landed/a.md`), A()).ok).toBe(true)
    expect(checkArgv(debriefCreate(`${ROOT}/.delegation/debriefs/x.md`), A()).ok).toBe(true)
    expect(checkArgv(debriefComment(`${ROOT}/.delegation/debriefs/x.md`), A()).ok).toBe(true)
    expect(checkArgv(status(`${ROOT}/.delegation/status/MOD-1-attempt-1-started.md`), A()).ok).toBe(true)
  })
  test('the status comment passes inside a merge context too', async () => {
    const { checkArgv } = await AL()
    expect(checkArgv(status(`${ROOT}/.delegation/status/MOD-1-attempt-1-started.md`), MERGE(A())).ok).toBe(true)
  })
  test('a trailing slash on the root is trimmed', async () => {
    const { checkArgv } = await AL()
    expect(checkArgv(land(`${ROOT}/.delegation/landed/a.md`), A(`${ROOT}/`)).ok).toBe(true)
  })
})

describe('MOD-614: the file name after the folder stays plain', () => {
  const names = { space: 'a b.md', semicolon: 'a;b.md', subshell: '$(x).md', newline: 'a\nb.md', quote: "a'b.md", dquote: 'a"b.md' }
  for (const [label, name] of Object.entries(names)) {
    test(`${label} is refused for land, debriefs and status`, async () => {
      const { checkArgv } = await AL()
      expect(checkArgv(land(`${ROOT}/.delegation/landed/${name}`), A()).ok).toBe(false)
      expect(checkArgv(debriefCreate(`${ROOT}/.delegation/debriefs/${name}`), A()).ok).toBe(false)
      expect(checkArgv(debriefComment(`${ROOT}/.delegation/debriefs/${name}`), A()).ok).toBe(false)
      expect(checkArgv(status(`${ROOT}/.delegation/status/${name}`), A()).ok).toBe(false)
    })
  }
  test('climbing, a dot segment, an empty segment and a trailing slash are refused', async () => {
    const { checkArgv } = await AL()
    const no = argv => expect(checkArgv(argv, A()).ok).toBe(false)
    no(land(`${ROOT}/.delegation/landed/../x.md`))
    no(land(`${ROOT}/.delegation/landed/./x.md`))
    no(land(`${ROOT}/.delegation/landed//x.md`))
    no(land(`${ROOT}/.delegation/landed/`))
    no(debriefCreate(`${ROOT}/.delegation/debriefs/x/`))
    no(status(`${ROOT}/.delegation/status/../x.md`))
  })
  test('a landed file must end .md', async () => {
    const { checkArgv } = await AL()
    expect(checkArgv(land(`${ROOT}/.delegation/landed/a.txt`), A()).ok).toBe(false)
  })
  test('the root with the space dropped, and another root, are refused', async () => {
    const { checkArgv } = await AL()
    expect(checkArgv(land('/w/Acme/.delegation/landed/a.md'), A()).ok).toBe(false)
    expect(checkArgv(land('/w/Other Project/.delegation/landed/a.md'), A()).ok).toBe(false)
    expect(checkArgv(debriefCreate('/w/Acme/.delegation/debriefs/x.md'), A()).ok).toBe(false)
    expect(checkArgv(status('/w/Acme/.delegation/status/a.md'), A()).ok).toBe(false)
  })
})

describe('MOD-614: roots that are refused outright', () => {
  test('not absolute, empty, or holding a control character', async () => {
    const { checkArgv } = await AL()
    for (const root of ['w/Acme Project', 'Acme', '', '/w/Acme\nProject', '/w/Acme\tProject']) {
      const cfg = A(root)
      expect(checkArgv(land(`${root}/.delegation/landed/a.md`), cfg).ok).toBe(false)
      expect(checkArgv(debriefCreate(`${root}/.delegation/debriefs/x.md`), cfg).ok).toBe(false)
      expect(checkArgv(debriefComment(`${root}/.delegation/debriefs/x.md`), cfg).ok).toBe(false)
      expect(checkArgv(status(`${root}/.delegation/status/a.md`), cfg).ok).toBe(false)
    }
  })
  test('no root set refuses', async () => {
    const { checkArgv } = await AL()
    expect(checkArgv(land(`${ROOT}/.delegation/landed/a.md`), { ...A(), root: undefined }).ok).toBe(false)
  })
})

describe('MOD-614: other characters in the root are trusted', () => {
  test('a root with parentheses and an ampersand passes', async () => {
    const { checkArgv } = await AL()
    const root = '/w/Acme (v2) & Co'
    expect(checkArgv(land(`${root}/.delegation/landed/a.md`), A(root)).ok).toBe(true)
    expect(checkArgv(debriefCreate(`${root}/.delegation/debriefs/x.md`), A(root)).ok).toBe(true)
    expect(checkArgv(status(`${root}/.delegation/status/MOD-1-attempt-1-started.md`), A(root)).ok).toBe(true)
  })
})
