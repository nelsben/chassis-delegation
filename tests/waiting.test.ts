import { expect, describe } from 'claude-code/testing'
import { test, world, sessionStart, mainTurn, composeInput, ROOT, NOW, type RunAnswer, type World } from './harness'

// MOD-556 (#825): the state section counts passed cards that have no closing record, and /delegation waiting lists them, whichever session ran them.
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const SWEEP_MS = 15 * 60_000
const sha = (n: number) => n.toString(16).padStart(40, 'a')
const delegationCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never

/** A verdict row of an attempt that passed, written under a session that has ended; its verdict is ten minutes old unless a test says otherwise. */
const judged = (task: string, over: Record<string, unknown> = {}) => ({ task, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', next: 'accept', at: NOW - 700_000, verdictAt: NOW - 600_000, sha: sha(1), baseSha: 'b'.repeat(40), root: ROOT, sessionId: 'ended-session', ...over })
const ledgerText = (rows: Record<string, unknown>[]) => rows.map(r => JSON.stringify(r)).join('\n') + '\n'
const ledgerOf = (w: World) => (w.files.get(LEDGER) ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
/** git answered from memory: no sha is on the target, so nothing lands. */
const notLanded = (argv: string[]): RunAnswer | undefined => {
  if (argv[0] !== 'git') return undefined
  const sub = argv.slice(3)
  if (sub[0] === 'merge-base' && sub[1] === '--is-ancestor') return { exitCode: 1, stdout: '' }
  if (sub[0] === 'log' && sub.includes('--cherry-mark')) return { exitCode: 0, stdout: '' }
  if (sub[0] === 'ls-tree') return { exitCode: 0, stdout: '' }
  if (sub[0] === 'show') return { exitCode: 128, stdout: '' }
  if (sub[0] === 'log' && sub.includes('--format=%H')) return { exitCode: 0, stdout: '' }
  return undefined
}
const stateOf = async ($: { prompt: { compose: (e: never) => Promise<{ sections: readonly { id: string; text: string }[] }> } }) =>
  (await $.prompt.compose(composeInput(['Agent']))).sections.find(s => s.id === 'chassis-delegation:state')?.text ?? ''

describe('MOD-556: the waiting list', () => {
  test('(a) a passed task of an ended session: the state section counts it, and /delegation waiting lists it as not this session', async ($, on) => {
    world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: notLanded })
    await $.session.start(sessionStart)
    expect(await stateOf($)).toContain('- waiting: 1 passed with no closing record, oldest 10 min')
    const text = String((await $.command.run(delegationCmd('waiting'))).text)
    expect(text.split('\n')).toEqual(['waiting: 1 passed with no closing record', `T-1 · 10 min · here · ${sha(1).slice(0, 7)} · not this session`])
  })

  test('(b) a passed task that also has an accept row: no waiting line in the state section, and /delegation waiting says none', async ($, on) => {
    world(on, { files: { [LEDGER]: ledgerText([judged('T-1'), { kind: 'accept', task: 'T-1', subtask: 'main', attempt: 1, how: 'accepted', at: NOW - 400_000 }]) }, run: notLanded })
    await $.session.start(sessionStart)
    expect(await stateOf($)).not.toContain('waiting:')
    expect(String((await $.command.run(delegationCmd('waiting'))).text)).toBe('waiting: none')
  })

  test('(c) after a sweep has looked at two passed tasks, /delegation waiting shows when on both lines, and writes no accept row', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1', { sha: sha(1) }), judged('T-2', { sha: sha(2), verdictAt: NOW - 500_000 })]) }, run: notLanded })
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn())
    await w.clock.advance(SWEEP_MS)
    await w.clock.settle()
    const lines = String((await $.command.run(delegationCmd('waiting'))).text).split('\n')
    expect(lines).toHaveLength(3)
    expect(lines[0]).toBe('waiting: 2 passed with no closing record')
    for (const line of lines.slice(1)) {
      expect(line).toMatch(/ · looked (just now|\d+ min ago)$/)
      expect(line).not.toContain('not this session')
    }
    expect(ledgerOf(w).filter(r => r.kind === 'accept')).toHaveLength(0)
  })
})
