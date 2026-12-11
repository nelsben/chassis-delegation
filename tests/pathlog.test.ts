// MOD-462 (#698): the stored foreign, both and writes path lists are folded to folders past a cap, and deleted when their task is merged or accepted.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, turnInput, sessionStart, commandInput, brainSpawn, ROOT, SCRATCH, NOW, type RunAnswer } from './harness'
import { markMerged } from '../hooks/lib/mergecmd'

describe('MOD-462: a long foreign list is folded to folders', () => {
  const NAME = 'OPS-9-extract-the-hair-model.md'
  const CARD = ['---', 'id: OPS-9', 'title: Extract the hair model', 'domain: ops', 'tier: standard', 'status: queued', 'repo: none', 'scope: [/out/hair/**]', 'forbid: [/other/**]', 'red_test: none', 'gate: check', 'budget: 2-attempts', '---', '## Why', '', 'The model is exported outside the repo.', ''].join('\n')
  const OPTS = { briefDir: `${SCRATCH}/briefs`, verdictVerbosity: 'full' as const, gateMap: '{"check":"checker {outdir}"}' }
  const REPORT = `[[report v=1 task=OPS-9 subtask=main branch=none pr=none sha=none gate=pass red=none files=none]]`
  const delivered = (w: { appended: { text: string }[]; logs: string[] }) => [...w.appended.map(a => a.text), ...w.logs].join('\n')
  const passed = () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never
  const run = (argv: string[]): RunAnswer | undefined => (argv[0] === 'checker' ? { exitCode: 0, stdout: 'checked\n' } : undefined)
  const FOLDERS = ['/other/a/x', '/other/b/y', '/other/c/z']
  const setup = (on: Parameters<typeof world>[0], during: () => void) => {
    on('tool.call', { tool: 'Bash' }, () => {
      during()
      return passed()
    })
    return world(on, {
      files: { [`${ROOT}/agents/tasks/${NAME}`]: CARD, '/out/hair/old.txt': 'x', '/other/keep.txt': 'k' },
      dirs: { [`${ROOT}/agents/tasks`]: [NAME] },
      trees: ['/out/hair', '/other'],
      run,
      agentId: 'agent-r',
      store: { 'delegation.agentTypes': ['general-purpose', 'ops'] },
    })
  }
  const bash = ($: any, command: string) => ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command, agentId: 'agent-r' } as never)

  test('300 foreign paths in three folders are stored as the three folders, and a path under one is still foreign in the verdict', { options: OPTS }, async ($, on) => {
    let w: ReturnType<typeof setup> | undefined
    w = setup(on, () => {
      for (const d of FOLDERS) for (let i = 0; i < 100; i++) w?.files.set(`${d}/f${i}.txt`, 'x')
    })
    await $.session.start(sessionStart)
    await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
    await bash($, 'ssh host sampler.ps1')
    expect(w.store.get('delegation.foreign.agent-r')).toEqual(FOLDERS)
    // a later file under a folder the command never named is not charged to the worker
    w.files.set('/other/a/x/late.txt', 'y')
    await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT}`))
    const row = delivered(w)
    expect(row).toContain('verdict=consistent (no repo) task=OPS-9')
    expect(row).toContain("changed during the run, not by this worker's commands:")
    expect(row).toContain('/other/a/x')
  })
})

const ID = 'MOD-1'
const WT = `${ROOT}-${ID}`
const BRANCH = `agent/mod/${ID}`
const CARD_NAME = `${ID}-a-thing.md`
const CARD_PATH = `${ROOT}/docs/cards/${CARD_NAME}`
const WT_CARD = `${WT}/docs/cards/${CARD_NAME}`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const HEAD = 'def5678def5678def5678def5678def5678def56'
const GATES = {
  validate: 'claude plugin validate {worktree}',
  node: 'node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs',
  test: 'claude plugin test {worktree}',
}
const REPO_FILE = JSON.stringify({ gateMap: GATES, domains: ['mod'], cardDir: 'docs/cards' })
const CARD = [
  '---',
  `id: ${ID}`,
  'title: The thing works',
  'domain: mod',
  'tier: standard',
  'status: queued',
  'scope: [hooks/register.ts]',
  'gate: validate, node, test',
  '---',
  '## Why',
  '',
  'Because.',
  '',
  '## Done when',
  '',
  '- The thing works.',
  '- A test holds it.',
  '',
].join('\n')
const RECORD = { task: ID, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 60_000, sha: 'abc1234', root: ROOT, sessionId: 'sess-1' }
const ledgerRow = (verdict: string, next: string) => JSON.stringify({ task: ID, subtask: 'main', attempt: 1, kind: 'spawn', verdict, sha: 'abc1234', next }) + '\n'
const PORCELAIN = [`worktree ${ROOT}`, 'HEAD 1111111111111111111111111111111111111111', 'branch refs/heads/main', '', `worktree ${WT}`, `HEAD ${HEAD}`, `branch refs/heads/${BRANCH}`, ''].join('\n')

const is = (argv: string[], ...want: string[]) => argv.join(' ') === want.join(' ')
type Answers = (argv: string[]) => RunAnswer | undefined
/** The happy world's answers: the worktree on its branch and clean, main on main with only the card untracked, origin on GitHub. */
const happy = (over: Answers = () => undefined): Answers => argv => {
  const o = over(argv)
  if (o) return o
  if (is(argv, 'git', '-C', ROOT, 'worktree', 'list', '--porcelain')) return { exitCode: 0, stdout: PORCELAIN }
  // MOD-86: a tracked card: git does not ignore the card path
  if (is(argv, 'git', '-C', ROOT, 'check-ignore', '-q', '--', `docs/cards/${CARD_NAME}`)) return { exitCode: 1, stdout: '' }
  if (is(argv, 'git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD')) return { exitCode: 0, stdout: 'main\n' }
  if (is(argv, 'git', '-C', ROOT, 'status', '--porcelain')) return { exitCode: 0, stdout: `?? docs/cards/${CARD_NAME}\n` }
  if (is(argv, 'git', '-C', ROOT, 'remote', 'get-url', 'origin')) return { exitCode: 0, stdout: 'git@github.com:acme/acme-app.git\n' }
  if (is(argv, 'git', '-C', WT, 'rev-parse', 'HEAD')) return { exitCode: 0, stdout: `${HEAD}\n` }
  return undefined
}
const files = (ledger = ledgerRow('consistent', 'accept')) => ({ [`${ROOT}/.chassis-delegation.json`]: REPO_FILE, [CARD_PATH]: CARD, [LEDGER]: ledger })
const store = { [`delegation.tasks.${ID}`]: [RECORD] }
const dirs = { [`${ROOT}/docs/cards`]: [CARD_NAME] }
const mergeCmd = (args: string) => ({ command: 'delegation', args: `merge ${args}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
/** The fenced block after `remote:` in a merge answer, as lines. */
const blockOf = (text: string): string[] => (/```sh\n([\s\S]*?)\n```/.exec(text)?.[1] ?? '').split('\n').filter(Boolean)


const SPAWNED = { ...RECORD, agentId: 'agent-w' }
const LISTS = {
  'delegation.writes.agent-w': ['/w/a/b'],
  'delegation.foreign.agent-w': ['/o/a/b'],
  'delegation.both.agent-w': [{ who: 'A and B', path: 'x' }],
  'delegation.writes.agent-keep': ['/w/a/b'],
}
const gone = (w: { store: Map<string, unknown> }) => ['writes', 'foreign', 'both'].every(k => !w.store.has(`delegation.${k}.agent-w`))

describe('MOD-462: a task\'s path lists are deleted when it is merged or accepted', () => {
  const landed = (card = markMerged(CARD)): Answers => {
    const TWIN = '9999999999999999999999999999999999999999'
    const TREE = 'aaaa111122223333444455556666777788889999'
    return happy(argv => {
      if (is(argv, 'git', '-C', WT, 'log', '-1', '--format=%T%x09%s', 'HEAD')) return { exitCode: 0, stdout: `${TREE}\tcards: ${ID} merged\n` }
      if (is(argv, 'git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/main')) return { exitCode: 0, stdout: `${TWIN}\t${TREE}\tcards: ${ID} merged\n` }
      if (is(argv, 'git', '-C', ROOT, 'show', `${TWIN}:docs/cards/${CARD_NAME}`)) return { exitCode: 0, stdout: card }
      return undefined
    })
  }

  test('after merge --finish the store holds none of the three keys for the worker, and another worker\'s list stays', async ($, on) => {
    const w = world(on, { files: files(), dirs, store: { ...store, [`delegation.tasks.${ID}`]: [SPAWNED], ...LISTS }, run: landed() })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    expect(w.store.has('delegation.writes.agent-w')).toBe(true)
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out).toContain(`${ID} merged at`)
    expect(gone(w)).toBe(true)
    expect(w.store.has('delegation.writes.agent-keep')).toBe(true)
  })

  test('after /delegation accept the store holds none of the three keys for the worker', async ($, on) => {
    const w = world(on, { store: { [`delegation.tasks.${ID}@${ROOT}`]: [SPAWNED], ...LISTS } })
    await $.session.start(sessionStart)
    expect(gone(w)).toBe(false)
    const out = String((await $.command.run({ command: 'delegation', args: `accept ${ID}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)).text)
    expect(out).toContain(`accepted ${ID} by hand`)
    expect(gone(w)).toBe(true)
    expect(w.store.has('delegation.writes.agent-keep')).toBe(true)
  })
})
