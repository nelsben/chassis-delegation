import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, ROOT, NOW, type RunAnswer } from './harness'

// MOD-533 (#764): the landing check reads the configured target (baseRef), the local branch when the target has no copy on the
// remote, and runs all three of its routes for a task in another repo, in that repo. With baseRef unset nothing changes.
const delegationCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
const OTHER = '/other'
const RECENT = 'delegation.recent.sess-1'
const TASKS = `delegation.tasks.T-1@${ROOT}`
const SHA = 'abcdef1' + '2'.repeat(33)
const BASE = 'b'.repeat(40)
const TIP = 'c'.repeat(40)
const CARD = (status: string) => `---\nid: T-1\ntitle: x\nstatus: ${status}\n---\n## Why\nA card.\n`
const owedRow = { task: 'T-1', attempt: 1, verdict: 'consistent', line: 'chassis-delegation: T-1 consistent', at: NOW - 300_000, owed: 'T-1: merge it' }
const attempt = (root: string) => ({ task: 'T-1', subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 600_000, root, sha: SHA, baseSha: BASE })
const config = (root: string, baseRef: string | undefined, extra: Record<string, unknown> = {}) => ({ [`${root}/.chassis-delegation.json`]: JSON.stringify({ ...(baseRef ? { baseRef } : {}), ...extra }) })
const text = async ($: { command: { run: (c: never) => Promise<{ text?: unknown }> } }) => String((await $.command.run(delegationCmd(''))).text)
const records = (w: { store: Map<string, unknown> }) => (w.store.get(TASKS) ?? []) as Record<string, unknown>[]

type Answers = { heads?: string[]; remotes?: string[]; ancestorOf?: string[]; cherry?: string; ls?: Record<string, string>; show?: string }
/** git answered from memory: which refs exist, which target the sha is an ancestor of, the cherry log, the card listing and card. */
const git = (a: Answers) => (argv: string[]): RunAnswer | undefined => {
  if (argv[0] !== 'git') return undefined
  const sub = argv.slice(3)
  const last = sub[sub.length - 1] ?? ''
  if (sub[0] === 'rev-parse' && last.startsWith('refs/remotes/origin/')) return { exitCode: (a.remotes ?? []).includes(last.slice('refs/remotes/origin/'.length)) ? 0 : 1, stdout: '' }
  if (sub[0] === 'rev-parse' && last.startsWith('refs/heads/')) return { exitCode: (a.heads ?? []).includes(last.slice('refs/heads/'.length)) ? 0 : 1, stdout: '' }
  if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) return { exitCode: 0, stdout: `${TIP}\n` }
  if (sub[0] === 'merge-base' && sub[1] === '--is-ancestor') return { exitCode: (a.ancestorOf ?? []).includes(last) ? 0 : 1, stdout: '' }
  if (sub[0] === 'log' && sub.includes('--cherry-mark')) return { exitCode: 0, stdout: a.cherry ?? '' }
  if (sub[0] === 'ls-tree') return { exitCode: 0, stdout: a.ls?.[sub[2] ?? ''] ?? '' }
  if (sub[0] === 'show') return a.show === undefined ? { exitCode: 128, stdout: '' } : { exitCode: 0, stdout: a.show }
  return { exitCode: 1, stdout: '' }
}
const setup = ($: any, on: any, root: string, files: Record<string, string>, answers: Answers) => {
  const w = world(on, { files, run: git(answers), store: { [TASKS]: [attempt(root)], [RECENT]: [owedRow] } })
  return w
}
const argvs = (w: { runs: { argv: string[] }[] }) => w.runs.map(r => r.argv)
const gitIn = (w: { runs: { argv: string[] }[] }, root: string, sub: string) => argvs(w).filter(a => a[0] === 'git' && a[2] === root && a[3] === sub)

describe('MOD-533: the ancestry route reads the configured target', () => {
  test('baseRef work with origin/work present: the ancestry command names origin/work, and the row retires when it exits 0', async ($, on) => {
    const w = setup($, on, ROOT, config(ROOT, 'work'), { remotes: ['work'], ancestorOf: ['origin/work'] })
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-1')
    expect(records(w)[0]).toMatchObject({ retired: 'merged' })
    const asked = gitIn(w, ROOT, 'merge-base').map(a => a[a.length - 1])
    expect(asked).toEqual(['origin/work'])
  })

  test('baseRef work with origin/work present but the sha not an ancestor: the row stays', async ($, on) => {
    const w = setup($, on, ROOT, config(ROOT, 'work'), { remotes: ['work'], ancestorOf: ['origin/main'] })
    await $.session.start(sessionStart)
    expect(await text($)).toContain('owed: T-1')
    expect(records(w)[0]?.retired).toBeUndefined()
  })

  test('baseRef naming a branch that exists only as refs/heads/work: the check uses the local branch work, and an ancestor there retires the row', async ($, on) => {
    const w = setup($, on, ROOT, config(ROOT, 'work'), { heads: ['work'], ancestorOf: ['work'] })
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-1')
    expect(gitIn(w, ROOT, 'merge-base').map(a => a[a.length - 1])).toEqual(['work'])
  })

  test('with baseRef unset the commands are today\'s: origin/main for ancestry, and no rev-parse of a branch ref', async ($, on) => {
    const w = setup($, on, ROOT, {}, { ancestorOf: ['origin/main'] })
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-1')
    expect(gitIn(w, ROOT, 'merge-base').map(a => a.slice(3))).toEqual([['merge-base', '--is-ancestor', SHA, 'origin/main']])
    expect(gitIn(w, ROOT, 'rev-parse')).toEqual([])
  })
})

describe('MOD-533: the session\'s own repo keeps its patch range', () => {
  test('with baseRef set to another branch the cherry log still runs HEAD...sha, and a = mark with no > retires the row', async ($, on) => {
    const w = setup($, on, ROOT, config(ROOT, 'work'), { remotes: ['work'], cherry: `=${'1'.repeat(40)}\n` })
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-1')
    expect(records(w)[0]).toMatchObject({ retired: 'merged' })
    expect(gitIn(w, ROOT, 'log').map(a => a[a.length - 1])).toEqual([`HEAD...${SHA}`, `HEAD...${SHA}`])
  })
})

describe('MOD-533: a task for another repo runs all three routes in that repo, against that repo\'s own target', () => {
  const otherFiles = (extra: Record<string, unknown> = {}) => config(OTHER, 'work', extra)

  test('(a) the patch route: not an ancestor of the target, but its patch is on it (a = mark, no >), run in that repo against origin/work', async ($, on) => {
    const w = setup($, on, OTHER, otherFiles(), { remotes: ['work'], cherry: `=${'1'.repeat(40)}\n` })
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-1')
    expect(records(w)[0]).toMatchObject({ retired: 'merged' })
    expect(gitIn(w, OTHER, 'merge-base').map(a => a[a.length - 1])).toEqual(['origin/work'])
    expect(gitIn(w, OTHER, 'log').map(a => a.slice(4))).toEqual([['--cherry-mark', '--right-only', '--no-merges', '--format=%m%H', `origin/work...${SHA}`], ['--cherry-mark', '--left-only', '--no-merges', '--format=%m%H', `origin/work...${SHA}`]])
    // nothing of the other repo's check ran in the session's repo, except the session repo's own probe-free card read
    expect(gitIn(w, ROOT, 'log')).toEqual([])
  })

  test('(a) a > mark keeps the row', async ($, on) => {
    setup($, on, OTHER, otherFiles(), { remotes: ['work'], cherry: `>${SHA}\n` })
    await $.session.start(sessionStart)
    expect(await text($)).toContain('owed: T-1')
  })

  test('(b) the card route: its card on that repo\'s target reads status: merged, read through a sha', async ($, on) => {
    const w = setup($, on, OTHER, otherFiles(), { remotes: ['work'], ls: { [TIP]: 'agents/tasks/T-1-the-card.md\n' }, show: CARD('merged') })
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-1')
    expect(records(w)[0]).toMatchObject({ retired: 'merged' })
    expect(gitIn(w, OTHER, 'rev-parse').map(a => a[a.length - 1])).toContain('origin/work^{commit}')
    expect(gitIn(w, OTHER, 'ls-tree').map(a => a.slice(4))).toEqual([['--name-only', TIP, 'agents/tasks/']])
    expect(gitIn(w, OTHER, 'show').map(a => a[4])).toEqual([`${TIP}:agents/tasks/T-1-the-card.md`])
  })

  test('(b) a card that reads queued leaves the row', async ($, on) => {
    setup($, on, OTHER, otherFiles(), { remotes: ['work'], ls: { [TIP]: 'agents/tasks/T-1-the-card.md\n' }, show: CARD('queued') })
    await $.session.start(sessionStart)
    expect(await text($)).toContain('owed: T-1')
  })

  test('(b) with that repo\'s target origin/main the card is read at origin/main itself', async ($, on) => {
    const w = setup($, on, OTHER, {}, { ls: { 'origin/main': 'agents/tasks/T-1-the-card.md\n' }, show: CARD('merged') })
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-1')
    expect(gitIn(w, OTHER, 'show').map(a => a[4])).toEqual(['origin/main:agents/tasks/T-1-the-card.md'])
    expect(gitIn(w, OTHER, 'rev-parse')).toEqual([])
  })

  test('the card not found in that repo is looked for on the session repo\'s target, in its folder', async ($, on) => {
    const w = world(on, {
      files: {},
      run: argv => (argv[2] === ROOT && argv[3] === 'ls-tree' ? { exitCode: 0, stdout: 'agents/tasks/T-1-the-card.md\n' } : argv[3] === 'show' ? { exitCode: 0, stdout: CARD('merged') } : git({})(argv)),
      store: { [TASKS]: [attempt(OTHER)], [RECENT]: [owedRow] },
    })
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-1')
    expect(gitIn(w, OTHER, 'ls-tree')).toHaveLength(1)
    expect(gitIn(w, ROOT, 'ls-tree')).toHaveLength(1)
    expect(gitIn(w, OTHER, 'show')).toEqual([])
  })

  test('a card folder the allowlist does not name gives no answer for the card route (the row stays)', async ($, on) => {
    const w = world(on, {
      files: config(OTHER, undefined, { cardDir: 'docs/cards' }),
      run: argv => (argv[3] === 'ls-tree' ? { exitCode: 0, stdout: argv[2] === OTHER ? 'docs/cards/T-1-the-card.md\n' : '' } : argv[3] === 'show' ? { exitCode: 0, stdout: CARD('merged') } : git({})(argv)),
      store: { [TASKS]: [attempt(OTHER)], [RECENT]: [owedRow] },
    })
    await $.session.start(sessionStart)
    expect(await text($)).toContain('owed: T-1')
    // the allowlist refuses that folder, so it is never run in /other; the session repo's own folder is asked and has no card
    expect(gitIn(w, OTHER, 'ls-tree')).toEqual([])
    expect(gitIn(w, ROOT, 'ls-tree')).toHaveLength(1)
  })

  test('the target is worked out once per repo in a sweep: two owed rows of that repo probe its branch refs once', async ($, on) => {
    const w = world(on, {
      files: otherFiles(),
      run: git({ remotes: ['work'] }),
      store: {
        [TASKS]: [attempt(OTHER)],
        [`delegation.tasks.T-2@${ROOT}`]: [{ ...attempt(OTHER), task: 'T-2' }],
        [RECENT]: [owedRow, { ...owedRow, task: 'T-2', line: 'chassis-delegation: T-2 consistent', owed: 'T-2: merge it' }],
      },
    })
    await $.session.start(sessionStart)
    await text($)
    expect(gitIn(w, OTHER, 'rev-parse').filter(a => a[a.length - 1] === 'refs/remotes/origin/work')).toHaveLength(1)
    expect(gitIn(w, OTHER, 'merge-base')).toHaveLength(2)
  })
})
