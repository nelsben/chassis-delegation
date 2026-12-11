// MOD-456 (#662): with reviewSpawn mod, a task whose attempt records are gone (a store prune) still gets a reviewer spawn block from
// the verdict tool, rebuilt from the ledger's spawn row; with the ledger's row gone too, it gets the `dispatch <TASK> again` note.
// Never the stand-in line alone.
import { expect } from 'claude-code/testing'
import { test } from './harness'
import type { TestBody } from 'claude-code/testing'
import { world, REVIEW_TEMPLATE, spawnInput, turnInput, sessionStart, ROOT, SCRATCH, type RunAnswer } from './harness'

type Tester = Parameters<TestBody>[0]
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const cfg = (args: string) => ({ command: 'delegation', args: `config ${args}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
const set = async ($: Tester, field: string, value: string) => {
  const out = String((await $.command.run(cfg(`${field} ${value}`))).text)
  expect(out.startsWith(`${field} = `)).toBe(true)
}
const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
const REPORT = (sha: string) => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=pass files=a/x.ts]]`
const GATES = JSON.stringify({ gateMap: { prettier: 'npx prettier --check {files}' } })
const MB = 'b'.repeat(40)
const nativeRun = () => {
  let head = ''
  return (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npx') return { exitCode: 0, stdout: '' }
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ''
    if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) {
      head = last.slice(0, -'^{commit}'.length).padEnd(40, '0')
      return { exitCode: 0, stdout: `${head}\n` }
    }
    if (sub[0] === 'rev-parse' && sub[1] === '--verify') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'rev-parse' && last === 'HEAD' && sub[1] !== '--abbrev-ref') return { exitCode: 0, stdout: `${head}\n` }
    if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'diff') return { exitCode: 0, stdout: 'A\ta/x.ts\n' }
    return undefined
  }
}
const modWorld = (on: unknown) => world(on as never, { files: { [BRIEF]: HEADER + '\nbody', [REPO_FILE]: GATES }, run: nativeRun(), agentId: 'agent-4' })
const start = async ($: Tester, on: unknown) => {
  ;(on as (n: string, h: unknown) => void)('session.version', () => ({ value: { version: '2.1.332' } }))
  return $.session.start(sessionStart)
}
const modOn = async ($: Tester) => {
  await set($, 'review', 'on')
  await set($, 'reviewSpawn', 'mod')
  await set($, 'verdictVerbosity', 'full')
}
const verdictTool = async ($: Tester) => {
  const r = (await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__verdict', task: 'T-4', waitSeconds: 0 } as never)) as { result?: unknown; text?: string }
  return typeof r.result === 'string' ? r.result : r.text ?? ''
}
const reviewSpawns = (w: { spawns: unknown[] }) => w.spawns.filter(s => String((s as { prompt?: unknown }).prompt ?? '').startsWith('[[review-of v=1 task=T-4'))
/** A worker handed back consistent with a review due; the store prune then drops `drop` (the keys for which it answers true). */
const judged = async ($: Tester, on: unknown) => {
  const w = modWorld(on)
  await start($, on)
  await modOn($)
  await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
  await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
  return w
}
const dropKeys = (w: { store: Map<string, unknown> }, pick: (k: string) => boolean) => {
  let n = 0
  for (const k of [...w.store.keys()]) if (pick(k)) (w.store.delete(k), (n += 1))
  return n
}
const ledgerRows = (w: { files: Map<string, string> }) => (w.files.get(LEDGER) ?? '').split('\n').filter(l => l.trim() !== '').map(l => JSON.parse(l) as Record<string, unknown>)

test('MOD-456 the attempt records gone, the held block still there: the reviewer starts', async ($, on) => {
  const w = await judged($, on)
  // the verdict row is on the ledger with its next
  expect(ledgerRows(w).some(r => r.verdict === 'consistent' && r.next === 'review')).toBe(true)
  expect(dropKeys(w, k => k.startsWith('delegation.tasks.'))).toBeGreaterThan(0)
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(1)
  expect(answer).not.toContain('(reviewSpawn=mod)')
})

test('MOD-456 the attempt records and the held block gone: the answer carries a reviewer spawn block, not the stand-in alone', async ($, on) => {
  const w = await judged($, on)
  dropKeys(w, k => k.startsWith('delegation.tasks.'))
  for (const [k, v] of w.store) {
    if (k.startsWith('delegation.spawn.') && v && typeof v === 'object') {
      const { verdictSpawn: _gone, ...rest } = v as Record<string, unknown>
      w.store.set(k, rest)
    }
  }
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(0)
  expect(answer).toContain('spawn: Agent')
  expect(answer).toContain('[[review-of v=1 task=T-4')
  expect(answer).not.toContain('(reviewSpawn=mod)')
})

test('MOD-515 the attempt records and the held block gone: the rebuilt block carries the gate results from the ledger verdict row', async ($, on) => {
  // the harness's stand-in review template has no gate record section; this one has, as the real template does, so the world
  // reads its files itself (the brief template is not needed: no dispatch runs here)
  const w = world(on as never, { files: { [BRIEF]: HEADER + '\nbody', [REPO_FILE]: GATES }, run: nativeRun(), agentId: 'agent-4', skip: ['fs.read'] })
  ;(on as (n: string, h: unknown) => void)('fs.read', (_$: unknown, e: { path: string; as?: string }) => {
    const text = w.files.get(e.path) ?? (e.path.endsWith('/templates/review.md') ? `${REVIEW_TEMPLATE}\n{{gaterecord}}` : undefined)
    if (text === undefined) throw new Error(`ENOENT: ${e.path}`)
    return { value: text }
  })
  await start($, on)
  await modOn($)
  await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
  await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
  dropKeys(w, k => k.startsWith('delegation.tasks.'))
  for (const [k, v] of w.store) {
    if (k.startsWith('delegation.spawn.') && v && typeof v === 'object') {
      const { verdictSpawn: _gone, ...rest } = v as Record<string, unknown>
      w.store.set(k, rest)
    }
  }
  // the verdict row for the attempt carries one passed gate
  const rows = ledgerRows(w).map(r => (r.verdict === 'consistent' && r.event !== 'spawn' ? { ...r, gates: [{ id: 'prettier', ok: true, ms: 5, line: '3 files checked' }] } : r))
  w.files.set(LEDGER, rows.map(r => JSON.stringify(r)).join('\n') + '\n')
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(0)
  expect(answer).toContain('[[review-of v=1 task=T-4')
  expect(answer).toContain('claim gate: held — prettier passed (from the ledger: 3 files checked)')
  expect(answer).not.toContain('(no gate record')
})

test('MOD-456 every store record for the task gone: the answer comes from the ledger and carries a reviewer spawn block built from its spawn row', async ($, on) => {
  const w = await judged($, on)
  expect(dropKeys(w, k => k.startsWith('delegation.') && !k.startsWith('delegation.prune') && !k.startsWith('delegation.brain'))).toBeGreaterThan(0)
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(0)
  expect(answer).toContain('spawn: Agent')
  expect(answer).toContain('[[review-of v=1 task=T-4')
  expect(answer).not.toContain('(reviewSpawn=mod)')
})

test('MOD-456 the ledger\'s spawn row gone too: the answer says to dispatch the task again', async ($, on) => {
  const w = await judged($, on)
  dropKeys(w, k => k.startsWith('delegation.') && !k.startsWith('delegation.prune') && !k.startsWith('delegation.brain'))
  // the verdict row stays; the spawn row (`event: spawn`) goes
  const rows = ledgerRows(w).filter(r => r.event !== 'spawn')
  w.files.set(LEDGER, rows.map(r => JSON.stringify(r)).join('\n') + '\n')
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(0)
  expect(answer).toContain('dispatch T-4 again to give it a fresh record')
  expect(answer).not.toContain('(reviewSpawn=mod)')
  expect(answer).not.toContain('verify=')
})
