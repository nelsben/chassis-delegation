// bin/evidence.mjs: ledgers in, one anonymized JSON summary out. Node only: it spawns the script.
import { test, expect, describe } from './kit.mjs'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = rel => fileURLToPath(new URL(rel, import.meta.url))
const script = here('../../bin/evidence.mjs')
const A = here('../fixtures/evidence/ledger-a.jsonl')
const B = here('../fixtures/evidence/ledger-b.jsonl')
const C = here('../fixtures/evidence/ledger-c.jsonl')
const D = here('../fixtures/evidence/ledger-d.jsonl')
const E = here('../fixtures/evidence/ledger-e.jsonl')
const G = here('../fixtures/evidence/ledger-g.jsonl')
const run = (...args) => spawnSync(process.execPath, ['--no-warnings', script, ...args], { encoding: 'utf8' })
const out = (...args) => {
  const r = run(...args)
  if (r.status !== 0) throw new Error(`exit ${r.status}: ${r.stderr}`)
  return JSON.parse(r.stdout)
}

describe('bin/evidence.mjs', () => {
  test('prints the documented shape for two ledgers', () => {
    const j = out(A, B)
    expect(j.window).toEqual({ first: '2026-10-01', last: '2026-10-02' })
    expect(j.skippedLines).toBe(1)
    expect(j.totals).toEqual({ tasks: 4, judged: 6, usd: 6, accepted: 1, merged: 1 })
    expect(Object.keys(j).sort()).toEqual(['attempts', 'days', 'firstAttempt', 'repos', 'scorecard', 'skippedLines', 'tiers', 'totals', 'verdicts', 'window'])
  })
  test('folds verdicts: last judged attempt per task, verified counts as consistent', () => {
    const j = out(A, B)
    expect(j.verdicts).toEqual({ consistent: 3, refuted: 1 })
    expect(j.attempts).toEqual({ '1': 2, '2': 2 })
  })
  test('last row by at wins for a repeated task/subtask/lineage/attempt', () => {
    const j = out(A)
    // ALP-2 attempt 1 was judged unverified, then verified (= consistent) later
    expect(j.verdicts).toEqual({ consistent: 2 })
    expect(j.totals.judged).toBe(3)
    expect(j.firstAttempt).toEqual({ consistent: 1, judged: 2 })
  })
  test('spawn, accept and merged rows are not attempts', () => {
    const j = out(A)
    expect(j.totals.judged).toBe(3)
    expect(j.totals.usd).toBe(4)
    expect(j.repos.A.judged).toBe(3)
    expect(j.totals.accepted).toBe(1)
    expect(j.totals.merged).toBe(1)
  })
  test('tiers, days and repos', () => {
    const j = out(A, B)
    expect(j.tiers.sonnet).toEqual({ n: 5, meanUsd: 1.15, medianMin: 8, p90Min: 20, consistent: 2 })
    expect(j.tiers.opus).toEqual({ n: 1, meanUsd: 0.5, medianMin: 10, p90Min: 10, consistent: 1 })
    expect(j.days['2026-10-01']).toEqual({ judged: 3, refuted: 1, usd: 4.23 })
    expect(j.days['2026-10-02']).toEqual({ judged: 3, refuted: 1, usd: 2 })
    expect(j.repos.B.tasks).toBe(2)
    expect(j.repos.B.verdicts).toEqual({ consistent: 1, refuted: 1 })
    expect(j.repos.B.judged).toBe(3)
    expect(j.repos.A.first).toBe('2026-10-01')
    expect(j.repos.B.first).toBe('2026-10-02')
  })
  test('the output holds no path, id, sha, session or free text from the ledgers', () => {
    const text = run(A, B).stdout
    const secrets = new Set()
    for (const f of [A, B]) {
      for (const line of readFileSync(f, 'utf8').split('\n')) {
        let r
        try { r = JSON.parse(line) } catch { continue }
        for (const k of ['task', 'sha', 'sessionId', 'agentId', 'toolUseId', 'briefPath', 'next', 'description', 'how', 'cwd', 'repo']) {
          if (typeof r[k] === 'string' && r[k].length > 0 && !['merged'].includes(r[k])) secrets.add(r[k])
        }
      }
    }
    expect(secrets.size > 10).toBe(true)
    for (const s of secrets) expect(text.includes(s)).toBe(false)
    expect(text.includes('/home/')).toBe(false)
  })
  test('a malformed line is skipped and counted', () => {
    expect(out(B).skippedLines).toBe(1)
    expect(out(A).skippedLines).toBe(0)
  })
  test('a missing file names its position, not its path, and exits 1', () => {
    const r = run(A, '/nonexistent/zebra.jsonl')
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('argument 2')
    expect(r.stderr.includes('zebra')).toBe(false)
  })
  test('no arguments print a usage line to stderr and exit 2', () => {
    const r = run()
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('usage')
    expect(r.stdout).toBe('')
  })
  test('scorecard: the weeks and models of ledger-c', () => {
    const s = out(C).scorecard
    expect(Object.keys(s.weeks)).toEqual(['2026-W45', '2026-W46'])
    expect(s.weeks['2026-W45']).toEqual({ cards: 3, firstTry: 2, firstTryStrict: 1, rework: 1, usd: 4, choicesStated: 2, choicesMean: 1, linkedKnown: 2, linked: 1, fixCards: 0, escaped: 0, repaired: 2, merged: 2, brainUsd: 5, brainShare: 0.56 })
    expect(s.weeks['2026-W46']).toEqual({ cards: 2, firstTry: 2, firstTryStrict: 2, rework: 0, usd: 2, choicesStated: 1, choicesMean: 4, linkedKnown: 2, linked: 2, fixCards: 2, escaped: 2, repaired: 0, merged: 0, brainUsd: 1, brainShare: 0.33 })
    expect(Object.keys(s.models)).toEqual(['haiku', 'sonnet'])
    expect(s.models.sonnet).toEqual({ cards: 4, firstTry: 4, firstTryStrict: 3, rework: 0, usd: 5, choicesStated: 3, choicesMean: 2, repaired: 2 })
    expect(s.models.haiku).toEqual({ cards: 1, firstTry: 0, firstTryStrict: 0, rework: 1, usd: 1, choicesStated: 0, choicesMean: null, repaired: 0 })
  })
  test('scorecard: a ledger without the new fields reads zero on them, and its cards add up', () => {
    const s = out(A, B).scorecard
    const weeks = Object.values(s.weeks)
    expect(weeks.length > 0).toBe(true)
    for (const w of weeks) {
      expect({ choicesStated: w.choicesStated, choicesMean: w.choicesMean, linkedKnown: w.linkedKnown, fixCards: w.fixCards, escaped: w.escaped, repaired: w.repaired, brainUsd: w.brainUsd, brainShare: w.brainShare })
        .toEqual({ choicesStated: 0, choicesMean: null, linkedKnown: 0, fixCards: 0, escaped: 0, repaired: 0, brainUsd: null, brainShare: null })
    }
    // ALP-1, ALP-2, BET-7 and BET-8 each have a judged attempt 1
    expect(weeks.reduce((n, w) => n + w.cards, 0)).toBe(4)
  })
  test('--scorecard prints text, not JSON: a header, one line per week oldest first, then one per model', () => {
    const r = run('--scorecard', C)
    expect(r.status).toBe(0)
    let isJson = true
    try { JSON.parse(r.stdout) } catch { isJson = false }
    expect(isJson).toBe(false)
    const lines = r.stdout.split('\n')
    expect(lines.some(l => l.startsWith('2026-W45') && l.includes('2/3 67%'))).toBe(true)
    expect(lines.some(l => l.startsWith('2026-W46'))).toBe(true)
    expect(lines.findIndex(l => l.startsWith('2026-W45'))).toBeLessThan(lines.findIndex(l => l.startsWith('2026-W46')))
    expect(lines.some(l => l.trim().split(/\s+/)[0] === 'sonnet')).toBe(true)
    expect(lines.some(l => l.trim().split(/\s+/)[0] === 'haiku')).toBe(true)
    expect(r.stdout.includes('T-1')).toBe(false)
  })
  test('scorecard brains and contexts: old ledgers have none', () => {
    for (const files of [[A], [A, B], [A, B, C], [D]]) {
      const s = out(...files).scorecard
      expect(s.brains).toEqual({})
      expect(s.contexts).toEqual({})
    }
    for (const w of Object.values(out(A, B).scorecard.weeks)) expect(w.repaired).toBe(0)
  })
  test('scorecard: the weeks and models of ledger-e', () => {
    const s = out(E).scorecard
    expect(Object.keys(s.weeks)).toEqual(['2026-W46', '2026-W47'])
    expect(s.weeks['2026-W46']).toEqual({ cards: 5, firstTry: 4, firstTryStrict: 3, rework: 1, usd: 7, choicesStated: 3, choicesMean: 1.33, linkedKnown: 3, linked: 2, fixCards: 1, escaped: 1, repaired: 1, merged: 1, brainUsd: 23.5, brainShare: 0.77 })
    expect(s.weeks['2026-W47']).toEqual({ cards: 0, firstTry: 0, firstTryStrict: 0, rework: 0, usd: 0, choicesStated: 0, choicesMean: null, linkedKnown: 0, linked: 0, fixCards: 0, escaped: 0, repaired: 0, merged: 1, brainUsd: 1, brainShare: 1 })
    expect(s.models.sonnet).toEqual({ cards: 5, firstTry: 4, firstTryStrict: 3, rework: 1, usd: 7, choicesStated: 3, choicesMean: 1.33, repaired: 1 })
  })
  test('scorecard brains: the pairs of ledger-e', () => {
    const b = out(E).scorecard.brains
    expect(Object.keys(b)).toEqual(['fable-5.2/high', 'opus-5.5/medium'])
    expect(b['opus-5.5/medium']).toEqual({ sessions: 2, brainUsd: 7, turns: 13, steps: 27, usdPerStep: 0.2593, ctxPerStep: 112963, compactions: 0, cards: 2, firstTry: 1, firstTryStrict: 1, rework: 1, choicesMean: 1, grants: 0, workerUsd: 3, repaired: 1, brainUsdPerCard: 3.25, brainUsdMedian: 3, stepsPerCard: 12.5, callCards: 0, callsPerCard: null, brainShare: 0.68 })
    expect(b['fable-5.2/high']).toEqual({ sessions: 1, brainUsd: 5.5, turns: 5, steps: 11, usdPerStep: 0.5, ctxPerStep: 250000, compactions: 1, cards: 1, firstTry: 1, firstTryStrict: 0, rework: 0, choicesMean: 3, grants: 1, workerUsd: 1, repaired: 0, brainUsdPerCard: 6, brainUsdMedian: 6, stepsPerCard: 13, callCards: 0, callsPerCard: null, brainShare: 0.86 })
  })
  test('scorecard contexts: the buckets of ledger-e', () => {
    const c = out(E).scorecard.contexts
    expect(Object.keys(c)).toEqual(['50-100k', '100-150k', '200-250k'])
    expect(c['50-100k']).toEqual({ cards: 1, firstTry: 0, firstTryStrict: 0, rework: 1, repaired: 0, brainUsdPerCard: 3, stepsPerCard: 9 })
    expect(c['100-150k']).toEqual({ cards: 1, firstTry: 1, firstTryStrict: 1, rework: 0, repaired: 1, brainUsdPerCard: 3.5, stepsPerCard: 16 })
    expect(c['200-250k']).toEqual({ cards: 1, firstTry: 1, firstTryStrict: 0, rework: 0, repaired: 0, brainUsdPerCard: 6, stepsPerCard: 13 })
  })
  test('--scorecard over ledger-e has a brains block and a contexts block with no task id', () => {
    const r = run('--scorecard', E)
    expect(r.status).toBe(0)
    const lines = r.stdout.split('\n')
    expect(lines.some(l => l.startsWith('fable-5.2/high') && l.includes('1/1 100%'))).toBe(true)
    expect(lines.some(l => l.startsWith('opus-5.5/medium') && l.includes('1/2 50%') && l.includes('113k'))).toBe(true)
    expect(lines.some(l => l.startsWith('200-250k'))).toBe(true)
    expect(r.stdout.includes('E-1')).toBe(false)
  })
  test('--scorecard over ledger-a prints no brains block', () => {
    const r = run('--scorecard', A)
    expect(r.status).toBe(0)
    expect(r.stdout.includes('sessions')).toBe(false)
    expect(r.stdout.includes('@')).toBe(false)
  })
  test('--scorecard over an empty ledger prints no judged attempts', () => {
    const r = run('--scorecard', '/dev/null')
    expect(r.status).toBe(0)
    expect(r.stdout).toBe('no judged attempts\n')
  })
  test('an unknown -- argument exits 2 with the usage line on stderr', () => {
    const r = run('--nope', C)
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('usage: node bin/evidence.mjs [--scorecard [--by-repo] [--from <YYYY-MM-DD>] [--to <YYYY-MM-DD>]] (<ledger.jsonl>... | --all <folder>)')
    expect(r.stdout).toBe('')
  })
  test('MOD-531 reminders: driveWarn in ledger-g is raised 3, followed 1, not followed 1, with no note; the second outcome and the unknown rid are ignored', () => {
    const rem = out(G).scorecard.reminders
    expect(rem.driveWarn).toEqual({ raised: 3, followed: 1, notFollowed: 1, rate: 0.5 })
    expect('note' in rem.driveWarn).toBe(false)
  })
  test('MOD-531 reminders: 50 outcomes under a third is review; 50 raises with fewer than 50 outcomes has no note', () => {
    const rem = out(G).scorecard.reminders
    expect(rem.landNudge).toEqual({ raised: 52, followed: 10, notFollowed: 40, rate: 0.2, note: 'review' })
    expect(rem.parentNudge).toEqual({ raised: 50, followed: 5, notFollowed: 15, rate: 0.25 })
    expect('note' in rem.parentNudge).toBe(false)
  })
  test('MOD-531 reminders: a raise with no outcome has rate null and no note; freshSession and advisorCue are raised only, and advisor-cue rows are raises of advisorCue', () => {
    const rem = out(G).scorecard.reminders
    expect(rem.readyFallback).toEqual({ raised: 2, followed: 0, notFollowed: 0, rate: null })
    expect('note' in rem.readyFallback).toBe(false)
    expect(rem.freshSession).toEqual({ raised: 1, followed: 0, notFollowed: 0, rate: null, note: 'raised only' })
    expect(rem.advisorCue).toEqual({ raised: 2, followed: 0, notFollowed: 0, rate: null, note: 'raised only' })
  })
  test('MOD-531 reminders: a ledger with no reminder rows has an empty reminders object', () => {
    expect(out(C).scorecard.reminders).toEqual({})
    expect(out(A, B).scorecard.reminders).toEqual({})
  })
  test('MOD-531 reminders: --scorecard prints a reminder block after the others, most raised first, ties by name', () => {
    const lines = run('--scorecard', G).stdout.split('\n')
    const at = lines.findIndex(l => l.startsWith('reminder '))
    expect(at > 0).toBe(true)
    expect(lines[at - 1]).toBe('')
    expect(lines.slice(at, at + 7)).toEqual([
      'reminder       raised  followed  not  rate         note',
      'landNudge          52        10   40   20%       review',
      'parentNudge        50         5   15   25%',
      'driveWarn           3         1    1   50%',
      'advisorCue          2         -    -     -  raised only',
      'readyFallback       2         0    0     -',
      'freshSession        1         -    -     -  raised only',
    ])
  })
  test('MOD-531 reminders: a ledger with no reminder rows prints the same text as before the block', () => {
    expect(run('--scorecard', C).stdout).toBe([
      'scorecard, ISO weeks in UTC',
      '    week  cards   1st try  strict  rework  choices  linked  escaped  repaired  brain   usd',
      '2026-W45      3   2/3 67%     33%       1     1.00     1/2        0         2    56%  4.00',
      '2026-W46      2  2/2 100%    100%       0     4.00     2/2        2         0    33%  2.00',
      '',
      '   haiku      1    0/1 0%      0%       1        -       -        -         0      -  1.00',
      '  sonnet      4  4/4 100%     75%       0     2.00       -        -         2      -  5.00',
      '',
    ].join('\n'))
  })
  test('MOD-531 reminders: the text and JSON hold no task, session or rid from the reminder rows', () => {
    const json = run(G).stdout
    const text = run('--scorecard', G).stdout
    for (const id of ['T-1', 's1', 'dw-1', 'ln-1', 'pn-1', 'rf-1', 'fs-1']) {
      expect(json.includes(id)).toBe(false)
      expect(text.includes(id)).toBe(false)
    }
  })
})
