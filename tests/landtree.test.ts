// MOD-215: /delegation tree import and the tree_import tool: a multi-level plan file filed in one reviewed step.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, ROOT } from './harness'
import { parseTreePlan, treeCounts, countsLine } from '../hooks/lib/landtree'

const LANDED = `${ROOT}/.delegation/landed`
const PLANS = `${ROOT}/.delegation/plans`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const gitCfg = (url: string) => ({ [`${ROOT}/.git/config`]: `[remote "origin"]\n\turl = ${url}\n` })
const text = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
const importTool = ($: any, input: Record<string, unknown>) => $.tool.call({ tool: 'mcp__chassis-delegation__tree_import', ...input } as never)
const cmd = ($: any, args: string) => $.command.run({ command: 'delegation', args: `tree import ${args}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)
const gh = (w: any) => w.runs.map((r: { argv: string[] }) => r.argv).filter((a: string[]) => a[0] === 'gh' && a[1] !== 'repo')
const creates = (w: any) => gh(w).filter((a: string[]) => a[2] === 'create')
const planJson = (over: Record<string, unknown> = {}) => ({
  version: 1,
  items: [
    { type: 'epic', title: 'Alpha', children: [
      { type: 'feature', title: 'Beta', paths: ['src/**'], children: [
        { type: 'task', title: 'Gamma', paths: ['src/a.ts'] },
        { type: 'task', title: 'Delta', paths: ['src/b.ts'] },
      ] },
    ] },
  ],
  ...over,
})
const sim = (opts: { failCreateAt?: number; failText?: string } = {}) => {
  let n = 49
  let made = 0
  const issues = new Map<number, { title: string; state: string; parent?: number }>()
  const run = async (argv: string[]) => {
    if (argv[0] === 'sleep') return { exitCode: 0, stdout: '' }
    if (argv[0] !== 'gh' || argv[1] === 'repo') return undefined
    if (argv[2] === 'view') {
      const num = Number(argv[3])
      const it = issues.get(num)
      if (!it) return { exitCode: 1, stdout: '', stderr: 'not found' }
      return { exitCode: 0, stdout: JSON.stringify({ number: num, title: it.title, state: it.state, labels: [], body: '', subIssues: [] }) }
    }
    if (argv[2] === 'close') {
      const it = issues.get(Number(argv[3]))
      if (it) it.state = 'CLOSED'
      return { exitCode: 0, stdout: '' }
    }
    if (argv[2] !== 'create') return { exitCode: 0, stdout: '' }
    made++
    if (made === opts.failCreateAt) return { exitCode: 1, stdout: '', stderr: opts.failText ?? 'boom' }
    n++
    const p = argv.indexOf('--parent')
    issues.set(n, { title: argv[argv.indexOf('--title') + 1] as string, state: 'OPEN', ...(p >= 0 ? { parent: Number(argv[p + 1]) } : {}) })
    return { exitCode: 0, stdout: `https://github.com/o/r/issues/${n}\n` }
  }
  return { run, issues }
}
const setup = (on: any, run: any, plan: unknown = planJson(), name = 'p.json') =>
  world(on, { files: { [REPO_FILE]: JSON.stringify({ domains: ['mod'] }), ...gitCfg('https://github.com/o/r.git'), [`${PLANS}/${name}`]: JSON.stringify(plan) }, dirs: {}, run })
const rel = '.delegation/plans/p.json'

describe('MOD-215: tree import', () => {
  test('a dry run prints the tree and counts and runs no gh', async ($, on) => {
    const w = setup(on, sim().run)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true, dryRun: true }))
    const out2 = String((await cmd($, `${rel} --dry-run`)).text)
    for (const o of [out, out2]) {
      expect(o).toContain('epic: Alpha [scope: none]')
      expect(o).toContain('  feature: Beta [src/**]')
      expect(o).toContain('    task: Gamma [src/a.ts]')
      expect(o).toContain('counts: feature 1, epic 1, story 0, task 2 (4 items); new 4, may reuse 0, filed closed 0')
      expect(o).toContain('nothing filed')
    }
    expect(gh(w)).toEqual([])
    expect([...w.files.keys()].some(k => k.startsWith(LANDED))).toBe(false)
  })

  test('without confirm it only previews', async ($, on) => {
    const w = setup(on, sim().run)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel }))
    expect(out).toContain('nothing filed')
    expect(gh(w)).toEqual([])
  })

  test('a 3-level file is filed parents first, the numbers are written into the file', async ($, on) => {
    const g = sim()
    const w = setup(on, g.run)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(creates(w).map((a: string[]) => [a[a.indexOf('--title') + 1], a[a.indexOf('--label') + 1], a.includes('--parent') ? a[a.indexOf('--parent') + 1] : ''])).toEqual([
      ['Alpha', 'type:epic', ''],
      ['Beta', 'type:feature', '50'],
      ['Gamma', 'type:task', '51'],
      ['Delta', 'type:task', '51'],
    ])
    const saved = JSON.parse(w.files.get(`${PLANS}/p.json`) ?? '{}')
    expect(saved.items[0].issue).toBe(50)
    expect(saved.items[0].children[0].issue).toBe(51)
    expect(saved.items[0].children[0].children[1].issue).toBe(53)
    expect(w.files.get(`${PLANS}/p.json`)).toBe(`${JSON.stringify(saved, null, 2)}\n`)
    expect(w.files.get(`${LANDED}/gamma.md`) ?? '').toMatch(/^plan: p-[0-9a-f]{8}$/m)
    expect(out).toContain('filed #50')
    expect(w.clockSleeps.length + w.runs.filter((r: any) => r.argv[0] === 'sleep').length).toBeGreaterThanOrEqual(3)
  })

  test('MOD-625: a version 2 file is filed, the numbers are written into the file and the new fields stay', async ($, on) => {
    const g = sim()
    const v2 = {
      version: 2,
      items: [{
        type: 'epic', key: 'alpha', title: 'Alpha', outcome: 'Alpha works.', out_of_scope: ['Beta things'],
        acceptance: [{ line: 'Alpha runs', check: 'person' }],
        children: [{ type: 'task', key: 'gamma', title: 'Gamma', paths: ['src/a.ts'], checks: ['unit'] }],
      }],
      decisions: [{ text: 'Keep it small', why: 'Fewer parts' }],
      open_questions: [{ text: 'Later?', blocks: false }],
    }
    const w = setup(on, g.run, v2)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(out).toContain('filed #50')
    const saved = JSON.parse(w.files.get(`${PLANS}/p.json`) ?? '{}')
    expect(saved.items[0].issue).toBe(50)
    expect(saved.items[0].children[0].issue).toBe(51)
    expect([saved.items[0].key, saved.items[0].outcome, saved.items[0].acceptance]).toEqual(['alpha', 'Alpha works.', [{ line: 'Alpha runs', check: 'person' }]])
    expect(saved.items[0].children[0].checks).toEqual(['unit'])
    expect(saved.decisions).toEqual(v2.decisions)
  })

  test('MOD-627: a version 2 epic body holds its sections above Scope; a task body holds none', async ($, on) => {
    const g = sim()
    const v2 = {
      version: 2,
      items: [{
        type: 'epic', key: 'alpha', title: 'Alpha', paths: ['src/**'], outcome: 'Alpha works.', out_of_scope: ['Beta things'],
        acceptance: [{ line: 'Alpha runs', check: 'person' }],
        children: [{ type: 'task', key: 'gamma', title: 'Gamma', paths: ['src/a.ts'], checks: ['person'] }],
      }],
    }
    const w = setup(on, g.run, v2)
    await $.session.start(sessionStart)
    await importTool($, { file: rel, confirm: true })
    const epic = w.files.get(`${LANDED}/alpha.md`) ?? ''
    expect(epic).toContain('## Outcome\n\nAlpha works.')
    expect(epic).toContain('## Acceptance\n\n- Alpha runs [check: person]')
    expect(epic).toContain('## Out of scope\n\n- Beta things')
    expect(epic.indexOf('## Out of scope')).toBeLessThan(epic.indexOf('## Scope'))
    const task = w.files.get(`${LANDED}/gamma.md`) ?? ''
    expect(task.includes('## Outcome') || task.includes('## Acceptance') || task.includes('## Out of scope')).toBe(false)
  })

  test('a re-run after a partial failure files only the missing items', async ($, on) => {
    const g = sim({ failCreateAt: 3 })
    const w = setup(on, g.run)
    await $.session.start(sessionStart)
    const first = text(await importTool($, { file: rel, confirm: true }))
    expect(first).toContain('not filed: Gamma')
    expect(creates(w)).toHaveLength(3)
    w.runs.length = 0
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(creates(w).map((a: string[]) => a[a.indexOf('--title') + 1])).toEqual(['Gamma', 'Delta'])
    expect(creates(w)[0]).toContain('51')
    expect(out).toContain('already filed #50')
    expect(out).toContain('already filed #51')
  })

  test('MOD-314: a rate limit on the third create stops with the retry line and a re-run resumes', async ($, on) => {
    const g = sim({ failCreateAt: 3, failText: 'GraphQL: was submitted too quickly (createIssue)' })
    const w = setup(on, g.run)
    await $.session.start(sessionStart)
    const first = text(await importTool($, { file: rel, confirm: true }))
    expect(first.split('\n').pop()).toBe('filed 2 of 4; GitHub rate limit hit on "Gamma"; retry in a few minutes: run again then')
    expect(first).not.toContain('gh said:')
    expect(first).toContain('filed #50')
    expect(first).toContain('filed #51')
    w.runs.length = 0
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(creates(w).map((a: string[]) => a[a.indexOf('--title') + 1])).toEqual(['Gamma', 'Delta'])
    expect(out).toContain('already filed #50')
  })

  test('the batch of 20 stops the run and says how to continue', async ($, on) => {
    const g = sim()
    const many = planJson({ items: Array.from({ length: 22 }, (_, i) => ({ type: 'epic', title: `Epic ${i + 1}` })) })
    const w = setup(on, g.run, many)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(creates(w)).toHaveLength(20)
    expect(out.split('\n').pop()).toBe('filed 20 of 22; run again to continue')
    w.runs.length = 0
    const out2 = text(await importTool($, { file: rel, confirm: true }))
    expect(creates(w)).toHaveLength(2)
    expect(out2).not.toContain('run again to continue')
  })

  test('a validation error names the item path and files nothing', async ($, on) => {
    const bad = planJson({ items: [{ type: 'feature', title: 'A', children: [{ type: 'task', title: 'No paths' }] }] })
    const w = setup(on, sim().run, bad)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(out).toContain('items[0].children[0]: a task needs at least one path')
    expect(gh(w)).toEqual([])
  })

  test('a file outside .delegation/plans/ is refused', async ($, on) => {
    const w = setup(on, sim().run)
    w.files.set(`${ROOT}/plan.json`, JSON.stringify(planJson()))
    await $.session.start(sessionStart)
    for (const f of ['plan.json', '.delegation/plans/../../plan.json']) {
      const out = text(await importTool($, { file: f, confirm: true }))
      expect(out).toContain('.delegation/plans/')
    }
    expect(gh(w)).toEqual([])
  })

  test('a closed item is filed, then closed, a CLOSED reuse is accepted only with close', async ($, on) => {
    const g = sim()
    const plan = planJson({ items: [{ type: 'epic', title: 'Done thing', close: 'shipped in 1.0', children: [{ type: 'task', title: 'Part', paths: ['a'], close: 'shipped in 1.0' }] }] })
    const w = setup(on, g.run, plan)
    await $.session.start(sessionStart)
    const pre = text(await importTool($, { file: rel }))
    expect(pre).toContain('filed closed 2')
    await importTool($, { file: rel, confirm: true })
    expect(gh(w).filter((a: string[]) => a[2] === 'close').map((a: string[]) => a[3])).toEqual(['51', '50'])
    w.runs.length = 0
    await importTool($, { file: rel, confirm: true })
    expect(creates(w)).toHaveLength(0)
  })

  test('MOD-221: a CLOSED recorded issue with no close is reused, not filed again', async ($, on) => {
    const g = sim()
    g.issues.set(7, { title: 'Old', state: 'CLOSED' })
    const plan = planJson({ items: [
      { type: 'task', title: 'Old', paths: ['a'], issue: 7 },
      { type: 'epic', title: 'Wrap', close: 'shipped', children: [{ type: 'task', title: 'Kid', paths: ['b'], issue: 7 }] },
    ] })
    const w = setup(on, g.run, plan)
    await $.session.start(sessionStart)
    const pre = text(await importTool($, { file: rel }))
    expect(gh(w)).toEqual([])
    expect(pre).toContain('nothing filed')
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(out).toContain('already filed #7 (closed) Old')
    expect(out).toContain('already filed 2')
    expect(creates(w).map((a: string[]) => a[a.indexOf('--title') + 1])).toEqual(['Wrap'])
    expect(gh(w).filter((a: string[]) => a[2] === 'close').map((a: string[]) => a[3])).toEqual(['50'])
  })

  test('a parent in the file files the top items under it', async ($, on) => {
    const w = setup(on, sim().run, planJson({ parent: 7 }))
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel }))
    expect(out).toContain('under #7')
    await importTool($, { file: rel, confirm: true })
    expect(creates(w)[0]).toContain('7')
  })
})

describe('MOD-215: the validator is the same one the engine uses', () => {
  test('imports', () => {
    expect('errors' in parseTreePlan('{"version":1,"items":[{"type":"epic","title":"A"}]}')).toBe(false)
  })
})

describe('MOD-422: tree import takes bug and spike', () => {
  const plan = (items: unknown[]) => JSON.stringify({ version: 1, items })
  test('a bug under a story and a spike under a feature parse, and the counts line names them', () => {
    const r = parseTreePlan(plan([
      { type: 'epic', title: 'A', children: [
        { type: 'feature', title: 'B', paths: ['src/**'], children: [
          { type: 'story', title: 'C', paths: ['src/**'], children: [{ type: 'bug', title: 'D', paths: ['src/a.ts'] }] },
          { type: 'spike', title: 'E', paths: ['src/b.ts'] },
        ] },
      ] },
    ]))
    expect('errors' in r).toBe(false)
    if ('plan' in r) expect(countsLine(treeCounts(r.plan))).toContain('counts: feature 1, epic 1, story 1, task 0, bug 1, spike 1 (5 items)')
  })
  test('a plan without them prints the old counts line', () => {
    const r = parseTreePlan(plan([{ type: 'epic', title: 'A', children: [{ type: 'task', title: 'B', paths: ['src/a.ts'] }] }]))
    if (!('plan' in r)) throw new Error('did not parse')
    expect(countsLine(treeCounts(r.plan))).toBe('counts: feature 0, epic 1, story 0, task 1 (2 items); new 2, may reuse 0, filed closed 0')
  })
  test('a task under a bug is refused by the order rule', () => {
    const r = parseTreePlan(plan([{ type: 'bug', title: 'A', paths: ['src/**'], children: [{ type: 'task', title: 'B', paths: ['src/a.ts'] }] }]))
    expect('errors' in r && r.errors.join('\n')).toContain('a task cannot hang under a bug')
  })
  test('an unknown type is refused and the message lists the six', () => {
    const r = parseTreePlan(plan([{ type: 'chore', title: 'A', paths: ['src/a.ts'] }]))
    expect('errors' in r && r.errors.join('\n')).toContain('type must be one of feature, epic, story, task, bug, spike')
  })
})

describe('MOD-626: the plan check', () => {
  const v2 = (check = 'unti') => ({
    version: 2,
    items: [{ type: 'epic', key: 'alpha', title: 'Alpha', outcome: 'Alpha works.', acceptance: [{ line: 'Alpha runs on a save', check: 'unit' }], children: [
      { type: 'story', key: 'beta', title: 'Beta', acceptance: [{ line: 'Beta loads without error', check }], children: [{ type: 'task', title: 'Gamma', paths: ['src/a.ts'] }] },
    ] }],
  })
  const WHERE = 'items[0].children[0] "Beta"'
  const SENTENCE = 'acceptance line 1 names the check "unti", which this repo does not have (it has: unit, person)'
  const checked = (on: any, g: ReturnType<typeof sim>, strict: boolean, plan: unknown = v2()) =>
    world(on, { files: { [REPO_FILE]: JSON.stringify({ domains: ['mod'], gateMap: { unit: 'npm test' }, ...(strict ? { rules: 'strict' } : {}) }), ...gitCfg('https://github.com/o/r.git'), [`${PLANS}/p.json`]: JSON.stringify(plan) }, dirs: {}, run: g.run })

  test('a strict repo: the dry run prints the block with refused lines and files nothing', async ($, on) => {
    const g = sim()
    const w = checked(on, g, true)
    await $.session.start(sessionStart)
    const lines = text(await importTool($, { file: rel, dryRun: true })).split('\n')
    const at = lines.findIndex(l => l.startsWith('counts: '))
    expect(lines.slice(at + 1)).toEqual([
      'plan check (strict)',
      'acceptance:',
      '  alpha: Alpha runs on a save [unit]',
      '  beta: Beta loads without error [unti]',
      'order:',
      '  1. Gamma',
      'problems (1):',
      `  refused: ${WHERE}: ${SENTENCE}`,
      'result: fails (1 problem)',
      'nothing filed: dry run',
    ])
    expect(gh(w)).toHaveLength(0)
  })

  test('a loose repo: the same plan prints a warning and passes', async ($, on) => {
    const g = sim()
    checked(on, g, false)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, dryRun: true }))
    expect(out).toContain('plan check (loose)')
    expect(out).toContain(`  warning: ${WHERE}: ${SENTENCE}`)
    expect(out).toContain('result: passes with 1 warning')
  })

  test('a strict repo: a filing run is refused with no gh command and the file unchanged', async ($, on) => {
    const g = sim()
    const w = checked(on, g, true)
    await $.session.start(sessionStart)
    const before = w.files.get(`${PLANS}/p.json`)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(out.split('\n').at(-1)).toBe('tree import: refused: the plan fails its check (1 problem); nothing filed')
    expect(gh(w)).toHaveLength(0)
    expect(w.files.get(`${PLANS}/p.json`)).toBe(before)
  })

  test('a loose repo: a filing run prints the block and files the items', async ($, on) => {
    const g = sim()
    const w = checked(on, g, false)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(out).toContain('plan check (loose)')
    expect(out).toContain('result: passes with 1 warning')
    expect(out).toContain('filed #50')
    expect(creates(w)).toHaveLength(3)
  })

  test('a strict repo: a clean plan passes', async ($, on) => {
    const g = sim()
    checked(on, g, true, v2('unit'))
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, dryRun: true }))
    expect(out).toContain('problems: none')
    expect(out).toContain('result: passes')
  })
})

describe('MOD-636: tree import on a public repo with an empty redaction list', () => {
  const ASK = '/delegation config redact <words> (the product, customer, employer and repo names you must never publish)'
  const LINE = `o/r is public and your redaction list is empty; nothing is posted there until it is set: ${ASK}`
  const publicSim = () => {
    const g = sim()
    const run = async (argv: string[]) => (argv[0] === 'gh' && argv[1] === 'repo' ? { exitCode: 0, stdout: '{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}' } : g.run(argv))
    return run
  }
  test('a filing run returns the refused line, runs no create and leaves the plan file unchanged', async ($, on) => {
    const w = setup(on, publicSim())
    await $.session.start(sessionStart)
    const before = w.files.get(`${PLANS}/p.json`)
    expect(text(await importTool($, { file: rel, confirm: true }))).toBe(`refused: ${LINE}`)
    expect(gh(w)).toHaveLength(0)
    expect(w.files.get(`${PLANS}/p.json`)).toBe(before)
  })
  test('a dry run ends with the would-be-refused line', async ($, on) => {
    const w = setup(on, publicSim())
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, dryRun: true })).split('\n')
    expect(out.at(-2)).toBe('nothing filed: dry run')
    expect(out.at(-1)).toBe(`would be refused: ${LINE}`)
    expect(gh(w)).toHaveLength(0)
  })
})
