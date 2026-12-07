// MOD-543: the step a running worker shows, and the counts a verdict row records. Pure: hooks/lib/steps.ts.
import { test, expect, describe } from './kit.mjs'

const DIR = '/repo/wt'
const RED = `${DIR}/tests/node/steps.node.mjs`
const brief = (red) => `[[brief v=1 task=T-1 subtask=main purpose=build tier=standard model=sonnet scope=a red_test="${red}" gate=node spend=10 budget=2-attempts report=chassis.report.v1]]\n\nbody\n`
const call = (over) => ({ tool: 'Bash', paths: [], command: '', gate: false, commit: false, outside: 0, ...over })

async function lib() {
  return await import('../../hooks/lib/steps.ts')
}

describe('MOD-543: the marks', () => {
  test('a red-test write, a source write, two gates and a commit give the five steps in order', async () => {
    const s = await lib()
    let rec = s.newStepRecord(brief('tests/node/steps.node.mjs: the marks'), DIR)
    expect(s.stepOf(rec, false)).toBe('started')
    const seen = []
    for (const c of [
      call({ tool: 'Write', paths: [RED] }),
      call({ tool: 'Edit', paths: [`${DIR}/hooks/lib/steps.ts`] }),
      call({ command: 'node --import x run.mjs', gate: true }),
      call({ command: 'node bin/typecheck.mjs .', gate: true }),
      call({ command: 'git commit -m x', commit: true }),
    ]) {
      rec = s.stepAfter(rec, c)
      seen.push(s.stepOf(rec, false))
    }
    expect(seen).toEqual(['red saved', 'building', 'gate run 1', 'gate run 2', 'committed'])
  })

  test('a write under the worker .delegation folder makes no mark', async () => {
    const s = await lib()
    let rec = s.newStepRecord(brief('tests/node/steps.node.mjs'), DIR)
    rec = s.stepAfter(rec, call({ tool: 'Write', paths: [`${DIR}/.delegation/MOD-543/red-1.txt`] }))
    expect(s.stepOf(rec, false)).toBe('started')
  })

  test('a write outside the worker folder makes no mark', async () => {
    const s = await lib()
    let rec = s.newStepRecord(brief('tests/node/steps.node.mjs'), DIR)
    rec = s.stepAfter(rec, call({ tool: 'Write', paths: ['/elsewhere/x.ts'] }))
    expect(s.stepOf(rec, false)).toBe('started')
  })

  test('a second source write after gate run 1 leaves the step at gate run 1; a gate after committed is the next gate run', async () => {
    const s = await lib()
    let rec = s.newStepRecord(brief('tests/node/steps.node.mjs'), DIR)
    rec = s.stepAfter(rec, call({ tool: 'Edit', paths: [`${DIR}/a.ts`] }))
    rec = s.stepAfter(rec, call({ gate: true }))
    rec = s.stepAfter(rec, call({ tool: 'Edit', paths: [`${DIR}/b.ts`] }))
    expect(s.stepOf(rec, false)).toBe('gate run 1')
    rec = s.stepAfter(rec, call({ commit: true }))
    rec = s.stepAfter(rec, call({ gate: true }))
    expect(s.stepOf(rec, false)).toBe('gate run 2')
  })

  test('a card with no red test file never gives red saved', async () => {
    const s = await lib()
    for (const text of [brief('none'), brief('none (docs only)'), undefined, 'no header here']) {
      let rec = s.newStepRecord(text, DIR)
      rec = s.stepAfter(rec, call({ tool: 'Write', paths: [RED] }))
      expect(s.stepOf(rec, false)).toBe('building')
    }
  })

  test('waiting is given while the wait flag is set, and the earlier step returns when it clears', async () => {
    const s = await lib()
    let rec = s.newStepRecord(brief('tests/node/steps.node.mjs'), DIR)
    rec = s.stepAfter(rec, call({ gate: true }))
    expect(s.stepOf(rec, true)).toBe('waiting')
    expect(s.stepOf(rec, false)).toBe('gate run 1')
    expect(s.stepOf(undefined, true)).toBe(undefined)
  })

  test('a commit command whose call failed makes no mark and no count', async () => {
    const s = await lib()
    let rec = s.newStepRecord(brief('tests/node/steps.node.mjs'), DIR)
    rec = s.stepAfter(rec, call({ command: 'git commit -m x', commit: false }))
    expect(s.stepOf(rec, false)).toBe('started')
    expect(s.seenOf(rec).commits).toBe(0)
    expect(s.seenOf(rec).shell).toBe(1)
  })
})

describe('MOD-543: the counts', () => {
  test('calls, reads, writes, shell, gate runs, commits and outside add up; partial rides only when set', async () => {
    const s = await lib()
    let rec = s.newStepRecord(brief('tests/node/steps.node.mjs'), DIR)
    for (const c of [call({ tool: 'Read' }), call({ tool: 'Grep' }), call({ tool: 'Glob' }), call({ tool: 'Edit', paths: [`${DIR}/a.ts`] }), call({ outside: 2, command: 'echo > /x' }), call({ gate: true }), call({ commit: true })]) rec = s.stepAfter(rec, c)
    expect(s.seenOf(rec)).toEqual({ calls: 7, reads: 3, writes: 1, shell: 3, gateRuns: 1, commits: 1, outside: 2 })
    expect(s.seenOf(s.newStepRecord(undefined, DIR, true)).partial).toBe(true)
  })

  test('two background starts give seen.background 2 and the other counts as given; no background start leaves no key; partial rides with a count', async () => {
    const s = await lib()
    let rec = s.newStepRecord(brief('tests/node/steps.node.mjs'), DIR)
    for (const c of [call({ tool: 'Read' }), call({ tool: 'Grep' }), call({ tool: 'Glob' }), call({ tool: 'Edit', paths: [`${DIR}/a.ts`] }), call({ outside: 2, command: 'echo > /x' }), call({ gate: true }), call({ commit: true }), call({ command: 'sleep 30', background: true }), call({ command: 'npm run watch', background: true })]) rec = s.stepAfter(rec, c)
    expect(s.seenOf(rec)).toEqual({ calls: 9, reads: 3, writes: 1, shell: 5, gateRuns: 1, commits: 1, outside: 2, background: 2 })
    const none = s.stepAfter(s.newStepRecord(undefined, DIR), call({ tool: 'Read' }))
    expect('background' in s.seenOf(none)).toBe(false)
    const late = s.stepAfter(s.newStepRecord(undefined, DIR, true), call({ command: 'sleep 1', background: true }))
    expect(s.seenOf(late)).toMatchObject({ partial: true, background: 1 })
  })

  test('outsideTargets leaves out the worker folder and the temporary folder', async () => {
    const s = await lib()
    expect(s.outsideTargets(['/etc/x', `${DIR}/q`, '/tmp/y', '/tmp/td/z', '/etc/x'], DIR, '/tmp/td')).toEqual(['/etc/x'])
  })
})

describe('MOD-543: the gate-run test', () => {
  test('the engine suite, or a command holding a whole template', async () => {
    const s = await lib()
    const templates = [['node', '--no-warnings', '{files}'], ['node', 'bin/typecheck.mjs', '{worktree}']]
    expect(s.isGateRun('claude plugin test /x', templates)).toBe(true)
    expect(s.isGateRun('cd x &&  node   --no-warnings   a.mjs | tail', templates)).toBe(true)
    expect(s.isGateRun('node bin/typecheck.mjs /wt', templates)).toBe(true)
    expect(s.isGateRun('node bin/typecheck.mjs', templates)).toBe(false)
    expect(s.isGateRun('ls', templates)).toBe(false)
    expect(s.isGateRun('ls', [])).toBe(false)
  })
})
