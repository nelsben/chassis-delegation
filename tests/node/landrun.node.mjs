// MOD-643: landWith, planParentOf, addToPlan and viewIssue live in hooks/lib/landrun.ts and take the engine interface and one deps object.
// The stand-in for `$` has only the nouns the code calls; the stand-in deps object records calls and the setter's arguments.
import { test, expect, describe } from './kit.mjs'

const L = () => import('../../hooks/lib/landrun.ts')

const mk = (origin, over = {}) => {
  const files = { '/repo/.git/config': origin === undefined ? '' : `[remote "origin"]\n\turl = ${origin}\n`, ...(over.files ?? {}) }
  const written = {}
  return {
    written,
    $: {
      session: { root: async () => '/repo/' },
      clock: { now: async () => 1000 },
      fs: {
        read: async p => { if (p in files) return files[p]; throw new Error('missing') },
        stat: async () => ({ mtimeMs: 1 }),
        list: async () => { throw new Error('no folder') },
        write: async (p, t) => { written[p] = t; files[p] = t },
      },
      store: { get: async () => undefined, set: async () => undefined },
      ui: { log: () => undefined },
    },
  }
}

const deps = (over = {}) => {
  const calls = []
  const d = {
    run: async argv => { calls.push(argv.join(' ')); return { ok: true, exitCode: 0, stdout: '{}', stderr: '' } },
    loadRepoConfig: async () => void calls.push('loadRepoConfig'),
    postBlocked: async () => undefined,
    indexedCards: async () => [],
    ledgerAt: async () => ({ text: '', rows: [], size: 0 }),
    redactRules: async () => ({}),
    approvalRecordsOf: async () => () => undefined,
    fileOne: async () => ({ failed: 'nope' }),
    closeFiled: async () => 'closed',
    addToProject: async () => [],
    setLandRoot: (repo, root) => void calls.push(`set ${repo} ${root}`),
    cfg: () => ({ cardDir: 'docs/cards' }),
    ...over,
  }
  return { d, calls }
}

const args = (over = {}) => ({ type: 'story', title: 'A title', paths: [], ...over })

describe('MOD-643: landWith', () => {
  test('an argument error is returned as it is, before anything runs', async () => {
    const { landWith } = await L()
    const { d, calls } = deps()
    expect(await landWith(mk('x').$, d, { error: 'usage: nope' })).toBe('usage: nope')
    expect(calls).toEqual([])
  })

  test('a remote that is not GitHub names the url, sets an empty repo and the trimmed root, and files nothing', async () => {
    const { landWith } = await L()
    const { d, calls } = deps()
    const { $, written } = mk('git@example.com:a/b.git')
    const out = await landWith($, d, args())
    const lines = out.split('\n')
    expect(lines[0]).toBe('/repo/.delegation/landed/a-title.md')
    expect(lines[1]).toBe('origin is not a GitHub remote (git@example.com:a/b.git); no gh line to print')
    expect(lines).toContain('nothing was filed or dispatched')
    expect(calls).toEqual(['loadRepoConfig', 'set  /repo'])
    expect(Object.keys(written)).toEqual(['/repo/.delegation/landed/a-title.md'])
  })

  test('confirm with a blocked post is refused before anything is written', async () => {
    const { landWith } = await L()
    const { d, calls } = deps({ postBlocked: async () => 'held' })
    const { $, written } = mk('https://github.com/o/r.git')
    expect(await landWith($, d, args({ confirm: true }))).toBe('refused: held')
    expect(calls).toContain('set o/r /repo')
    expect(written).toEqual({})
  })

  test('without confirm a GitHub remote shows the issue and says nothing was filed, with the block as a would-be refusal', async () => {
    const { landWith } = await L()
    const { d } = deps({ postBlocked: async () => 'held' })
    const out = await landWith(mk('https://github.com/o/r.git').$, d, args())
    expect(out).toContain('nothing filed: call land again with confirm: true once the person says yes')
    expect(out).toContain('would be refused: held')
  })

  test('confirm files through fileOne and prints the filed line', async () => {
    const { landWith } = await L()
    const { d } = deps({ fileOne: async o => ({ issue: { url: `https://github.com/${o.ownerRepo}/issues/9`, number: 9 } }) })
    const out = await landWith(mk('https://github.com/o/r.git').$, d, args({ confirm: true }))
    expect(out).toContain('filed #9 https://github.com/o/r/issues/9')
  })
})

describe('MOD-643: viewIssue', () => {
  test('reads state and sub-issues, upper-casing the state', async () => {
    const { viewIssue } = await L()
    const { d, calls } = deps({ run: async argv => { calls.push(argv.join(' ')); return { ok: true, exitCode: 0, stdout: JSON.stringify({ state: 'open', subIssues: [] }), stderr: '' } } })
    const v = await viewIssue(d, '/repo', 'o/r', 5)
    expect(v?.state).toBe('OPEN')
    expect(calls[0]).toContain('gh issue view 5 --repo o/r')
  })

  test('a failed or unreadable read is undefined', async () => {
    const { viewIssue } = await L()
    expect(await viewIssue(deps({ run: async () => ({ ok: true, exitCode: 1, stdout: '', stderr: 'x' }) }).d, '/repo', 'o/r', 5)).toBe(undefined)
    expect(await viewIssue(deps({ run: async () => ({ ok: true, exitCode: 0, stdout: 'not json', stderr: '' }) }).d, '/repo', 'o/r', 5)).toBe(undefined)
  })
})

describe('MOD-643: planParentOf and addToPlan', () => {
  test('no plans folder is no plan parent', async () => {
    const { planParentOf } = await L()
    expect(await planParentOf(mk('x').$, deps().d, '/repo', 3, 'story', [])).toBe(undefined)
  })

  test('addToPlan reports an unreadable file', async () => {
    const { addToPlan } = await L()
    const at = { kind: 'file', file: '.delegation/plans/p.json', idx: [0], parent: { title: 'F' }, owner: { type: 'feature', title: 'F' } }
    expect(await addToPlan(mk('x').$, '/repo', at, { type: 'story', title: 't', paths: [], issue: 4 })).toBe('plan .delegation/plans/p.json not updated: the file could not be read')
  })
})
