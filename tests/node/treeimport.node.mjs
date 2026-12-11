// MOD-646: treeImportWith and viewIssueForTree live in hooks/lib/treeimport.ts and take the engine interface and one deps object.
// The stand-in for `$` has only the nouns the code calls; the stand-in deps object records calls and the setter's arguments.
import { test, expect, describe } from './kit.mjs'

const T = () => import('../../hooks/lib/treeimport.ts')

const PLAN = { version: 1, items: [{ type: 'story', title: 'First story' }, { type: 'story', title: 'Second story' }] }

const mk = (origin, over = {}) => {
  const files = {
    '/repo/.git/config': origin === undefined ? '' : `[remote "origin"]\n\turl = ${origin}\n`,
    '/repo/.delegation/plans/p.json': JSON.stringify(PLAN),
    ...(over.files ?? {}),
  }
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
  let n = 100
  const d = {
    run: async argv => { calls.push(argv.join(' ')); return { ok: true, exitCode: 0, stdout: JSON.stringify({ state: 'open' }), stderr: '' } },
    loadRepoConfig: async () => void calls.push('loadRepoConfig'),
    redactRules: async () => ({}),
    postBlocked: async () => undefined,
    knownChecks: () => ['test', 'person'],
    approvalRecordsOf: async () => () => undefined,
    pauseOffBudget: async () => true,
    repoVisibility: async () => 'private',
    entryPost: async () => ({ refused: 'no' }),
    entryRead: async () => ({ fail: 'no' }),
    fileOne: async o => { calls.push(`file ${o.title}`); n++; return { issue: { number: n, url: `https://github.com/o/r/issues/${n}` } } },
    closeFiled: async () => 'closed',
    addToProject: async () => [],
    setLandRoot: (repo, root) => void calls.push(`set ${repo} ${root}`),
    cfg: () => ({ cardDir: 'docs/cards', gateMap: { test: 'x' } }),
    ...over,
  }
  return { d, calls }
}

const args = (over = {}) => ({ file: '.delegation/plans/p.json', ...over })

describe('MOD-646: treeImportWith', () => {
  test('an argument error is returned as it is, before anything runs', async () => {
    const { treeImportWith } = await T()
    const { d, calls } = deps()
    expect(await treeImportWith(mk('x').$, d, { error: 'usage: nope' })).toBe('usage: nope')
    expect(calls).toEqual([])
  })

  test('a file that is not under the plans folder is refused', async () => {
    const { treeImportWith } = await T()
    const { d } = deps()
    expect((await treeImportWith(mk('https://github.com/o/r.git').$, d, args({ file: '../x.txt' }))).startsWith('tree import: the plan file must be a .json file')).toBe(true)
  })

  test('a dry run previews, sets the repo and root once, and files nothing', async () => {
    const { treeImportWith } = await T()
    const { d, calls } = deps()
    const out = await treeImportWith(mk('https://github.com/o/r.git').$, d, args({ dryRun: true }))
    expect(out).toContain('plan: .delegation/plans/p.json')
    expect(out).toContain('nothing filed: dry run')
    expect(calls).toEqual(['loadRepoConfig', 'set o/r /repo'])
  })

  test('confirm files each story through fileOne and writes the issue numbers back', async () => {
    const { treeImportWith } = await T()
    const { d, calls } = deps()
    const { $, written } = mk('https://github.com/o/r.git')
    const out = await treeImportWith($, d, args({ confirm: true }))
    expect(calls.filter(c => c.startsWith('file '))).toEqual(['file First story', 'file Second story'])
    expect(out).toContain('tree import: done; filed 2, already filed 0')
    expect(written['/repo/.delegation/plans/p.json']).toContain('"issue": 102')
  })

  test('a blocked post is refused on confirm', async () => {
    const { treeImportWith } = await T()
    const { d } = deps({ postBlocked: async () => 'held' })
    expect(await treeImportWith(mk('https://github.com/o/r.git').$, d, args({ confirm: true }))).toBe('refused: held')
  })
})

describe('MOD-646: viewIssueForTree', () => {
  test('reads the state upper-cased through d.run', async () => {
    const { viewIssueForTree } = await T()
    const { d, calls } = deps()
    expect(await viewIssueForTree(d, '/repo', 'o/r', 7)).toEqual({ state: 'OPEN' })
    expect(calls[0]).toBe('gh issue view 7 --repo o/r --json number,title,state,labels,body,subIssues')
  })

  test('a failed read carries the text, and unreadable output is named', async () => {
    const { viewIssueForTree } = await T()
    expect(await viewIssueForTree(deps({ run: async () => ({ ok: true, exitCode: 1, stdout: '', stderr: 'rate limit' }) }).d, '/r', 'o/r', 1)).toEqual({ failed: 'rate limit' })
    expect(await viewIssueForTree(deps({ run: async () => ({ ok: true, exitCode: 0, stdout: 'x', stderr: '' }) }).d, '/r', 'o/r', 1)).toEqual({ failed: 'unreadable output' })
  })
})
