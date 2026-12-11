// MOD-215: /delegation tree import and the tree_import tool: a multi-level plan file filed in one reviewed step.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, ROOT } from './harness'
import { parseTreePlan, treeCounts, countsLine, flatten } from '../hooks/lib/landtree'
import { approvalKey, approvalSum } from '../hooks/lib/planstate'

const LANDED = `${ROOT}/.delegation/landed`
const PLANS = `${ROOT}/.delegation/plans`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const gitCfg = (url: string) => ({ [`${ROOT}/.git/config`]: `[remote "origin"]\n\turl = ${url}\n` })
const text = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
const importTool = ($: any, input: Record<string, unknown>) => ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree_import', ...input } as never)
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
  let k = 900
  const issues = new Map<number, { title: string; state: string; parent?: number }>()
  // MOD-640: the comments posted so far on each issue, and the world's files (set by setup) to read a posted body file from
  const comments = new Map<number, { body: string; createdAt: string; url: string; authorAssociation: string; isMinimized: boolean }[]>()
  const bag: { files?: Map<string, string> } = {}
  const run = async (argv: string[]) => {
    if (argv[0] === 'sleep') return { exitCode: 0, stdout: '' }
    if (argv[0] !== 'gh' || argv[1] === 'repo') return undefined
    if (argv[2] === 'comment') {
      const num = Number(argv[3])
      const url = `https://github.com/o/r/issues/${num}#issuecomment-${k}`
      const list = comments.get(num) ?? []
      list.push({ body: bag.files?.get(argv[argv.indexOf('--body-file') + 1] as string) ?? '', createdAt: `2026-12-10T00:${String(Math.floor((k - 900) / 60)).padStart(2, '0')}:${String((k - 900) % 60).padStart(2, '0')}Z`, url, authorAssociation: 'OWNER', isMinimized: false })
      comments.set(num, list)
      k++
      return { exitCode: 0, stdout: `${url}\n` }
    }
    if (argv[2] === 'view' && argv.includes('number,state,comments')) return { exitCode: 0, stdout: JSON.stringify({ number: Number(argv[3]), state: 'OPEN', comments: comments.get(Number(argv[3])) ?? [] }) }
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
  return { run: Object.assign(run, { bag }), issues, comments }
}
const setup = (on: any, run: any, plan: unknown = planJson(), name = 'p.json', store: Record<string, unknown> = {}) => {
  const w = world(on, { files: { [REPO_FILE]: JSON.stringify({ domains: ['mod'] }), ...gitCfg('https://github.com/o/r.git'), [`${PLANS}/${name}`]: JSON.stringify(plan) }, dirs: {}, store, run })
  if (run.bag) run.bag.files = w.files
  return w
}
/** MOD-640: a version 2 plan with `approved` on the epics and features of these keys, and the store records that go with them. */
const approve = (plan: any, keys: string[], name = 'p.json'): { plan: any; store: Record<string, unknown> } => {
  const parsed = parseTreePlan(JSON.stringify(plan))
  if (!('plan' in parsed)) throw new Error(parsed.errors.join(';'))
  const store: Record<string, unknown> = {}
  const copy = JSON.parse(JSON.stringify(plan))
  for (const n of flatten(parsed.plan.items)) {
    if (n.key === undefined || !keys.includes(n.key)) continue
    const sum = approvalSum(n)
    let node: any = { children: copy.items }
    for (const i of n.idx) node = node.children[i]
    node.approved = { on: '2026-12-10', sum }
    store[approvalKey(`${PLANS}/${name}`, n.key)] = { sum, on: '2026-12-10' }
  }
  return { plan: copy, store }
}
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
    const ok = approve(v2, ['alpha'])
    const w = setup(on, g.run, ok.plan, 'p.json', ok.store)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(out).toContain('filed #50')
    const saved = JSON.parse(w.files.get(`${PLANS}/p.json`) ?? '{}')
    expect(saved.items[0].issue).toBe(50)
    expect(saved.items[0].children[0].issue).toBe(51)
    expect([saved.items[0].key, saved.items[0].outcome, saved.items[0].acceptance]).toEqual(['alpha', 'Alpha works.', [{ line: 'Alpha runs', check: 'person' }]])
    expect(saved.items[0].children[0].checks).toEqual(['unit'])
    expect(saved.decisions).toEqual(v2.decisions.map(d => ({ ...d, entry: expect.stringMatching(/^https:\/\/github\.com\/o\/r\/issues\/50#issuecomment-\d+$/) })))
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
    const ok = approve(v2, ['alpha'])
    const w = setup(on, g.run, ok.plan, 'p.json', ok.store)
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
  const checked = (on: any, g: ReturnType<typeof sim>, strict: boolean, plan: unknown = v2(), store: Record<string, unknown> = {}) => {
    const w = world(on, { files: { [REPO_FILE]: JSON.stringify({ domains: ['mod'], gateMap: { unit: 'npm test' }, ...(strict ? { rules: 'strict' } : {}) }), ...gitCfg('https://github.com/o/r.git'), [`${PLANS}/p.json`]: JSON.stringify(plan) }, dirs: {}, store, run: g.run })
    g.run.bag.files = w.files
    return w
  }

  test('a strict repo: the dry run prints the block with refused lines and files nothing', async ($, on) => {
    const g = sim()
    const ok = approve(v2(), ['alpha'])
    const w = checked(on, g, true, ok.plan, ok.store)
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
    const ok = approve(v2(), ['alpha'])
    const w = checked(on, g, false, ok.plan, ok.store)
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

describe('MOD-640: filing a version 2 plan needs approval, and posts it', () => {
  const acc = [{ line: 'Alpha runs', check: 'person' }]
  const v2 = (extra: Record<string, unknown> = {}) => ({
    version: 2,
    items: [{ type: 'epic', key: 'alpha', title: 'Alpha', outcome: 'Alpha works.', acceptance: acc, children: [{ type: 'task', key: 'gamma', title: 'Gamma', paths: ['src/a.ts'], checks: ['person'] }] }],
    ...extra,
  })
  const sumOf = (plan: any, key: string): string => {
    const r = parseTreePlan(JSON.stringify(plan))
    if (!('plan' in r)) throw new Error(r.errors.join(';'))
    return approvalSum(flatten(r.plan.items).find(n => n.key === key)!)
  }
  const comments = (w: any) => gh(w).filter((a: string[]) => a[2] === 'comment')
  const bodyOf = (w: any, a: string[]) => w.files.get(a[a.indexOf('--body-file') + 1]) ?? ''
  const saved = (w: any) => JSON.parse(w.files.get(`${PLANS}/p.json`) ?? '{}')

  test('an epic that is not approved is not filed, and the output says so', async ($, on) => {
    const w = setup(on, sim().run, v2())
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(creates(w)).toHaveLength(0)
    expect(comments(w)).toHaveLength(0)
    expect(out).toContain('not filed: "Alpha" waits for approval')
    expect(out).not.toContain('Gamma" waits')
    expect(out.split('\n').at(-1)).toBe('tree import: done; filed 0, already filed 0, waiting for approval 2')
  })

  test('the preview prints the not filed line before the last line', async ($, on) => {
    const w = setup(on, sim().run, v2())
    await $.session.start(sessionStart)
    const lines = text(await importTool($, { file: rel, dryRun: true })).split('\n')
    expect(lines.at(-1)).toBe('nothing filed: dry run')
    expect(lines.at(-2)).toBe('not filed: "Alpha" waits for approval')
    expect(gh(w)).toHaveLength(0)
  })

  test('the approved epic is filed, its approval is posted on it, and the url is written into the file; a second run posts nothing', async ($, on) => {
    const g = sim()
    const ok = approve(v2(), ['alpha'])
    const w = setup(on, g.run, ok.plan, 'p.json', ok.store)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(creates(w)).toHaveLength(2)
    expect(comments(w)).toHaveLength(1)
    const [c] = comments(w)
    expect(c[3]).toBe('50')
    const body = bodyOf(w, c)
    expect(body.split('\n')[0]).toBe('Decision · approved by the owner on 2026-12-10')
    expect(body).toContain(`Approval: ${sumOf(v2(), 'alpha')}`)
    expect(body).toContain('Outcome: Alpha works.')
    expect(body).toContain('- Alpha runs [check: person]')
    expect(saved(w).items[0].approved.entry).toBe('https://github.com/o/r/issues/50#issuecomment-900')
    expect(out).toContain('posted on #50: Decision · approved by the owner on 2026-12-10')
    expect(out.split('\n').at(-1)).toBe('tree import: done; filed 2, already filed 0')
    w.runs.length = 0
    const again = text(await importTool($, { file: rel, confirm: true }))
    expect(comments(w)).toHaveLength(0)
    expect(creates(w)).toHaveLength(0)
    expect(again).toContain('already filed #50')
  })

  test('two decisions and a blocking question are posted on the epic after the last item, and not again', async ($, on) => {
    const g = sim()
    const ok = approve(v2({ decisions: [{ text: 'Keep it small', why: 'Fewer parts' }, { text: 'Use JSON', why: 'Readable' }], open_questions: [{ text: 'Later?', blocks: true }] }), ['alpha'])
    const w = setup(on, g.run, ok.plan, 'p.json', ok.store)
    await $.session.start(sessionStart)
    await importTool($, { file: rel, confirm: true })
    const all = comments(w)
    expect(all.map((a: string[]) => a[3])).toEqual(['50', '50', '50', '50'])
    const posts = all.slice(1).map((a: string[]) => bodyOf(w, a))
    expect(posts[0].split('\n')[0]).toBe('Decision · Keep it small')
    expect(posts[0]).toContain('Fewer parts')
    expect(posts[1].split('\n')[0]).toBe('Decision · Use JSON')
    expect(posts[2].split('\n')[0]).toBe('Question · Later?')
    expect(posts[2]).toContain('Blocks: yes')
    const file = saved(w)
    expect(file.decisions.map((d: any) => d.entry)).toEqual(['https://github.com/o/r/issues/50#issuecomment-901', 'https://github.com/o/r/issues/50#issuecomment-902'])
    expect(file.open_questions[0].entry).toBe('https://github.com/o/r/issues/50#issuecomment-903')
    w.runs.length = 0
    await importTool($, { file: rel, confirm: true })
    expect(comments(w)).toHaveLength(0)
  })

  test('a long decision text is cut in the title and whole in the body', async ($, on) => {
    const long = `${'word '.repeat(30)}end`
    const ok = approve(v2({ decisions: [{ text: long, why: 'Because' }] }), ['alpha'])
    const w = setup(on, sim().run, ok.plan, 'p.json', ok.store)
    await $.session.start(sessionStart)
    await importTool($, { file: rel, confirm: true })
    const post = bodyOf(w, comments(w)[1])
    const first = post.split('\n')[0]
    expect(first).toBe(`Decision · ${long.slice(0, 119)}…`)
    expect(post).toContain(`${long}\n\nBecause`)
  })

  test('a feature filed earlier whose paths were widened: nothing under it is filed and the line says so', async ($, on) => {
    const g = sim()
    g.issues.set(50, { title: 'Alpha', state: 'OPEN' })
    g.issues.set(51, { title: 'Beta', state: 'OPEN' })
    const base = (paths: string[]) => ({
      version: 2,
      items: [{ type: 'epic', key: 'alpha', title: 'Alpha', issue: 50, children: [{ type: 'feature', key: 'beta', title: 'Beta', issue: 51, paths, children: [{ type: 'task', title: 'Gamma', paths: ['src/a.ts'] }] }] }],
    })
    const ok = approve(base(['src/**']), ['alpha', 'beta'])
    ok.plan.items[0].approved.entry = 'https://github.com/o/r/issues/50#issuecomment-1'
    ok.plan.items[0].children[0].approved.entry = 'https://github.com/o/r/issues/51#issuecomment-2'
    ok.plan.items[0].children[0].paths = ['src/**', 'lib/**']
    const w = setup(on, g.run, ok.plan, 'p.json', ok.store)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(creates(w)).toHaveLength(0)
    expect(comments(w)).toHaveLength(0)
    expect(out).toContain('"Beta" changed since approval: record a Scope change entry on #51 and ask the owner to approve it again')
    expect(out).not.toContain('already filed #51')
    expect(out.split('\n').at(-1)).toBe('tree import: done; filed 0, already filed 1, waiting for approval 1')
  })

  test('a reused approved epic whose issue already holds the approval: no comment is posted and its url is written back', async ($, on) => {
    const g = sim()
    g.issues.set(50, { title: 'Alpha', state: 'OPEN' })
    const plan = v2()
    ;(plan.items[0] as any).issue = 50
    const sum = sumOf(plan, 'alpha')
    const ok = approve(plan, ['alpha'])
    const url = 'https://github.com/o/r/issues/50#issuecomment-77'
    g.comments.set(50, [{ body: `Decision · approved by the owner on 2026-12-09\n\nApproval: ${sum}`, createdAt: '2026-12-09T00:00:00Z', url, authorAssociation: 'OWNER', isMinimized: false }])
    const w = setup(on, g.run, ok.plan, 'p.json', ok.store)
    await $.session.start(sessionStart)
    await importTool($, { file: rel, confirm: true })
    expect(comments(w)).toHaveLength(0)
    expect(saved(w).items[0].approved.entry).toBe(url)
  })

  test('a reused approved epic with an older approval of another sum posts a scope change approval', async ($, on) => {
    const g = sim()
    g.issues.set(50, { title: 'Alpha', state: 'OPEN' })
    const plan = v2()
    ;(plan.items[0] as any).issue = 50
    const ok = approve(plan, ['alpha'])
    g.comments.set(50, [
      { body: 'Decision · approved by the owner on 2026-12-01\n\nApproval: 000000000000', createdAt: '2026-12-01T00:00:00Z', url: 'https://github.com/o/r/issues/50#issuecomment-70', authorAssociation: 'OWNER', isMinimized: false },
      { body: 'Scope change · more paths', createdAt: '2026-12-02T00:00:00Z', url: 'https://github.com/o/r/issues/50#issuecomment-71', authorAssociation: 'OWNER', isMinimized: false },
    ])
    const w = setup(on, g.run, ok.plan, 'p.json', ok.store)
    await $.session.start(sessionStart)
    await importTool($, { file: rel, confirm: true })
    const [c] = comments(w)
    const body = bodyOf(w, c)
    expect(body.split('\n')[0]).toBe('Decision · scope change approved by the owner on 2026-12-10')
    expect(body).toContain('Answers: https://github.com/o/r/issues/50#issuecomment-71')
  })

  test('a story under an approved epic is filed and a feature that is not approved is held with what is under it', async ($, on) => {
    const plan = { version: 2, items: [{ type: 'epic', key: 'alpha', title: 'Alpha', children: [
      { type: 'story', title: 'Story', acceptance: acc, children: [{ type: 'task', title: 'T1', paths: ['a.ts'] }] },
      { type: 'feature', key: 'beta', title: 'Beta', paths: ['b/**'], children: [{ type: 'task', title: 'T2', paths: ['b/a.ts'] }] },
    ] }] }
    const ok = approve(plan, ['alpha'])
    const w = setup(on, sim().run, ok.plan, 'p.json', ok.store)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(creates(w).map((a: string[]) => a[a.indexOf('--title') + 1])).toEqual(['Alpha', 'Story', 'T1'])
    expect(out).toContain('not filed: "Beta" waits for approval')
    expect(out.split('\n').at(-1)).toBe('tree import: done; filed 3, already filed 0, waiting for approval 2')
  })

  test('a refused approval post stops the run with the reason and files nothing under the item', async ($, on) => {
    const g = sim()
    const run = async (argv: string[]) => (argv[0] === 'gh' && argv[2] === 'comment' ? { exitCode: 1, stdout: '', stderr: 'no access' } : g.run(argv))
    ;(run as any).bag = g.run.bag
    const ok = approve(v2(), ['alpha'])
    const w = setup(on, run, ok.plan, 'p.json', ok.store)
    await $.session.start(sessionStart)
    const out = text(await importTool($, { file: rel, confirm: true }))
    expect(creates(w)).toHaveLength(1)
    expect(out.split('\n').at(-1)).toBe('tree import: the approval entry was not posted on #50: gh said: no access')
    expect(saved(w).items[0].issue).toBe(50)
    expect(saved(w).items[0].approved.entry).toBeUndefined()
  })
})
