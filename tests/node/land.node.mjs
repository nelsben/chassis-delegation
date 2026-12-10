// MOD-190: /delegation land, the pure half: the arguments and the issue body.
import { test, expect, describe } from './kit.mjs'

const ABS = `/${'Users'}/someone/x.ts`
const lib = () => import('../../hooks/lib/land.ts')
const { redact } = await import('../../hooks/lib/redact.ts')

describe('MOD-190: parseLandArgs', () => {
  test('each of the six types is taken', async () => {
    const { parseLandArgs } = await lib()
    for (const t of ['feature', 'epic', 'story', 'task', 'bug', 'spike']) expect(parseLandArgs(`${t} Something broke`)).toEqual({ type: t, title: 'Something broke', paths: [] })
  })
  test('a double-quoted title is one title', async () => {
    const { parseLandArgs } = await lib()
    expect(parseLandArgs('bug "Export drops the last row" --parent 7')).toEqual({ type: 'bug', title: 'Export drops the last row', parent: 7, paths: [] })
  })
  test('--parent, --paths and --note', async () => {
    const { parseLandArgs } = await lib()
    expect(parseLandArgs('task Fix it --parent 12 --paths src/a.ts,docs/** --note "seen in the dashboard"')).toEqual({ type: 'task', title: 'Fix it', parent: 12, paths: ['src/a.ts', 'docs/**'], note: 'seen in the dashboard' })
    expect(parseLandArgs('story A b --note two words here').note).toBe('two words here')
  })
  test('a bad type, a missing title and a bad parent are refused with the usage line', async () => {
    const { parseLandArgs } = await lib()
    for (const bad of ['chore Do it', 'bug', '', 'bug "  "', 'bug T --parent 0', 'bug T --parent x', 'bug T --parent 1.5', 'bug T --parent -2', 'bug T --parent']) {
      const r = parseLandArgs(bad)
      expect('error' in r).toBe(true)
      expect(r.error).toContain('feature, epic, story, task, bug, spike')
      expect(r.error.includes('\n')).toBe(false)
    }
  })
})

describe('MOD-190: landedBody', () => {
  test('the scope block is present with paths and absent without', async () => {
    const { landedBody } = await lib()
    const withPaths = landedBody({ paths: ['src/a.ts', 'docs/**'], cards: [], defaultBranch: 'main' })
    expect(withPaths).toContain('## Scope\n\n```scope\nsrc/a.ts\ndocs/**\n```')
    const without = landedBody({ paths: [], cards: [], defaultBranch: 'main' })
    expect(without.includes('## Scope')).toBe(false)
    expect(without.includes('```')).toBe(false)
  })
  test('the note leads, and only the open cards whose scope holds a path are listed (MOD-204)', async () => {
    const { landedBody } = await lib()
    const cards = [{ id: 'MOD-1', title: 'First', scope: ['src/**'] }, { id: 'MOD-2', title: 'Second', scope: ['docs/**'] }, { id: 'MOD-3', title: 'Third', scope: ['src/a.ts'] }]
    const b = landedBody({ note: 'Seen twice.', paths: ['src/a.ts'], cards, defaultBranch: 'main' })
    expect(b.startsWith('Seen twice.')).toBe(true)
    expect(b).toContain('## Landed from')
    expect(b).toContain('- MOD-1 First\n- MOD-3 Third')
    expect(b.includes('MOD-2')).toBe(false)
    expect(b).toContain('main')
    expect(landedBody({ paths: ['src/a.ts'], cards: [], defaultBranch: 'main' }).includes('## Landed from')).toBe(false)
    expect(landedBody({ paths: [], cards, defaultBranch: 'main' }).includes('## Landed from')).toBe(false)
    expect(landedBody({ paths: ['zzz/q.ts'], cards, defaultBranch: 'main' }).includes('MOD-')).toBe(false)
  })
  test('an absolute path in the note is scrubbed by the redact helper', async () => {
    const { landedBody } = await lib()
    const body = landedBody({ note: `See ${ABS}`, paths: [], cards: [], defaultBranch: 'main' })
    expect(redact(body, {})).toContain('See <home>/x.ts')
    expect(redact(body, {}).includes(ABS)).toBe(false)
  })
})

describe('MOD-627: outcome, acceptance and out of scope in the body', () => {
  const OUT = 'A player who quits mid-level returns to the same room with the same inventory.'
  const epic = { note: 'The save work.', outcome: OUT, acceptance: [{ line: 'Quit and relaunch returns the player to the same room', check: 'person' }], outOfScope: ['Cloud sync', 'Multiple save slots'], paths: ['game/save/**', 'game/ui/menu/**'], noScope: true, cards: [], defaultBranch: 'main' }
  test('the epic body holds the note, Outcome, Acceptance, Out of scope, Scope in that order', async () => {
    const { landedBody, planSections } = await lib()
    const body = landedBody(epic)
    expect(body).toBe(`The save work.\n\n## Outcome\n\n${OUT}\n\n## Acceptance\n\n- Quit and relaunch returns the player to the same room [check: person]\n\n## Out of scope\n\n- Cloud sync\n- Multiple save slots\n\n## Scope\n\n\`\`\`scope\ngame/save/**\ngame/ui/menu/**\n\`\`\`\n`)
    expect(planSections(body)).toEqual({ outcome: OUT, acceptance: [{ line: 'Quit and relaunch returns the player to the same room', check: 'person' }], outOfScope: ['Cloud sync', 'Multiple save slots'] })
  })
  test('an item with only an outcome has no Acceptance or Out of scope heading', async () => {
    const { landedBody } = await lib()
    const body = landedBody({ outcome: OUT, paths: [], cards: [], defaultBranch: 'main' })
    expect(body).toBe(`## Outcome\n\n${OUT}\n`)
    expect(body.includes('## Acceptance') || body.includes('## Out of scope')).toBe(false)
  })
  test('an outcome over two lines is written on one', async () => {
    const { landedBody } = await lib()
    expect(landedBody({ outcome: 'First half\n  second half. ', paths: [], cards: [], defaultBranch: 'main' })).toBe('## Outcome\n\nFirst half second half.\n')
  })
  test('a run of spaces without a line break is kept; spaces around a line break become one space', async () => {
    const { landedBody } = await lib()
    expect(landedBody({ outcome: 'a  b', paths: [], cards: [], defaultBranch: 'main' })).toBe('## Outcome\n\na  b\n')
    expect(landedBody({ outcome: 'a  \n  b', paths: [], cards: [], defaultBranch: 'main' })).toBe('## Outcome\n\na b\n')
    expect(landedBody({ outOfScope: ['x \r\n y'], paths: [], cards: [], defaultBranch: 'main' })).toBe('## Out of scope\n\n- x y\n')
  })
  test('an acceptance line with [check: a] in the middle is read back with the check at the end', async () => {
    const { landedBody, planSections } = await lib()
    const body = landedBody({ acceptance: [{ line: 'Mentions [check: a] in the middle', check: 'unit' }], paths: [], cards: [], defaultBranch: 'main' })
    expect(planSections(body).acceptance).toEqual([{ line: 'Mentions [check: a] in the middle', check: 'unit' }])
  })
  test('a body with none of the sections gives empty lists', async () => {
    const { landedBody, planSections } = await lib()
    expect(planSections(landedBody({ note: 'x', paths: ['a/**'], cards: [], defaultBranch: 'main' }))).toEqual({ acceptance: [], outOfScope: [] })
  })
})

describe('MOD-190: open cards, parent hint, slug file', () => {
  test('openCards drops merged cards and cards with an accepted or merged ledger row', async () => {
    const { openCards, doneTasks } = await lib()
    const done = doneTasks([{ task: 'A-2', kind: 'accepted' }, { task: 'A-3', how: 'merged' }, { task: 'A-4', kind: 'spawn' }])
    const cards = [1, 2, 3, 4].map(n => ({ id: `A-${n}`, title: `t${n}`, status: n === 1 ? 'merged' : 'queued', parent: undefined, scope: [] }))
    expect(openCards(cards, done).map(c => c.id)).toEqual(['A-4'])
  })
  test('MOD-559: openCards leaves out a card closed by hand (accepted or set-aside), whatever the ledger says', async () => {
    const { openCards } = await lib()
    const cards = ['accepted', 'set-aside', 'queued', 'merged', 'parked'].map((status, n) => ({ id: `A-${n + 1}`, title: `t${n}`, status, parent: undefined, scope: [] }))
    expect(openCards(cards, new Set()).map(c => c.id)).toEqual(['A-3'])
  })
  test('doneTasks counts an accept row whose how is set-aside', async () => {
    const { doneTasks } = await lib()
    expect([...doneTasks([{ task: 'A-2', kind: 'accept', how: 'set-aside' }, { task: 'A-4', kind: 'spawn' }])]).toEqual(['A-2'])
  })
  test('MOD-575: doneTasks(rows, false) leaves out a set-aside accept row', async () => {
    const { doneTasks } = await lib()
    const rows = [{ task: 'A-2', kind: 'accept', how: 'set-aside' }, { task: 'A-3', kind: 'accept', how: 'accepted' }, { task: 'A-4', how: 'merged' }, { task: 'A-5', kind: 'spawn' }]
    expect([...doneTasks(rows, false)]).toEqual(['A-3', 'A-4'])
  })
  test('parentHint names the parent of an open card whose scope holds a path', async () => {
    const { parentHint } = await lib()
    const cards = [{ id: 'A-1', title: 't', status: 'queued', parent: '9', scope: ['src/export/**'] }, { id: 'A-2', title: 't', status: 'queued', parent: undefined, scope: ['docs/**'] }]
    expect(parentHint(['docs/a.md'], cards)).toBe(undefined)
    expect(parentHint(['src/export/a.ts'], cards)).toEqual({ parent: 9, card: 'A-1' })
  })
  test('freeName adds -2, -3', async () => {
    const { freeName } = await lib()
    expect(freeName('fix-it', new Set())).toBe('fix-it.md')
    expect(freeName('fix-it', new Set(['fix-it.md']))).toBe('fix-it-2.md')
    expect(freeName('fix-it', new Set(['fix-it.md', 'fix-it-2.md']))).toBe('fix-it-3.md')
  })
})

describe('MOD-193: parsePlan', () => {
  const ok = () => ({ feature: { title: ' Big  thing ', paths: ['src/**'] }, tasks: [{ title: 'A', paths: ['src/a.ts'] }, { title: 'B', type: 'bug', paths: ['src/x/b.ts'], note: 'n' }] })
  test('a good plan is normalised with the default types', async () => {
    const { parsePlan } = await lib()
    const p = parsePlan(ok())
    expect(p.error).toBe(undefined)
    expect(p.feature).toEqual({ title: 'Big thing', type: 'feature', paths: ['src/**'] })
    expect(p.tasks.map(t => t.type)).toEqual(['task', 'bug'])
    expect(p.tasks[1].note).toBe('n')
    expect(p.confirm).toBe(false)
    expect(parsePlan({ ...ok(), confirm: true }).confirm).toBe(true)
  })
  test('a stray task path names the task, the path and the feature paths', async () => {
    const { parsePlan } = await lib()
    const r = parsePlan({ ...ok(), tasks: [{ title: 'Stray', paths: ['docs/z.md'] }] })
    expect(r.error).toContain('Stray')
    expect(r.error).toContain('docs/z.md')
    expect(r.error).toContain('src/**')
    expect(r.error.includes('\n')).toBe(false)
  })
  test('bad shapes are one-line errors', async () => {
    const { parsePlan } = await lib()
    const bad = [
      {}, { ...ok(), feature: { title: '', paths: ['a'] } }, { ...ok(), feature: { title: 'F', paths: ['a'] }, parent: 0 },
      { ...ok(), feature: { title: 'F', type: 'bug', paths: ['src/**'] } }, { ...ok(), tasks: 'x' },
      { ...ok(), tasks: Array.from({ length: 31 }, (_, i) => ({ title: `t${i}`, paths: ['src/a'] })) },
      { ...ok(), tasks: [{ title: 'A', type: 'epic', paths: ['src/a'] }] }, { ...ok(), tasks: [{ title: 'A', paths: [] }] },
    ]
    for (const b of bad) {
      const r = parsePlan(b)
      expect(typeof r.error).toBe('string')
      expect(r.error.includes('\n')).toBe(false)
    }
  })
})

describe('MOD-284: the order of a land_plan tree', () => {
  test('epic > task and feature > bug are accepted', async () => {
    const { parsePlan } = await lib()
    const epic = parsePlan({ feature: { title: 'E', type: 'epic', paths: ['src/**'] }, tasks: [{ title: 'T', paths: ['src/a.ts'] }] })
    expect(epic.error).toBe(undefined)
    const bug = parsePlan({ feature: { title: 'F', paths: ['src/**'] }, tasks: [{ title: 'B', type: 'bug', paths: ['src/a.ts'] }] })
    expect(bug.error).toBe(undefined)
    expect(bug.tasks.map(t => t.type)).toEqual(['bug'])
  })
})

describe('MOD-198: issueLineOf', () => {
  test('reads the number and url back; the last matching line wins; else undefined', async () => {
    const { issueLineOf } = await lib()
    expect(issueLineOf('body\n\nissue: #50 https://github.com/o/r/issues/50\n')).toEqual({ number: 50, url: 'https://github.com/o/r/issues/50' })
    expect(issueLineOf('issue: #1 https://github.com/o/r/issues/1\nissue: #2 https://github.com/o/r/issues/2\n')).toEqual({ number: 2, url: 'https://github.com/o/r/issues/2' })
    expect(issueLineOf('no issue here\nissue: #x https://github.com/o/r/issues/5\n')).toBe(undefined)
  })
})

describe('MOD-207: planKey', () => {
  test('the title slug, a dash, the first 8 hex of sha256 of the sorted paths joined by commas', async () => {
    const { planKey } = await lib()
    const { createHash } = await import('node:crypto')
    const hex = (t) => createHash('sha256').update(t).digest('hex').slice(0, 8)
    expect(planKey('Export rework', ['src/b/**', 'src/a/**'])).toBe(`export-rework-${hex('src/a/**,src/b/**')}`)
    expect(planKey('Export rework', ['src/a/**', 'src/b/**'])).toBe(planKey('Export rework', ['src/b/**', 'src/a/**']))
    expect(planKey('Export rework', ['src/a/**'])).not.toBe(planKey('Export rework', ['src/b/**']))
    expect(planKey('Export rework', ['x'])).toMatch(/^export-rework-[0-9a-f]{8}$/)
  })
})

describe('MOD-207: subIssuesOf', () => {
  test('reads a list or a nodes object; skips rows without a number', async () => {
    const { subIssuesOf } = await lib()
    expect(subIssuesOf({ subIssues: [{ number: 5, state: 'OPEN' }, { title: 'x' }] })).toEqual([{ number: 5, state: 'OPEN' }])
    expect(subIssuesOf({ subIssues: { nodes: [{ number: 6, state: 'CLOSED' }] } })).toEqual([{ number: 6, state: 'CLOSED' }])
    expect(subIssuesOf({})).toEqual([])
    expect(subIssuesOf(null)).toEqual([])
  })
})

describe('MOD-218: redact leaves dotfolder segments and the same repo alone', () => {
  test('a dotfolder named like the repo or a listed word is kept; the home prefix is still scrubbed', () => {
    const rules = { repo: 'acme-app', words: ['globex'] }
    expect(redact('see ~/.acme-app/cfg and ~/.globex/x', rules)).toBe('see ~/.acme-app/cfg and ~/.globex/x')
    expect(redact('at /Users/x/.acme-app/y', rules)).toBe('at <home>/.acme-app/y')
    expect(redact('see /srv/.acme-app', rules)).toBe('see /srv/.acme-app')
  })
  test('a bare name in prose, and a name after a slash that is not a dotfolder, are still replaced', () => {
    const rules = { repo: 'acme-app', words: ['globex'] }
    expect(redact('the acme-app tool and Globex', rules)).toBe('the <repo> tool and <redacted>')
    expect(redact('in /srv/acme-app/src', rules)).toBe('in /srv/<repo>/src')
    expect(redact('a name.acme-app here', rules)).toBe('a name.<repo> here')
  })
  test('sameRepo skips the origin and repo-name rules only', () => {
    const rules = { repo: 'acme-app', origin: 'https://github.com/o/acme-app.git', sameRepo: true, words: ['globex'], userEmail: 'a@b.io' }
    expect(redact('acme-app o/acme-app https://github.com/o/acme-app.git Globex a@b.io /Users/x/y', rules)).toBe('acme-app o/acme-app https://github.com/o/acme-app.git <redacted> <person> <home>/y')
  })
  test('parseLandArgs takes --no-project; land_plan and the tool take project: false', async () => {
    const { parseLandArgs, parseLandTool } = await lib()
    expect(parseLandArgs('bug T --no-project')).toEqual({ type: 'bug', title: 'T', paths: [], noProject: true })
    expect(parseLandTool({ type: 'bug', title: 'T', project: false }).noProject).toBe(true)
    expect(parseLandTool({ type: 'bug', title: 'T' }).noProject).toBe(undefined)
  })
})

describe('MOD-213: planKey with a parent', () => {
  test('no parent keeps the key; a parent changes it and different parents differ', async () => {
    const { planKey } = await lib()
    expect(planKey('Export rework', ['src/a/**'], undefined)).toBe(planKey('Export rework', ['src/a/**']))
    expect(planKey('Export rework', ['src/a/**'], 7)).not.toBe(planKey('Export rework', ['src/a/**']))
    expect(planKey('Export rework', ['src/a/**'], 7)).not.toBe(planKey('Export rework', ['src/a/**'], 8))
    expect(planKey('Export rework', ['src/a/**'], 7)).toBe(planKey('Export rework', ['src/a/**'], 7))
    expect(planKey('Export rework', [], 7)).toMatch(/^export-rework-[0-9a-f]{8}$/)
  })
})

// MOD-287: the landed file's type and parent lines, written beside the issue line, and stripped again when a landing is compared.
describe('MOD-287: the landed tail', () => {
  test('type, then parent when one is given, then the issue line', async () => {
    const { landedTail } = await import('../../hooks/lib/issuematch.ts')
    expect(landedTail({ type: 'task', parent: 9, number: 12, url: 'https://github.com/acme/widgets/issues/12' })).toBe('type: task\nparent: #9\nissue: #12 https://github.com/acme/widgets/issues/12\n')
    expect(landedTail({ type: 'bug', number: 3, url: 'https://github.com/acme/widgets/issues/3' })).toBe('type: bug\nissue: #3 https://github.com/acme/widgets/issues/3\n')
  })
  test('a parent of 0 (no feature number yet) is not written', async () => {
    const { landedTail } = await import('../../hooks/lib/issuematch.ts')
    expect(landedTail({ type: 'task', parent: 0, number: 4, url: 'u' })).toBe('type: task\nissue: #4 u\n')
  })
  test('withoutIssueLine takes the type and parent lines off with the issue line, so a resume compares the body alone', async () => {
    const { withoutIssueLine, withClosedLine } = await lib()
    const body = 'Some note.\n\n```scope\nsrc/a.ts\n```\n\nplan: abc-12345678\n'
    const { landedTail } = await import('../../hooks/lib/issuematch.ts')
    const filed = `${body}${landedTail({ type: 'task', parent: 9, number: 12, url: 'https://github.com/acme/widgets/issues/12' })}`
    expect(withoutIssueLine(filed)).toBe(body)
    expect(withoutIssueLine(withClosedLine(filed, '2026-11-01T10:00:00.000Z'))).toBe(body)
    // MOD-499: a title line before the type line goes too
    const titled = `${body}${landedTail({ title: 'A real title', type: 'task', parent: 9, number: 12, url: 'https://github.com/acme/widgets/issues/12' })}`
    expect(withoutIssueLine(titled)).toBe(body)
    expect(withoutIssueLine(withClosedLine(titled, '2026-11-01T10:00:00.000Z'))).toBe(body)
    const old = `${body}issue: #5 https://github.com/acme/widgets/issues/5\n`
    expect(withoutIssueLine(old)).toBe(body)
  })
})
