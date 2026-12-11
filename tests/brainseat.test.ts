// MOD-444 (#640): the two-brain warning. A real dispatch, the card tool's write and a merge prepare record this session's
// brain act in <root>/.delegation/brains.json and warn (never refuse) about another session's act within the hour; a
// dispatch whose base holds the id under another name says so; the card tool numbers past ids upstream. Every git call is
// answered by the harness; nothing real runs.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, commandInput, ROOT, SCRATCH, NOW, type RunAnswer } from './harness'
import { FIXTURE_CARD } from './fixtures/sample-card'

const MIN = 60_000
const ME = 'mine-session-0001'
const OTHER = 'other-session-0002' // its warning names it `other-se`
const SEATS = `${ROOT}/.delegation/brains.json`
const CARD_TOOL = 'mcp__chassis-delegation__card'
const BRIEFS = { options: { briefDir: `${SCRATCH}/briefs` } }
const seats = (at: number, action = 'merge MOD-3') => JSON.stringify({ [OTHER]: { at, action } })
const warned = (text: string) => text.includes('warning: another session (other-se) acted as brain in this repo')
const record = (w: { files: Map<string, string> }) => JSON.parse(w.files.get(SEATS) ?? '{}') as Record<string, { at: number; action: string }>
const is = (argv: string[], ...want: string[]) => argv.join(' ') === want.join(' ')
const resultText = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
const noAnswer = (): RunAnswer | undefined => undefined

// the dispatched card: MOD-9 on the base, under the file name the card tool would give it
const CARD9 = 'MOD-9-this-title.md'
const card9Files = () => ({ [`${ROOT}/agents/tasks/${CARD9}`]: FIXTURE_CARD.replace('id: BE-101', 'id: MOD-9') })
const card9Dirs = { [`${ROOT}/agents/tasks`]: [CARD9] }
const dispatch = (args: string) => commandInput(`${args} --scope app/**`)

describe('MOD-444: a real dispatch records the brain seat and warns about another session', () => {
  test('another session 5 minutes ago: the dispatch warns, and the file then holds both sessions', BRIEFS, async ($, on) => {
    const w = world(on, { sessionId: ME, files: { ...card9Files(), [SEATS]: seats(NOW - 5 * MIN) }, dirs: card9Dirs, run: noAnswer })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(dispatch('MOD-9'))).text)
    expect(out).toContain('warning: another session (other-se) acted as brain in this repo 5 min ago (merge MOD-3).')
    expect(Object.keys(record(w)).sort()).toEqual([ME, OTHER].sort())
    expect(record(w)[ME]?.action).toBe('dispatch MOD-9')
  })

  test('the same pair is warned at most once in 30 minutes; after 31 minutes with a refreshed record it warns again', BRIEFS, async ($, on) => {
    const w = world(on, { sessionId: ME, files: { ...card9Files(), [SEATS]: seats(NOW - 5 * MIN) }, dirs: card9Dirs, run: noAnswer })
    await $.session.start(sessionStart)
    expect(warned(String((await $.command.run(dispatch('MOD-9'))).text))).toBe(true)
    await w.clock.advance(10 * MIN)
    expect(warned(String((await $.command.run(dispatch('MOD-9'))).text))).toBe(false)
    await w.clock.advance(21 * MIN)
    w.files.set(SEATS, seats(NOW + 31 * MIN - 1 * MIN))
    const again = String((await $.command.run(dispatch('MOD-9'))).text)
    expect(again).toContain('acted as brain in this repo 1 min ago')
  })

  test('a dry run and a verify call write no record and carry no warning', BRIEFS, async ($, on) => {
    const before = seats(NOW - 5 * MIN)
    const w = world(on, { sessionId: ME, files: { ...card9Files(), [SEATS]: before }, dirs: card9Dirs, run: noAnswer })
    await $.session.start(sessionStart)
    expect(String((await $.command.run(dispatch('MOD-9 --dry-run'))).text)).not.toContain('acted as brain')
    expect(String((await $.command.run(commandInput('MOD-9 --verify abc1234'))).text)).not.toContain('acted as brain')
    expect(w.files.get(SEATS)).toBe(before)
  })

  test('no record file: no warning, and the file is written with this session', BRIEFS, async ($, on) => {
    const w = world(on, { sessionId: ME, files: card9Files(), dirs: card9Dirs, run: noAnswer })
    await $.session.start(sessionStart)
    expect(String((await $.command.run(dispatch('MOD-9'))).text)).not.toContain('acted as brain')
    expect(Object.keys(record(w))).toEqual([ME])
  })

  test('a broken record file: no warning, the dispatch still runs, and the file is rewritten', BRIEFS, async ($, on) => {
    const w = world(on, { sessionId: ME, files: { ...card9Files(), [SEATS]: '{not json' }, dirs: card9Dirs, run: noAnswer })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(dispatch('MOD-9'))).text)
    expect(out).not.toContain('acted as brain')
    expect(out).toContain('1. card')
    expect(record(w)[ME]?.action).toBe('dispatch MOD-9')
  })
})

describe('MOD-444: a dispatch warns when the base holds the card id under another name', () => {
  const lists = (names: string[]) => (argv: string[]): RunAnswer | undefined =>
    is(argv, 'git', '-C', ROOT, 'ls-tree', '--name-only', 'origin/main', 'agents/tasks/') ? { exitCode: 0, stdout: names.map(n => `agents/tasks/${n}\n`).join('') } : undefined

  test('the base lists MOD-9-other-title.md for the dispatched MOD-9-this-title.md: the id warning is said', BRIEFS, async ($, on) => {
    world(on, { sessionId: ME, files: card9Files(), dirs: card9Dirs, run: lists(['MOD-9-other-title.md', CARD9]) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(dispatch('MOD-9'))).text)
    expect(out).toContain('warning: card id MOD-9 is already used by agents/tasks/MOD-9-other-title.md on origin/main')
  })

  test('with only the card\'s own name on the base, no id warning is said', BRIEFS, async ($, on) => {
    world(on, { sessionId: ME, files: card9Files(), dirs: card9Dirs, run: lists([CARD9]) })
    await $.session.start(sessionStart)
    expect(String((await $.command.run(dispatch('MOD-9'))).text)).not.toContain('already used by')
  })
})

describe('MOD-444: the card tool numbers past the ids upstream', () => {
  const repoFile = { [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: { test: 'claude plugin test {worktree}' }, domains: ['mod', 'backend'] }) }
  const cardInput = { tool: CARD_TOOL, title: 'The thing works', why: 'Because.', doneWhen: ['it works'], scope: ['app/**'], redTest: 'python3 -m unittest', domain: 'backend' }
  const local = () => ({ files: { [`${ROOT}/agents/tasks/BE-8-a-thing.md`]: 'x' }, dirs: { [`${ROOT}/agents/tasks`]: ['BE-8-a-thing.md'] } })
  const upstream = (ok: boolean) => (argv: string[]): RunAnswer | undefined => {
    if (is(argv, 'git', '-C', ROOT, 'ls-tree', '--name-only', 'origin/main', 'agents/tasks/')) return ok ? { exitCode: 0, stdout: 'agents/tasks/BE-9-x.md\n' } : { exitCode: 128, stdout: '' }
    if (is(argv, 'git', '-C', ROOT, 'for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/agent/')) return ok ? { exitCode: 0, stdout: 'origin/agent/backend/BE-10\n' } : { exitCode: 128, stdout: '' }
    return undefined
  }

  test('origin/main holds BE-9 and a remote agent branch BE-10: the new card is BE-11', async ($, on) => {
    const w = world(on, { ...local(), files: { ...local().files, ...repoFile }, run: upstream(true), sessionId: ME })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(cardInput as never))
    expect(out).toContain('agents/tasks/BE-11-the-thing-works.md')
    expect(record(w)[ME]?.action).toBe('card BE-11')
  })

  test('both git reads failing: the new card is BE-9, past the local folder alone', async ($, on) => {
    world(on, { ...local(), files: { ...local().files, ...repoFile }, run: upstream(false), sessionId: ME })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(cardInput as never))
    expect(out).toContain('agents/tasks/BE-9-the-thing-works.md')
  })
})

describe('MOD-444: a merge prepare records the brain seat and says the warning', () => {
  const ID = 'MOD-1'
  const WT = `${ROOT}-${ID}`
  const CARD_NAME = `${ID}-a-thing.md`
  const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
  const HEAD = 'def5678def5678def5678def5678def5678def56'
  const GATES = { validate: 'claude plugin validate {worktree}', node: 'node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs', test: 'claude plugin test {worktree}' }
  const REPO_FILE = JSON.stringify({ gateMap: GATES, domains: ['mod'], cardDir: 'docs/cards' })
  const CARD = ['---', `id: ${ID}`, 'title: The thing works', 'domain: mod', 'tier: standard', 'status: queued', 'scope: [hooks/register.ts]', 'gate: validate, node, test', '---', '## Why', '', 'Because.', '', '## Done when', '', '- The thing works.', '- A test holds it.', ''].join('\n')
  const RECORD = { task: ID, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 60_000, sha: 'abc1234', root: ROOT, sessionId: ME }
  const PORCELAIN = [`worktree ${ROOT}`, 'HEAD 1111111111111111111111111111111111111111', 'branch refs/heads/main', '', `worktree ${WT}`, `HEAD ${HEAD}`, `branch refs/heads/agent/mod/${ID}`, ''].join('\n')
  const happy = (argv: string[]): RunAnswer | undefined => {
    if (is(argv, 'git', '-C', ROOT, 'worktree', 'list', '--porcelain')) return { exitCode: 0, stdout: PORCELAIN }
    if (is(argv, 'git', '-C', ROOT, 'check-ignore', '-q', '--', `docs/cards/${CARD_NAME}`)) return { exitCode: 1, stdout: '' }
    if (is(argv, 'git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD')) return { exitCode: 0, stdout: 'main\n' }
    if (is(argv, 'git', '-C', ROOT, 'status', '--porcelain')) return { exitCode: 0, stdout: `?? docs/cards/${CARD_NAME}\n` }
    if (is(argv, 'git', '-C', ROOT, 'remote', 'get-url', 'origin')) return { exitCode: 0, stdout: 'git@github.com:acme/acme-app.git\n' }
    if (is(argv, 'git', '-C', WT, 'rev-parse', 'HEAD')) return { exitCode: 0, stdout: `${HEAD}\n` }
    return undefined
  }
  const mergeCmd = { command: 'delegation', args: `merge ${ID}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never

  test('a merge prepare with another session 5 minutes ago says the warning before its last line and writes its record', async ($, on) => {
    const files = { [`${ROOT}/.chassis-delegation.json`]: REPO_FILE, [`${ROOT}/docs/cards/${CARD_NAME}`]: CARD, [LEDGER]: JSON.stringify({ task: ID, subtask: 'main', attempt: 1, kind: 'spawn', verdict: 'consistent', sha: 'abc1234', next: 'accept' }) + '\n', [SEATS]: seats(NOW - 5 * MIN) }
    const w = world(on, { sessionId: ME, files, dirs: { [`${ROOT}/docs/cards`]: [CARD_NAME] }, store: { [`delegation.tasks.${ID}`]: [RECORD] }, run: happy })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd)).text)
    const lines = out.split('\n')
    const at = lines.findIndex(l => l.includes('acted as brain in this repo 5 min ago (merge MOD-3)'))
    expect(at).toBeGreaterThanOrEqual(0)
    expect(at).toBe(lines.length - 2)
    expect(record(w)[ME]?.action).toBe('merge MOD-1')
  })
})
