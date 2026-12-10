// MOD-617: the entry tool: one read-only gh issue view of an issue's comments, printed as its entries.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, ROOT } from './harness'

const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const gitCfg = (url: string) => ({ [`${ROOT}/.git/config`]: `[remote "origin"]\n\turl = ${url}\n` })
const comment = (id: number, first: string, at: string, extra: Record<string, unknown> = {}) => ({ body: first, createdAt: at, url: `https://github.com/acme/acme-app/issues/50#issuecomment-${id}`, authorAssociation: 'OWNER', isMinimized: false, ...extra })
const FIXTURE = JSON.stringify({
  number: 50,
  state: 'OPEN',
  comments: [comment(101, 'Question · which way?', '2026-12-01T10:00:00Z'), comment(102, 'Decision · this way\nAnswers: https://github.com/acme/acme-app/issues/50#issuecomment-101', '2026-12-02T10:00:00Z'), comment(103, 'Link · elsewhere', '2026-12-03T10:00:00Z', { authorAssociation: 'NONE' })],
})
const VIEW = ['gh', 'issue', 'view', '50', '--repo', 'acme/acme-app', '--json', 'number,state,comments']
const text = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
const call = ($: any, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__chassis-delegation__entry', ...input } as never)
const setup = (on: any, run: (argv: string[]) => any, origin = 'https://github.com/acme/acme-app.git') =>
  world(on, { files: { [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'] }), ...gitCfg(origin) }, run })

describe('MOD-617: entry', () => {
  test('issue 50 with list: true runs the one gh issue view and prints the entries', async ($, on) => {
    const w = setup(on, async argv => (argv[0] === 'gh' ? { exitCode: 0, stdout: FIXTURE } : undefined))
    await $.session.start(sessionStart)
    const out = text(await call($, { issue: 50, list: true }))
    expect(w.runs.map(r => r.argv).filter(a => a[0] === 'gh')).toEqual([VIEW])
    expect(out.split('\n')).toEqual(['101 2026-12-01 Question · which way?', '102 2026-12-02 Decision · this way', 'entries: 2, open: 0, not counted: 1', 'not counted: 103 2026-12-03 Link · elsewhere (NONE)'])
  })
  test('without list: true no command runs and the refusal is returned', async ($, on) => {
    const w = setup(on, async argv => (argv[0] === 'gh' ? { exitCode: 0, stdout: FIXTURE } : undefined))
    await $.session.start(sessionStart)
    expect(text(await call($, { issue: 50 }))).toBe('entry: pass list: true (the tool only lists entries)')
    expect(text(await call($, { issue: 50, list: false }))).toBe('entry: pass list: true (the tool only lists entries)')
    expect(w.runs.some(r => r.argv[0] === 'gh')).toBe(false)
  })
  test('a bad issue number runs no command', async ($, on) => {
    const w = setup(on, async argv => (argv[0] === 'gh' ? { exitCode: 0, stdout: FIXTURE } : undefined))
    await $.session.start(sessionStart)
    for (const issue of [0, -1, 1.5, '50', 1000000000]) expect(text(await call($, { issue, list: true }))).toBe('entry: the issue must be a whole number, 1 or more')
    expect(w.runs.some(r => r.argv[0] === 'gh')).toBe(false)
  })
  test('a failing gh gives its stderr', async ($, on) => {
    setup(on, async argv => (argv[0] === 'gh' ? { exitCode: 1, stdout: '', stderr: 'boom: not found' } : undefined))
    await $.session.start(sessionStart)
    expect(text(await call($, { issue: 50, list: true }))).toBe('entry: gh issue view failed: boom: not found')
  })
  test('an answer that is not JSON, and one with no comments list, give their lines', async ($, on) => {
    let out = 'not json'
    setup(on, async argv => (argv[0] === 'gh' ? { exitCode: 0, stdout: out } : undefined))
    await $.session.start(sessionStart)
    expect(text(await call($, { issue: 50, list: true }))).toBe('entry: gh printed something that is not JSON')
    out = '{"number":50}'
    expect(text(await call($, { issue: 50, list: true }))).toBe("entry: gh's answer has no comments list")
  })
  test('a non-GitHub origin gives its line and calls no gh', async ($, on) => {
    const w = setup(on, async () => undefined, 'git@example.org:acme/acme-app.git')
    await $.session.start(sessionStart)
    expect(text(await call($, { issue: 50, list: true }))).toBe('entry: origin is not a GitHub remote (git@example.org:acme/acme-app.git)')
    expect(w.runs.some(r => r.argv[0] === 'gh')).toBe(false)
  })
})
