import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, usage, sessionStart, ROOT, SCRATCH, NOW, type RunAnswer } from './harness'

// MOD-448 (#644): an owed row retires when the repo's ledger holds a merged row for its task newer than its last attempt (whichever
// session merged it), when the task's attempt records are gone and its card reads merged, and a verdict row that lands after the
// task merged owes nothing.
const delegationCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
const RECENT = 'delegation.recent.sess-1'
const TASKS = `delegation.tasks.T-1@${ROOT}`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const ATTEMPT_AT = NOW - 600_000
const attempt = (over: Record<string, unknown> = {}) => ({ task: 'T-1', subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'refuted', at: ATTEMPT_AT, root: ROOT, ...over })
const owedRow = { task: 'T-1', attempt: 1, verdict: 'refuted', line: 'chassis-delegation: T-1 refuted', at: NOW - 300_000, owed: 'T-1: resume agent=agent-1' }
const mergedRow = (over: Record<string, unknown> = {}) => JSON.stringify({ kind: 'merged', task: 'T-1', sha: 'a'.repeat(40), at: NOW - 100_000, sessionId: 'other', ...over }) + '\n'
const records = (w: { store: Map<string, unknown> }) => (w.store.get(TASKS) ?? []) as Record<string, unknown>[]
const text = async ($: { command: { run: (c: never) => Promise<{ text?: unknown }> } }) => String((await $.command.run(delegationCmd(''))).text)
const CARD = (status: string) => `---\nid: T-1\ntitle: x\nstatus: ${status}\n---\n## Why\nA card.\n`

describe('MOD-448: an owed row retires on a merge the ledger records', () => {
  test('the ledger holds a merged row newer than the last attempt, written by another session: the row is gone and the attempt is retired merged', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: mergedRow() }, store: { [TASKS]: [attempt()], [RECENT]: [owedRow] } })
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-1')
    expect(records(w)[0]).toMatchObject({ retired: 'merged' })
    // the row itself is cleared, not only hidden, and no accept row is added (the merged row is already in the ledger)
    expect(((w.store.get(RECENT) ?? []) as { owed?: string }[]).some(r => r.owed !== undefined)).toBe(false)
    expect((w.files.get(LEDGER) ?? '').trim().split('\n')).toHaveLength(1)
  })

  test('a merged row older than the last attempt (the task was run again after an earlier merge) does not retire it', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: mergedRow({ at: ATTEMPT_AT - 1000 }) }, store: { [TASKS]: [attempt()], [RECENT]: [owedRow] } })
    await $.session.start(sessionStart)
    expect(await text($)).toContain('owed: T-1: resume agent=agent-1')
    expect(records(w)[0]?.retired).toBeUndefined()
  })

  test('a merged row of another task retires nothing', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: mergedRow({ task: 'T-2' }) }, store: { [TASKS]: [attempt()], [RECENT]: [owedRow] } })
    await $.session.start(sessionStart)
    expect(await text($)).toContain('owed: T-1: resume agent=agent-1')
    expect(records(w)[0]?.retired).toBeUndefined()
  })

  test('no attempt record and a merged ledger row: the row retires', async ($, on) => {
    world(on, { files: { [LEDGER]: mergedRow() }, store: { [RECENT]: [owedRow] } })
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-1')
  })

  test('an owed row with neither a merged row nor a merged card stays', async ($, on) => {
    const w = world(on, { store: { [TASKS]: [attempt()], [RECENT]: [owedRow] } })
    await $.session.start(sessionStart)
    expect(await text($)).toContain('owed: T-1: resume agent=agent-1')
    expect(records(w)[0]?.retired).toBeUndefined()
  })
})

describe('MOD-448: an owed row whose attempt records are gone retires when its card reads merged', () => {
  const cardRun = (status: () => string, shown: { n: number }) => (argv: string[]): RunAnswer | undefined => {
    if (argv[0] !== 'git') return undefined
    if (argv[3] === 'ls-tree') return { exitCode: 0, stdout: 'agents/tasks/T-1-the-card.md\n' }
    if (argv[3] === 'show') {
      shown.n += 1
      return { exitCode: 0, stdout: CARD(status()) }
    }
    return undefined
  }

  test('status: merged retires the row', async ($, on) => {
    const shown = { n: 0 }
    world(on, { run: cardRun(() => 'merged', shown), store: { [RECENT]: [owedRow] } })
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-1')
    expect(shown.n).toBe(1)
  })

  test('status: queued stays, and a second snapshot within 15 minutes reads the card no more', async ($, on) => {
    const shown = { n: 0 }
    const w = world(on, { run: cardRun(() => 'queued', shown), store: { [RECENT]: [owedRow] } })
    await $.session.start(sessionStart)
    expect(await text($)).toContain('owed: T-1: resume agent=agent-1')
    expect(shown.n).toBe(1)
    expect(await text($)).toContain('owed: T-1: resume agent=agent-1')
    expect(shown.n).toBe(1)
    // 15 minutes on, it is read once more
    await w.clock.advance(15 * 60_000)
    expect(await text($)).toContain('owed: T-1: resume agent=agent-1')
    expect(shown.n).toBe(2)
  })
})

describe('MOD-448: a verdict row that lands after the task merged owes nothing', () => {
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const REPORT = '[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=1234abcd gate=pass files=a/x.ts]]'
  const OPTIONS = { review: 'on', verdictVerbosity: 'full', gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const MB = 'b'.repeat(40)
  const run = (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npx') return { exitCode: 0, stdout: 'ok\n' }
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ''
    if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) return { exitCode: 0, stdout: `${last.slice(0, -'^{commit}'.length).padEnd(40, '0')}\n` }
    if (sub[0] === 'rev-parse' && sub[1] === '--verify') return { exitCode: 0, stdout: `${last === 'origin/main' ? MB : '1234abcd'.padEnd(40, '0')}\n` }
    if (sub[0] === 'rev-parse' && last === 'HEAD' && sub[1] !== '--abbrev-ref') return { exitCode: 0, stdout: `${'1234abcd'.padEnd(40, '0')}\n` }
    if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'diff') return { exitCode: 0, stdout: 'A\ta/x.ts\n' }
    return undefined
  }
  const REFUTING = 'refuted: a/x.ts gains the parser — a/x.ts:12 has no parser\n[[review v=1 task=T-4 attempt=1 sha=1234abcd confirmed=0 refuted=1 unverifiable=0]]'
  const tasksKey = `delegation.tasks.T-4@${ROOT}`
  const recent = (w: { store: Map<string, unknown> }) => (w.store.get(RECENT) ?? []) as { task: string; verdict: string; owed?: string }[]

  test('a refuting review that lands after the attempt was retired merged carries no owed', { options: OPTIONS }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run, agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Added the parser.\n' + REPORT))
    // the brain merged while the reviewer was still reading
    w.store.set(tasksKey, ((w.store.get(tasksKey) ?? []) as Record<string, unknown>[]).map(r => ({ ...r, retired: 'merged' })))
    await $.turn.complete(turnInput('agent-9', REFUTING, usage('claude-haiku-4-5', 40_000, 2_000)))
    const rows = recent(w).filter(r => r.task === 'T-4' && r.verdict === 'reviewed')
    expect(rows).toHaveLength(1)
    expect(rows[0]?.owed).toBeUndefined()
    await $.session.start(sessionStart)
    expect(await text($)).not.toContain('owed: T-4')
  })

  test('the same review on an attempt not retired still owes its resume', { options: OPTIONS }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run, agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Added the parser.\n' + REPORT))
    await $.turn.complete(turnInput('agent-9', REFUTING, usage('claude-haiku-4-5', 40_000, 2_000)))
    const rows = recent(w).filter(r => r.task === 'T-4' && r.verdict === 'reviewed')
    expect(rows).toHaveLength(1)
    expect(rows[0]?.owed).toContain('T-4: resume')
  })
})
