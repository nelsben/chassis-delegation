import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, mainTurn, ROOT, NOW, type RunAnswer, type World } from './harness'

// MOD-535 (#766): the landing check also covers every passed card of the repo's ledger that has no closing record (twenty at a
// sweep), and an accept row says how the landing was found (route), the sha it landed as and the repo.
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const TASKS = (task: string) => `delegation.tasks.${task}@${ROOT}`
const SWEEP_MS = 15 * 60_000
const sha = (n: number) => n.toString(16).padStart(40, 'a')
const BASE = 'b'.repeat(40)
const LANDED = 'e'.repeat(40)
const CARD_SHA = 'd'.repeat(40)
const CARD = (id: string, status: string) => `---\nid: ${id}\ntitle: x\nstatus: ${status}\n---\n## Why\nA card.\n`
const delegationCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never

/** A verdict row of an attempt that passed, written under a session that has ended. */
const judged = (task: string, over: Record<string, unknown> = {}) => ({ task, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', next: 'accept', at: NOW - 600_000, verdictAt: NOW - 500_000, sha: sha(1), baseSha: BASE, root: ROOT, sessionId: 'ended-session', ...over })
const ledgerText = (rows: Record<string, unknown>[]) => rows.map(r => JSON.stringify(r)).join('\n') + '\n'
const ledgerOf = (w: World) => (w.files.get(LEDGER) ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
const accepts = (w: World) => ledgerOf(w).filter(r => r.kind === 'accept')
const gitRuns = (w: World) => w.runs.map(r => r.argv).filter(a => a[0] === 'git')
const asked = (w: World) => gitRuns(w).filter(a => a[3] === 'merge-base' && a[4] === '--is-ancestor')

type Answers = { ancestorOf?: string[]; right?: string; left?: string; card?: string; cardAt?: string; cardLog?: string; cardTree?: string }
/** git answered from memory: which shas are on origin/main, the two cherry logs, the card on the target and the log of its file. */
const git = (a: Answers = {}) => (argv: string[]): RunAnswer | undefined => {
  if (argv[0] !== 'git') return undefined
  const sub = argv.slice(3)
  if (sub[0] === 'merge-base' && sub[1] === '--is-ancestor') return { exitCode: (a.ancestorOf ?? []).includes(sub[2] ?? '') ? 0 : 1, stdout: '' }
  if (sub[0] === 'log' && sub.includes('--cherry-mark')) return { exitCode: 0, stdout: (sub.includes('--left-only') ? a.left : a.right) ?? '' }
  if (sub[0] === 'ls-tree') return { exitCode: 0, stdout: a.card === undefined ? '' : 'agents/tasks/T-1-the-card.md\n' }
  if (sub[0] === 'show') return a.card === undefined ? { exitCode: 128, stdout: '' } : { exitCode: 0, stdout: a.card }
  if (sub[0] === 'log' && sub.includes('--format=%H')) return { exitCode: 0, stdout: a.cardLog === undefined ? '' : `${a.cardLog}\n` }
  return undefined
}

/** One sweep: a main turn ends (the timer is armed), fifteen minutes pass, the sweep settles. */
const sweep = async ($: { turn: { complete: (e: never) => Promise<unknown> } }, w: World) => {
  await $.turn.complete(mainTurn())
  await w.clock.advance(SWEEP_MS)
  await w.clock.settle()
}

describe('MOD-535: a passed card of an ended session gains its accept row from one sweep', () => {
  test('a passing verdict from an ended session whose commit is on the target gains an accept row with route ancestor after one sweep', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ ancestorOf: [sha(1)] }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ kind: 'accept', task: 'T-1', subtask: 'main', attempt: 1, sha: sha(1), how: 'merged', route: 'ancestor', landedSha: sha(1), root: ROOT })
  })

  test('a task not on the target gets no row, and its attempt record, still in the store, is marked retired when it lands', async ($, on) => {
    const record = { task: 'T-1', subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 600_000, root: ROOT, sha: sha(1), baseSha: BASE }
    const answers = { ancestorOf: [] as string[] }
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git(answers), store: { [TASKS('T-1')]: [record] } })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(0)
    expect((w.store.get(TASKS('T-1')) as Record<string, unknown>[])[0]?.retired).toBeUndefined()
    answers.ancestorOf.push(sha(1))
    // the task is looked at again once the cursor has gone round (a set of one: every sweep, until a round finds nothing and the hour paces it)
    await w.clock.advance(60 * 60_000)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(1)
    expect((w.store.get(TASKS('T-1')) as Record<string, unknown>[])[0]).toMatchObject({ retired: 'merged' })
  })

  test('a task whose attempt record is gone writes nothing to the store', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ ancestorOf: [sha(1)] }) })
    await $.session.start(sessionStart)
    const before = [...w.store.keys()].sort()
    await sweep($, w)
    expect(accepts(w)).toHaveLength(1)
    expect([...w.store.keys()].sort()).toEqual(before)
  })
})

describe('MOD-535: twenty tasks a sweep', () => {
  test('(a) with thirty such tasks one sweep checks twenty of them and the next sweep the other ten', async ($, on) => {
    const rows = Array.from({ length: 30 }, (_, i) => judged(`T-${i + 1}`, { sha: sha(i + 1) }))
    const w = world(on, { files: { [LEDGER]: ledgerText(rows) }, run: git() })
    await $.session.start(sessionStart)
    await sweep($, w)
    const first = new Set(asked(w).map(a => a[5]))
    expect(first.size).toBe(20)
    await sweep($, w)
    const second = new Set(asked(w).map(a => a[5]))
    expect(second.size).toBe(30)
    expect(asked(w)).toHaveLength(30)
  })

  test('(b) a task with an accept row or a merged row is not looked at: no git command names its sha', async ($, on) => {
    const rows = [judged('T-1', { sha: sha(1) }), judged('T-2', { sha: sha(2) }), judged('T-3', { sha: sha(3) }), { kind: 'accept', task: 'T-1', subtask: 'main', attempt: 1, how: 'accepted', at: NOW - 400_000 }, { kind: 'merged', task: 'T-2', sha: sha(2), at: NOW - 400_000 }]
    const w = world(on, { files: { [LEDGER]: ledgerText(rows) }, run: git() })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(asked(w).map(a => a[5])).toEqual([sha(3)])
    expect(gitRuns(w).some(a => a.includes(sha(1)) || a.includes(sha(2)))).toBe(false)
  })

  test('a task whose last verdict did not pass, or that is running again, is not looked at', async ($, on) => {
    const rows = [judged('T-1', { sha: sha(1), verdict: 'refuted', next: 'resume' }), judged('T-2', { sha: sha(2) }), { event: 'spawn', task: 'T-2', subtask: 'main', attempt: 2, at: NOW - 100_000 }, judged('T-3', { sha: sha(3) })]
    const w = world(on, { files: { [LEDGER]: ledgerText(rows) }, run: git() })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(asked(w).map(a => a[5])).toEqual([sha(3)])
  })
})

describe('MOD-535: the route and the sha it landed as', () => {
  test('(c) a landing found by the patch route writes route patch and, as landedSha, the sha the --left-only log marks =', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ right: `=${sha(1)}\n`, left: `<${'1'.repeat(40)}\n=${LANDED}\n=${'2'.repeat(40)}\n` }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)[0]).toMatchObject({ how: 'merged', route: 'patch', landedSha: LANDED, root: ROOT })
    const logs = gitRuns(w).filter(a => a[3] === 'log').map(a => a.slice(4))
    expect(logs).toEqual([
      ['--cherry-mark', '--right-only', '--no-merges', '--format=%m%H', `HEAD...${sha(1)}`],
      ['--cherry-mark', '--left-only', '--no-merges', '--format=%m%H', `HEAD...${sha(1)}`],
    ])
  })

  test('a patch route whose --left-only log gives no = line writes the row without landedSha', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ right: `=${sha(1)}\n`, left: '' }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)[0]).toMatchObject({ route: 'patch', root: ROOT })
    expect(accepts(w)[0]).not.toHaveProperty('landedSha')
  })

  test('the --left-only log does not run when the patch is not on the target', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ right: `>${sha(1)}\n` }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(0)
    expect(gitRuns(w).filter(a => a[3] === 'log' && a.includes('--left-only'))).toEqual([])
  })

  test('(c) a landing found by the card read writes route card and, as landedSha, the sha the log of the card file prints', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ card: CARD('T-1', 'merged'), cardLog: CARD_SHA }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)[0]).toMatchObject({ how: 'merged', route: 'card', landedSha: CARD_SHA, root: ROOT })
    const log = gitRuns(w).filter(a => a[3] === 'log' && a.includes('--format=%H'))
    expect(log).toEqual([['git', '-C', ROOT, 'log', '-1', '--format=%H', 'origin/main', '--', 'agents/tasks/T-1-the-card.md']])
  })

  test('(c) a task of another repo whose card is found on the session repo\'s target writes root of the session repo, the repo the sha is of', async ($, on) => {
    const OTHER = '/Users/example/other-repo'
    const inner = git({ card: CARD('T-1', 'merged'), cardLog: CARD_SHA })
    const run = (argv: string[]): RunAnswer | undefined => (argv[0] === 'git' && argv[2] === OTHER && ['ls-tree', 'show'].includes(argv[3] ?? '') ? { exitCode: 128, stdout: '' } : inner(argv))
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1', { root: OTHER })]) }, run })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ how: 'merged', route: 'card', landedSha: CARD_SHA, root: ROOT })
  })

  test('a card that does not read merged runs no log and writes no row', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: git({ card: CARD('T-1', 'queued'), cardLog: CARD_SHA }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)).toHaveLength(0)
    expect(gitRuns(w).filter(a => a.includes('--format=%H'))).toEqual([])
  })

  test('a card that reads merged only in the working tree writes route card with no landedSha', async ($, on) => {
    const name = 'T-1-the-card.md'
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]), [`${ROOT}/agents/tasks/${name}`]: CARD('T-1', 'merged') }, dirs: { [`${ROOT}/agents/tasks`]: [name] }, run: git({ cardLog: CARD_SHA }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)[0]).toMatchObject({ how: 'merged', route: 'card', root: ROOT })
    expect(accepts(w)[0]).not.toHaveProperty('landedSha')
  })

  test('a row written by an older version with no root, baseSha or verdictAt is checked in the session repo', async ($, on) => {
    const old = { task: 'T-1', subtask: 'main', attempt: 1, verdict: 'consistent', sha: sha(1), next: 'accept' }
    const w = world(on, { files: { [LEDGER]: ledgerText([old]) }, run: git({ ancestorOf: [sha(1)] }) })
    await $.session.start(sessionStart)
    await sweep($, w)
    expect(accepts(w)[0]).toMatchObject({ task: 'T-1', route: 'ancestor', landedSha: sha(1), root: ROOT })
  })
})

describe('MOD-535: the other writers of a closing record say who wrote it', () => {
  const record = { task: 'T-1', subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 600_000, root: ROOT, sha: sha(1), baseSha: BASE }

  test('(e) the accept row written when the guard sees a merge command run by hand carries route hand', async ($, on) => {
    const w = world(on, { run: git(), store: { [TASKS('T-1')]: [record] } })
    on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never)
    await $.session.start(sessionStart)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'gh pr merge agent/mod/T-1 --rebase' } as never)
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ task: 'T-1', how: 'merged', route: 'hand' })
    expect(accepts(w)[0]).not.toHaveProperty('landedSha')
  })

  test('(f) an accept row written by /delegation accept has no route key', async ($, on) => {
    const w = world(on, { run: git(), store: { [TASKS('T-1')]: [record] } })
    await $.session.start(sessionStart)
    await $.command.run(delegationCmd('accept T-1 looks right'))
    expect(accepts(w)).toHaveLength(1)
    expect(accepts(w)[0]).toMatchObject({ task: 'T-1', how: 'accepted' })
    expect(Object.keys(accepts(w)[0] as object)).not.toContain('route')
    expect(Object.keys(accepts(w)[0] as object)).not.toContain('landedSha')
  })
})

describe('MOD-535: the merge tool\'s finish and the verdict tool', () => {
  const ID = 'MOD-1'
  const WT = `${ROOT}-${ID}`
  const BRANCH = `agent/mod/${ID}`
  const CARD_NAME = `${ID}-a-thing.md`
  const HEAD = 'def5678def5678def5678def5678def5678def56'
  const TWIN = '9999999999999999999999999999999999999999'
  const TREE = 'aaaa111122223333444455556666777788889999'
  const FINISH_CARD = ['---', `id: ${ID}`, 'title: The thing works', 'domain: mod', 'tier: standard', 'status: queued', 'scope: [hooks/register.ts]', 'gate: validate, node, test', '---', '## Why', '', 'Because.', '', '## Done when', '', '- The thing works.', ''].join('\n')
  const GATES = { validate: 'claude plugin validate {worktree}', node: 'node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs', test: 'claude plugin test {worktree}' }
  const PORCELAIN = [`worktree ${ROOT}`, 'HEAD 1111111111111111111111111111111111111111', 'branch refs/heads/main', '', `worktree ${WT}`, `HEAD ${HEAD}`, `branch refs/heads/${BRANCH}`, ''].join('\n')
  const is = (argv: string[], ...want: string[]) => argv.join(' ') === want.join(' ')
  const mergeCmd = (args: string) => ({ command: 'delegation', args: `merge ${args}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const run = (argv: string[]): RunAnswer | undefined => {
    if (is(argv, 'git', '-C', ROOT, 'worktree', 'list', '--porcelain')) return { exitCode: 0, stdout: PORCELAIN }
    if (is(argv, 'git', '-C', ROOT, 'check-ignore', '-q', '--', `docs/cards/${CARD_NAME}`)) return { exitCode: 1, stdout: '' }
    if (is(argv, 'git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD')) return { exitCode: 0, stdout: 'main\n' }
    if (is(argv, 'git', '-C', ROOT, 'status', '--porcelain')) return { exitCode: 0, stdout: `?? docs/cards/${CARD_NAME}\n` }
    if (is(argv, 'git', '-C', ROOT, 'remote', 'get-url', 'origin')) return { exitCode: 0, stdout: 'git@github.com:acme/acme-app.git\n' }
    if (is(argv, 'git', '-C', WT, 'rev-parse', 'HEAD')) return { exitCode: 0, stdout: `${HEAD}\n` }
    if (is(argv, 'git', '-C', WT, 'log', '-1', '--format=%T%x09%s', 'HEAD')) return { exitCode: 0, stdout: `${TREE}\tcards: ${ID} merged\n` }
    if (is(argv, 'git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/main')) return { exitCode: 0, stdout: `${TWIN}\t${TREE}\tcards: ${ID} merged\n` }
    if (is(argv, 'git', '-C', ROOT, 'show', `${TWIN}:docs/cards/${CARD_NAME}`)) return { exitCode: 0, stdout: FINISH_CARD.replace('status: queued', 'status: merged') }
    return undefined
  }

  test('(d) the merged row the merge tool\'s finish writes carries route tool and root, and no landedSha', async ($, on) => {
    const record = { task: ID, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 60_000, sha: 'abc1234', root: ROOT, sessionId: 'sess-1' }
    const w = world(on, {
      files: { [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: GATES, domains: ['mod'], cardDir: 'docs/cards' }), [`${ROOT}/docs/cards/${CARD_NAME}`]: FINISH_CARD, [LEDGER]: JSON.stringify({ task: ID, subtask: 'main', attempt: 1, kind: 'spawn', verdict: 'consistent', sha: 'abc1234', next: 'accept' }) + '\n' },
      dirs: { [`${ROOT}/docs/cards`]: [CARD_NAME] },
      store: { [`delegation.tasks.${ID}`]: [record] },
      run,
    })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    await $.command.run(mergeCmd(`${ID} --finish`))
    const merged = ledgerOf(w).filter(r => r.kind === 'merged')
    expect(merged).toHaveLength(1)
    expect(merged[0]).toMatchObject({ kind: 'merged', task: ID, sha: TWIN, route: 'tool', root: ROOT })
    expect(merged[0]).not.toHaveProperty('landedSha')
  })
})
