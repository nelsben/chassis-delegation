// MOD-535: the landing sweep's pure parts: the set of passed cards with no closing record, the batch, and the pacing.
import { test, expect, describe } from './kit.mjs'

const j = (task, verdict, extra = {}) => ({ task, verdict, sha: 'a'.repeat(40), ...extra })

describe('MOD-535: passedUnclosed', () => {
  test('a consistent task with no accept or merged row is in the set; a closed one, and a refuted one, are not', async () => {
    const { passedUnclosed } = await import('../../hooks/lib/landsweep.ts')
    const rows = [j('A', 'consistent'), j('B', 'consistent'), { task: 'B', kind: 'accept' }, j('C', 'consistent'), { task: 'C', kind: 'merged' }, j('D', 'refuted')]
    expect(passedUnclosed(rows).map(t => t.task)).toEqual(['A'])
  })
  test('a spawn row newer than the last judged row, and a replay row, take a task out', async () => {
    const { passedUnclosed } = await import('../../hooks/lib/landsweep.ts')
    const rows = [j('A', 'consistent'), { task: 'A', event: 'spawn' }, j('B', 'consistent', { replay: true }), j('C', 'consistent'), { task: 'C', event: 'spawn' }, j('C', 'consistent', { attempt: 2 })]
    expect(passedUnclosed(rows).map(t => t.task)).toEqual(['C'])
  })
  test('a later review row whose next is not accept takes the task out; one whose next is accept keeps it', async () => {
    const { passedUnclosed } = await import('../../hooks/lib/landsweep.ts')
    const rows = [j('A', 'consistent'), { task: 'A', kind: 'review', verdict: 'refute', next: 'resume' }, j('B', 'consistent'), { task: 'B', kind: 'review', verdict: 'accept', next: 'accept' }]
    expect(passedUnclosed(rows).map(t => t.task)).toEqual(['B'])
  })
  test('the last judged row of a task is the one kept', async () => {
    const { passedUnclosed } = await import('../../hooks/lib/landsweep.ts')
    const out = passedUnclosed([j('A', 'refuted', { attempt: 1 }), j('A', 'consistent', { attempt: 2 })])
    expect(out.length).toBe(1)
    expect(out[0].row.attempt).toBe(2)
  })
})

describe('MOD-535: nextBatch and afterBatch', () => {
  const names = n => Array.from({ length: n }, (_, i) => `T${i}`)
  test('thirty tasks give twenty, then the other ten, then the round ends and none repeats inside it', async () => {
    const { nextBatch, afterBatch, freshSweep } = await import('../../hooks/lib/landsweep.ts')
    const tasks = names(30)
    const a = nextBatch(tasks, freshSweep(), 1000)
    expect(a.batch).toEqual(tasks.slice(0, 20))
    const sa = afterBatch(tasks, a.state, 0)
    const b = nextBatch(tasks, sa, 2000)
    expect(b.batch).toEqual(tasks.slice(20))
    const sb = afterBatch(tasks, b.state, 0)
    expect(sb.quiet).toBe(true)
    expect(sb.visited).toEqual([])
  })
  test('a quiet part gives an empty batch inside the hour and a batch after it; a new task wakes it at once', async () => {
    const { nextBatch, afterBatch, freshSweep } = await import('../../hooks/lib/landsweep.ts')
    const tasks = names(3)
    const a = nextBatch(tasks, freshSweep(), 0)
    const quiet = afterBatch(tasks, a.state, 0)
    expect(nextBatch(tasks, quiet, 30 * 60_000).batch).toEqual([])
    expect(nextBatch(tasks, quiet, 61 * 60_000).batch).toEqual(tasks)
    expect(nextBatch([...tasks, 'NEW'], quiet, 30 * 60_000).batch).toEqual([...tasks, 'NEW'])
  })
  test('a round that found a landing is not quiet', async () => {
    const { nextBatch, afterBatch, freshSweep } = await import('../../hooks/lib/landsweep.ts')
    const tasks = names(2)
    const a = nextBatch(tasks, freshSweep(), 0)
    expect(afterBatch(tasks, a.state, 1).quiet).toBe(false)
  })
  test('an empty set gives an empty batch', async () => {
    const { nextBatch, freshSweep } = await import('../../hooks/lib/landsweep.ts')
    expect(nextBatch([], freshSweep(), 0).batch).toEqual([])
  })
})

describe('MOD-535: checkOf', () => {
  test('takes the fields the probe needs and leaves out what an older row lacks', async () => {
    const { checkOf } = await import('../../hooks/lib/landsweep.ts')
    expect(checkOf({ task: 'T-1', verdict: 'consistent', sha: 'abc', root: '/r', attempt: 2, subtask: 's' })).toEqual({ task: 'T-1', subtask: 's', attempt: 2, sha: 'abc', root: '/r' })
    expect(checkOf({ task: 'T-1' })).toEqual({ task: 'T-1', subtask: 'main', attempt: 1 })
  })
})
