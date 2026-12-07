// MOD-548: a worker judged from git. The pure parts: the verdict line, the one-line form, the work probe's dirty answer, the early name, the switch and the review rule.
import { test, expect, describe } from './kit.mjs'
import * as V from '../../hooks/lib/verify.ts'
import * as Q from '../../hooks/lib/quiet.ts'
import * as R from '../../hooks/lib/review.ts'
import { parseEarly, EARLY_KNOWN } from '../../hooks/lib/early.ts'

const ROW = { verdict: 'consistent', task: 'T-4', attempt: 1, budget: 2, next: 'accept' }
const QUIET = { task: 'T-4', attempt: 1, budget: 2, verdict: 'consistent', next: 'accept', lines: [] }

describe('MOD-548: the verdict row and the one-line form', () => {
  test('verdictLine with fromGit holds attempt=1/2 (judged from git, no report); without it is unchanged', () => {
    expect(V.verdictLine({ ...ROW, fromGit: true })).toBe('chassis-delegation: verdict=consistent task=T-4 attempt=1/2 (judged from git, no report) next=accept')
    expect(V.verdictLine(ROW)).toBe('chassis-delegation: verdict=consistent task=T-4 attempt=1/2 next=accept')
    expect(V.verdictLine({ ...ROW, fromGit: false })).toBe(V.verdictLine(ROW))
  })
  test('the attempt part still reads attempt=<n>/<budget> first, past the budget too', () => {
    expect(V.verdictLine({ ...ROW, attempt: 3, fromGit: true })).toContain('attempt=3 (budget 2) (judged from git, no report) next=')
    expect(/attempt=(\d+)/.exec(V.verdictLine({ ...ROW, fromGit: true }))?.[1]).toBe('1')
  })
  test('quietLine with fromGit holds the clause directly before next=; without it is unchanged', () => {
    const on = Q.quietLine({ ...QUIET, alias: 'sonnet', usd: 1.5, fromGit: true })
    expect(on).toContain(' · judged from git, no report · next=accept')
    expect(on.startsWith('chassis-delegation: T-4 attempt 1/2 consistent')).toBe(true)
    expect(Q.quietLine({ ...QUIET, alias: 'sonnet', usd: 1.5 })).not.toContain('judged from git')
    expect(Q.quietLine({ ...QUIET, fromGit: false })).toBe(Q.quietLine(QUIET))
    expect(Q.quietLine({ ...QUIET, allow: ['a'], fromGit: true })).toContain(' · allow a · judged from git, no report · next=accept')
  })
})

describe('MOD-548: the work probe', () => {
  const REPO = '/w/app-T-4'
  const HEAD = 'abcdef1' + '2'.repeat(33)
  const MB = 'b'.repeat(40)
  const git = answers => async argv => {
    const a = answers[argv.slice(3).join(' ')]
    if (a === undefined) return { ok: true, exitCode: 1, stdout: '', stderr: '' }
    return { ok: true, exitCode: 0, stdout: a, stderr: '' }
  }
  const tree = (o = {}) => ({
    'rev-parse HEAD': `${HEAD}\n`,
    'status --porcelain': o.status ?? '',
    'rev-parse --verify --quiet origin/main': `${MB}\n`,
    'log --format=%H origin/main..HEAD': o.log ?? `${'3'.repeat(40)}\n`,
    'rev-parse --abbrev-ref HEAD': 'agent/frontend/T-4\n',
  })
  test('uncommitted paths answer dirty: true', async () => {
    const out = await V.probeWork({ repo: REPO }, git(tree({ status: ' M a/x.ts\n' })))
    expect(out).toEqual({ present: false, why: '1 uncommitted path in the worktree', dirty: true })
  })
  test('a clean tree with no commit ahead has no dirty key; nor does a judged head or an unreadable head', async () => {
    const none = await V.probeWork({ repo: REPO }, git(tree({ log: '' })))
    expect(none).toEqual({ present: false, why: 'no commits ahead of origin/main' })
    expect('dirty' in none).toBe(false)
    expect('dirty' in (await V.probeWork({ repo: REPO, judged: [HEAD] }, git(tree())))).toBe(false)
    expect('dirty' in (await V.probeWork({ repo: REPO }, git({})))).toBe(false)
  })
  test('the dirty note is the line the card gives', () => {
    expect(V.GIT_DIRTY_NOTE).toBe('note: uncommitted changes in the worktree; not judged from git')
  })
})

describe('MOD-548: the early name and the switch', () => {
  test('parseEarly keeps gitVerify with no error', () => {
    const errors = []
    expect(parseEarly(['reportAsk', 'gitVerify'], errors, '')).toEqual(['reportAsk', 'gitVerify'])
    expect(errors).toEqual([])
    expect(EARLY_KNOWN).toContain('gitVerify')
  })
  const SPAWN = { briefPath: '/b/T-4.brief.md', purpose: 'build', attempt: 1, reportAsked: 1 }
  test('gitJudgeable: every condition holds, and each one alone turns it off', () => {
    expect(V.gitJudgeable(true, true, SPAWN)).toBe(true)
    expect(V.gitJudgeable(false, true, SPAWN)).toBe(false) // gitVerify not named
    expect(V.gitJudgeable(true, false, SPAWN)).toBe(false) // a report, a pause or usage-limit words
    expect(V.gitJudgeable(true, true, { ...SPAWN, adhoc: true })).toBe(false)
    expect(V.gitJudgeable(true, true, { ...SPAWN, review: { worker: 'a' } })).toBe(false)
    expect(V.gitJudgeable(true, true, { ...SPAWN, briefPath: undefined })).toBe(false)
    expect(V.gitJudgeable(true, true, { ...SPAWN, replay: true })).toBe(false)
    expect(V.gitJudgeable(true, true, { ...SPAWN, here: '/repo' })).toBe(false)
    expect(V.gitJudgeable(true, true, { ...SPAWN, purpose: 'spike' })).toBe(false)
    expect(V.gitJudgeable(true, true, { ...SPAWN, reportAsked: undefined })).toBe(false)
    expect(V.gitJudgeable(true, true, { ...SPAWN, reportAsked: 2 })).toBe(false)
  })
})

describe('MOD-548: review of a verdict judged from git', () => {
  test('reviewDue: a git verdict is reviewed for every tier unless the mode is off; without fromGit nothing changes', () => {
    expect(R.reviewDue('on-frontier', 'standard', true)).toBe(true)
    expect(R.reviewDue('on-frontier', 'standard')).toBe(false)
    expect(R.reviewDue('on-frontier', 'standard', false)).toBe(false)
    expect(R.reviewDue('off', 'frontier', true)).toBe(false)
    expect(R.reviewDue('on', 'economy', true)).toBe(true)
    expect(R.reviewDue('on-frontier', 'frontier')).toBe(true)
  })
  test('handbackFor puts the note directly above the text, whatever the source; without fromGit it is handbackSection', () => {
    const given = { text: 'Really done.', source: 'given' }
    expect(R.handbackFor(given, 100, undefined, true)).toBe(`${R.HANDBACK_NOTE_GIT}\n\nReally done.`)
    expect(R.handbackFor(given, 100)).toBe(R.handbackSection(given, 100))
    expect(R.handbackFor({ text: 'x', source: 'report-only' }, 100, 'N')).toBe(R.handbackSection({ text: 'x', source: 'report-only' }, 100, 'N'))
    expect(R.HANDBACK_NOTE_GIT.startsWith('(The worker gave no report line. The mod wrote the report line from the branch')).toBe(true)
    expect(R.HANDBACK_NOTE_GIT.endsWith('Write no row about the missing report line.)')).toBe(true)
  })
})
