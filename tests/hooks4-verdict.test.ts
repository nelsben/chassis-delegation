import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, sessionStart, ROOT, SCRATCH, NOW, type RunAnswer } from './harness'
import { records, delivered, nativeRun } from './hookskit'

describe('MOD-19: the verdict says what it checked (verified became consistent; the old word is read until 0.9.0)', () => {
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const REPORT = (sha: string) => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=pass files=a/x.ts]]`
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const delegationCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const ledgerOf = (w: { files: Map<string, string> }) => (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)

  test('a report whose every claim holds: the long row, the one-line row, the record and the ledger line all say consistent', { options: { review: 'on-frontier', verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: nativeRun({ gate: 0 }), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
    const row = delivered(w)
    expect(row).toContain('chassis-delegation: verdict=consistent task=T-4 attempt=1/3 usd=~0.00 model=claude-sonnet-5-5 next=accept')
    expect(row).not.toMatch(/(^|[^n])verified/)
    expect(records(w, 'T-4')[0]).toMatchObject({ verdict: 'consistent' })
    expect(ledgerOf(w).at(-1)).toMatchObject({ task: 'T-4', attempt: 1, verdict: 'consistent', next: 'accept' })
  })

  test('the one-line row reads consistent and still says next=accept; the brain is woken with it', { options: { review: 'on-frontier', ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: nativeRun({ gate: 0 }), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
    expect(delivered(w)).toContain('chassis-delegation: T-4 attempt 1/3 consistent')
    expect(w.submitted[0]?.text).toContain('consistent')
    expect(w.submitted[0]?.text).toContain('next=accept')
  })

  // A store and a ledger as 0.7.x wrote them: the verdict word is `verified`. Nothing in them is rewritten; the mod reads them as it reads consistent.
  const OLD = 'verified'
  const SHA_OWED = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
  const legacyRecord = (task: string, o: Record<string, unknown>) => ({ task, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: OLD, at: NOW - 600_000, verdictAt: NOW - 300_000, root: ROOT, ...o })
  const legacyStore = {
    // T-4: the report was consistent with git but declared gate=fail honestly, so a resume is owed
    'delegation.tasks.T-4': [legacyRecord('T-4', { reportGate: 'fail', sha: SHA_OWED, agentId: 'agent-4', usd: 0.4, tokens: 2000 })],
    // T-5: a plain success
    'delegation.tasks.T-5': [legacyRecord('T-5', { reportGate: 'pass', sha: 'b'.repeat(40), usd: 0.19, tokens: 1000 })],
    'delegation.recent.sess-1': [
      { task: 'T-4', attempt: 1, verdict: OLD, line: `chassis-delegation: T-4 attempt 1/3 ${OLD} (report gate=fail) · sonnet · next=resume agent=agent-4`, at: NOW - 300_000, owed: 'T-4: resume agent=agent-4' },
      { task: 'T-5', attempt: 1, verdict: OLD, line: `chassis-delegation: T-5 attempt 1/3 ${OLD} · sonnet · $0.19 · next=accept`, at: NOW - 200_000 },
    ],
  }
  const legacyLedger = [
    { task: 'T-4', subtask: 'main', attempt: 1, verdict: OLD, reportGate: 'fail', next: 'resume agent=agent-4', sessionId: 'sess-0' },
    { task: 'T-5', subtask: 'main', attempt: 1, verdict: OLD, reportGate: 'pass', next: 'accept', sessionId: 'sess-0' },
  ]
  const ledgerFile = { [`${ROOT}/.delegation/ledger.jsonl`]: legacyLedger.map(l => JSON.stringify(l)).join('\n') + '\n' }
  const merged = (ancestor: number) => (argv: string[]): RunAnswer | undefined => (argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? { exitCode: ancestor, stdout: '' } : undefined)

  test('a store written before the rename: the owed row is there, then retires when the work is on origin/main', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: ledgerFile, store: legacyStore, run: merged(0) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegationCmd(''))).text)
    expect(out).not.toContain('owed: T-4')
    expect(records(w, 'T-4').at(-1)).toMatchObject({ verdict: OLD, retired: 'merged' })
    expect(w.runs.some(x => x.argv.includes('--is-ancestor') && x.argv.includes(SHA_OWED))).toBe(true)
  })

  test('a store written before the rename: an owed row whose work is not on origin/main stays', { options: { ...GM } }, async ($, on) => {
    world(on, { files: ledgerFile, store: legacyStore, run: merged(1) })
    await $.session.start(sessionStart)
    expect(String((await $.command.run(delegationCmd(''))).text)).toContain('- owed: T-4: resume agent=agent-4')
  })

  test('a store written before the rename: both records count as successes on the dashboard, in whichever word it uses', { options: { ...GM } }, async ($, on) => {
    world(on, { files: ledgerFile, store: legacyStore, run: merged(1), panesUnplaced: 'no panes here' })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegationCmd('dashboard'))).text)
    expect(out).toMatch(/2 of 2 \w+ on the first attempt/)
    expect(out).toMatch(/sonnet · \$0\.59 · 3k tok · 2 \w+/)
  })

  test('a ledger written before the rename stays as it was; the next verdict is appended after it, saying consistent', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { ...ledgerFile, [BRIEF]: HEADER + '\nbody', [`${ROOT}/.chassis-delegation.json`]: '{"review":"off"}' }, store: legacyStore, run: nativeRun({ gate: 0 }), agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
    const lines = ledgerOf(w)
    expect(lines.slice(0, 2)).toEqual(legacyLedger)
    expect(lines).toHaveLength(4)
    expect(lines[2]).toMatchObject({ event: 'spawn', task: 'T-4', attempt: 2 })
    expect(lines[3]).toMatchObject({ task: 'T-4', verdict: 'consistent', next: 'accept' })
  })
})

describe('MOD-20: a gate that ran beside another worker does not false-refute', () => {
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=engine budget=3-attempts report=chassis.report.v1]]'
  const REPORT = '[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=1234abcd gate=pass files=a/x.ts]]'
  const GM = { gateMap: '{"engine":"claude plugin test {worktree}"}' }
  const LOCK = 'delegation.engineGate'
  const TIMED_OUT = ['dashboard.test.ts', 'dispatchtool.test.ts'].map(f => `tests/${f}:\n(fail) a test in ${f} [5003.1ms]\n  Error: timed out after 5000 ms\n`).join('')
  const SUMMARY = '\n 764 pass\n 2 fail\nRan 766 tests across 34 files. [70.1s]\n'
  const engineRuns = (w: { runs: { argv: string[] }[] }) => w.runs.filter(x => x.argv[0] === 'claude')

  test('red on two timeouts in tests the delta never touched, green on the rerun: consistent, the claim says so', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const base = nativeRun()
    let n = 0
    const w = world(on, {
      files: { [BRIEF]: HEADER + '\nbody' },
      agentId: 'agent-4',
      run: argv => (argv[0] === 'claude' ? (++n === 1 ? { exitCode: 1, stdout: TIMED_OUT + SUMMARY } : { exitCode: 0, stdout: ' 766 pass\n 0 fail\n' }) : base(argv)),
    })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(delivered(w)).toContain('chassis-delegation: verdict=consistent task=T-4')
    expect(delivered(w)).toContain('claim gate: held — gate green on rerun (first run: 2 timeouts in untouched tests) at 1234abcd (gate=pass confirmed)')
    expect(engineRuns(w)).toHaveLength(2)
    expect(records(w, 'T-4')[0]).toMatchObject({ verdict: 'consistent' })
  })

  test('red on timeouts again: refuted as before, after one rerun and no more', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const base = nativeRun()
    const w = world(on, {
      files: { [BRIEF]: HEADER + '\nbody' },
      agentId: 'agent-4',
      run: argv => (argv[0] === 'claude' ? { exitCode: 1, stdout: TIMED_OUT + SUMMARY } : base(argv)),
    })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(delivered(w)).toContain('chassis-delegation: verdict=refuted task=T-4')
    expect(delivered(w)).toContain('claim gate: failed — gate=pass claimed but the gate is RED at 1234abcd (exit 1; output /repo/acme-app/.delegation/T-4/verify-gate-1.txt)')
    expect(engineRuns(w)).toHaveLength(2)
  })

  // MOD-307 (#394): a red first run of a gate=pass claim is run once more on its own, assertion or not; red again refutes with the note
  test('an assertion failure is re-run once, and red again refutes with the note', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const base = nativeRun()
    const w = world(on, {
      files: { [BRIEF]: HEADER + '\nbody' },
      agentId: 'agent-4',
      run: argv => (argv[0] === 'claude' ? { exitCode: 1, stdout: 'tests/a.test.ts:\n(fail) a > b [1ms]\n  AssertionError: expected 1\n' + SUMMARY.replace(' 2 fail', ' 1 fail') } : base(argv)),
    })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(delivered(w)).toContain('verdict=refuted')
    expect(delivered(w)).toContain('note: the gate was re-run once on its own and was red again')
    expect(engineRuns(w)).toHaveLength(2)
  })

  test('the engine gate holds the lock while it runs and clears it after; no other holder, no wait line', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const base = nativeRun({ gate: 0 })
    let held: unknown
    const w = world(on, {
      files: { [BRIEF]: HEADER + '\nbody' },
      agentId: 'agent-4',
      run: argv => {
        if (argv[0] === 'claude') held = w.store.get(LOCK)
        return base(argv)
      },
    })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(held).toMatchObject({ holder: 'T-4', since: NOW, until: NOW + 30 * 60 * 1000 }) // MOD-229: the default ceiling, 30 minutes
    expect(w.store.has(LOCK)).toBe(false)
    expect(delivered(w)).not.toContain('waited')
    expect(delivered(w)).toContain('verdict=consistent')
  })

  test("another worker's engine gate is waited for: nothing runs until it is done, and the verdict says how long", { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = world(on, {
      files: { [BRIEF]: HEADER + '\nbody' },
      agentId: 'agent-4',
      run: nativeRun({ gate: 0 }),
      store: { [LOCK]: { holder: 'MOD-9', token: 'MOD-9#1', since: NOW - 5000, until: NOW + 40_000 } },
    })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    const done = $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    await w.clock.advance(20_000)
    expect(engineRuns(w)).toHaveLength(0)
    await w.clock.advance(30_000)
    await done
    expect(engineRuns(w)).toHaveLength(1)
    expect(delivered(w)).toContain("waited 40 s for MOD-9's engine gate")
    expect(delivered(w)).toContain('verdict=consistent')
    expect(w.store.has(LOCK)).toBe(false)
  })

  test('two verifiers finishing together run their engine gates one after the other, the second saying it waited', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const base = nativeRun({ gate: 0 })
    const BRIEF5 = `${SCRATCH}/briefs/T-5.brief.md`
    let live = 0
    let most = 0
    const w = world(on, {
      files: { [BRIEF]: HEADER + '\nbody', [BRIEF5]: HEADER.replace('task=T-4', 'task=T-5') + '\nbody' },
      run: async argv => {
        if (argv[0] !== 'claude') return base(argv)
        live += 1
        most = Math.max(most, live)
        await w.clock.sleep(30_000) // an engine suite takes a while
        live -= 1
        return { exitCode: 0, stdout: '' }
      },
    })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.`, tool_use_id: 'toolu_01AAAAAAAA' }))
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF5}.`, tool_use_id: 'toolu_01BBBBBBBB' }))
    const first = $.turn.complete(turnInput('agent-1', 'Done.\n' + REPORT))
    const second = $.turn.complete(turnInput('agent-2', 'Done.\n' + REPORT.replace(/T-4/g, 'T-5')))
    await w.clock.advance(10_000)
    expect(engineRuns(w)).toHaveLength(1) // one is running, the other waits its turn
    await w.clock.advance(100_000)
    await Promise.all([first, second])
    expect(engineRuns(w)).toHaveLength(2)
    expect(most).toBe(1)
    expect(delivered(w)).toMatch(/waited \d+ s for T-[45]'s engine gate/)
    expect(delivered(w).match(/verdict=consistent/g)).toHaveLength(2)
    expect(w.store.has(LOCK)).toBe(false)
  })

  test('a lock past its expiry is a crashed holder: taken at once, no wait', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = world(on, {
      files: { [BRIEF]: HEADER + '\nbody' },
      agentId: 'agent-4',
      run: nativeRun({ gate: 0 }),
      store: { [LOCK]: { holder: 'MOD-9', token: 'MOD-9#1', since: NOW - 600_000, until: NOW - 60_000 } },
    })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(engineRuns(w)).toHaveLength(1)
    expect(delivered(w)).not.toContain('waited')
  })
})
