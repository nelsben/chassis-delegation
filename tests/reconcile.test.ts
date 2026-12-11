// MOD-288: /delegation tree reconcile <n> [--confirm]: the dry run prints the close line and runs no close; confirm runs exactly the done-elsewhere closes.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, ROOT } from './harness'

const CARDS = `${ROOT}/docs/cards`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const gitCfg = (url: string) => ({ [`${ROOT}/.git/config`]: `[remote "origin"]\n\turl = ${url}\n` })
const card = (id: string, status: string, scope: string, issue?: number, parent?: number) => ['---', `id: ${id}`, ...(issue !== undefined ? [`issue: ${issue}`] : []), ...(parent !== undefined ? [`parent: ${parent}`] : []), `title: Card ${id}`, 'domain: mod', 'tier: standard', `status: ${status}`, `scope: [${scope}]`, 'gate: node', '---', '## Done when', '', '- It works.', ''].join('\n')
const PARENT = JSON.stringify({
  number: 50,
  title: 'Export rework',
  state: 'OPEN',
  labels: [{ name: 'type:feature' }],
  body: '',
  subIssues: [
    { number: 51, title: 'Fix header', state: 'OPEN' },
    { number: 52, title: 'Closed story', state: 'CLOSED', subIssues: [{ number: 55, state: 'OPEN' }] },
    { number: 53, title: 'Unrelated', state: 'OPEN' },
  ],
})
const bodyOf = (n: number) => (n === 51 ? '```scope\nhooks/x.ts\n```' : '```scope\nsrc/else/**\n```')
const ghRun = async (argv: string[]) => {
  if (argv[0] === 'sleep') return { exitCode: 0, stdout: '' }
  if (argv[0] !== 'gh' || argv[1] === 'repo') return undefined
  if (argv[2] === 'view') {
    const n = Number(argv[3])
    return { exitCode: 0, stdout: n === 50 ? PARENT : JSON.stringify({ number: n, title: 't', state: 'OPEN', labels: [], body: bodyOf(n), subIssues: [] }) }
  }
  return { exitCode: 0, stdout: '' }
}
const setup = (on: any) =>
  world(on, {
    files: {
      [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards' }),
      [`${CARDS}/MOD-9-a.md`]: card('MOD-9', 'merged', 'hooks/x.ts', 51),
      [LEDGER]: `${JSON.stringify({ kind: 'merged', task: 'MOD-9', sha: 'abc1234', pr: 41, at: 1 })}\n`,
      ...gitCfg('https://github.com/o/r.git'),
    },
    dirs: { [CARDS]: ['MOD-9-a.md'] },
    run: ghRun,
  })
const text = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
const closes = (w: any) => w.runs.map((r: { argv: string[] }) => r.argv).filter((a: string[]) => a[0] === 'gh' && a[2] === 'close')

describe('MOD-288: tree reconcile', () => {
  test('the dry run prints the close line and runs no close', async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 50, reconcile: true } as never))
    expect(out).toContain('#51 Fix header — done in MOD-9 (#41)')
    expect(out).toContain("gh issue close 51 --repo o/r --comment 'done in MOD-9 (#41)'")
    expect(out).toContain('#52 Closed story — closed, 1 children open (#55)')
    expect(out).not.toContain('gh issue close 53') // MOD-446: a no-match row has no close line
    expect(closes(w)).toEqual([])
  })

  test('confirm runs exactly the done-elsewhere closes', async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    const out = String((await $.command.run({ command: 'delegation', args: 'tree reconcile 50 --confirm', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)).text)
    expect(closes(w)).toEqual([['gh', 'issue', 'close', '51', '--repo', 'o/r', '--comment', 'done in MOD-9 (#41)']])
    expect(out).toContain('closed #51')
  })
})

describe('MOD-340: a merged card with no ledger row', () => {
  const bare = (on: any) =>
    world(on, {
      files: {
        [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards' }),
        [`${CARDS}/MOD-9-a.md`]: card('MOD-9', 'merged', 'hooks/x.ts', 51),
        ...gitCfg('https://github.com/o/r.git'),
      },
      dirs: { [CARDS]: ['MOD-9-a.md'] },
      run: ghRun,
    })
  test('the dry run lists the sub-issue as done in the card', async ($, on) => {
    bare(on)
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 50, reconcile: true } as never))
    expect(out).toContain('#51 Fix header — done in MOD-9')
  })
  test('confirm closes it with done in <card id>', async ($, on) => {
    const w = bare(on)
    await $.session.start(sessionStart)
    await $.command.run({ command: 'delegation', args: 'tree reconcile 50 --confirm', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)
    expect(closes(w)).toEqual([['gh', 'issue', 'close', '51', '--repo', 'o/r', '--comment', 'done in MOD-9']])
  })
})

describe('MOD-361: a repo statusMap reads a card status as the mod word (tree reconcile)', () => {
  const doneCard = (on: any, statusMap?: Record<string, string>) =>
    world(on, {
      files: {
        [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards', ...(statusMap ? { statusMap } : {}) }),
        [`${CARDS}/MOD-9-a.md`]: card('MOD-9', 'done', 'hooks/x.ts', 51),
        ...gitCfg('https://github.com/o/r.git'),
      },
      dirs: { [CARDS]: ['MOD-9-a.md'] },
      run: ghRun,
    })
  test('without a map a done card is not a merged one: sub-issue 51 is listed in no done-elsewhere line', async ($, on) => {
    doneCard(on)
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 50, reconcile: true } as never))
    expect(out).not.toContain('#51 Fix header — done in MOD-9')
  })
  test('with statusMap done -> merged the card counts as merged and sub-issue 51 is done in MOD-9', async ($, on) => {
    doneCard(on, { done: 'merged' })
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 50, reconcile: true } as never))
    expect(out).toContain('#51 Fix header — done in MOD-9')
  })
})


describe('MOD-362: an open parent whose sub-issues are all closed', () => {
  // parent 60 has an open sub-issue 61 (its own two sub-issues closed) and a closed sub-issue 62
  const NODES = [{ number: 63, title: 'a', state: 'CLOSED' }, { number: 64, title: 'b', state: 'CLOSED' }]
  const parentView = (totalCount = 2) =>
    JSON.stringify({
      number: 60,
      title: 'Parent story',
      state: 'OPEN',
      labels: [],
      body: '',
      subIssues: { nodes: [{ number: 61, title: 'Open leaf parent', state: 'OPEN' }, { number: 62, title: 'Done leaf', state: 'CLOSED' }], totalCount },
    })
  let parentTotal = 2
  let ownTotal = 2
  let second: 'epic' | 'child' = 'epic' // MOD-541: how the root's second read (with `parent`) answers
  const build = (on: any, failOn?: number) => {
    parentTotal = 2
    ownTotal = 2
    second = 'epic'
    const w = world(on, {
      files: {
        [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards' }),
        ...gitCfg('https://github.com/o/r.git'),
      },
      run: async (argv: string[]) => {
        if (argv[0] === 'sleep') return { exitCode: 0, stdout: '' }
        if (argv[0] !== 'gh' || argv[1] === 'repo') return undefined
        if (argv[2] === 'view') {
          const n = Number(argv[3])
          if (n === 60 && argv.at(-1)!.endsWith(',parent')) return { exitCode: 0, stdout: JSON.stringify({ ...JSON.parse(parentView(parentTotal)), ...(second === 'child' ? { parent: { number: 5 } } : {}) }) }
          return { exitCode: 0, stdout: n === 60 ? parentView(parentTotal) : JSON.stringify({ number: n, title: 't', state: 'OPEN', labels: [], body: '', subIssues: { nodes: NODES, totalCount: ownTotal } }) }
        }
        if (argv[2] === 'close' && Number(argv[3]) === failOn) return { exitCode: 1, stdout: '', stderr: 'boom' }
        return { exitCode: 0, stdout: '' }
      },
    })
    return w
  }
  const confirm = async ($: any) => String((await $.command.run({ command: 'delegation', args: 'tree reconcile 60 --confirm', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)).text)
  test('the dry run prints both rows, the sub-issue live close line and the root two epic comment lines (MOD-541), and closes nothing', async ($, on) => {
    const w = build(on)
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 60, reconcile: true } as never))
    expect(out).toContain('#61 Open leaf parent — open, all 2 sub-issues closed')
    expect(out).toContain('#60 Parent story — open, all 2 sub-issues closed once the closes above run')
    expect(out).toContain("gh issue close 61 --repo o/r --comment 'all 2 sub-issues done'")
    expect(out).toContain("# epic #60: all 2 children closed; it closes on the owner's yes\n# gh issue close 60 --repo o/r --comment 'all 2 sub-issues done'")
    expect(out.split('\n').some(l => l.startsWith('gh issue close 60'))).toBe(false)
    expect(out).not.toContain('not planned')
    expect(closes(w)).toEqual([])
  })
  test('confirm closes the sub-issue, then the parent (its second read answers with a parent: not an epic)', async ($, on) => {
    const w = build(on)
    second = 'child'
    await $.session.start(sessionStart)
    const out = await confirm($)
    expect(closes(w)).toEqual([
      ['gh', 'issue', 'close', '61', '--repo', 'o/r', '--comment', 'all 2 sub-issues done'],
      ['gh', 'issue', 'close', '60', '--repo', 'o/r', '--comment', 'all 2 sub-issues done'],
    ])
    expect(out).toContain('closed #61')
    expect(out).toContain('closed #60')
    expect(w.runs.map((r: { argv: string[] }) => r.argv).filter((a: string[]) => a[2] === 'view' && a[3] === '60').map((a: string[]) => a.at(-1))).toEqual(['number,title,state,labels,body,subIssues,stateReason', 'number,title,state,labels,body,subIssues,parent'])
  })
  test('a failed sub-issue close leaves the parent untried and says so', async ($, on) => {
    const w = build(on, 61)
    await $.session.start(sessionStart)
    const out = await confirm($)
    expect(closes(w).map((a: string[]) => a[3])).toEqual(['61'])
    expect(out).toContain('close #61 failed: boom')
    expect(out).toContain('#60 left open: run again once its sub-issues are closed')
  })
  test('a sub-issue whose own list was cut short is no match, and nothing says open, all', async ($, on) => {
    build(on)
    ownTotal = 3
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 60, reconcile: true } as never))
    expect(out).toContain('#61 Open leaf parent — no match')
    expect(out).not.toContain('open, all')
  })
  test('a parent whose own list was cut short prints no parent row', async ($, on) => {
    build(on)
    parentTotal = 3
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 60, reconcile: true } as never))
    expect(out).toContain('#61 Open leaf parent — open, all 2 sub-issues closed')
    expect(out).not.toContain('#60 Parent story')
  })
})

// MOD-364: sub-issues 71 and 72 are named only as parent. 71 has one merged card under it (MOD-91); 72 has a merged card (MOD-92) and a queued one (MOD-93).
const PARENT80 = JSON.stringify({
  number: 80,
  title: 'Parent story',
  state: 'OPEN',
  labels: [],
  body: '',
  subIssues: { nodes: [{ number: 71, title: 'First', state: 'OPEN' }, { number: 72, title: 'Second', state: 'OPEN' }], totalCount: 2 },
})
const leaf364 = (n: number, title: string) => JSON.stringify({ number: n, title, state: 'OPEN', labels: [], body: '', subIssues: { nodes: [], totalCount: 0 } })
const run364 = async (argv: string[]) => {
  if (argv[0] === 'sleep') return { exitCode: 0, stdout: '' }
  if (argv[0] !== 'gh' || argv[1] === 'repo') return undefined
  if (argv[2] === 'view') {
    const n = Number(argv[3])
    return { exitCode: 0, stdout: n === 80 ? PARENT80 : leaf364(n, n === 71 ? 'First' : 'Second') }
  }
  return { exitCode: 0, stdout: '' }
}
const setup364 = (on: any) =>
  world(on, {
    files: {
      [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards' }),
      [`${CARDS}/MOD-91-a.md`]: card('MOD-91', 'merged', 'hooks/x.ts', undefined, 71),
      [`${CARDS}/MOD-92-a.md`]: card('MOD-92', 'merged', 'hooks/y.ts', undefined, 72),
      [`${CARDS}/MOD-93-a.md`]: card('MOD-93', 'queued', 'hooks/z.ts', undefined, 72),
      ...gitCfg('https://github.com/o/r.git'),
    },
    dirs: { [CARDS]: ['MOD-91-a.md', 'MOD-92-a.md', 'MOD-93-a.md'] },
    run: run364,
  })
const confirmArgs = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } })

describe('MOD-364: a sub-issue that cards name only as parent', () => {
  test('the dry run prints the cardsDone row and its commented close, the openCards row, no live close, no parent row, and views no 72', async ($, on) => {
    const w = setup364(on)
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 80, reconcile: true } as never))
    expect(out).toContain('#71 First — 1 merged card under it, none open (MOD-91): check its done-when, then close it by number')
    expect(out).toContain("# gh issue close 71 --repo o/r --comment 'done in MOD-91'")
    expect(out).toContain('#72 Second — 1 card under it still open (MOD-93)')
    expect(out.split('\n').some(l => l.startsWith('gh issue close'))).toBe(false)
    expect(out.split('\n').some(l => l.startsWith('#80 '))).toBe(false)
    expect(w.runs.map((r: { argv: string[] }) => r.argv).some((a: string[]) => a[0] === 'gh' && a[2] === 'view' && a[3] === '72')).toBe(false)
    expect(closes(w)).toEqual([])
  })

  test('MOD-559: with the queued card reading set-aside instead, the dry run has no still open line for that sub-issue', async ($, on) => {
    world(on, {
      files: {
        [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards' }),
        [`${CARDS}/MOD-91-a.md`]: card('MOD-91', 'merged', 'hooks/x.ts', undefined, 71),
        [`${CARDS}/MOD-92-a.md`]: card('MOD-92', 'merged', 'hooks/y.ts', undefined, 72),
        [`${CARDS}/MOD-93-a.md`]: card('MOD-93', 'set-aside', 'hooks/z.ts', undefined, 72),
        ...gitCfg('https://github.com/o/r.git'),
      },
      dirs: { [CARDS]: ['MOD-91-a.md', 'MOD-92-a.md', 'MOD-93-a.md'] },
      run: run364,
    })
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 80, reconcile: true } as never))
    expect(out).not.toContain('still open')
    expect(out).not.toContain('MOD-93')
  })

  test('a bare confirm runs no close and prints the left-for-you line with --only 71', async ($, on) => {
    const w = setup364(on)
    await $.session.start(sessionStart)
    const out = String((await $.command.run(confirmArgs('tree reconcile 80 --confirm') as never)).text)
    expect(closes(w)).toEqual([])
    expect(out).toContain('1 with merged cards under it left for you: /delegation tree reconcile 80 --confirm --only 71')
  })

  test('confirm --only 71 runs one close of 71 with the comment done in MOD-91 and prints closed #71', async ($, on) => {
    const w = setup364(on)
    await $.session.start(sessionStart)
    const out = String((await $.command.run(confirmArgs('tree reconcile 80 --confirm --only 71') as never)).text)
    expect(closes(w)).toEqual([['gh', 'issue', 'close', '71', '--repo', 'o/r', '--comment', 'done in MOD-91']])
    expect(out).toContain('closed #71')
  })

  test('confirm --only 72,99 runs no close and names both numbers as no proposal', async ($, on) => {
    const w = setup364(on)
    await $.session.start(sessionStart)
    const out = String((await $.command.run(confirmArgs('tree reconcile 80 --confirm --only 72,99') as never)).text)
    expect(closes(w)).toEqual([])
    expect(out).toContain('#72: not a proposal of this run, nothing closed')
    expect(out).toContain('#99: not a proposal of this run, nothing closed')
  })

  test('the tree tool with reconcile, confirm and only [71] runs the same one close', async ($, on) => {
    const w = setup364(on)
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 80, reconcile: true, confirm: true, only: [71] } as never))
    expect(closes(w)).toEqual([['gh', 'issue', 'close', '71', '--repo', 'o/r', '--comment', 'done in MOD-91']])
    expect(out).toContain('closed #71')
  })
})

// MOD-446: a sub-issue reopened by hand (GitHub's stateReason REOPENED) is listed as reopened and never closed.
const REOPENED_PARENT = JSON.stringify({ number: 50, title: 'Export rework', state: 'OPEN', labels: [], body: '', subIssues: [{ number: 51, title: 'Fix header', state: 'OPEN' }] })
const reopenedRun = async (argv: string[]) => {
  if (argv[0] === 'sleep') return { exitCode: 0, stdout: '' }
  if (argv[0] !== 'gh' || argv[1] === 'repo') return undefined
  if (argv[2] === 'view') {
    const n = Number(argv[3])
    if (n === 50) return { exitCode: 0, stdout: REOPENED_PARENT }
    return { exitCode: 0, stdout: JSON.stringify({ number: n, title: 'Fix header', state: 'OPEN', labels: [], body: '```scope\nhooks/y.ts\n```', subIssues: [{ number: 58, state: 'CLOSED' }], stateReason: 'REOPENED' }) }
  }
  return { exitCode: 0, stdout: '' }
}
describe('MOD-446: a sub-issue reopened by hand', () => {
  const reopenedWorld = (on: any) =>
    world(on, {
      files: {
        [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards' }),
        ...gitCfg('https://github.com/o/r.git'),
      },
      dirs: { [CARDS]: [] },
      run: reopenedRun,
    })
  test('the dry run shows the reopened row and no close line for it', async ($, on) => {
    reopenedWorld(on)
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 50, reconcile: true } as never))
    expect(out).toContain('#51 Fix header — reopened by hand, left open (all 1 sub-issues closed)')
    expect(out).not.toContain('gh issue close 51')
  })
  test('confirm does not close it', async ($, on) => {
    const w = reopenedWorld(on)
    await $.session.start(sessionStart)
    await $.command.run({ command: 'delegation', args: 'tree reconcile 50 --confirm', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)
    expect(closes(w)).toEqual([])
  })
})

// MOD-541: tree reconcile never closes an epic: the root's close is two comment lines for a person to run.
describe('MOD-541: an epic root is never closed by reconcile', () => {
  const EPIC_LINE = "# epic #60: all 2 children closed; it closes on the owner's yes"
  const CLOSE_LINE = "# gh issue close 60 --repo o/r --comment 'all 2 sub-issues done'"
  const SECOND = 'number,title,state,labels,body,subIssues,parent'
  type Opts = { labels?: { name: string }[]; second?: 'epic' | 'child' | 'fail'; openLeaf?: boolean }
  const build = (on: any, o: Opts = {}) =>
    world(on, {
      files: {
        [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards' }),
        ...gitCfg('https://github.com/o/r.git'),
      },
      run: async (argv: string[]) => {
        if (argv[0] === 'sleep') return { exitCode: 0, stdout: '' }
        if (argv[0] !== 'gh' || argv[1] === 'repo') return undefined
        if (argv[2] === 'view') {
          const n = Number(argv[3])
          if (n !== 60) return { exitCode: 0, stdout: JSON.stringify({ number: n, title: 'Leaf', state: 'OPEN', labels: [], body: '', subIssues: { nodes: [{ number: 63, title: 'a', state: 'CLOSED' }], totalCount: 1 } }) }
          const nodes = o.openLeaf ? [{ number: 61, title: 'Open leaf', state: 'OPEN' }, { number: 62, title: 'Done leaf', state: 'CLOSED' }] : [{ number: 62, title: 'Done leaf', state: 'CLOSED' }, { number: 64, title: 'Done too', state: 'CLOSED' }]
          const view = { number: 60, title: 'Parent story', state: 'OPEN', labels: o.labels ?? [], body: '', subIssues: { nodes, totalCount: 2 } }
          if (argv.at(-1) === SECOND) {
            if (o.second === 'fail') return { exitCode: 1, stdout: '', stderr: 'boom' }
            return { exitCode: 0, stdout: JSON.stringify({ ...view, ...(o.second === 'child' ? { parent: { number: 5 } } : {}) }) }
          }
          return { exitCode: 0, stdout: JSON.stringify(view) }
        }
        return { exitCode: 0, stdout: '' }
      },
    })
  const rootViews = (w: any) => w.runs.map((r: { argv: string[] }) => r.argv).filter((a: string[]) => a[0] === 'gh' && a[2] === 'view' && a[3] === '60')
  const confirm = async ($: any, args = 'tree reconcile 60 --confirm') => String((await $.command.run(confirmArgs(args) as never)).text)
  const EPIC = [{ name: 'type:epic' }]

  test('confirm on a root with the type:epic label: no close of it, the two comment lines, and no second view', async ($, on) => {
    const w = build(on, { labels: EPIC })
    await $.session.start(sessionStart)
    const out = await confirm($)
    expect(closes(w)).toEqual([])
    expect(out).toContain(`${EPIC_LINE}\n${CLOSE_LINE}`)
    expect(rootViews(w).length).toBe(1)
  })
  test('an unlabelled root with sub-issues is read once more with parent; with no parent it is not closed and the comment lines print', async ($, on) => {
    const w = build(on, { second: 'epic' })
    await $.session.start(sessionStart)
    const out = await confirm($)
    expect(closes(w)).toEqual([])
    expect(out).toContain(`${EPIC_LINE}\n${CLOSE_LINE}`)
    expect(rootViews(w).map((a: string[]) => a.at(-1))).toEqual(['number,title,state,labels,body,subIssues,stateReason', SECOND])
  })
  test('with a parent the second read says not an epic: the root is closed as today', async ($, on) => {
    const w = build(on, { second: 'child' })
    await $.session.start(sessionStart)
    const out = await confirm($)
    expect(closes(w)).toEqual([['gh', 'issue', 'close', '60', '--repo', 'o/r', '--comment', 'all 2 sub-issues done']])
    expect(out).toContain('closed #60')
    expect(out).not.toContain('# epic')
  })
  test('a second read that fails counts as an epic: the root is not closed', async ($, on) => {
    const w = build(on, { second: 'fail' })
    await $.session.start(sessionStart)
    const out = await confirm($)
    expect(closes(w)).toEqual([])
    expect(out).toContain(`${EPIC_LINE}\n${CLOSE_LINE}`)
  })
  test('confirm --only 60 on an epic: no close call for it', async ($, on) => {
    const w = build(on, { labels: EPIC })
    await $.session.start(sessionStart)
    const out = await confirm($, 'tree reconcile 60 --confirm --only 60')
    expect(closes(w)).toEqual([])
    expect(out).toContain(`${EPIC_LINE}\n${CLOSE_LINE}`)
  })
  test('a close below the epic runs as today; the epic itself is left, with its two lines', async ($, on) => {
    const w = build(on, { labels: EPIC, openLeaf: true })
    await $.session.start(sessionStart)
    const out = await confirm($)
    expect(closes(w)).toEqual([['gh', 'issue', 'close', '61', '--repo', 'o/r', '--comment', 'all 1 sub-issues done']])
    expect(out).toContain('closed #61')
    expect(out).toContain(`${EPIC_LINE}\n${CLOSE_LINE}`)
  })
  test('the dry run of an epic whose only proposal is the root prints no --confirm hint', async ($, on) => {
    const w = build(on, { labels: EPIC })
    await $.session.start(sessionStart)
    const out = text(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 60, reconcile: true } as never))
    expect(out).toContain(`${EPIC_LINE}\n${CLOSE_LINE}`)
    expect(out).not.toContain('--confirm')
    expect(closes(w)).toEqual([])
  })
})

describe('MOD-638: tree reconcile --confirm follows the empty-list rule', () => {
  const PUBLIC = '{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}'
  const REASON = 'o/r is public and your redaction list is empty; nothing is posted there until it is set: /delegation config redact <words> (the product, customer, employer and repo names you must never publish)'
  const boot = (on: any) => {
    const w = world(on, {
      files: { [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards' }), ...gitCfg('https://github.com/o/r.git') },
      run: async (argv: string[]) => (argv[0] !== 'gh' ? undefined : argv[1] === 'repo' ? { exitCode: 0, stdout: PUBLIC } : ghRun(argv)),
    })
    return w
  }
  const out = async ($: any, args: string) => String((await $.command.run({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)).text)
  const issueRuns = (w: any) => w.runs.filter((r: any) => r.argv[0] === 'gh' && r.argv[1] === 'issue' && (r.argv[2] === 'view' || r.argv[2] === 'close'))
  test('--confirm on a public repo with an empty list returns the refused line and reads and closes nothing', async ($, on) => {
    const w = boot(on)
    await $.session.start(sessionStart)
    expect(await out($, 'tree reconcile 50 --confirm')).toBe(`refused: ${REASON}`)
    expect(issueRuns(w)).toEqual([])
  })
  test('without --confirm the dry run reads as before and makes no visibility read', async ($, on) => {
    const w = boot(on)
    await $.session.start(sessionStart)
    expect(await out($, 'tree reconcile 50')).not.toContain('refused:')
    expect(issueRuns(w).length).toBeGreaterThan(0)
    expect(w.runs.some((r: any) => r.argv[1] === 'repo')).toBe(false)
  })
})
