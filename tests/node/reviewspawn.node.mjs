// MOD-431: the reviewSpawn option's pure helpers (hooks/lib/reviewspawn.ts). Pure: no engine, no `$`.
// The helpers are read off the module namespace so a missing export fails its own test, not the whole file.
import { test, expect, describe } from './kit.mjs'
import * as S from '../../hooks/lib/reviewspawn.ts'
import * as R from '../../hooks/lib/review.ts'
import { parseRepoConfig, mergeConfig } from '../../hooks/lib/repoconfig.ts'

const TASK = 'MOD-9'
const LINE = `review: call the verdict tool with task=${TASK}: the mod starts the reviewer and returns its row (reviewSpawn=mod)`
const CALL = { subagent_type: 'general-purpose', model: 'sonnet', description: 'T review sonnet', prompt: '[[review-of v=1 task=T subtask=main attempt=1]]\nbody' }
const BLOCK = ['spawn: Agent', '```json', JSON.stringify(CALL, null, 2), '```', 'The reviewer starts when you make this Agent call.'].join('\n')
const ROW = `T: consistent, reviewed\n${LINE}`
const REVIEW_ROW = 'T review: confirmed 3, refuted 0'

describe('MOD-431: REVIEW_SPAWN_MIN', () => {
  test('the floor is 2.1.332', () => {
    expect(S.REVIEW_SPAWN_MIN).toBe('2.1.332')
  })
})

describe('MOD-431: engineAtLeast', () => {
  test('the floor itself is yes', () => {
    expect(S.engineAtLeast('2.1.332', '2.1.332')).toBe(true)
  })
  test('a later patch is yes', () => {
    expect(S.engineAtLeast('2.1.400', '2.1.332')).toBe(true)
  })
  test('a later minor is yes', () => {
    expect(S.engineAtLeast('2.2.0', '2.1.332')).toBe(true)
  })
  test('a dev build of the floor is yes', () => {
    expect(S.engineAtLeast('2.1.332-dev.20261128.t1.sha1', '2.1.332')).toBe(true)
  })
  test('one patch below is no', () => {
    expect(S.engineAtLeast('2.1.331', '2.1.332')).toBe(false)
  })
  test('a patch 99 is no (compared as numbers, not text)', () => {
    expect(S.engineAtLeast('2.1.99', '2.1.332')).toBe(false)
  })
  test('an empty string is no', () => {
    expect(S.engineAtLeast('', '2.1.332')).toBe(false)
  })
  test('a non-version is no', () => {
    expect(S.engineAtLeast('abc', '2.1.332')).toBe(false)
  })
  test('undefined is no', () => {
    expect(S.engineAtLeast(undefined, '2.1.332')).toBe(false)
  })
})

describe('MOD-431: reviewByModOn', () => {
  test('mod on the floor is on', () => {
    expect(S.reviewByModOn('mod', '2.1.332')).toBe(true)
  })
  test('mod below the floor is off', () => {
    expect(S.reviewByModOn('mod', '2.1.331')).toBe(false)
  })
  test('mod with an unknown version is off', () => {
    expect(S.reviewByModOn('mod', undefined)).toBe(false)
  })
  test('brain on a new engine is off', () => {
    expect(S.reviewByModOn('brain', '2.1.400')).toBe(false)
  })
  test('an unset mode is off', () => {
    expect(S.reviewByModOn(undefined, '2.1.400')).toBe(false)
  })
})

describe('MOD-431: olderEngineNote', () => {
  test('names the engine it was given', () => {
    expect(S.olderEngineNote('2.1.331')).toBe("note: reviewSpawn=mod needs Claude Code 2.1.332 or later (this is 2.1.331); the brain makes the reviewer's call")
  })
  test("says 'unknown' for no version", () => {
    expect(S.olderEngineNote(undefined)).toBe("note: reviewSpawn=mod needs Claude Code 2.1.332 or later (this is unknown); the brain makes the reviewer's call")
  })
  test("says 'unknown' for an empty version", () => {
    expect(S.olderEngineNote('')).toContain('(this is unknown)')
  })
})

describe('MOD-431: reviewByModLine', () => {
  test('the stand-in line names the task and reviewSpawn=mod', () => {
    expect(S.reviewByModLine(TASK)).toBe(LINE)
  })
})

describe('MOD-431: callOfBlock', () => {
  test('reads the SpawnCall inside a block', () => {
    expect(S.callOfBlock(BLOCK)).toEqual(CALL)
  })
  test('no fence is undefined', () => {
    expect(S.callOfBlock('spawn: Agent\n{"prompt":"x"}')).toBeUndefined()
  })
  test('a JSON that does not parse is undefined', () => {
    expect(S.callOfBlock('```json\n{not json\n```')).toBeUndefined()
  })
  test('a missing prompt is undefined', () => {
    expect(S.callOfBlock('```json\n' + JSON.stringify({ ...CALL, prompt: undefined }) + '\n```')).toBeUndefined()
  })
  test('an empty model is undefined', () => {
    expect(S.callOfBlock('```json\n' + JSON.stringify({ ...CALL, model: '' }) + '\n```')).toBeUndefined()
  })
  test('a non-string description is undefined', () => {
    expect(S.callOfBlock('```json\n' + JSON.stringify({ ...CALL, description: 3 }) + '\n```')).toBeUndefined()
  })
  test('a missing subagent_type is undefined', () => {
    expect(S.callOfBlock('```json\n' + JSON.stringify({ ...CALL, subagent_type: '' }) + '\n```')).toBeUndefined()
  })
  test('round-trips a block made by reviewPlan', () => {
    const plan = R.reviewPlan({ template: 'review {{id}}', workerTier: 'standard', tierMap: { cheap: 'haiku', standard: 'sonnet', frontier: 'opus', premium: 'fable' }, label: 'T-4', marker: { task: 'T-4', subtask: 'main', attempt: 1, sha: 'abc1234' }, vars: { id: 'T-4' } })
    const call = S.callOfBlock(plan.block)
    expect(call).toEqual(plan.call)
  })
})

describe('MOD-431: withoutStandIn', () => {
  test('removes the stand-in line and the break before it', () => {
    expect(S.withoutStandIn(ROW, TASK)).toBe('T: consistent, reviewed')
  })
  test('unchanged when the line is absent', () => {
    expect(S.withoutStandIn('T: consistent, reviewed', TASK)).toBe('T: consistent, reviewed')
  })
  test('a line for another task is not removed', () => {
    expect(S.withoutStandIn(ROW, 'MOD-1')).toBe(ROW)
  })
})

describe('MOD-431: withoutBlock', () => {
  test('removes the block and the break before it', () => {
    expect(S.withoutBlock(`T: row\n${BLOCK}`, BLOCK)).toBe('T: row')
  })
  test('removes only the first copy', () => {
    expect(S.withoutBlock(`${BLOCK}\nT: row\n${BLOCK}`, BLOCK)).toBe(`T: row\n${BLOCK}`)
  })
  test('unchanged when the block is absent', () => {
    expect(S.withoutBlock('T: row', BLOCK)).toBe('T: row')
  })
})

describe('MOD-431: modReviewAnswer', () => {
  test('a text holding the stand-in gets the review row in its place', () => {
    expect(S.modReviewAnswer({ text: ROW, task: TASK, reviewRow: REVIEW_ROW })).toBe(`T: consistent, reviewed\n${REVIEW_ROW}`)
  })
  test('a text holding the block gets the block removed and the review row added', () => {
    expect(S.modReviewAnswer({ text: `T: consistent, reviewed\n${BLOCK}`, task: TASK, block: BLOCK, reviewRow: REVIEW_ROW })).toBe(`T: consistent, reviewed\n${REVIEW_ROW}`)
  })
  test('a text holding neither is the text plus the review row', () => {
    expect(S.modReviewAnswer({ text: 'T: consistent, reviewed', task: TASK, block: BLOCK, reviewRow: REVIEW_ROW })).toBe(`T: consistent, reviewed\n${REVIEW_ROW}`)
  })
})

describe('MOD-431: reviewStillRunning', () => {
  test('says the review is still running and to call verdict again', () => {
    expect(S.reviewStillRunning('T', 240)).toBe('T: review still running after 240s; call verdict again')
  })
})

describe('MOD-431: reviewerStopped', () => {
  test('names the sha for a fresh review', () => {
    expect(S.reviewerStopped('T', 'abc1234')).toBe("T: the reviewer stopped without handing back; dispatch verify=abc1234 runs a fresh review")
  })
  test("says 'none' for no sha", () => {
    expect(S.reviewerStopped('T', '')).toBe("T: the reviewer stopped without handing back; dispatch verify=none runs a fresh review")
  })
})

describe('MOD-431: spawnFailedAnswer', () => {
  test('a stand-in text gets the block on a new line, then the could-not-start line', () => {
    const out = S.spawnFailedAnswer({ text: ROW, task: TASK, block: BLOCK, reason: 'denied by a hook' })
    expect(out).toBe(`T: consistent, reviewed\n${BLOCK}\nreview: the mod could not start the reviewer (denied by a hook); make the Agent call above`)
  })
  test('a text that already holds the block gets no second copy', () => {
    const out = S.spawnFailedAnswer({ text: `T: row\n${BLOCK}`, task: TASK, block: BLOCK, reason: 'x' })
    expect(out.split(BLOCK).length - 1).toBe(1)
  })
  test('the reason is cut at 200 characters, first line only', () => {
    const long = 'a'.repeat(300) + '\nsecond line'
    const out = S.spawnFailedAnswer({ text: ROW, task: TASK, block: BLOCK, reason: long })
    const last = out.split('\n').at(-1)
    expect(last).toBe(`review: the mod could not start the reviewer (${'a'.repeat(200)}); make the Agent call above`)
  })
})

describe('MOD-431: the reviewSpawn repo key', () => {
  test('mod is taken from the repo file', () => {
    expect(parseRepoConfig('{"reviewSpawn":"mod"}').config.reviewSpawn).toBe('mod')
  })
  test('brain is taken from the repo file', () => {
    expect(parseRepoConfig('{"reviewSpawn":"brain"}').config.reviewSpawn).toBe('brain')
  })
  test('a wrong value is ignored with the error line', () => {
    const { config, errors } = parseRepoConfig('{"reviewSpawn":"auto"}')
    expect(config.reviewSpawn).toBeUndefined()
    expect(errors.join('\n')).toContain('reviewSpawn')
    expect(errors.join('\n')).toContain('needs brain or mod (ignored)')
  })
})

describe('MOD-431 round 3: reviewWaitStep, the verdict tool waits for a review found pending or judged', () => {
  const base = { known: true, running: true, stoppedPolls: 0, waitedMs: 0, leftMs: 60000 }
  test('a row wins even when the agent is not running and the time is used up', () => {
    const r = S.reviewWaitStep({ ...base, reviewRow: 'T: review row', running: false, stoppedPolls: 2, waitedMs: 60000 })
    expect(r).toEqual({ kind: 'row', text: 'T: review row' })
  })
  test('an empty row string is not a row', () => {
    const r = S.reviewWaitStep({ ...base, reviewRow: '' })
    expect(r.kind).toBe('wait')
  })
  test('known and not running counts 0 to 1 to 2 as wait, and the third poll is stopped', () => {
    const one = S.reviewWaitStep({ ...base, running: false, stoppedPolls: 0 })
    expect(one).toEqual({ kind: 'wait', stoppedPolls: 1 })
    const two = S.reviewWaitStep({ ...base, running: false, stoppedPolls: 1 })
    expect(two).toEqual({ kind: 'wait', stoppedPolls: 2 })
    const three = S.reviewWaitStep({ ...base, running: false, stoppedPolls: 2 })
    expect(three).toEqual({ kind: 'stopped' })
  })
  test('running resets the count to 0', () => {
    const r = S.reviewWaitStep({ ...base, running: true, stoppedPolls: 2 })
    expect(r).toEqual({ kind: 'wait', stoppedPolls: 0 })
  })
  test('an unknown agent never counts and never stops', () => {
    const r = S.reviewWaitStep({ ...base, known: false, running: false, stoppedPolls: 2 })
    expect(r).toEqual({ kind: 'wait', stoppedPolls: 0 })
  })
  test('waited equal to left is timeout', () => {
    const r = S.reviewWaitStep({ ...base, waitedMs: 60000, leftMs: 60000 })
    expect(r).toEqual({ kind: 'timeout' })
  })
  test('otherwise wait', () => {
    const r = S.reviewWaitStep({ ...base, waitedMs: 1000, leftMs: 60000 })
    expect(r.kind).toBe('wait')
  })
})

describe('MOD-433: the stand-in line names the subtask', () => {
  const LINE_B = 'review: call the verdict tool with task=MOD-9 subtask=b: the mod starts the reviewer and returns its row (reviewSpawn=mod)'
  test('MOD-433 reviewByModLine with subtask b is the line with task and subtask', () => {
    expect(S.reviewByModLine('MOD-9', 'b')).toBe(LINE_B)
  })
  test('MOD-433 reviewByModLine with main or empty is the one-argument line', () => {
    expect(S.reviewByModLine('MOD-9', 'main')).toBe(S.reviewByModLine('MOD-9'))
    expect(S.reviewByModLine('MOD-9', '')).toBe(S.reviewByModLine('MOD-9'))
  })
  test('MOD-433 withoutStandIn removes the subtask line only when given the subtask', () => {
    const text = `T: consistent\n${LINE_B}`
    expect(S.withoutStandIn(text, 'MOD-9', 'b')).toBe('T: consistent')
    expect(S.withoutStandIn(text, 'MOD-9')).toBe(text)
  })
  test('MOD-433 modReviewAnswer with subtask drops the subtask line, then the review row', () => {
    const text = `T: consistent\n${LINE_B}`
    expect(S.modReviewAnswer({ text, task: 'MOD-9', subtask: 'b', reviewRow: REVIEW_ROW })).toBe(`T: consistent\n${REVIEW_ROW}`)
  })
  test('MOD-433 spawnFailedAnswer with subtask has no stand-in line, the block, then the could-not-start line', () => {
    const text = `T: consistent\n${LINE_B}`
    const out = S.spawnFailedAnswer({ text, task: 'MOD-9', subtask: 'b', block: BLOCK, reason: 'nope' })
    expect(out).toBe(`T: consistent\n${BLOCK}\nreview: the mod could not start the reviewer (nope); make the Agent call above`)
  })
})

describe('MOD-435: unstartedAnswer', () => {
  test('the row without the stand-in, the block, then the note', () => {
    const out = S.unstartedAnswer({ text: ROW, task: TASK, block: BLOCK, reason: 'no held block' })
    expect(out).toBe(`T: consistent, reviewed\n${BLOCK}\nnote: the mod could not start the reviewer (no held block); make this Agent call`)
    expect(out.includes('(reviewSpawn=mod)')).toBe(false)
  })
  test('a block already in the row is not doubled; the reason is its first line, at most 200 characters', () => {
    const out = S.unstartedAnswer({ text: `T: consistent\n${BLOCK}\n${LINE}`, task: TASK, block: BLOCK, reason: `${'x'.repeat(300)}\nsecond` })
    expect(out.split('spawn: Agent').length).toBe(2)
    expect(out.endsWith(`(${'x'.repeat(200)}); make this Agent call`)).toBe(true)
  })
  test('a subtask line is removed too', () => {
    const line = S.reviewByModLine(TASK, 'b')
    const out = S.unstartedAnswer({ text: `T: consistent\n${line}`, task: TASK, subtask: 'b', block: BLOCK, reason: 'r' })
    expect(out.includes(line)).toBe(false)
    expect(out.includes(BLOCK)).toBe(true)
  })
})

describe('MOD-439: workerByModOn, the workerSpawn floor is the reviewSpawn floor', () => {
  test('workerByModOn mod on 2.1.332 is true', () => {
    expect(S.workerByModOn('mod', '2.1.332')).toBe(true)
  })
  test('workerByModOn mod on 2.1.331 is false', () => {
    expect(S.workerByModOn('mod', '2.1.331')).toBe(false)
  })
  test('workerByModOn brain on a new engine is false', () => {
    expect(S.workerByModOn('brain', '2.1.400')).toBe(false)
  })
  test('workerByModOn mod with an unreadable version is false', () => {
    expect(S.workerByModOn('mod', undefined)).toBe(false)
  })
  test('workerByModOn mod on 2.1.400 and 2.2.0 is true', () => {
    expect(S.workerByModOn('mod', '2.1.400')).toBe(true)
    expect(S.workerByModOn('mod', '2.2.0')).toBe(true)
  })
})

describe('MOD-439: the workerSpawn repo key', () => {
  test('mod is taken from the repo file', () => {
    expect(parseRepoConfig('{"workerSpawn":"mod"}').config.workerSpawn).toBe('mod')
  })
  test('brain is taken from the repo file', () => {
    expect(parseRepoConfig('{"workerSpawn":"brain"}').config.workerSpawn).toBe('brain')
  })
  test('a wrong value is ignored with the line the card gives', () => {
    const { config, errors } = parseRepoConfig('{"workerSpawn":"x"}')
    expect(config.workerSpawn).toBeUndefined()
    expect(errors.join('\n')).toContain('workerSpawn: needs brain or mod (ignored)')
  })
  test('resolves to brain by default', () => {
    expect(mergeConfig({}, {}, {}).workerSpawn).toBe('brain')
  })
})

describe('MOD-456: the notes when the reviewer cannot be started and the record is gone', () => {
  test('the gone note drops the stand-in and says to dispatch the task again', () => {
    const out = S.unstartedGoneAnswer({ text: ROW, task: TASK })
    expect(out).toBe(`T: consistent, reviewed\nnote: the mod could not start the reviewer (its attempt record is gone and the ledger names none); dispatch ${TASK} again to give it a fresh record`)
    expect(out).not.toContain('(reviewSpawn=mod)')
    expect(out).not.toContain('verify=')
  })
  test('a row that is only the stand-in gives the note alone', () => {
    const out = S.unstartedGoneAnswer({ text: LINE, task: TASK })
    expect(out.startsWith('\nnote:')).toBe(false)
    expect(out.startsWith('note: the mod could not start the reviewer (its attempt record is gone')).toBe(true)
  })
  test('the failed note carries the first line of the reason, cut to 200, and the dispatch-again advice', () => {
    const out = S.unstartedFailedAnswer({ text: ROW, task: TASK, why: `the review template could not be read\nsecond line${'x'.repeat(300)}` })
    expect(out).toBe(`T: consistent, reviewed\nnote: the mod could not start the reviewer (the review template could not be read); dispatch ${TASK} again to give it a fresh record`)
    const long = S.unstartedFailedAnswer({ text: ROW, task: TASK, why: 'y'.repeat(300) })
    expect(long).toContain(`(${'y'.repeat(200)});`)
    expect(long).not.toContain('verify=')
  })
  test('a subtask stand-in is removed too', () => {
    const line = `review: call the verdict tool with task=${TASK} subtask=api: the mod starts the reviewer and returns its row (reviewSpawn=mod)`
    const out = S.unstartedGoneAnswer({ text: `T: consistent\n${line}`, task: TASK, subtask: 'api' })
    expect(out).not.toContain('reviewSpawn=mod')
  })
})
