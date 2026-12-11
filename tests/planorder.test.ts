// MOD-632: the card tool writes a card for a plan item with an after list blocked on the cards of the items it waits for.
import { expect, describe } from 'claude-code/testing'
import { test, world, sessionStart, ROOT, SCRATCH } from './harness'

const TOOL = 'mcp__chassis-delegation__card'
const CARD_FOLDER = `${ROOT}/agents/tasks`
const PLANS = `${ROOT}/.delegation/plans`
const resultText = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
const GIT_CFG = `${ROOT}/.git/config`
const given = { title: 'Write on quit', why: 'Quit loses the file.', doneWhen: ['quit saves'], scope: ['src/quit/**'], redTest: 'npm test', issue: 21 }
const planOf = (filed = true) => JSON.stringify({
  version: 2,
  items: [
    { type: 'task', title: 'Save format', key: 'save-format', paths: ['src/save/**'], ...(filed ? { issue: 20 } : {}) },
    { type: 'task', title: 'Write on quit', key: 'write-on-quit', paths: ['src/quit/**'], issue: 21, after: ['save-format'] },
  ],
})
const boardCard = (status: string) => ['---', 'id: OPS-9', 'title: Save format', 'domain: backend', 'tier: standard', `status: ${status}`, 'issue: 20', 'scope: [src/save/**]', 'forbid: [x/**]', 'red_test: none', 'gate: G2', 'budget: 3-attempts', '---', '## Why', 'Format.', ''].join('\n')
const viewOf = (state: string) => (argv: string[]) => {
  if (argv[0] !== 'gh' || argv[1] !== 'issue' || argv[2] !== 'view') return undefined
  return { exitCode: 0, stdout: JSON.stringify({ number: Number(argv[3]), title: 'T', state }) }
}
const written = (w: { files: Map<string, string> }): string => [...w.files].find(([k]) => k.startsWith(`${CARD_FOLDER}/`) && k.endsWith('-write-on-quit.md'))?.[1] ?? ''
const setup = (on: never, opts: { board?: string; state?: string; plan?: string }) => {
  const files: Record<string, string> = {
    [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: { test: 'npm test' } }),
    [GIT_CFG]: '[remote "origin"]\n\turl = https://github.com/acme/widgets.git\n',
    [`${PLANS}/save.json`]: opts.plan ?? planOf(),
  }
  const dirs: Record<string, string[]> = { [CARD_FOLDER]: ['README.md'], [PLANS]: ['save.json'] }
  if (opts.board !== undefined) {
    files[`${CARD_FOLDER}/OPS-9-save-format.md`] = boardCard(opts.board)
    dirs[CARD_FOLDER] = ['README.md', 'OPS-9-save-format.md']
  }
  return world(on, { files, dirs, store: { 'delegation.agentTypes': ['general-purpose'] }, run: viewOf(opts.state ?? 'OPEN') as never })
}

describe('MOD-632: a plan item with an after list', () => {
  test('a queued card for the waited-on issue blocks the new card', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = setup(on as never, { board: 'queued' })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))
    const text = written(w)
    expect(text).toContain('status: blocked')
    expect(text).toContain('blocked_by: [OPS-9]')
    expect(out).toContain('note: the plan .delegation/plans/save.json orders this item after #20 "Save format"')
  })

  test('a merged card for the waited-on issue is not a blocker', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = setup(on as never, { board: 'merged' })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))
    expect(written(w)).toContain('status: queued')
    expect(out).toContain('note: blockedBy OPS-9 already merged; not a blocker')
  })

  test('no card for the waited-on issue, which is open: refused and nothing is written', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = setup(on as never, { state: 'OPEN' })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))
    expect(out).toBe('card refused: this item waits on #20 "Save format", which has no card yet; cut that card first')
    expect(written(w)).toBe('')
  })

  test('no card for the waited-on issue, which is closed: written queued', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = setup(on as never, { state: 'CLOSED' })
    await $.session.start(sessionStart)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never)
    expect(written(w)).toContain('status: queued')
  })

  test('a waited-on item the file holds no issue for refuses the card', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = setup(on as never, { plan: planOf(false) })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))
    expect(out).toBe('card refused: this item waits on "Save format", which is not filed yet; file the plan first (/delegation tree import .delegation/plans/save.json --dry-run)')
    expect(written(w)).toBe('')
  })

  test('a caller blockedBy for the same issue names the blocker once', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = setup(on as never, { board: 'queued' })
    await $.session.start(sessionStart)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given, blockedBy: ['#20'] } as never)
    expect(written(w)).toContain('blocked_by: [OPS-9]\n')
  })
})
