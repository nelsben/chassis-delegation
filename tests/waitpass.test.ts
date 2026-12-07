import { expect, describe } from 'claude-code/testing'
import { test, world, sessionStart, mainTurn, ROOT, NOW, type RunAnswer, type World } from './harness'

// MOD-560 (#827): `/delegation waiting --pass [--confirm]`: one pass over every passed card with no closing record; it records what the landing check finds,
// lists the cards a commit subject holds the id of (never recorded) and the rest, and writes its report only with --confirm.
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const SWEEP_MS = 15 * 60_000
const sha = (n: number) => n.toString(16).padStart(40, 'a')
const BASE = 'b'.repeat(40)
const delegationCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never

/** A verdict row of an attempt that passed, written under a session that has ended. */
const judged = (task: string, over: Record<string, unknown> = {}) => ({ task, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', next: 'accept', at: NOW - 700_000, verdictAt: NOW - 600_000, sha: sha(1), baseSha: BASE, root: ROOT, sessionId: 'ended-session', ...over })
const ledgerText = (rows: Record<string, unknown>[]) => rows.map(r => JSON.stringify(r)).join('\n') + '\n'
const ledgerOf = (w: World) => (w.files.get(LEDGER) ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
const accepts = (w: World) => ledgerOf(w).filter(r => r.kind === 'accept')
const gitRuns = (w: World) => w.runs.map(r => r.argv).filter(a => a[0] === 'git')
const reports = (w: World) => [...w.files.keys()].filter(k => k.startsWith(`${ROOT}/.delegation/waiting-pass-`))
const COMMIT = 'c'.repeat(40)

/** git answered from memory: the shas on the target, and the commit subjects (a task id to the log the subject search prints). */
const git = (ancestorOf: string[], subjects: Record<string, string> = {}) => (argv: string[]): RunAnswer | undefined => {
  if (argv[0] !== 'git') return undefined
  const sub = argv.slice(3)
  const grep = sub.find(a => a.startsWith('--grep='))
  if (sub[0] === 'log' && grep) return { exitCode: 0, stdout: subjects[grep.slice('--grep='.length)] ?? '' }
  if (sub[0] === 'merge-base' && sub[1] === '--is-ancestor') return { exitCode: ancestorOf.includes(sub[2] ?? '') ? 0 : 1, stdout: '' }
  if (sub[0] === 'log' && sub.includes('--cherry-mark')) return { exitCode: 0, stdout: '' }
  if (sub[0] === 'ls-tree') return { exitCode: 0, stdout: '' }
  if (sub[0] === 'show') return { exitCode: 128, stdout: '' }
  if (sub[0] === 'log' && sub.includes('--format=%H')) return { exitCode: 0, stdout: '' }
  return undefined
}
/** T-1 is on the target, T-2 only has its id in a commit subject, T-3 has nothing. */
const THREE = [judged('T-1', { sha: sha(1), verdictAt: NOW - 600_000 }), judged('T-2', { sha: sha(2), verdictAt: NOW - 500_000 }), judged('T-3', { sha: sha(3), verdictAt: NOW - 400_000 })]
const threeWorld = (on: Parameters<typeof world>[0]) => world(on, { files: { [LEDGER]: ledgerText(THREE) }, run: git([sha(1)], { 'T-2': `${COMMIT}\tT-2: the thing\n` }) })
/** The accept row of T-1 without its time (`at`): the one row the landing sweep writes, kind, task, subtask, attempt, sha, how, route, landedSha and root, no sessionId. */
const T1_ROW = { kind: 'accept', task: 'T-1', subtask: 'main', attempt: 1, sha: sha(1), how: 'merged', route: 'ancestor', landedSha: sha(1), root: ROOT }
const rest = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'at'))
const say = async ($: { command: { run: (e: never) => Promise<{ text?: unknown }> } }, args: string) => String((await $.command.run(delegationCmd(args))).text)

describe('MOD-560: /delegation waiting --pass', () => {
  test('(1) without --confirm: three lines, no accept row, no report file', async ($, on) => {
    const w = threeWorld(on)
    await $.session.start(sessionStart)
    const text = await say($, 'waiting --pass')
    expect(text.split('\n')).toEqual([
      'waiting --pass: 3 passed with no closing record',
      'would record 1 (ancestor 1, patch 0, card 0) · subject match only 1 · nothing found 1 · repo not found 0',
      'nothing written; /delegation waiting --pass --confirm records them and writes the report',
    ])
    expect(accepts(w)).toHaveLength(0)
    expect(reports(w)).toEqual([])
  })

  test('(2) with --confirm: one accept row equal to the sweep\'s, and a report file that names the match and the nothing', async ($, on) => {
    const w = threeWorld(on)
    await $.session.start(sessionStart)
    const lines = (await say($, 'waiting --pass --confirm')).split('\n')
    expect(lines[0]).toBe('waiting --pass: 3 passed with no closing record')
    expect(lines[1]).toBe('recorded 1 (ancestor 1, patch 0, card 0) · subject match only 1 · nothing found 1 · repo not found 0')
    expect(accepts(w)).toHaveLength(1)
    expect(rest(accepts(w)[0] as Record<string, unknown>)).toEqual(T1_ROW)
    const files = reports(w)
    expect(files).toHaveLength(1)
    expect(lines[2]).toBe(`report: ${files[0]}`)
    const text = w.files.get(files[0] as string) ?? ''
    const parts = text.split('\n## ')
    expect(parts[1]).toContain('Recorded as landed: 1')
    expect(parts[1]).toContain(`- T-1 · ancestor · ${sha(1).slice(0, 7)}`)
    expect(parts[2]).toContain('Matched by a commit subject only: 1')
    expect(parts[2]).toContain(`- T-2 · ${COMMIT.slice(0, 7)} · T-2: the thing`)
    expect(parts[2]).toContain('/delegation accept T-2 subject match')
    expect(parts[3]).toContain('Nothing found: 1')
    expect(parts[3]).toContain('- T-3 · ')
    expect(parts[3]).toContain(' · here')
  })

  test('(2b) the landing sweep writes that same row for the same task', async ($, on) => {
    const w = threeWorld(on)
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn())
    await w.clock.advance(SWEEP_MS)
    await w.clock.settle()
    expect(accepts(w)).toHaveLength(1)
    expect(rest(accepts(w)[0] as Record<string, unknown>)).toEqual(T1_ROW)
  })

  test('(3) a second --confirm run right after finds the recorded task gone from the set and writes no row for it', async ($, on) => {
    const w = threeWorld(on)
    await $.session.start(sessionStart)
    await say($, 'waiting --pass --confirm')
    expect(accepts(w)).toHaveLength(1)
    const again = (await say($, 'waiting --pass --confirm')).split('\n')
    expect(again[0]).toBe('waiting --pass: 2 passed with no closing record')
    expect(again[1]).toBe('recorded 0 (ancestor 0, patch 0, card 0) · subject match only 1 · nothing found 1 · repo not found 0')
    expect(accepts(w)).toHaveLength(1)
  })

  test('(4) a task whose row names a folder that is not there is counted as repo not found, and no command names that folder', async ($, on) => {
    const GONE = '/repo/gone-away'
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1', { root: `${GONE}/` }), judged('T-2', { sha: sha(2), verdictAt: NOW - 500_000, root: GONE })]) }, run: git([sha(1), sha(2)]) })
    await $.session.start(sessionStart)
    const text = (await say($, 'waiting --pass')).split('\n')
    expect(text[1]).toBe('would record 0 (ancestor 0, patch 0, card 0) · subject match only 0 · nothing found 0 · repo not found 2')
    expect(gitRuns(w).some(a => a[2]?.startsWith(GONE))).toBe(false)
    expect(accepts(w)).toHaveLength(0)
  })

  test('(5) every command the pass runs is git -C <dir> with merge-base, log, rev-parse, ls-tree, show or patch-id', async ($, on) => {
    const w = threeWorld(on)
    await $.session.start(sessionStart)
    const from = w.runs.length
    await say($, 'waiting --pass')
    await say($, 'waiting --pass --confirm')
    const ran = w.runs.slice(from).map(r => r.argv)
    expect(ran.length).toBeGreaterThan(0)
    for (const a of ran) {
      expect(a[0]).toBe('git')
      expect(a[1]).toBe('-C')
      expect(['merge-base', 'log', 'rev-parse', 'ls-tree', 'show', 'patch-id']).toContain(a[3] ?? '')
    }
    // one subject search per task not found: --since the dispatch time in whole seconds, the target ref last
    const search = ran.filter(a => a.some(x => x.startsWith('--grep=')))
    expect(search[0]).toEqual(['git', '-C', ROOT, 'log', `--since=@${Math.floor((NOW - 700_000) / 1000)}`, '--format=%H%x09%s', '-F', '--grep=T-2', 'origin/main'])
  })

  test('(6) an unknown word answers the usage line and runs no git; bare waiting answers as before', async ($, on) => {
    const w = threeWorld(on)
    await $.session.start(sessionStart)
    const from = w.runs.length
    for (const args of ['waiting --nope', 'waiting --confirm', 'waiting --pass extra']) expect(await say($, args)).toBe('usage: /delegation waiting [--pass [--confirm]]')
    expect(w.runs.length).toBe(from)
    const bare = (await say($, 'waiting')).split('\n')
    expect(bare[0]).toBe('waiting: 3 passed with no closing record')
    expect(bare).toHaveLength(4)
  })
})
