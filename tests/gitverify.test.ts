// MOD-548: a worker asked once for its report that ends again with none, on a clean worktree with a commit past the base, is verified at that commit by the mod (early: gitVerify). Engine tests; the pure parts are in tests/node/gitverify.node.mjs.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, spawnInput, turnInput, spawnCallOf, ROOT, SCRATCH, type RunAnswer, type SpawnCall } from './harness'
import { delivered, records, MB } from './hookskit'
import { reportAskText, REPORT_ASKED_NOTE } from '../hooks/lib/reportask'

const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=2-attempts report=chassis.report.v1]]'
const PROMPT = `Your brief is the file ${BRIEF}.`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const WT = `${ROOT}-T-4`
const BRANCH = 'agent/frontend/T-4'
const HEAD = 'abcdef1' + '2'.repeat(33)
const SHORT = HEAD.slice(0, 7)
const ASK = reportAskText('T-4')
const GIT_WORDS = 'judged from git, no report'
const DIRTY_NOTE = 'note: uncommitted changes in the worktree; not judged from git'
const GATE = { prettier: 'npx prettier --check {files}' }
const FULL = { options: { verdictVerbosity: 'full' } } as const

/** The worker's worktree, answered from memory: HEAD on BRANCH, `ahead` commits past origin/main, clean unless `dirty`, the delta a/x.ts, the gate green unless `gate` says otherwise. */
const worker = (o: { ahead?: number; dirty?: boolean; gate?: number } = {}) => (argv: string[]): RunAnswer | undefined => {
  if (argv[0] === 'npx') return { exitCode: o.gate ?? 0, stdout: 'a/x.ts: not formatted\n' }
  if (argv[0] !== 'git') return undefined
  const sub = argv.slice(3)
  const last = sub[sub.length - 1] ?? ''
  if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref') return { exitCode: 0, stdout: `${BRANCH}\n` }
  if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) return { exitCode: 0, stdout: `${HEAD}\n` }
  if (sub[0] === 'rev-parse' && last === 'origin/main') return { exitCode: 0, stdout: `${MB}\n` }
  if (sub[0] === 'rev-parse') return { exitCode: 0, stdout: `${HEAD}\n` }
  if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${MB}\n` }
  if (sub[0] === 'merge-base' && last === 'origin/main') return { exitCode: 1, stdout: '' }
  if (sub[0] === 'diff') return { exitCode: 0, stdout: sub.includes('--name-status') ? 'M\ta/x.ts\n' : 'a/x.ts\n' }
  if (sub[0] === 'log') return { exitCode: 0, stdout: Array.from({ length: o.ahead ?? 1 }, (_, i) => `${i + 3}`.repeat(40)).join('\n') + (o.ahead === 0 ? '' : '\n') }
  if (sub[0] === 'status') return { exitCode: 0, stdout: o.dirty ? ' M a/x.ts\n' : '' }
  return undefined
}

const ledgerOf = (w: { files: Map<string, string> }) => (w.files.get(LEDGER) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
const verdictRows = (w: { files: Map<string, string> }) => ledgerOf(w).filter(r => r.task === 'T-4' && typeof r.verdict === 'string')
const rows = (w: { appended: { type: string; text: string }[]; logs: string[] }) => [...w.appended.filter(a => a.type === 'user').map(a => a.text), ...w.logs].filter(t => t.startsWith('chassis-delegation: verdict=') || t.startsWith('chassis-delegation: T-4 attempt'))
const asks = (w: { sent: { to: unknown; text: string }[] }) => w.sent.filter(m => m.text === ASK)
/** The work probe's own read (the verifier reads the tree with other flags). */
const statuses = (w: { runs: { argv: string[] }[] }) => w.runs.filter(r => r.argv[2] === WT && r.argv[3] === 'status' && r.argv[4] === '--porcelain' && r.argv.length === 5)
const repoFile = (early: string[], review?: string) => JSON.stringify({ gateMap: GATE, early, ...(review ? { review } : {}) })
const BOTH = ['reportAsk', 'gitVerify']
const KEY = (w: { store: Map<string, unknown> }) => [...w.store.keys()].find(k => k.startsWith('delegation.spawn.')) ?? ''
const REPORT = (sha: string) => `[[report v=1 task=T-4 subtask=main branch=${BRANCH} pr=none sha=${sha} gate=pass files=a/x.ts]]`

type Over = { header?: string; early?: string[]; run?: ReturnType<typeof worker>; cwd?: string; review?: string }
/** The worker is started, ends once with plain text (asked once), and ends again with plain text. */
const silent = async ($: any, on: Parameters<typeof world>[0], o: Over = {}) => {
  const w = world(on, {
    files: { [BRIEF]: (o.header ?? HEADER) + '\nbody', [REPO_FILE]: repoFile(o.early ?? BOTH, o.review) },
    dirs: { [WT]: [] },
    run: o.run ?? worker(),
    agentId: 'agent-4',
  })
  await $.session.start(sessionStart)
  await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: o.cwd ?? WT }))
  await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.'))
  await $.turn.complete(turnInput('agent-4', 'Really done.', undefined, 'turn-2'))
  return w
}

describe('MOD-548: silent work is judged from git', () => {
  test('a worker asked once that ends again with none, clean and one commit past the base: the verdict row says judged from git, no report, in both forms; the verifier ran at that commit; no attempt is added', FULL, async ($, on) => {
    const w = await silent($, on)
    expect(asks(w)).toHaveLength(1)
    const got = rows(w)
    expect(got).toHaveLength(1)
    expect(got[0]?.split('\n')[0]).toContain(`verdict=consistent task=T-4 attempt=1/2 (${GIT_WORDS})`)
    expect(got[0]?.split('\n')).not.toContain(REPORT_ASKED_NOTE)
    // the verifier ran at the head the probe read
    expect(w.runs.some(r => r.argv[0] === 'git' && r.argv[r.argv.length - 1] === `${HEAD}^{commit}`)).toBe(true)
    expect(w.runs.some(r => r.argv[0] === 'npx')).toBe(true)
    // the attempt is the one that was running: same number, same count, no verify or work-present record
    expect(records(w, 'T-4').map(r => [r.attempt, r.kind, r.verdict])).toEqual([[1, 'spawn', 'consistent']])
    expect(records(w, 'T-4')[0]).toMatchObject({ judgedFrom: 'git', sha: HEAD })
    expect((w.store.get(KEY(w)) as { attempt: number }).attempt).toBe(1)
    expect(verdictRows(w)).toMatchObject([{ attempt: 1, verdict: 'consistent', judgedFrom: 'git', reportAsked: true }])
  })

  test('the one-line form holds the clause directly before next=', async ($, on) => {
    const w = await silent($, on)
    const line = delivered(w).split('\n').find(l => l.startsWith('chassis-delegation: T-4 attempt 1/2 consistent')) ?? ''
    expect(line).toContain(` · ${GIT_WORDS} · next=`)
  })

  test('an uncommitted path in the worktree: the no-report row is written as today and holds the dirty note; no judgedFrom on the ledger row', FULL, async ($, on) => {
    const w = await silent($, on, { run: worker({ dirty: true }) })
    const got = rows(w)
    expect(got).toHaveLength(1)
    expect(got[0]).toContain(' verdict=no-report ')
    expect(got[0]?.split('\n')).toContain(REPORT_ASKED_NOTE)
    expect(got[0]?.split('\n')).toContain(DIRTY_NOTE)
    expect(got[0]).not.toContain(GIT_WORDS)
    expect(verdictRows(w)).toHaveLength(1)
    expect(verdictRows(w)[0]).toMatchObject({ verdict: 'no-report', reportAsked: true })
    expect(verdictRows(w)[0]).not.toHaveProperty('judgedFrom')
    expect(records(w, 'T-4')[0]).not.toHaveProperty('judgedFrom')
  })

  test('the dirty note rides on the one-line form too', async ($, on) => {
    const w = await silent($, on, { run: worker({ dirty: true }) })
    expect(delivered(w).split('\n')).toContain(DIRTY_NOTE)
  })

  test('early names reportAsk and not gitVerify: the no-report row is as after the report ask, with no new line', FULL, async ($, on) => {
    const w = await silent($, on, { early: ['reportAsk'] })
    const got = rows(w)
    expect(got).toHaveLength(1)
    expect(got[0]).toContain(' verdict=no-report ')
    expect(got[0]?.split('\n')).toContain(REPORT_ASKED_NOTE)
    expect(got[0]).not.toContain(GIT_WORDS)
    expect(got[0]).not.toContain(DIRTY_NOTE)
    expect(verdictRows(w)[0]).not.toHaveProperty('judgedFrom')
    expect(records(w, 'T-4')[0]).not.toHaveProperty('judgedFrom')
  })

  test('early names gitVerify and not reportAsk: nothing is asked and nothing is judged from git', FULL, async ($, on) => {
    const w = await silent($, on, { early: ['gitVerify'] })
    expect(w.sent).toHaveLength(0)
    expect(rows(w)[0]).toContain(' verdict=no-report ')
    expect(rows(w)[0]).not.toContain(GIT_WORDS)
    expect(verdictRows(w)[0]).not.toHaveProperty('judgedFrom')
  })

  test('no commit past the base: the no-report path, no new line', FULL, async ($, on) => {
    const w = await silent($, on, { run: worker({ ahead: 0 }) })
    expect(rows(w)).toHaveLength(1)
    expect(rows(w)[0]).toContain(' verdict=no-report ')
    expect(rows(w)[0]?.split('\n').includes(DIRTY_NOTE)).toBe(false)
    expect(rows(w)[0]).not.toContain(GIT_WORDS)
    expect(verdictRows(w)[0]).not.toHaveProperty('judgedFrom')
  })

  test('repo=here: never judged from git', FULL, async ($, on) => {
    const here = HEADER.replace(' budget=', ' repo=here budget=')
    const w = await silent($, on, { header: here, cwd: ROOT })
    expect(rows(w)[0]).toContain(' verdict=no-report ')
    expect(rows(w)[0]).not.toContain(GIT_WORDS)
    expect(w.runs.some(r => r.argv[3] === 'log')).toBe(false)
  })

  test('a spike is never judged from git', FULL, async ($, on) => {
    const w = await silent($, on, { header: HEADER.replace('purpose=build', 'purpose=spike') })
    expect(rows(w)[0]).not.toContain(GIT_WORDS)
    expect(verdictRows(w)[0]).not.toHaveProperty('judgedFrom')
  })

  test('the probe runs git status once for a hand-back judged from git', async ($, on) => {
    const a = await silent($, on)
    expect(statuses(a)).toHaveLength(1)
  })

  test('the probe runs git status once on the no-report path (no commit past the base)', async ($, on) => {
    const b = await silent($, on, { run: worker({ ahead: 0 }) })
    expect(statuses(b)).toHaveLength(1)
  })

  test('a verdict judged from git that is refuted on the gate is resumed as any refuted attempt, and counted', FULL, async ($, on) => {
    const w = await silent($, on, { run: worker({ gate: 1 }) })
    expect(rows(w)[0]?.split('\n')[0]).toContain(`verdict=refuted task=T-4 attempt=1/2 (${GIT_WORDS})`)
    expect(rows(w)[0]).toContain('next=resume agent=agent-4')
    expect(w.sent.filter(m => m.text !== ASK)).toHaveLength(0)
    expect(records(w, 'T-4').map(r => [r.attempt, r.kind, r.verdict])).toEqual([[1, 'spawn', 'refuted']])
    expect(records(w, 'T-4').filter(r => r.kind === 'spawn' || r.kind === 'resume')).toHaveLength(1)
    expect(records(w, 'T-4').some(r => r.verdict === 'work-present' || r.kind === 'verify')).toBe(false)
  })

  test('a report line handed back later at the judged commit changes nothing', FULL, async ($, on) => {
    const w = await silent($, on)
    const before = [rows(w).length, records(w, 'T-4').length, verdictRows(w).length]
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT(SHORT)}`, undefined, 'turn-3'))
    expect([rows(w).length, records(w, 'T-4').length, verdictRows(w).length]).toEqual(before)
    expect(records(w, 'T-4')[0]).toMatchObject({ attempt: 1, verdict: 'consistent', judgedFrom: 'git' })
  })

  test('a report line handed back later at a newer commit is a resume attempt, as for any judged attempt', FULL, async ($, on) => {
    const w = await silent($, on)
    await $.turn.complete(turnInput('agent-4', `Done again.\n${REPORT('9999999')}`, undefined, 'turn-3'))
    expect(records(w, 'T-4').map(r => [r.attempt, r.kind])).toEqual([
      [1, 'spawn'],
      [2, 'resume'],
    ])
    expect(records(w, 'T-4').some(r => r.verdict === 'work-present')).toBe(false)
    for (const r of records(w, 'T-4')) expect(r).not.toHaveProperty('replaces')
  })
})

describe('MOD-548: a consistent verdict judged from git is reviewed', () => {
  const REVIEW = (mode: string) => ({ options: { review: mode, verdictVerbosity: 'full' } }) as const
  const FULLV = { options: { verdictVerbosity: 'full' } } as const
  test('on-frontier and a standard worker: the verdict judged from git asks for a review', REVIEW('on-frontier'), async ($, on) => {
    const w = await silent($, on)
    expect(rows(w)[0]).toContain('next=review')
  })

  test('on-frontier and the same standard worker with a report line: next=accept, no review', REVIEW('on-frontier'), async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody', [REPO_FILE]: repoFile(BOTH) }, dirs: { [WT]: [] }, run: worker(), agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT(SHORT)}`))
    expect(rows(w)[0]).toContain('next=accept')
    expect(rows(w)[0]).not.toContain(GIT_WORDS)
  })

  test('review off (the repo file): the verdict judged from git is not reviewed', FULLV, async ($, on) => {
    const w = await silent($, on, { review: 'off' })
    expect(rows(w)[0]).toContain(`(${GIT_WORDS})`)
    expect(rows(w)[0]).toContain('next=accept')
    expect(rows(w)[0]).not.toContain('next=review')
  })

  test('review off (the repo file) and the same standard worker hands back a report line: next=accept, no review, no judged-from-git words', FULLV, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody', [REPO_FILE]: repoFile(BOTH, 'off') }, dirs: { [WT]: [] }, run: worker(), agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT(SHORT)}`))
    expect(rows(w)[0]).toContain('next=accept')
    expect(rows(w)[0]).not.toContain('next=review')
    expect(rows(w)[0]).not.toContain('judged from git')
  })

  test('the reviewer\'s prompt holds the note directly above the worker\'s text', REVIEW('on-frontier'), async ($, on) => {
    const w = await silent($, on)
    const call = spawnCallOf(delivered(w)) as SpawnCall
    expect(call.prompt).toContain(
      "(The worker gave no report line. The mod wrote the report line from the branch and judged this sha from git. What follows is the worker's last message, which may say little. Take each Done-when statement of the card as one claim and check it against the diff. Write no row about the missing report line.)\n\nReally done.",
    )
  })
})
