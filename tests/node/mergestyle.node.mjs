// MOD-319: the merge style the printed `gh pr merge` line carries. Pure.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/mergecmd.ts')
const base = { worktree: '/w', branch: 'agent/x/A-1', ownerRepo: 'o/r', defaultBranch: 'main', title: 'T', prFile: '/p.md', id: 'A-1' }
const parts = line => line.split(' && ')
const mergeTerm = line => parts(line).find(l => l.startsWith('gh pr merge'))

describe('MOD-542: landLine is one line', () => {
  test('the push, the pull-request create, the pull-request merge and the remote branch delete, in that order, joined with &&', async () => {
    const { landLine } = await lib()
    const line = landLine(base)
    expect(line.includes('\n')).toBe(false)
    expect(parts(line)).toEqual([
      'git -C /w push -u origin agent/x/A-1',
      'gh pr create --repo o/r --base main --head agent/x/A-1 --title T --body-file /p.md',
      'gh pr merge --repo o/r agent/x/A-1 --rebase',
      'git -C /w push origin --delete agent/x/A-1',
    ])
  })
  test('a title with a space is quoted inside the one line', async () => {
    const { landLine } = await lib()
    expect(landLine({ ...base, title: "it's a title" })).toContain("--title 'it'\\''s a title' --body-file /p.md && gh pr merge")
  })
  test('finishCommandLine is the finish command for the task', async () => {
    const { finishCommandLine } = await lib()
    expect(finishCommandLine('A-1')).toBe('/delegation merge A-1 --finish')
  })
})

describe('MOD-319: landLine mergeStyle', () => {
  test('the default is rebase', async () => {
    const { landLine } = await lib()
    expect(mergeTerm(landLine(base))).toBe('gh pr merge --repo o/r agent/x/A-1 --rebase')
  })
  for (const style of ['rebase', 'merge', 'squash']) {
    test(`${style} prints --${style}`, async () => {
      const { landLine } = await lib()
      expect(mergeTerm(landLine({ ...base, mergeStyle: style }))).toBe(`gh pr merge --repo o/r agent/x/A-1 --${style}`)
    })
  }
})

describe('MOD-319: squashIn', () => {
  test('a commit with the head tree and another sha; never the head itself', async () => {
    const { squashIn } = await lib()
    const log = 'h1\tT1\tmine\ns2\tT1\tsquashed (#3)\nx\tT2\tother'
    expect(squashIn(log, 'h1', 'T1')).toBe('s2')
    expect(squashIn('h1\tT1\tmine', 'h1', 'T1')).toBeUndefined()
    expect(squashIn(log, 'h1', '')).toBeUndefined()
  })
})

describe('MOD-612: a path with a space or a quote is quoted in a printed line', () => {
  const spaced = { ...base, worktree: '/w/Acme Project-MOD-9', prFile: '/w/Acme Project/.delegation/MOD-9/pr.md' }
  test('landLine quotes the spaced worktree in both places', async () => {
    const { landLine } = await lib()
    const p = parts(landLine(spaced))
    expect(p[0]).toBe("git -C '/w/Acme Project-MOD-9' push -u origin agent/x/A-1")
    expect(p[3]).toBe("git -C '/w/Acme Project-MOD-9' push origin --delete agent/x/A-1")
  })
  test('landLine quotes the spaced PR body file', async () => {
    const { landLine } = await lib()
    expect(parts(landLine(spaced))[1]).toContain("--body-file '/w/Acme Project/.delegation/MOD-9/pr.md'")
  })
  test('localLines quotes a spaced repo and leaves a plain one', async () => {
    const { localLines } = await lib()
    expect(localLines({ repo: '/w/Acme Project', branch: 'b', id: 'A-1' })[0]).toBe("git -C '/w/Acme Project' merge --ff-only b")
    expect(localLines({ repo: '/w/repo', branch: 'b', id: 'A-1' })[0]).toBe('git -C /w/repo merge --ff-only b')
  })
  test('the release pull line quotes a spaced plugin clone', async () => {
    const { finishLines } = await lib()
    expect(finishLines({ branch: 'b', version: '1.2.3', loadedClone: '/w/Acme Clone' })).toContain("git -C '/w/Acme Clone' pull --ff-only")
    expect(finishLines({ branch: 'b', version: '1.2.3', loadedClone: '/c' })).toContain('git -C /c pull --ff-only')
  })
  test('a single quote in a path is escaped as in a title', async () => {
    const { landLine } = await lib()
    expect(parts(landLine({ ...base, worktree: "/w/it's" }))[0]).toBe("git -C '/w/it'\\''s' push -u origin agent/x/A-1")
  })
})
