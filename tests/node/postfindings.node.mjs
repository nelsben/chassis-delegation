// MOD-606: postCore, findFindings and proposalsOf live in hooks/lib/postfindings.ts and take the engine interface and one deps
// object. Each test builds a small stand-in for `$` (only the nouns the code calls) and a stand-in deps object.
import { test, expect, describe } from './kit.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const P = () => import('../../hooks/lib/postfindings.ts')
const FINDING = { kind: 'went_wrong', surface: 'hooks/foo', fault_class: 'design', severity: 'P2', title: 'The widget stalls on empty input', body: 'It stalls.', evidence: ['a'] }
const FILE = '/repo/.delegation/debriefs/d1.findings.json'

/** A stand-in `$`: an in-memory file map, a root, a HOME, and a log of writes. */
const stand = (files = {}, home = '/home/u') => {
  const writes = []
  const $ = {
    session: { root: async () => '/repo/' },
    env: { get: async (k) => (k === 'HOME' ? home : undefined) },
    store: { get: async () => undefined },
    fs: {
      read: async (p) => {
        if (!(p in files)) throw new Error('ENOENT')
        return files[p]
      },
      write: async (p, t) => {
        writes.push([p, t])
        files[p] = t
      },
    },
  }
  return { $, writes, files }
}

/** A stand-in deps object: `run` answers from a script, `cfg` is a live getter, the rest are small fakes. */
const deps = (o = {}) => {
  const ran = []
  const state = { cfg: { issueRepo: 'o/r', issueRepoOwn: false, redact: ['acme'], ...(o.cfg ?? {}) } }
  const d = {
    run: async (argv) => {
      ran.push(argv)
      return o.run ? o.run(argv) : { ok: true, exitCode: 0, stdout: '[]', stderr: '' }
    },
    loadRepoConfig: async () => {
      if (o.reload) state.cfg = { ...state.cfg, ...o.reload }
    },
    redactRules: async () => ({ repo: 'repo', words: state.cfg.redact }),
    sessionIdOf: async () => o.sid ?? 's1',
    recordDebrief: async () => o.recordDebrief,
    namesIn: async (folder) => (o.names ?? {})[folder] ?? [],
    harnessMine: async () => o.harnessMine ?? [],
    cfg: () => state.cfg,
  }
  return { d, ran, state }
}

describe('MOD-606: hooks/lib/postfindings.ts, postCore', () => {
  test('postCore says posting is off when issueRepo is empty, after reloading the config through deps', async () => {
    const { postCore } = await P()
    const { $ } = stand()
    const { d } = deps({ cfg: { issueRepo: 'o/r' }, reload: { issueRepo: '' } })
    const out = await postCore($, d, 'all', { path: FILE }, { newCount: 0 })
    expect(out.startsWith('debrief post: issueRepo is empty')).toBe(true)
  })

  test('postCore refuses a post while the redact list is empty, and shows the preview with a warning', async () => {
    const { postCore } = await P()
    const files = { [FILE]: JSON.stringify({ debrief: 'd1.json', findings: [FINDING] }) }
    const { $, writes } = stand(files)
    const { d } = deps({ cfg: { redact: [] } })
    const refused = await postCore($, d, 'all', { path: FILE }, { newCount: 0 })
    expect(refused.startsWith('debrief post refused, nothing posted:')).toBe(true)
    const preview = await postCore($, d, '', { path: FILE }, { newCount: 0 })
    expect(preview.startsWith('warning: ')).toBe(true)
    expect(writes.length).toBe(0)
  })

  test('postCore with no argument previews the findings against the tracker and posts nothing', async () => {
    const { postCore } = await P()
    const files = { [FILE]: JSON.stringify({ debrief: 'd1.json', findings: [FINDING], host_findings: [{}] }) }
    const { $, writes } = stand(files)
    const { d, ran } = deps()
    const info = { newCount: -1 }
    const out = await postCore($, d, '', { path: FILE }, info)
    expect(out).toContain(`debrief post: ${FILE} -> o/r (nothing is posted by this form`)
    expect(out).toContain('[1] new')
    expect(out).toContain('title: The widget stalls on empty input')
    expect(out).toContain('1 host_findings set aside (never posted)')
    expect(info.newCount).toBe(1)
    expect(ran.length).toBe(1)
    expect(ran[0].slice(0, 3)).toEqual(['gh', 'issue', 'list'])
    expect(writes.length).toBe(0)
  })

  test('postCore with countOnly fills newCount and returns an empty string', async () => {
    const { postCore } = await P()
    const files = { [FILE]: JSON.stringify({ findings: [FINDING, { ...FINDING, surface: 'x', title: 'Another different thing here' }] }) }
    const { $ } = stand(files)
    const { d } = deps()
    const info = { newCount: 0 }
    expect(await postCore($, d, '', { path: FILE, countOnly: true }, info)).toBe('')
    expect(info.newCount).toBe(2)
  })

  test('postCore all creates one issue through run, writes the body file, and records the number in the findings file', async () => {
    const { postCore } = await P()
    const files = { [FILE]: JSON.stringify({ debrief: 'd1.json', findings: [FINDING] }) }
    const { $, writes } = stand(files)
    const { d, ran } = deps({
      run: (argv) => (argv[2] === 'list' ? { ok: true, exitCode: 0, stdout: '[]', stderr: '' } : { ok: true, exitCode: 0, stdout: 'https://github.com/o/r/issues/42\n', stderr: '' }),
    })
    const out = await postCore($, d, 'all', { path: FILE, auto: true }, { newCount: 0 })
    expect(out).toBe('#42 https://github.com/o/r/issues/42')
    expect(ran.map((a) => a.slice(0, 3).join(' '))).toEqual(['gh issue list', 'gh issue create'])
    expect(writes[0][0]).toBe('/repo/.delegation/debriefs/d1.post-1.md')
    const saved = JSON.parse(files[FILE])
    expect(saved.findings[0].issue).toBe(42)
  })

  test('postCore reports a tracker that cannot be read and posts nothing', async () => {
    const { postCore } = await P()
    const files = { [FILE]: JSON.stringify({ findings: [FINDING] }) }
    const { $, writes } = stand(files)
    const { d } = deps({ run: () => ({ ok: false, why: 'no gh' }) })
    const out = await postCore($, d, 'all', { path: FILE }, { newCount: 0 })
    expect(out).toBe('debrief post: could not check o/r for a finding already covered (no gh); nothing posted')
    expect(writes.length).toBe(0)
  })

  test('postCore without a path looks for the findings file and says where it looked when there is none', async () => {
    const { postCore } = await P()
    const { $ } = stand()
    const { d } = deps()
    const out = await postCore($, d, '', {}, { newCount: 0 })
    expect(out).toContain('debrief post: no findings file for this session; looked in /repo/.delegation/debriefs/, /home/u/.claude/harness/debriefs/')
  })
})

describe('MOD-606: hooks/lib/postfindings.ts, findFindings', () => {
  test('findFindings gives the newest findings file of the repo folder', async () => {
    const { findFindings } = await P()
    const { $ } = stand()
    const { d } = deps({ names: { '/repo/.delegation/debriefs': ['a.findings.json', 'b.findings.json'] } })
    expect(await findFindings($, d, '/repo')).toEqual({ path: '/repo/.delegation/debriefs/b.findings.json' })
  })

  test('findFindings prefers the record findings file when it can be read', async () => {
    const { findFindings } = await P()
    const rec = '/elsewhere/r.json'
    const { $ } = stand({ '/elsewhere/r.findings.json': '{}' })
    const { d } = deps({ recordDebrief: rec })
    expect(await findFindings($, d, '/repo')).toEqual({ path: '/elsewhere/r.findings.json' })
  })

  test('findFindings gives the folders looked in when it finds nothing, and asks harnessMine only then', async () => {
    const { findFindings } = await P()
    const { $ } = stand()
    const { d } = deps({ harnessMine: [] })
    expect(await findFindings($, d, '/repo')).toEqual({ looked: ['/repo/.delegation/debriefs', '/home/u/.claude/harness/debriefs'] })
  })
})

describe('MOD-606: hooks/lib/postfindings.ts, proposalsOf', () => {
  test('proposalsOf gives [] for a name that is not a string or is blank', async () => {
    const { proposalsOf } = await P()
    const { $ } = stand()
    expect(await proposalsOf($, undefined)).toEqual([])
    expect(await proposalsOf($, '  ')).toEqual([])
  })

  test('proposalsOf reads a debrief under the home folder for a leading ~/ and gives its proposal lines', async () => {
    const { proposalsOf } = await P()
    const text = JSON.stringify({ proposed_harness_changes: [{ target: 'CLAUDE.md', proposed_diff_summary: 'add a rule' }] })
    const { $ } = stand({ '/home/u/deb/d1.json': text })
    const got = await proposalsOf($, '~/deb/d1.json')
    expect(got).toEqual(['proposals: 1 for you to review (never posted)', 'CLAUDE.md · add a rule'])
  })

  test('proposalsOf gives [] when the file cannot be read', async () => {
    const { proposalsOf } = await P()
    const { $ } = stand()
    expect(await proposalsOf($, '/nowhere.json')).toEqual([])
  })
})

describe('MOD-606: the file keeps its promises', () => {
  const lib = readFileSync(fileURLToPath(new URL('../../hooks/lib/postfindings.ts', import.meta.url)), 'utf8')
  const source = readFileSync(fileURLToPath(new URL('../../hooks/register.ts', import.meta.url)), 'utf8')
  test('it imports nothing from hooks/register.ts and runs no process itself', () => {
    expect(lib.split('\n').filter((l) => /^\s*import\b/.test(l) && /register'/.test(l))).toEqual([])
    expect(lib).not.toContain('$.process.run(')
  })
  test('register.ts keeps a postCore wrapper and no body of the three functions', () => {
    expect(source).toContain('async function postCore($: Host, argText: string')
    expect(source).not.toContain('async function findFindings(')
    expect(source).not.toContain('async function proposalsOf(')
  })
})
