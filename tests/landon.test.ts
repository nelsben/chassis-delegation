import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, mainTurn, ROOT, NOW, type RunAnswer, type World } from './harness'

// MOD-552 (#798): an accept row for a patch landing found on a checked-out branch that is not the repo's target says which branch.
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const SWEEP_MS = 15 * 60_000
const sha = (n: number) => n.toString(16).padStart(40, 'a')
const BASE = 'b'.repeat(40)
const LANDED = 'e'.repeat(40)
const CARD_SHA = 'd'.repeat(40)
const CARD = (id: string, status: string) => `---\nid: ${id}\ntitle: x\nstatus: ${status}\n---\n## Why\nA card.\n`

const judged = (task: string, over: Record<string, unknown> = {}) => ({ task, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', next: 'accept', at: NOW - 600_000, verdictAt: NOW - 500_000, sha: sha(1), baseSha: BASE, root: ROOT, sessionId: 'ended-session', ...over })
const ledgerText = (rows: Record<string, unknown>[]) => rows.map(r => JSON.stringify(r)).join('\n') + '\n'
const ledgerOf = (w: World) => (w.files.get(LEDGER) ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
const accepts = (w: World) => ledgerOf(w).filter(r => r.kind === 'accept')
const gitRuns = (w: World) => w.runs.map(r => r.argv).filter(a => a[0] === 'git')
const branchReads = (w: World) => gitRuns(w).filter(a => a[3] === 'rev-parse' && a[4] === '--abbrev-ref')

type Answers = { ancestorOf?: string[]; right?: string; left?: string; card?: string; cardLog?: string; branch?: RunAnswer }
/** git answered from memory: which shas are on origin/main, the two cherry logs, the card on the target, and what the checked-out branch read prints. */
const git = (a: Answers = {}) => (argv: string[]): RunAnswer | undefined => {
  if (argv[0] !== 'git') return undefined
  const sub = argv.slice(3)
  if (sub[0] === 'merge-base' && sub[1] === '--is-ancestor') return { exitCode: (a.ancestorOf ?? []).includes(sub[2] ?? '') ? 0 : 1, stdout: '' }
  if (sub[0] === 'log' && sub.includes('--cherry-mark')) return { exitCode: 0, stdout: (sub.includes('--left-only') ? a.left : a.right) ?? '' }
  if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref' && sub[2] === 'HEAD') return a.branch ?? { exitCode: 0, stdout: 'main\n' }
  if (sub[0] === 'ls-tree') return { exitCode: 0, stdout: a.card === undefined ? '' : 'agents/tasks/T-1-the-card.md\n' }
  if (sub[0] === 'show') return a.card === undefined ? { exitCode: 128, stdout: '' } : { exitCode: 0, stdout: a.card }
  if (sub[0] === 'log' && sub.includes('--format=%H')) return { exitCode: 0, stdout: a.cardLog === undefined ? '' : `${a.cardLog}\n` }
  return undefined
}

const sweep = async ($: { turn: { complete: (e: never) => Promise<unknown> } }, w: World) => {
  await $.turn.complete(mainTurn())
  await w.clock.advance(SWEEP_MS)
  await w.clock.settle()
}

const patchFound = { right: `=${sha(1)}\n`, left: `=${LANDED}\n` }

describe('MOD-552: a patch landing found on a branch that is not the target names the branch', () => {
  test('in the session repo on a branch that is not the target a patch landing writes an accept row with on set to the branch name', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ ...patchFound, branch: { exitCode: 0, stdout: 'release/1.2\n' } }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ kind: 'accept', how: 'merged', route: 'patch', landedSha: LANDED, root: ROOT, on: 'release/1.2' })
    expect(branchReads(w)).toEqual([['git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD']])
  })

  test('a checkout with no branch prints HEAD, and on is HEAD', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ ...patchFound, branch: { exitCode: 0, stdout: 'HEAD\n' } }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)[0]).toMatchObject({ route: 'patch', on: 'HEAD' })
  })

  test('(a) the checked-out branch answered as the target\'s name gives a row with no on key', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ ...patchFound, branch: { exitCode: 0, stdout: 'main\n' } }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ how: 'merged', route: 'patch', landedSha: LANDED })
    expect(Object.keys(accepts(w)[0] as object)).not.toContain('on')
    expect(branchReads(w)).toHaveLength(1)
  })

  test('(b) a landing found by the ancestor route and one found by the card route write no on, and no branch read runs', async ($, on) => {
    const w1 = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ ancestorOf: [sha(1)], branch: { exitCode: 0, stdout: 'feature/x\n' } }) })
    await $.session.start(sessionStart)
    await sweep($, w1)
    expect(accepts(w1)[0]).toMatchObject({ route: 'ancestor' })
    expect(Object.keys(accepts(w1)[0] as object)).not.toContain('on')
    expect(branchReads(w1)).toEqual([])
  })

  test('(b) a landing found by the card route writes no on, and no branch read runs', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ card: CARD('T-1', 'merged'), cardLog: CARD_SHA, branch: { exitCode: 0, stdout: 'feature/x\n' } }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)[0]).toMatchObject({ route: 'card' })
    expect(Object.keys(accepts(w)[0] as object)).not.toContain('on')
    expect(branchReads(w)).toEqual([])
  })

  test('(c) when the --right-only log finds no landing no branch read runs', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ right: `>${sha(1)}\n`, branch: { exitCode: 0, stdout: 'feature/x\n' } }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(0)
    expect(branchReads(w)).toEqual([])
  })

  test('(d) a branch read that fails leaves on absent and the row is still written', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ ...patchFound, branch: { exitCode: 128, stdout: '' } }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ how: 'merged', route: 'patch', landedSha: LANDED })
    expect(Object.keys(accepts(w)[0] as object)).not.toContain('on')
  })

  test('(d) a branch read that prints nothing leaves on absent and the row is still written', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ ...patchFound, branch: { exitCode: 0, stdout: '\n' } }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(1)
    expect(Object.keys(accepts(w)[0] as object)).not.toContain('on')
  })

  test('(e) a task of another repo whose patch is on that repo\'s target writes no on and runs no branch read in either repo', async ($, on) => {
    const OTHER = '/Users/example/other-repo'
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1', { root: OTHER })]) }, run: git({ ...patchFound, branch: { exitCode: 0, stdout: 'feature/x\n' } }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ how: 'merged', route: 'patch', root: OTHER })
    expect(Object.keys(accepts(w)[0] as object)).not.toContain('on')
    expect(branchReads(w)).toEqual([])
  })
})
