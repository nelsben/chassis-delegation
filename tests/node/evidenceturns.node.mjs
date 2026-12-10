// MOD-618: the scorecard's block of the brain's dollars, turns and dollars per turn, with an optional window of UTC days.
import { test, expect, describe } from './kit.mjs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = rel => fileURLToPath(new URL(rel, import.meta.url))
const script = here('../../bin/evidence.mjs')
const H = here('../fixtures/evidence/ledger-h.jsonl')
const E = here('../fixtures/evidence/ledger-e.jsonl')
const run = (...args) => spawnSync(process.execPath, ['--no-warnings', script, ...args], { encoding: 'utf8' })
const FIRST = 'brain turns are counted only in sessions that wrote a ledger row; a session that only talked is not here'
const USAGE = 'usage: node bin/evidence.mjs [--scorecard [--by-repo] [--from <YYYY-MM-DD>] [--to <YYYY-MM-DD>]] (<ledger.jsonl>... | --all <folder>)\n'
// the block's lines after its first line, as cells; null when the block is not printed
const block = stdout => {
  const lines = stdout.split('\n')
  const at = lines.indexOf(FIRST)
  if (at < 0) return null
  const rows = []
  for (let i = at + 1; i < lines.length && lines[i] !== ''; i++) rows.push(lines[i].trim().split(/\s+/))
  return rows
}
const HEAD = ['repo', 'pair', 'brain', '$', 'turns', '$/turn']

describe('MOD-618 brain dollars per turn', () => {
  test('no flags: each pair of each repo prints its dollars, turns and dollars per turn', () => {
    const r = run('--scorecard', H)
    expect(r.status).toBe(0)
    expect(block(r.stdout)).toEqual([HEAD, ['A', 'fable-5.2/high', '5.00', '4', '1.25'], ['A', 'opus-5.5/medium', '11.00', '14', '0.79']])
    expect(r.stdout.split('\n').slice(r.stdout.split('\n').indexOf(FIRST) - 1)[0]).toBe('')
  })
  test('--from and --to leave out a session whose stamps are all outside the window', () => {
    const r = run('--scorecard', H, '--from', '2026-11-12')
    expect(block(r.stdout)).toEqual([HEAD, ['A', 'fable-5.2/high', '1.00', '1', '1.00'], ['A', 'opus-5.5/medium', '1.00', '1', '1.00']])
  })
  test('a session with a stamp before the window is measured from the last stamp before it', () => {
    const r = run('--scorecard', '--from', '2026-11-11', '--to', '2026-11-12', H)
    expect(block(r.stdout)).toEqual([HEAD, ['A', 'fable-5.2/high', '3.00', '3', '1.00'], ['A', 'opus-5.5/medium', '9.00', '11', '0.82']])
  })
  test('with no stamp before the window the first stamp inside is the base', () => {
    const r = run('--scorecard', '--from', '2026-11-09', '--to', '2026-11-11', H)
    expect(block(r.stdout)).toEqual([HEAD, ['A', 'fable-5.2/high', '4.00', '3', '1.33'], ['A', 'opus-5.5/medium', '10.00', '13', '0.77']])
  })
  test('the one-stamp session gives no line and adds nothing to a sum', () => {
    // its only stamp is 50 dollars and 50 turns; no sum above holds them
    for (const args of [[], ['--from', '2026-11-11', '--to', '2026-11-11']]) {
      const rows = block(run('--scorecard', H, ...args).stdout)
      for (const row of rows.slice(1)) expect(Number(row[2]) < 50).toBe(true)
    }
  })
  test('both ends are inside: a stamp at 00:00:00.000 and one at 23:59:59.999 UTC count', () => {
    // the last session starts at 2026-11-10T00:00:00.000Z and ends at 2026-11-11T23:59:59.999Z: 5 dollars, 6 turns
    const rows = block(run('--scorecard', H, '--from', '2026-11-10', '--to', '2026-11-11').stdout)
    expect(rows).toEqual([HEAD, ['A', 'fable-5.2/high', '4.00', '3', '1.33'], ['A', 'opus-5.5/medium', '10.00', '13', '0.77']])
    // a window of only the later day: the same session is measured from its earlier stamp
    const later = block(run('--scorecard', H, '--from', '2026-11-11', '--to', '2026-11-11').stdout)
    expect(later).toEqual([HEAD, ['A', 'fable-5.2/high', '2.00', '2', '1.00'], ['A', 'opus-5.5/medium', '8.00', '10', '0.80']])
  })
  test('each usage error prints the usage line and exits 2', () => {
    const bad = [
      ['--from', '2026-11-10', H],
      ['--to', '2026-11-10', H],
      ['--scorecard', '--from', H],
      ['--scorecard', H, '--from'],
      ['--scorecard', '--from', '--to', '2026-11-10', H],
      ['--scorecard', '--from', '2026-11-10', '--from', '2026-11-11', H],
      ['--scorecard', '--to', '2026-11-10', '--to', '2026-11-11', H],
      ['--scorecard', '--from', '2026-1-10', H],
      ['--scorecard', '--from', '2026-02-30', H],
      ['--scorecard', '--to', 'tomorrow', H],
      ['--scorecard', '--from', '2026-11-12', '--to', '2026-11-11', H],
    ]
    for (const args of bad) {
      const r = run(...args)
      expect(r.status).toBe(2)
      expect(r.stderr).toBe(USAGE)
      expect(r.stdout).toBe('')
    }
  })
  test('flags given and nothing inside: the first line and the no-stamps line', () => {
    const r = run('--scorecard', H, '--to', '2026-11-01')
    expect(r.status).toBe(0)
    expect(r.stdout.endsWith(`\n${FIRST}\nno brain stamps in the window\n`)).toBe(true)
    // a window that holds only one stamp of each session is the same
    expect(run('--scorecard', H, '--from', '2026-11-09', '--to', '2026-11-09').stdout.endsWith('no brain stamps in the window\n')).toBe(true)
  })
  test('two ledgers: lines for A and for B, and with --by-repo the block comes before brain by repo', () => {
    const r = run('--scorecard', '--by-repo', H, E)
    const rows = block(r.stdout)
    expect(rows.map(x => x[0]).slice(1)).toEqual(['A', 'A', 'B', 'B'])
    // B's opus/medium pair never moves after its first stamp, so both its sums are 0 and it has no line
    expect(rows.slice(1).map(x => x[1])).toEqual(['fable-5.2/high', 'opus-5.5/medium', 'fable-5.2/high', 'opus-5.5/medium'])
    expect(r.stdout.indexOf(FIRST)).toBeLessThan(r.stdout.indexOf('brain by repo'))
  })
  test('the JSON summary has the same top-level keys and no new key under scorecard', () => {
    const j = JSON.parse(run(H).stdout)
    expect(Object.keys(j).sort()).toEqual(['attempts', 'days', 'firstAttempt', 'repos', 'scorecard', 'skippedLines', 'tiers', 'totals', 'verdicts', 'window'])
    expect(Object.keys(j.scorecard).sort()).toEqual(['brains', 'contexts', 'models', 'reminders', 'weeks'])
  })
})
