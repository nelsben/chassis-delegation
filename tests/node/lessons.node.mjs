// MOD-453 (#663): lesson proposals, the pure half (hooks/lib/lessons.ts). Pure: no engine, no `$`.
// The module is imported inside each test, so a missing module fails each test on its own.
import { test, expect, describe } from './kit.mjs'

const L = () => import('../../hooks/lib/lessons.ts')

const spawn = (task, attempt, verdict, extra = {}) => ({ task, subtask: 'main', attempt, kind: 'spawn', verdict, ...extra })
const resume = (task, attempt, verdict, extra = {}) => ({ task, subtask: 'main', attempt, kind: 'resume', verdict, ...extra })
const reviewRow = (task, attempt, refuted) => ({ task, subtask: 'main', attempt, kind: 'review', verdict: 'reviewed', review: { confirmed: 3, refuted, unverifiable: 0 } })

// Two cards, each failed attempt 1 on scope and passed attempt 2.
const TWO = [
  spawn('MOD-1', 1, 'refuted', { firstFailed: 'scope' }),
  resume('MOD-1', 2, 'consistent'),
  spawn('MOD-2', 1, 'refuted', { firstFailed: 'scope' }),
  resume('MOD-2', 2, 'consistent'),
]

const proposal = (over = {}) => ({
  kind: 'proposal',
  cls: 'scope',
  cites: ['MOD-2#1', 'MOD-1#1'],
  confidence: 'medium',
  cue: 'when the brief names a file outside scope',
  lesson: 'List every file the fix touches in the scope line before handing back.',
  ...over,
})

describe('MOD-453: the red test, checkProposal across two cards', () => {
  test('a proposal citing another card with the same class is ok; one citing only the card itself is noted', async () => {
    const { checkProposal } = await L()
    expect(checkProposal(proposal(), TWO, 'MOD-1').kind).toBe('ok')
    expect(checkProposal(proposal({ cites: ['MOD-1#1'] }), TWO, 'MOD-1').kind).toBe('noted')
  })
})

describe('MOD-453: failureClass, one row of each kind', () => {
  test('a refuted spawn row on the gate names the first failed gate', async () => {
    const { failureClass } = await L()
    const row = spawn('MOD-1', 1, 'refuted', { firstFailed: 'gate', gates: [{ id: 'validate', ok: true }, { id: 'node', ok: false }, { id: 'test', ok: false }] })
    expect(failureClass(row)).toBe('gate:node')
    expect(failureClass(spawn('MOD-1', 1, 'refuted', { firstFailed: 'gate' }))).toBe('gate')
  })

  test('a refuted spawn or resume row with another firstFailed gives that value', async () => {
    const { failureClass } = await L()
    expect(failureClass(spawn('MOD-1', 1, 'refuted', { firstFailed: 'scope' }))).toBe('scope')
    expect(failureClass(resume('MOD-1', 2, 'refuted', { firstFailed: 'files' }))).toBe('files')
  })

  test('a review row with refuted rows gives review; a review with none gives undefined', async () => {
    const { failureClass } = await L()
    expect(failureClass(reviewRow('MOD-1', 1, 2))).toBe('review')
    expect(failureClass(reviewRow('MOD-1', 1, 0))).toBeUndefined()
  })

  test('anything else gives undefined', async () => {
    const { failureClass } = await L()
    expect(failureClass(spawn('MOD-1', 1, 'consistent'))).toBeUndefined()
    expect(failureClass({ task: 'MOD-1', kind: 'merged' })).toBeUndefined()
  })
})

describe('MOD-453: parseLessonBlock', () => {
  test('none is a none', async () => {
    const { parseLessonBlock } = await L()
    expect(parseLessonBlock('text\n[[lesson v=1 task=MOD-1 none]]\n[[review v=1 task=MOD-1 confirmed=1 refuted=0 unverifiable=0]]', 'MOD-1')).toEqual({ kind: 'none' })
  })

  test('a proposal reads its fields', async () => {
    const { parseLessonBlock } = await L()
    const text = '[[lesson v=1 task=MOD-1 class=scope cites=MOD-1#1,MOD-2#1 confidence=high cue="when a file is out of scope" lesson="Name every touched file in scope."]]'
    const got = parseLessonBlock(text, 'MOD-1')
    expect(got.kind).toBe('proposal')
    expect(got.cls).toBe('scope')
    expect(got.cites).toEqual(['MOD-1#1', 'MOD-2#1'])
    expect(got.confidence).toBe('high')
    expect(got.cue).toBe('when a file is out of scope')
    expect(got.lesson).toBe('Name every touched file in scope.')
  })

  test('a quote inside a value makes the block not well-formed', async () => {
    const { parseLessonBlock } = await L()
    expect(parseLessonBlock('[[lesson v=1 task=MOD-1 class=scope cites=MOD-1#1,MOD-2#1 confidence=high cue="x" lesson="say "hi" here"]]', 'MOD-1')).toBeUndefined()
  })

  test('a 201-character lesson is not well-formed', async () => {
    const { parseLessonBlock } = await L()
    const lesson = 'a'.repeat(201)
    expect(parseLessonBlock(`[[lesson v=1 task=MOD-1 class=scope cites=MOD-1#1,MOD-2#1 confidence=high cue="x" lesson="${lesson}"]]`, 'MOD-1')).toBeUndefined()
  })

  test("another task's block is not this task's", async () => {
    const { parseLessonBlock } = await L()
    expect(parseLessonBlock('[[lesson v=1 task=MOD-9 none]]', 'MOD-1')).toBeUndefined()
  })
})

describe('MOD-453: checkProposal, the refusals', () => {
  test('a wrong class is refused', async () => {
    const { checkProposal } = await L()
    const got = checkProposal(proposal({ cls: 'files' }), TWO, 'MOD-1')
    expect(got.kind).toBe('refused')
    expect(typeof got.reason).toBe('string')
  })

  test('a cite to a missing row is refused', async () => {
    const { checkProposal } = await L()
    expect(checkProposal(proposal({ cites: ['MOD-2#1', 'MOD-7#1'] }), TWO, 'MOD-1').kind).toBe('refused')
  })

  test('a cite whose row has another class is refused', async () => {
    const { checkProposal } = await L()
    const rows = [...TWO, spawn('MOD-3', 1, 'refuted', { firstFailed: 'files' }), resume('MOD-3', 2, 'consistent')]
    expect(checkProposal(proposal({ cites: ['MOD-2#1', 'MOD-3#1'] }), rows, 'MOD-1').kind).toBe('refused')
  })
})
