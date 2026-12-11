// MOD-435 (#626): with reviewSpawn mod, a late hand-back (a no-report, then the report of the same attempt) and a verdict whose held
// spawn block is gone both end in a reviewer the mod starts, or the reviewer's spawn block for the brain; never the stand-in line alone.
// A worker whose turn ends while a background run of its own goes on is held (MOD-99), not judged no-report.
import { expect } from 'claude-code/testing'
import { test } from './harness'
import type { TestBody } from 'claude-code/testing'
import { world, spawnInput, turnInput, sessionStart, commandInput, ROOT, SCRATCH, type RunAnswer } from './harness'

type Tester = Parameters<TestBody>[0]
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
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
const nativeRun = (o: { gate?: () => number } = {}) => {
  let head = ''
  return (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npx') return { exitCode: o.gate ? o.gate() : 0, stdout: '' }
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
const modWorld = (on: unknown, o: { listAgents?: true } = {}) =>
  world(on as never, { files: { [BRIEF]: HEADER + '\nbody', [REPO_FILE]: GATES }, run: nativeRun(), agentId: 'agent-4', ...o })
const start = async ($: Tester, on: unknown) => {
  ;(on as (n: string, h: unknown) => void)('session.version', () => ({ value: { version: '2.1.332' } }))
  return $.session.start(sessionStart)
}
const modOn = async ($: Tester, verbosity: string | undefined = 'full') => {
  await set($, 'review', 'on')
  await set($, 'reviewSpawn', 'mod')
  if (verbosity !== undefined) await set($, 'verdictVerbosity', verbosity)
}
const spawnWorker = async ($: Tester) => $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
const verdictTool = async ($: Tester) => {
  const r = (await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__verdict', task: 'T-4', waitSeconds: 0 } as never)) as { result?: unknown; text?: string }
  return typeof r.result === 'string' ? r.result : r.text ?? ''
}
const reviewSpawns = (w: { spawns: unknown[] }) => w.spawns.filter(s => String((s as { prompt?: unknown }).prompt ?? '').startsWith('[[review-of v=1 task=T-4'))

test('MOD-435 a next=review verdict whose held block is gone answers with the reviewer\'s spawn block and the note, not the stand-in line', async ($, on) => {
  const w = modWorld(on)
  await start($, on)
  await modOn($)
  await spawnWorker($)
  await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
  // the record's held block is gone, and no reviewer was ever started
  let cleared = 0
  for (const [k, v] of w.store) {
    if (k.startsWith('delegation.spawn.') && v && typeof v === 'object' && typeof (v as { verdictSpawn?: unknown }).verdictSpawn === 'string') {
      const { verdictSpawn: _gone, ...rest } = v as Record<string, unknown>
      w.store.set(k, rest)
      cleared += 1
    }
  }
  expect(cleared).toBeGreaterThan(0)
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(0)
  expect(answer).toContain('spawn: Agent')
  expect(answer).toContain('the mod could not start the reviewer (')
  expect(answer).toContain('make this Agent call')
  expect(answer).not.toContain('(reviewSpawn=mod)')
})

test('MOD-435 a no-report hand-back, then a consistent one for the same attempt: one verdict call starts the reviewer', async ($, on) => {
  const w = modWorld(on)
  await start($, on)
  await modOn($)
  await spawnWorker($)
  await $.turn.complete(turnInput('agent-4', 'Done.'))
  await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd'), undefined, 'turn-agent-4-b'))
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(1)
  expect(answer).toContain('review still running after 0s; call verdict again')
  expect(answer).not.toContain('(reviewSpawn=mod)')
})

// a verify at the sha of a judged attempt re-judges it: the row carries the stand-in line, and the block must be found by the verdict tool
const CARD_NAME = 'T-4-the-thing.md'
const CARD = '---\nid: T-4\ntitle: The thing\ndomain: frontend\ntier: standard\nstatus: queued\nscope: [a/**]\nforbid: [b/**]\ngate: prettier\nbudget: 3-attempts\n---\n## Why\nA card.\n'
const WT = `${ROOT}-T-4`
const LOCAL_BRIEF = `${ROOT}/.delegation/briefs/T-4.brief.md`
test('MOD-435 a dispatch verify of a judged attempt: one verdict call starts the reviewer', async ($, on) => {
  let gate = 1
  const repo = nativeRun({ gate: () => gate })
  const w = world(on as never, {
    files: { [LOCAL_BRIEF]: HEADER + '\nbody', [REPO_FILE]: GATES, [`${ROOT}/agents/tasks/${CARD_NAME}`]: CARD },
    dirs: { [WT]: [], [`${ROOT}/agents/tasks`]: [CARD_NAME] },
    run: argv => (argv[3] === 'diff' && !argv.includes('--name-status') ? { exitCode: 0, stdout: 'a/x.ts\n' } : repo(argv)),
    agentId: 'agent-4',
  })
  await start($, on)
  await modOn($)
  await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${LOCAL_BRIEF}.`, cwd: WT }))
  await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
  gate = 0
  const out = String((await $.command.run(commandInput('T-4 --verify 1234abcd'))).text)
  expect(out).toContain('verdict=consistent task=T-4')
  expect(out).toContain('(reviewSpawn=mod)')
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(1)
  expect(answer).toContain('review still running after 0s; call verdict again')
})

// MOD-621: a verify at another sha opens a new attempt of kind verify: its record is under verify-T-4-main-<attempt>, not the worker's
const verifyWorld = async ($: Tester, on: unknown, reviewSpawn: 'mod' | 'brain' = 'mod') => {
  let gate = 1
  const repo = nativeRun({ gate: () => gate })
  const w = world(on as never, {
    files: { [LOCAL_BRIEF]: HEADER + '\nbody', [REPO_FILE]: GATES, [`${ROOT}/agents/tasks/${CARD_NAME}`]: CARD },
    dirs: { [WT]: [], [`${ROOT}/agents/tasks`]: [CARD_NAME] },
    run: argv => (argv[3] === 'diff' && !argv.includes('--name-status') ? { exitCode: 0, stdout: 'a/x.ts\n' } : repo(argv)),
    agentId: 'agent-4',
  })
  await start($, on)
  await set($, 'review', 'on')
  await set($, 'reviewSpawn', reviewSpawn)
  await set($, 'verdictVerbosity', 'full')
  await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${LOCAL_BRIEF}.`, cwd: WT }))
  await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
  // a reload empties the hook's memory of the worker: move the worker to an agent id it has no memory of
  for (const [k, v] of [...w.store]) {
    if (!k.includes('agent-4') && !JSON.stringify(v ?? null).includes('agent-4')) continue
    w.store.delete(k)
    w.store.set(k.split('agent-4').join('agent-9'), JSON.parse(JSON.stringify(v ?? null).split('agent-4').join('agent-9')))
  }
  gate = 0
  const out = String((await $.command.run(commandInput('T-4 --verify 5678abcd'))).text)
  return { w, out }
}

test('MOD-621 a verify that opens a new attempt: one verdict call starts the reviewer', async ($, on) => {
  const { w, out } = await verifyWorld($, on)
  expect(out).toContain('verdict=consistent task=T-4')
  expect(out).toContain('(reviewSpawn=mod)')
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(1)
  expect(answer).toContain('review still running after 0s; call verdict again')
})

test('MOD-621 a second verify at the same sha before the verdict call: still one reviewer', async ($, on) => {
  const { w } = await verifyWorld($, on)
  const out = String((await $.command.run(commandInput('T-4 --verify 5678abcd'))).text)
  expect(out).toContain('re-judging attempt')
  expect(out).toContain('(reviewSpawn=mod)')
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(1)
  expect(answer).toContain('review still running after 0s; call verdict again')
})

test('MOD-621 a verify attempt whose held block is gone answers with the rebuilt spawn block and the note', async ($, on) => {
  const { w } = await verifyWorld($, on)
  let cleared = 0
  for (const [k, v] of w.store) {
    if (k.startsWith('delegation.spawn.verify-T-4-main-2') && v && typeof v === 'object' && typeof (v as { verdictSpawn?: unknown }).verdictSpawn === 'string') {
      const { verdictSpawn: _gone, ...rest } = v as Record<string, unknown>
      w.store.set(k, rest)
      cleared += 1
    }
  }
  expect(cleared).toBeGreaterThan(0)
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(0)
  expect(answer).toContain('spawn: Agent')
  expect(answer).toContain('the mod could not start the reviewer (')
  expect(answer).not.toContain('(reviewSpawn=mod)')
})

test('MOD-621 reviewSpawn brain: the verdict of a verify that opens a new attempt carries next=review', async ($, on) => {
  await verifyWorld($, on, 'brain')
  const answer = await verdictTool($)
  expect(answer).toContain('next=review')
})

for (const v of ['line', 'silent']) {
  test(`MOD-435 verbosity ${v}: a no-report hand-back, then a consistent one: one verdict call starts the reviewer`, async ($, on) => {
    const w = modWorld(on)
    await start($, on)
    await modOn($, v)
    await spawnWorker($)
    await $.turn.complete(turnInput('agent-4', 'Done.'))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd'), undefined, 'turn-agent-4-b'))
    const answer = await verdictTool($)
    expect(reviewSpawns(w)).toHaveLength(1)
    expect(answer).toContain('review still running after 0s; call verdict again')
  })
}

// Design 3: a turn that ends with no report while an agent the worker spawned still runs is the MOD-99 wait, not a no-report
const child = (parentId: string, status: string) => ({ id: 'child-1', type: 'general-purpose', description: 'its own run', status, parentId }) as never
test('MOD-435 a no-report turn while the worker\'s own background run goes on is held, not judged no-report', async ($, on) => {
  const w = modWorld(on, { listAgents: true })
  await start($, on)
  await modOn($)
  await set($, 'wakeOnVerdict', 'on')
  await spawnWorker($)
  w.agents.push(child('agent-4', 'running'))
  await $.turn.complete(turnInput('agent-4', 'Started the build in the background.'))
  // one wake row says it waits; no verdict row (no-report) was posted
  const texts = () => w.submitted.map(x => x.text)
  expect(texts().filter(t => t.includes('T-4 waiting on its own background job'))).toHaveLength(1)
  expect(texts().some(t => t.includes('verdict=no-report'))).toBe(false)
  // the run ends: the next turn's report is judged, and the reviewer starts
  w.agents.pop()
  await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd'), undefined, 'turn-agent-4-b'))
  const answer = await verdictTool($)
  expect(reviewSpawns(w)).toHaveLength(1)
  expect(answer).toContain('review still running after 0s; call verdict again')
})

test('MOD-435 a no-report turn with no background run of its own is still judged no-report', async ($, on) => {
  const w = modWorld(on, { listAgents: true })
  await start($, on)
  await modOn($)
  await set($, 'wakeOnVerdict', 'on')
  await spawnWorker($)
  w.agents.push(child('someone-else', 'running'), child('agent-4', 'completed'))
  await $.turn.complete(turnInput('agent-4', 'Started the build in the background.'))
  expect(w.submitted.some(x => x.text.includes('verdict=no-report'))).toBe(true)
  expect(w.submitted.some(x => x.text.includes('waiting on its own background job'))).toBe(false)
})
