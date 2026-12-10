// MOD-415: a fourth reviewer label, misreported: the work is right, a statement about it is wrong. Pure.
import { readFileSync } from 'node:fs'
import { test, expect, describe } from './kit.mjs'
import { parseReviewBlock, reviewRows, rowCounts, refutedRows, misreportedRows, reviewAdvice, reviewClause, reviewVerdictLine, reviewPlan } from '../../hooks/lib/review.ts'

const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const BASE = { task: 'T-4', confirmed: 3, refuted: 0, unverifiable: 1 }

describe('MOD-415: the block', () => {
  test('misreported=2 gives misreported 2; 0 is kept', () => {
    expect(parseReviewBlock('[[review v=1 task=T-4 confirmed=3 refuted=0 unverifiable=1 misreported=2]]')).toEqual({ ...BASE, misreported: 2 })
    expect(parseReviewBlock('[[review v=1 task=T-4 confirmed=3 refuted=0 unverifiable=1 misreported=0]]')?.misreported).toBe(0)
  })
  test('the three old keys alone parse and carry no misreported key', () => {
    const c = parseReviewBlock('[[review v=1 task=T-4 confirmed=3 refuted=0 unverifiable=1]]')
    expect(c).toEqual(BASE)
    expect('misreported' in c).toBe(false)
  })
  test('misreported=two parses and carries no misreported key', () => {
    const c = parseReviewBlock('[[review v=1 task=T-4 confirmed=3 refuted=0 unverifiable=1 misreported=two]]')
    expect(c).toEqual(BASE)
    expect('misreported' in c).toBe(false)
  })
})

describe('MOD-415: the rows', () => {
  const TEXT = ['confirmed: a — a:1', 'refuted: b — b:2', 'misreported: the count is 4 — grep -c shows 5', 'unverifiable: d — no network'].join('\n')
  test('four labels in order; misreportedRows gives the one line; refutedRows only the refuted', () => {
    expect(reviewRows(TEXT).map(r => r.label)).toEqual(['confirmed', 'refuted', 'misreported', 'unverifiable'])
    expect(misreportedRows(TEXT)).toEqual(['misreported: the count is 4 — grep -c shows 5'])
    expect(misreportedRows(TEXT)[0].startsWith('misreported: ')).toBe(true)
    expect(refutedRows(TEXT)).toEqual(['refuted: b — b:2'])
  })
  test('a bulleted and a bold misreported row are read', () => {
    expect(misreportedRows('- misreported: x — y\n2. **Misreported** - z — w\n* **misreported:** q — r')).toEqual(['misreported: x — y', 'misreported: z — w', 'misreported: q — r'])
  })
})

describe('MOD-415: the advice', () => {
  const base = { counts: { ...BASE, misreported: 3 }, refuted: [], agentId: 'agent-4', attempts: 1, budget: 3, label: 'T-4' }
  test('refuted 0 with misreported 3 is accept; refuted 1 with misreported 3 resumes', () => {
    expect(reviewAdvice(base)).toEqual({ kind: 'accept', next: 'accept' })
    expect(reviewAdvice({ ...base, counts: { ...BASE, refuted: 1, misreported: 3 }, refuted: ['refuted: x — y'] }).kind).toBe('resume')
  })
})

describe('MOD-415: the clause and the verdict line', () => {
  test('misreported above 0 is appended in both forms', () => {
    expect(reviewClause({ ...BASE, confirmed: 3, unverifiable: 1, misreported: 2 })).toBe('review: 3 confirmed, 1 unverifiable, 2 misreported')
    expect(reviewClause({ ...BASE, refuted: 1, unverifiable: 0, misreported: 2 })).toBe('review: 3 confirmed, 1 refuted, 0 unverifiable, 2 misreported')
  })
  test('absent and 0 give today\'s text', () => {
    expect(reviewClause(BASE)).toBe('review: 3 confirmed, 1 unverifiable')
    expect(reviewClause({ ...BASE, misreported: 0 })).toBe('review: 3 confirmed, 1 unverifiable')
    expect(reviewClause({ ...BASE, refuted: 1, misreported: 0 })).toBe('review: 3 confirmed, 1 refuted, 1 unverifiable')
  })
  test('reviewVerdictLine adds misreported=N after unverifiable=N only when above 0', () => {
    const v = counts => reviewVerdictLine({ task: 'T-4', attempt: 1, budget: 3, counts, next: 'accept' })
    expect(v(BASE)).toBe('chassis-delegation: review task=T-4 attempt=1/3 confirmed=3 refuted=0 unverifiable=1 next=accept')
    expect(v({ ...BASE, misreported: 0 })).toBe(v(BASE))
    expect(v({ ...BASE, misreported: 2 })).toBe('chassis-delegation: review task=T-4 attempt=1/3 confirmed=3 refuted=0 unverifiable=1 misreported=2 next=accept')
  })
})

describe('MOD-415: the template', () => {
  const t = read('hooks/templates/review.md')
  test('it holds the misreported label, row and End line; its own End line is no block', () => {
    expect(t.includes('misreported: the work at the sha is right')).toBe(true)
    expect(t.split('\n').some(l => l.startsWith('misreported: <the statement>'))).toBe(true)
    expect(t.trimEnd().split('\n').at(-1)).toBe('[[review v=1 task={{id}} attempt={{attempt}} sha={{sha}} confirmed=N refuted=N unverifiable=N misreported=N]]')
    expect(parseReviewBlock(t.trimEnd().split('\n').at(-1))).toBeUndefined()
  })
  test('a template whose end line has no attempt= gets the appended line, which ends with misreported=N', () => {
    const p = reviewPlan({ template: 'x', workerTier: 'standard', tierMap: { cheap: 'haiku', standard: 'sonnet', frontier: 'opus', premium: 'fable' }, label: 'T-4', marker: { task: 'T-4', subtask: 'main', attempt: 1, sha: 'abc1234' }, vars: { id: 'T-4' } })
    expect(p.call.prompt.trimEnd().endsWith('confirmed=N refuted=N unverifiable=N misreported=N]]')).toBe(true)
  })
})

describe('MOD-596: one form of the end line in the prompt', () => {
  const tierMap = { cheap: 'haiku', standard: 'sonnet', frontier: 'opus', premium: 'fable' }
  const vars = { id: 'T-4', subtask: 'main', attempt: '2', budget: '3', brief: '/b', worktree: '/w', branch: 'x', sha: 'abc1234', base: 'main', report: 'r', gaterecord: 'g', handback: 'h', readable: '/w', outdirrule: '' }
  const plan = (template, marker, v = vars) => reviewPlan({ template, workerTier: 'standard', tierMap, label: 'T-4', marker, vars: v }).call.prompt
  const SHIPPED = read('hooks/templates/review.md')
  const LINE = '[[review v=1 task=T-4 attempt=2 sha=abc1234 confirmed=N refuted=N unverifiable=N misreported=N]]'
  const count = (text, part) => text.split(part).length - 1

  test('shipped template, hand-back with a sha: the end line once, filled; no appended paragraph', () => {
    const p = plan(SHIPPED, { task: 'T-4', subtask: 'main', attempt: 2, sha: 'abc1234' }, { ...vars, id: 'T-4' })
    expect(count(p, '[[review v=1 task=')).toBe(1)
    expect(p.trimEnd().split('\n').at(-1)).toBe(LINE)
    expect(p.includes('In that last line, write attempt=')).toBe(false)
  })
  test('shipped template, no sha: the end line carries the attempt and no sha=, once, nothing unfilled', () => {
    const p = plan(SHIPPED, { task: 'T-4', subtask: 'main', attempt: 2 }, { ...vars, sha: 'HEAD' })
    expect(p.trimEnd().split('\n').at(-1)).toBe('[[review v=1 task=T-4 attempt=2 confirmed=N refuted=N unverifiable=N misreported=N]]')
    expect(count(p, '[[review v=1 task=')).toBe(1)
    expect(p.includes('In that last line')).toBe(false)
    expect(p.includes('{{')).toBe(false)
  })
  const FOREIGN = 'Review {{id}}.\nEnd with [[review v=1 task={{id}} confirmed=N refuted=N unverifiable=N]]'
  test('a template whose end line has no attempt=, with a sha: asks for the keys once, via the appended paragraph', () => {
    const p = plan(FOREIGN, { task: 'T-4', subtask: 'main', attempt: 2, sha: 'abc1234' })
    expect(p.includes('In that last line, write attempt=2 sha=abc1234')).toBe(true)
    expect(count(p, 'attempt=2 sha=abc1234 confirmed=N')).toBe(1)
    expect(p.includes('{{')).toBe(false)
  })
  test('a template whose end line has no attempt=, no sha: asks for the attempt alone', () => {
    const p = plan(FOREIGN, { task: 'T-4', subtask: 'main', attempt: 2 })
    expect(p.includes('In that last line, write attempt=2 after the task')).toBe(true)
    expect(p.includes('sha=')).toBe(false)
    expect(p.includes('{{')).toBe(false)
  })
  test('parseReviewBlock reads an end line with attempt and sha and one without as before', () => {
    expect(parseReviewBlock(LINE.replace(/N/g, '1'), 'T-4')).toEqual({ task: 'T-4', attempt: 2, sha: 'abc1234', confirmed: 1, refuted: 1, unverifiable: 1, misreported: 1 })
    expect(parseReviewBlock('[[review v=1 task=T-4 confirmed=1 refuted=0 unverifiable=2]]', 'T-4')).toEqual({ task: 'T-4', confirmed: 1, refuted: 0, unverifiable: 2 })
  })
})

describe('MOD-622: counts read from the rows', () => {
  test('no rows, or no refuted row: undefined', () => {
    expect(rowCounts('nothing here', 'T-4')).toBe(undefined)
    expect(rowCounts('confirmed: a — a:1\nunverifiable: b — none', 'T-4')).toBe(undefined)
  })
  test('one refuted row among the others gives each count', () => {
    const t = ['confirmed: a — a:1', 'confirmed: c — c:1', 'refuted: b — b:2', 'unverifiable: d — x', 'misreported: e — y'].join('\n')
    expect(rowCounts(t, 'T-4')).toEqual({ task: 'T-4', confirmed: 2, refuted: 1, unverifiable: 1, misreported: 1 })
  })
  test('no misreported row leaves the key off', () => {
    const c = rowCounts('confirmed: a — a:1\nrefuted: b — b:2', 'T-4')
    expect(c).toEqual({ task: 'T-4', confirmed: 1, refuted: 1, unverifiable: 0 })
    expect('misreported' in c).toBe(false)
  })
  test('a bulleted or bold-labelled refuted row counts', () => {
    expect(rowCounts('- refuted: b — b:2', 'T-4')?.refuted).toBe(1)
    expect(rowCounts('**refuted:** b — b:2', 'T-4')?.refuted).toBe(1)
  })
})
