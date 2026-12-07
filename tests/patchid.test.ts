import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, sessionStart, ROOT, SCRATCH, NOW, type RunAnswer } from './harness'
import { nativeRun } from './hookskit'

// MOD-534 (#765): a consistent verdict records the judged commit's stable patch id (two git commands, the second fed from the first),
// and the landing check uses it once that commit is gone: it looks for an equal patch id among the target's commits near the verdict.
const PID = 'a'.repeat(40)
const COMMIT = 'abcdef0'.padEnd(40, '0')
const PATCH = `commit ${COMMIT}\n\ndiff --git a/a/x.ts b/a/x.ts\n+x\n`

describe('MOD-534: a verdict records the patch id of the judged commit', () => {
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const REPORT = '[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=abcdef0 gate=pass files=a/x.ts]]'
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const ledgerOf = (w: { files: Map<string, string> }) =>
    (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
  const isLog = (argv: string[]) => argv[0] === 'git' && argv[3] === 'log'
  const isPatchId = (argv: string[]) => argv[0] === 'git' && argv[3] === 'patch-id'
  type Answers = { gate?: number; patch?: RunAnswer | null; patchId?: RunAnswer | null }
  /** nativeRun for the verifier, plus the two new commands answered from memory (a null answer: the command is refused or fails to run). */
  const runWith = (a: Answers = {}) => {
    const base = nativeRun({ gate: a.gate ?? 0 })
    return (argv: string[]): RunAnswer | undefined => {
      if (isLog(argv)) return a.patch === undefined ? { exitCode: 0, stdout: PATCH } : (a.patch ?? { exitCode: 1, stdout: '' })
      if (isPatchId(argv)) return a.patchId === undefined ? { exitCode: 0, stdout: `${PID} ${COMMIT}\n` } : (a.patchId ?? { exitCode: 1, stdout: '' })
      return base(argv)
    }
  }
  const handBack = async ($: any, on: any, a: Answers) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: runWith(a), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    return w
  }
  const verdictRow = (w: { files: Map<string, string> }) => ledgerOf(w).find(r => typeof r.verdict === 'string' && r.verdict !== 'pending' && r.event !== 'spawn') as Record<string, unknown>
  const attempt = (w: { store: Map<string, unknown> }) => ((w.store.get(`delegation.tasks.T-4@${ROOT}`) ?? []) as Record<string, unknown>[])[0] as Record<string, unknown>

  test('a consistent verdict on a real commit writes a ledger row with a 40-character patchId, and the attempt record holds it', { options: { ...GM } }, async ($, on) => {
    const w = await handBack($, on, {})
    const row = verdictRow(w)
    expect(row.verdict).toBe('consistent')
    expect(row.patchId).toBe(PID)
    expect(String(row.patchId)).toHaveLength(40)
    expect(attempt(w).patchId).toBe(PID)
    // the two commands: the commit's patch (read-only log), then patch-id fed from its output, both in the same folder as the verifier's git reads
    const log = w.runs.find(r => isLog(r.argv) && r.argv.includes('-1'))
    const pid = w.runs.find(r => isPatchId(r.argv))
    expect(log?.argv).toContain('abcdef0')
    expect(pid?.argv.slice(3)).toEqual(['patch-id', '--stable'])
    expect(pid?.argv[2]).toBe(log?.argv[2])
    expect(pid?.stdin).toBe(PATCH)
    expect(log?.timeoutMs).toBe(10000)
    expect(pid?.timeoutMs).toBe(10000)
  })

  for (const [name, a] of [
    ['patch-id fails', { patchId: { exitCode: 1, stdout: '' } }],
    ['patch-id prints nothing usable', { patchId: { exitCode: 0, stdout: 'not an id\n' } }],
    ['patch-id prints a short id', { patchId: { exitCode: 0, stdout: `${'b'.repeat(39)} ${COMMIT}\n` } }],
    ['the patch command fails', { patch: null }],
    ['the patch command prints nothing', { patch: { exitCode: 0, stdout: '' } }],
  ] as [string, Answers][]) {
    test(`(a/f) ${name}: the row is written with no patchId key, the verdict and next as before`, { options: { review: 'on-frontier', ...GM } }, async ($, on) => {
      const w = await handBack($, on, a)
      const row = verdictRow(w)
      expect(row.verdict).toBe('consistent')
      expect(row.next).toBe('accept')
      expect('patchId' in row).toBe(false)
      expect('patchId' in attempt(w)).toBe(false)
      // (f) nothing to read: patch-id is not run
      if (a.patch !== undefined) expect(w.runs.some(r => isPatchId(r.argv))).toBe(false)
    })
  }

  test('(a) a command the host cuts off (the call rejects) leaves the field off and the verdict as it is', { options: { review: 'on-frontier', ...GM } }, async ($, on) => {
    const base = runWith({})
    const w = world(on, {
      files: { [BRIEF]: HEADER + '\nbody' },
      run: argv => {
        if (isPatchId(argv)) throw new Error('Command timed out after 10000 ms')
        return base(argv)
      },
      agentId: 'agent-4',
    })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    const row = verdictRow(w)
    expect(row.verdict).toBe('consistent')
    expect(row.next).toBe('accept')
    expect('patchId' in row).toBe(false)
  })

  test('(b) a verdict that is not consistent runs neither command', { options: { ...GM } }, async ($, on) => {
    const w = await handBack($, on, { gate: 1 })
    expect(verdictRow(w).verdict).toBe('refuted')
    expect(w.runs.some(r => isPatchId(r.argv))).toBe(false)
    expect(w.runs.some(r => isLog(r.argv) && r.argv.includes('-p'))).toBe(false)
    expect('patchId' in verdictRow(w)).toBe(false)
  })
})

describe('MOD-534: the landing check finds a card by patch id once the judged commit is gone', () => {
  const OTHER_ID = 'c'.repeat(40)
  const SHA = 'abcdef1' + '2'.repeat(33)
  const BASE = 'b'.repeat(40)
  const LANDED = 'd'.repeat(40)
  const VAT = 1_790_000_000_000
  const RECENT = 'delegation.recent.sess-1'
  const TASKS = `delegation.tasks.T-1@${ROOT}`
  const delegationCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const owedRow = { task: 'T-1', attempt: 1, verdict: 'consistent', line: 'chassis-delegation: T-1 consistent', at: NOW - 300_000, owed: 'T-1: merge it' }
  const record = (extra: Record<string, unknown>) => ({ task: 'T-1', subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 600_000, verdictAt: VAT, root: ROOT, sha: SHA, baseSha: BASE, ...extra })
  const text = async ($: { command: { run: (c: never) => Promise<{ text?: unknown }> } }) => String((await $.command.run(delegationCmd(''))).text)
  type Mem = { present?: boolean; window?: string; windowIds?: string; windowFails?: boolean }
  /** git from memory: the judged sha is on disk or not, the window log prints a patch, patch-id prints lines. */
  const git = (m: Mem) => (argv: string[]): RunAnswer | undefined => {
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ''
    if (sub[0] === 'rev-parse' && last === `${SHA}^{commit}`) return { exitCode: m.present ? 0 : 1, stdout: m.present ? `${SHA}\n` : '' }
    if (sub[0] === 'log' && sub.includes('--since=@' + String(Math.floor(VAT / 1000) - 3600))) return m.windowFails ? { exitCode: 1, stdout: '' } : { exitCode: 0, stdout: m.window ?? 'PATCHES' }
    if (sub[0] === 'patch-id') return { exitCode: 0, stdout: m.windowIds ?? '' }
    if (sub[0] === 'log' && sub.includes('--cherry-mark')) return { exitCode: 0, stdout: '' }
    return { exitCode: 1, stdout: '' }
  }
  const start = async ($: any, on: any, m: Mem, extra: Record<string, unknown>) => {
    const w = world(on, { run: git(m), store: { [TASKS]: [record(extra)], [RECENT]: [owedRow] } })
    await $.session.start(sessionStart)
    const out = await text($)
    return { w, out }
  }
  const recs = (w: { store: Map<string, unknown> }) => (w.store.get(TASKS) ?? []) as Record<string, unknown>[]
  const subs = (w: { runs: { argv: string[]; stdin?: string; timeoutMs?: number }[] }, name: string) => w.runs.filter(r => r.argv[0] === 'git' && r.argv[3] === name)
  const hasRevParseOfSha = (w: { runs: { argv: string[] }[] }) => w.runs.some(r => r.argv[0] === 'git' && r.argv[3] === 'rev-parse' && r.argv.at(-1) === `${SHA}^{commit}`)
  const windowLogs = (w: { runs: { argv: string[]; stdin?: string; timeoutMs?: number }[] }) => w.runs.filter(r => r.argv[0] === 'git' && r.argv[3] === 'log' && r.argv.some(a => a.startsWith('--since=')))

  test('(c) the judged commit absent, a patchId on the record, an equal id on the target inside the window: the row retires', async ($, on) => {
    const { w, out } = await start($, on, { present: false, windowIds: `${OTHER_ID} ${'e'.repeat(40)}\n${PID} ${LANDED}\n` }, { patchId: PID })
    expect(out).not.toContain('owed: T-1')
    expect(recs(w)[0]).toMatchObject({ retired: 'merged' })
    const log = windowLogs(w)[0]
    expect(log?.argv).toContain('--no-merges')
    expect(log?.argv.join(' ')).toContain('-n 300')
    expect(log?.argv).toContain(`--since=@${Math.floor(VAT / 1000) - 3600}`)
    expect(log?.argv).toContain(`--until=@${Math.floor(VAT / 1000) + 30 * 86400}`)
    expect(log?.argv).toContain('origin/main')
    expect(log?.timeoutMs).toBe(20000)
    const pid = subs(w, 'patch-id')[0]
    expect(pid?.argv.slice(3)).toEqual(['patch-id', '--stable'])
    expect(pid?.stdin).toBe('PATCHES')
    expect(pid?.timeoutMs).toBe(20000)
  })

  test('(c) no equal id in the window: the row stays', async ($, on) => {
    const { w, out } = await start($, on, { present: false, windowIds: `${OTHER_ID} ${LANDED}\n` }, { patchId: PID })
    expect(out).toContain('owed: T-1')
    expect(recs(w)[0]?.retired).toBeUndefined()
  })

  test('(c) the window read failing is no answer, never "not landed": the row stays and nothing is recorded as checked by it', async ($, on) => {
    const { w, out } = await start($, on, { present: false, windowFails: true }, { patchId: PID })
    expect(out).toContain('owed: T-1')
    expect(recs(w)[0]?.retired).toBeUndefined()
    expect(subs(w, 'patch-id')).toHaveLength(0)
  })

  test('(d) the judged commit present: the window commands are not run', async ($, on) => {
    const { w } = await start($, on, { present: true, windowIds: `${PID} ${LANDED}\n` }, { patchId: PID })
    expect(hasRevParseOfSha(w)).toBe(true)
    expect(windowLogs(w)).toHaveLength(0)
    expect(subs(w, 'patch-id')).toHaveLength(0)
  })

  test('(e) a record with no patchId runs no rev-parse of the sha and no window command', async ($, on) => {
    const { w } = await start($, on, { present: false, windowIds: `${PID} ${LANDED}\n` }, {})
    expect(hasRevParseOfSha(w)).toBe(false)
    expect(windowLogs(w)).toHaveLength(0)
    expect(subs(w, 'patch-id')).toHaveLength(0)
  })

  test('a row the ancestry route already found runs no further command of this route', async ($, on) => {
    const w = world(on, {
      run: argv => (argv[0] === 'git' && argv[3] === 'merge-base' ? { exitCode: 0, stdout: '' } : git({ present: false })(argv)),
      store: { [TASKS]: [record({ patchId: PID })], [RECENT]: [owedRow] },
    })
    await $.session.start(sessionStart)
    await text($)
    expect(recs(w)[0]).toMatchObject({ retired: 'merged' })
    expect(hasRevParseOfSha(w)).toBe(false)
    expect(windowLogs(w)).toHaveLength(0)
  })
})
