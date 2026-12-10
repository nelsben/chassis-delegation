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
    expect(text(await call($, { issue: 50 }))).toBe('entry: pass list: true, or draft: true with kind update')
    expect(text(await call($, { issue: 50, list: false }))).toBe('entry: pass list: true, or draft: true with kind update')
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

// MOD-634 (#978): the update draft
const iss = (number: number, type: string, parent?: number) => ({ number, title: `Item ${number}`, state: 'OPEN', labels: [{ name: `type:${type}` }], ...(parent !== undefined ? { parent: { number: parent } } : {}) })
const LIST = JSON.stringify([iss(50, 'epic'), iss(51, 'story', 50), iss(52, 'story', 50), iss(99, 'story', 98)])
const LIST_ARGV = ['gh', 'issue', 'list', '--repo', 'acme/acme-app', '--state', 'all', '--limit', '300', '--json', 'number,title,state,labels,parent']
const DRAFT_VIEW = JSON.stringify({
  number: 50,
  state: 'OPEN',
  comments: [
    comment(1, 'Update · earlier', '2026-12-01T10:00:00Z'),
    comment(2, 'Decision · use the queue', '2026-12-02T10:00:00Z'),
    comment(3, 'Question · which store?', '2026-12-02T11:00:00Z'),
    comment(4, 'Question · answered one', '2026-12-02T12:00:00Z'),
    comment(5, 'Decision · answers it\nAnswers: https://github.com/acme/acme-app/issues/50#issuecomment-4', '2026-12-02T13:00:00Z'),
  ],
})
const cardFile = (id: string, issue: number, status: string, title = `Card ${id}`) => ['---', `id: ${id}`, `title: ${title}`, 'domain: mod', 'tier: standard', `status: ${status}`, `issue: ${issue}`, 'scope: [a/**]', 'gate: node', '---', 'body', ''].join('\n')
const T = (iso: string) => Date.parse(iso)
const LEDGER = [
  { kind: 'merged', task: 'MOD-1', at: T('2026-11-30T10:00:00Z') },
  { kind: 'merged', task: 'MOD-2', at: T('2026-12-02T10:00:00Z') },
  { kind: 'accept', how: 'accepted', task: 'MOD-6', at: T('2026-12-03T10:00:00Z') },
  { kind: 'accept', how: 'set-aside', task: 'MOD-3', at: T('2026-12-03T11:00:00Z') },
  { kind: 'merged', task: 'MOD-5', at: T('2026-12-03T12:00:00Z') },
  { kind: 'spawn', task: 'MOD-2', usd: 1.5, at: T('2026-12-02T09:00:00Z') },
  { kind: 'spawn', task: 'MOD-2', usd: 2, at: T('2026-12-02T08:00:00Z'), verdictAt: T('2026-12-02T10:30:00Z') },
  { kind: 'review', task: 'MOD-6', usd: 0.25, at: T('2026-12-03T09:00:00Z') },
  { kind: 'spawn', task: 'MOD-1', usd: 7, at: T('2026-11-30T09:00:00Z') },
  { kind: 'spawn', task: 'MOD-5', usd: 9, at: T('2026-12-03T09:00:00Z') },
].map(r => JSON.stringify(r)).join('\n') + '\n'
const DRAFT_FILES = {
  [`${ROOT}/.delegation/ledger.jsonl`]: LEDGER,
  [`${ROOT}/docs/cards/MOD-1-a.md`]: cardFile('MOD-1', 51, 'merged', 'Old card'),
  [`${ROOT}/docs/cards/MOD-2-a.md`]: cardFile('MOD-2', 52, 'merged', 'Second card'),
  [`${ROOT}/docs/cards/MOD-3-a.md`]: cardFile('MOD-3', 51, 'queued'),
  [`${ROOT}/docs/cards/MOD-4-a.md`]: cardFile('MOD-4', 52, 'blocked'),
  [`${ROOT}/docs/cards/MOD-5-a.md`]: cardFile('MOD-5', 99, 'merged', 'Elsewhere'),
  [`${ROOT}/docs/cards/MOD-6-a.md`]: cardFile('MOD-6', 51, 'merged', 'Sixth card'),
}
const draftWorld = (on: any, early: string[] = ['planRoutine'], answers: { view?: string; list?: { exitCode: number; stdout: string } } = {}) =>
  world(on, {
    files: { [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards', early }), ...gitCfg('https://github.com/acme/acme-app.git'), ...DRAFT_FILES },
    dirs: { [`${ROOT}/docs/cards`]: ['MOD-1-a.md', 'MOD-2-a.md', 'MOD-3-a.md', 'MOD-4-a.md', 'MOD-5-a.md', 'MOD-6-a.md'] },
    run: async argv => (argv[0] === 'gh' ? (argv[2] === 'list' ? answers.list ?? { exitCode: 0, stdout: LIST } : { exitCode: 0, stdout: answers.view ?? DRAFT_VIEW }) : undefined),
  })

describe('MOD-634: entry draft', () => {
  test('draft: true with kind update prints the six parts in order and the closing line, and runs only the read forms', async ($, on) => {
    const w = draftWorld(on)
    await $.session.start(sessionStart)
    const out = text(await call($, { issue: 50, draft: true, kind: 'update' }))
    expect(out.split('\n')).toEqual([
      'landed since the last update (2):',
      '- MOD-2 Second card',
      '- MOD-6 Sixth card',
      'in flight (0): none',
      'queued (1): MOD-3 \u00b7 blocked (1): MOD-4',
      'decisions since the last update (2):',
      '- use the queue',
      '- answers it',
      'open questions (1):',
      '- which store?',
      'worker spend since the last update: $3.75',
      'add what this means, then call entry with kind update',
    ])
    const gh = w.runs.map(r => r.argv).filter(a => a[0] === 'gh')
    expect(gh.length).toBeGreaterThan(0)
    for (const a of gh) expect([VIEW.join(' '), LIST_ARGV.join(' ')]).toContain(a.join(' '))
    expect(w.runs.some(r => r.argv[0] === 'git' && r.argv.includes('push'))).toBe(false)
  })
  test('with no Update entry every ledger row counts', async ($, on) => {
    draftWorld(on, ['planRoutine'], { view: JSON.stringify({ number: 50, state: 'OPEN', comments: [] }) })
    await $.session.start(sessionStart)
    const out = text(await call($, { issue: 50, draft: true, kind: 'update' }))
    expect(out.split('\n')[0]).toBe('landed since the last update (3):')
    expect(out).toContain('- MOD-1 Old card')
    expect(out).toContain('worker spend since the last update: $10.75')
  })
  test('more than 20 landed cards: 20 lines and one more line', async ($, on) => {
    const many = Array.from({ length: 23 }, (_, i) => ({ id: `MOD-${100 + i}`, row: JSON.stringify({ kind: 'merged', task: `MOD-${100 + i}`, at: T('2026-12-03T10:00:00Z') }) }))
    const files: Record<string, string> = { [`${ROOT}/.delegation/ledger.jsonl`]: many.map(m => m.row).join('\n') + '\n' }
    for (const m of many) files[`${ROOT}/docs/cards/${m.id}-a.md`] = cardFile(m.id, 51, 'merged')
    world(on, {
      files: { [REPO_FILE]: JSON.stringify({ domains: ['mod'], cardDir: 'docs/cards', early: ['planRoutine'] }), ...gitCfg('https://github.com/acme/acme-app.git'), ...files },
      dirs: { [`${ROOT}/docs/cards`]: many.map(m => `${m.id}-a.md`) },
      run: async argv => (argv[0] === 'gh' ? (argv[2] === 'list' ? { exitCode: 0, stdout: LIST } : { exitCode: 0, stdout: DRAFT_VIEW }) : undefined),
    })
    await $.session.start(sessionStart)
    const lines = text(await call($, { issue: 50, draft: true, kind: 'update' })).split('\n')
    expect(lines[0]).toBe('landed since the last update (23):')
    expect(lines.slice(1, 21).length).toBe(20)
    expect(lines[21]).toBe('- and 3 more')
    expect(lines[22]).toBe('in flight (0): none')
  })
  test('an issue list that cannot be read is refused', async ($, on) => {
    draftWorld(on, ['planRoutine'], { list: { exitCode: 1, stdout: '' } })
    await $.session.start(sessionStart)
    expect(text(await call($, { issue: 50, draft: true, kind: 'update' }))).toBe('entry: the issue list could not be read')
  })
  test('the four refusals run no gh command', async ($, on) => {
    const w = draftWorld(on, [])
    await $.session.start(sessionStart)
    expect(text(await call($, { issue: 50 }))).toBe('entry: pass list: true, or draft: true with kind update')
    expect(text(await call($, { issue: 50, list: true, draft: true, kind: 'update' }))).toBe('entry: pass list: true or draft: true, not both')
    expect(text(await call($, { issue: 50, draft: true }))).toBe('entry: draft needs kind: update')
    expect(text(await call($, { issue: 50, draft: true, kind: 'decision' }))).toBe('entry: draft needs kind: update')
    expect(text(await call($, { issue: 50, draft: true, kind: 'update' }))).toBe('entry: draft needs "planRoutine" in the repo file\'s early list')
    expect(w.runs.some(r => r.argv[0] === 'gh')).toBe(false)
  })
})
