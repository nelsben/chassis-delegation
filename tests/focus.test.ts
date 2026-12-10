// MOD-619 (#948): a session's focus epic: the record, the tree tool's focus input and /delegation focus, behind planRoutine.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, ROOT, NOW } from './harness'

const HOUR = 60 * 60_000
const ME = 'mine-session-0001'
const OTHER = 'other-session-0002'
const FILE = `${ROOT}/.delegation/focus.json`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const gitCfg = `[remote "origin"]\n\turl = https://github.com/acme/acme-app.git\n`
const view = (n: number, over: Record<string, unknown> = {}) => JSON.stringify({ number: n, title: 'Export\nrework', state: 'OPEN', labels: [{ name: 'type:epic' }], body: '', subIssues: [], ...over })
const VIEW12 = ['gh', 'issue', 'view', '12', '--repo', 'acme/acme-app', '--json', 'number,title,state,labels,body,subIssues']
const text = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
const tool = ($: any, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__chassis-delegation__tree', ...input } as never)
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
    await $.tool.call({ tool: 'mcp__chassis-delegation__entry', issue: 12, list: true } as never)
    expect(w.files.has(FILE)).toBe(false)
    await tool($, { issue: 12, focus: true })
    await w.clock.advance(2 * HOUR)
    await $.tool.call({ tool: 'mcp__chassis-delegation__entry', issue: 12, list: true } as never)
    expect(record(w)[ME]?.at).toBe(NOW + 2 * HOUR)
  })
})
