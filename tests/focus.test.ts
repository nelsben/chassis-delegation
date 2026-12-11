// MOD-619 (#948): a session's focus epic: the record, the tree tool's focus input and /delegation focus, behind planRoutine.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, composeInput, mainTurn, turnInput, ROOT, NOW } from './harness'

const HOUR = 60 * 60_000
const ME = 'mine-session-0001'
const OTHER = 'other-session-0002'
const FILE = `${ROOT}/.delegation/focus.json`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const gitCfg = `[remote "origin"]\n\turl = https://github.com/acme/acme-app.git\n`
const view = (n: number, over: Record<string, unknown> = {}) => JSON.stringify({ number: n, title: 'Export\nrework', state: 'OPEN', labels: [{ name: 'type:epic' }], body: '', subIssues: [], ...over })
const VIEW12 = ['gh', 'issue', 'view', '12', '--repo', 'acme/acme-app', '--json', 'number,title,state,labels,body,subIssues']
const text = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
const tool = ($: any, input: Record<string, unknown>) => ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', ...input } as never)
const cmd = ($: any, args: string) => $.command.run({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)
const record = (w: { files: Map<string, string> }) => JSON.parse(w.files.get(FILE) ?? '{}') as Record<string, { issue: number; title: string; at: number }>
const setup = (on: any, stdout: string, early: string[] = ['planRoutine'], files: Record<string, string> = {}) =>
  world(on, {
    sessionId: ME,
    files: { [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], early }), [`${ROOT}/.git/config`]: gitCfg, ...files },
    run: async (argv: string[]) => (argv[0] === 'gh' ? { exitCode: 0, stdout } : undefined),
  })
const NEEDS = 'tree: focus needs "planRoutine" in the repo file\'s early list'

describe('MOD-619: focus', () => {
  test('an open epic: the record holds this session, the answer starts with the focus line and the tree follows', async ($, on) => {
    const w = setup(on, view(12))
    await $.session.start(sessionStart)
    const out = text(await tool($, { issue: 12, focus: true }))
    const lines = out.split('\n')
    expect(lines[0]).toBe('focus: #12 Export rework')
    expect(lines[1]).toBe('')
    expect(lines[2]).toContain('#12 epic: ')
    expect(w.runs.map(r => r.argv).filter(a => a[0] === 'gh')).toEqual([VIEW12])
    expect(record(w)[ME]).toEqual({ issue: 12, title: 'Export rework', at: NOW })
  })

  test('no type:epic label, and a closed epic: each refused with its line, and no file exists', async ($, on) => {
    const w = setup(on, view(12, { labels: [{ name: 'type:feature' }] }))
    await $.session.start(sessionStart)
    expect(text(await tool($, { issue: 12, focus: true }))).toBe('tree: #12 does not carry the type:epic label; focus not set')
    expect(w.files.has(FILE)).toBe(false)
  })
  test('a closed epic is refused', async ($, on) => {
    const w = setup(on, view(12, { state: 'closed' }))
    await $.session.start(sessionStart)
    expect(text(await tool($, { issue: 12, focus: true }))).toBe('tree: #12 is closed; a focus is an open epic')
    expect(w.files.has(FILE)).toBe(false)
  })

  test('without planRoutine every form is refused with check 1, no gh command runs, no file exists', async ($, on) => {
    const w = setup(on, view(12), [])
    await $.session.start(sessionStart)
    expect(text(await tool($, { issue: 12, focus: true }))).toBe(NEEDS)
    expect(text(await tool($, { focus: false }))).toBe(NEEDS)
    expect(text(await cmd($, 'focus 12'))).toBe(NEEDS)
    expect(text(await cmd($, 'focus'))).toBe(NEEDS)
    expect(w.runs.some(r => r.argv[0] === 'gh')).toBe(false)
    expect(w.files.has(FILE)).toBe(false)
  })

  test('focus: false clears a set focus; with none set it says so', async ($, on) => {
    const w = setup(on, view(12))
    await $.session.start(sessionStart)
    expect(text(await tool($, { focus: false }))).toBe('focus: none')
    await tool($, { issue: 12, focus: true })
    expect(text(await tool($, { focus: false }))).toBe('focus cleared: #12 Export rework')
    expect(record(w)[ME]).toBeUndefined()
  })

  test('checks 2, 4 and 6 refuse with their lines', async ($, on) => {
    const w = setup(on, view(12))
    await $.session.start(sessionStart)
    expect(text(await tool($, { issue: 12, focus: 'yes' }))).toBe('tree: focus must be true or false')
    expect(text(await tool($, { focus: false, issue: 12 }))).toBe('tree: focus: false takes no other input')
    expect(text(await tool($, { focus: false, all: true }))).toBe('tree: focus: false takes no other input')
    expect(text(await tool($, { focus: true }))).toBe('tree: focus: true goes with issue and nothing else')
    expect(text(await tool($, { focus: true, issue: 12, reconcile: true }))).toBe('tree: focus: true goes with issue and nothing else')
    expect(w.runs.some(r => r.argv[0] === 'gh')).toBe(false)
    expect(w.files.has(FILE)).toBe(false)
  })

  test('another session one hour old is named; one 25 hours old is not, and is gone from the file after the write', async ($, on) => {
    const w = setup(on, view(12), ['planRoutine'], {
      [FILE]: JSON.stringify({ [OTHER]: { issue: 15, title: 'Other', at: NOW - HOUR }, stale: { issue: 16, title: 'Stale', at: NOW - 25 * HOUR } }),
    })
    await $.session.start(sessionStart)
    const lines = text(await tool($, { issue: 12, focus: true })).split('\n')
    expect(lines[0]).toBe('focus: #12 Export rework')
    expect(lines[1]).toBe('other sessions: #15')
    expect(lines[2]).toBe('')
    expect(Object.keys(record(w)).sort()).toEqual([ME, OTHER].sort())
  })

  test('the command forms', async ($, on) => {
    const w = setup(on, view(12))
    await $.session.start(sessionStart)
    expect(text(await cmd($, 'focus'))).toBe('focus: none')
    expect(w.files.has(FILE)).toBe(false)
    expect(text(await cmd($, 'focus 12')).split('\n')[0]).toBe('focus: #12 Export rework')
    expect(text(await cmd($, 'focus'))).toBe('focus: #12 Export rework')
    expect(text(await cmd($, 'focus none'))).toBe('focus cleared: #12 Export rework')
    expect(text(await cmd($, 'focus abc'))).toBe('usage: /delegation focus [<n>|none]')
  })

  test('a call of the entry tool moves this session\'s at; with no focus set it writes no file', async ($, on) => {
    const w = setup(on, view(12))
    await $.session.start(sessionStart)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__entry', issue: 12, list: true } as never)
    expect(w.files.has(FILE)).toBe(false)
    await tool($, { issue: 12, focus: true })
    await w.clock.advance(2 * HOUR)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__entry', issue: 12, list: true } as never)
    expect(record(w)[ME]?.at).toBe(NOW + 2 * HOUR)
  })
})

// MOD-620 (#950): the focus line of the state section.
const iss = (number: number, type: string, parent?: number, state = 'OPEN') => ({ number, title: `Item ${number}`, state, labels: [{ name: `type:${type}` }], ...(parent !== undefined ? { parent: { number: parent } } : {}) })
const LIST = JSON.stringify([iss(12, 'epic'), iss(13, 'story', 12, 'CLOSED'), iss(14, 'story', 12), iss(15, 'story', 12), iss(16, 'story', 12, 'CLOSED')])
const comment = (id: number, first: string, at: string) => ({ body: first, createdAt: at, url: `https://github.com/acme/acme-app/issues/12#issuecomment-${id}`, authorAssociation: 'OWNER', isMinimized: false })
const ENTRIES = JSON.stringify({ number: 12, state: 'OPEN', comments: [comment(1, 'Update \u00b7 first', '2026-12-01T10:00:00Z'), comment(2, 'Question \u00b7 which way?', '2026-12-02T10:00:00Z')] })
const LIST_ARGV = ['gh', 'issue', 'list', '--repo', 'acme/acme-app', '--state', 'all', '--limit', '300', '--json', 'number,title,state,labels,parent']
const ENTRY_ARGV = ['gh', 'issue', 'view', '12', '--repo', 'acme/acme-app', '--json', 'number,state,comments']
const sect = async ($: any) => (await $.prompt.compose(composeInput(['Agent']))).sections.at(-1)?.text ?? ''
const focusOf = (t: string) => t.split('\n').find(l => l.startsWith('- focus:'))
const gh = (w: { runs: { argv: string[] }[] }) => w.runs.map(r => r.argv).filter(a => a[0] === 'gh')
const live = (answers: { view?: () => unknown; list?: string } = {}) =>
  async (argv: string[]) => {
    if (argv[0] !== 'gh') return undefined
    if (argv[2] === 'list') return { exitCode: 0, stdout: answers.list ?? LIST }
    if (argv[2] === 'view' && argv[3] === '12' && argv.includes('number,state,comments')) return (answers.view?.() as never) ?? { exitCode: 0, stdout: ENTRIES }
    return { exitCode: 0, stdout: view(12) }
  }
const withWorld = (on: any, run: any, early = ['planRoutine'], files: Record<string, string> = {}) =>
  world(on, { sessionId: ME, files: { [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], early }), [`${ROOT}/.git/config`]: gitCfg, ...files }, run })
const LINE = '- focus: #12 Export rework \u00b7 2 of 4 stories done \u00b7 in flight: 0 \u00b7 open questions: 1 \u00b7 last update'

describe('MOD-620: the focus line', () => {
  test('a turn end reads the list and the entries; the section holds the line; a compose runs nothing; a second turn end runs nothing; 30 minutes later reads; an entry call reads at the next turn end', async ($, on) => {
    const w = withWorld(on, live())
    await $.session.start(sessionStart)
    await tool($, { issue: 12, focus: true })
    await $.turn.complete(mainTurn())
    expect(gh(w).filter(a => a[2] === 'list').length).toBe(1)
    expect(gh(w).some(a => a.join(' ') === ENTRY_ARGV.join(' '))).toBe(true)
    const first = await sect($)
    expect(focusOf(first)).toBe(`${LINE} today`)
    const n = w.runs.length
    await sect($)
    expect(w.runs.length).toBe(n)
    await $.turn.complete(mainTurn())
    expect(w.runs.length).toBe(n)
    await w.clock.advance(31 * 60_000)
    await $.turn.complete(mainTurn())
    expect(w.runs.length).toBeGreaterThan(n)
    const m = w.runs.length
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__entry', issue: 12, list: true } as never)
    const k = w.runs.length
    await $.turn.complete(mainTurn())
    expect(w.runs.length).toBeGreaterThan(k)
    expect(k).toBeGreaterThan(m)
  })

  test('a failed view keeps the line, sends no row, and a turn end two minutes later runs no command', async ($, on) => {
    let fail = false
    const w = withWorld(on, live({ view: () => (fail ? { exitCode: 1, stdout: '', stderr: 'boom' } : undefined) }))
    await $.session.start(sessionStart)
    await tool($, { issue: 12, focus: true })
    await $.turn.complete(mainTurn())
    const before = focusOf(await sect($))
    fail = true
    await w.clock.advance(31 * 60_000)
    await $.turn.complete(mainTurn())
    const failedRuns = w.runs.length
    expect(focusOf(await sect($))?.split(' \u00b7 ').slice(0, 4)).toEqual(before?.split(' \u00b7 ').slice(0, 4))
    expect(w.appended.some(a => a.text.startsWith('focus cleared'))).toBe(false)
    await w.clock.advance(2 * 60_000)
    await $.turn.complete(mainTurn())
    expect(w.runs.length).toBe(failedRuns)
  })

  test('a failed list read with an older list cached is a failed read: the line stays, and the retry waits 5 minutes', async ($, on) => {
    let failList = false
    const ok = live()
    const w = withWorld(on, async (argv: string[]) => (failList && argv[0] === 'gh' && argv[2] === 'list' ? { exitCode: 1, stdout: '', stderr: 'boom' } : ok(argv)))
    await $.session.start(sessionStart)
    await tool($, { issue: 12, focus: true })
    await $.turn.complete(mainTurn())
    const before = focusOf(await sect($))
    expect(before?.startsWith(LINE)).toBe(true)
    failList = true
    await w.clock.advance(31 * 60_000)
    const n = gh(w).length
    await $.turn.complete(mainTurn())
    expect(gh(w).length).toBeGreaterThan(n)
    expect(focusOf(await sect($))?.split(' \u00b7 ').slice(0, 4)).toEqual(before?.split(' \u00b7 ').slice(0, 4))
    const m = gh(w).length
    await w.clock.advance(2 * 60_000)
    await $.turn.complete(mainTurn())
    expect(gh(w).length).toBe(m)
    await w.clock.advance(4 * 60_000)
    await $.turn.complete(mainTurn())
    expect(gh(w).length).toBeGreaterThan(m)
    expect(w.appended.some(a => a.text.startsWith('focus cleared'))).toBe(false)
  })

  test('a closed epic is cleared with one row and the next section does not name it', async ($, on) => {
    const w = withWorld(on, live({ view: () => ({ exitCode: 0, stdout: JSON.stringify({ number: 12, state: 'closed', comments: [] }) }) }))
    await $.session.start(sessionStart)
    await tool($, { issue: 12, focus: true })
    await $.turn.complete(mainTurn())
    expect(record(w)[ME]).toBeUndefined()
    expect(w.appended.filter(a => a.text === 'focus cleared: #12 is closed').length).toBe(1)
    expect(await sect($)).not.toContain('#12')
  })

  test('another session\'s entry ends the line with other sessions', async ($, on) => {
    withWorld(on, live(), ['planRoutine'], { [FILE]: JSON.stringify({ [OTHER]: { issue: 15, title: 'Other', at: NOW } }) })
    await $.session.start(sessionStart)
    await tool($, { issue: 12, focus: true })
    await $.turn.complete(mainTurn())
    expect(focusOf(await sect($))?.endsWith(' \u00b7 other sessions: #15')).toBe(true)
  })

  test('no focus: the none line with an open epic in the list, no line without one', async ($, on) => {
    withWorld(on, live())
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn())
    expect(focusOf(await sect($))).toBe('- focus: none. At the first project message, pick one: the tree tool with focus: true')
  })
  test('no focus and no open epic: no focus line', async ($, on) => {
    withWorld(on, live({ list: JSON.stringify([iss(13, 'story'), iss(12, 'epic', undefined, 'CLOSED')]) }))
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn())
    expect(focusOf(await sect($))).toBeUndefined()
  })

  test('a worker\'s turn end starts no read', async ($, on) => {
    const w = withWorld(on, live())
    await $.session.start(sessionStart)
    await tool($, { issue: 12, focus: true })
    const n = gh(w).length
    await $.turn.complete(turnInput('agent-1', 'Done.'))
    expect(gh(w).length).toBe(n)
  })

  test('without planRoutine a turn end runs nothing and the section has no focus line', async ($, on) => {
    const w = withWorld(on, live(), [])
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn())
    expect(w.runs.some(r => r.argv[0] === 'gh')).toBe(false)
    expect(focusOf(await sect($))).toBeUndefined()
  })

  test('focus: false with a write error answers with the written line', async ($, on) => {
    const w = withWorld(on, live())
    await $.session.start(sessionStart)
    await tool($, { issue: 12, focus: true })
    const orig = Map.prototype.set
    Object.defineProperty(w.files, 'set', {
      value(k: string, v: string) {
        if (k === FILE) throw new Error('disk full')
        return orig.call(this, k, v)
      },
    })
    expect(text(await tool($, { focus: false }))).toContain('tree: the focus could not be written: ')
  })
})

// MOD-634 (#978): the focus line says when an update is due.
const dueCard = (id: string, issue: number) => ['---', `id: ${id}`, `title: Card ${id}`, 'domain: mod', 'tier: standard', 'status: merged', `issue: ${issue}`, 'scope: [a/**]', 'gate: node', '---', 'body', ''].join('\n')
const DUE_IDS = ['MOD-1', 'MOD-2', 'MOD-3', 'MOD-4', 'MOD-5']
const DUE_ISSUE = [13, 14, 15, 16, 13]
describe('MOD-634: update due', () => {
  test('five landed cards under the epic end the line update due; a newer Update entry shows the age again', async ($, on) => {
    let view = JSON.stringify({ number: 12, state: 'OPEN', comments: [] })
    const files: Record<string, string> = {
      [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards', early: ['planRoutine'] }),
      [`${ROOT}/.delegation/ledger.jsonl`]: DUE_IDS.map(id => JSON.stringify({ kind: 'merged', task: id, at: NOW })).join('\n') + '\n',
    }
    DUE_IDS.forEach((id, i) => (files[`${ROOT}/docs/cards/${id}-a.md`] = dueCard(id, DUE_ISSUE[i] as number)))
    const w = world(on, {
      sessionId: ME,
      files: { [`${ROOT}/.git/config`]: gitCfg, ...files },
      dirs: { [`${ROOT}/docs/cards`]: DUE_IDS.map(id => `${id}-a.md`) },
      run: live({ view: () => ({ exitCode: 0, stdout: view }) }),
    })
    await $.session.start(sessionStart)
    await tool($, { issue: 12, focus: true })
    await $.turn.complete(mainTurn())
    expect(focusOf(await sect($))).toBe('- focus: #12 Export rework \u00b7 2 of 4 stories done \u00b7 in flight: 0 \u00b7 open questions: 0 \u00b7 update due')
    view = JSON.stringify({ number: 12, state: 'OPEN', comments: [comment(9, 'Update \u00b7 newer', '2026-12-05T10:00:00Z')] })
    await w.clock.advance(31 * 60_000)
    await $.turn.complete(mainTurn())
    expect(focusOf(await sect($))?.endsWith('last update today')).toBe(true)
  })
})
