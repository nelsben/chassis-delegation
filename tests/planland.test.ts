// MOD-633 (#977): inside an approved feature the land tool files a story, task, bug or spike without confirm and adds it to the plan file; a path outside is refused.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, ROOT } from './harness'
import { parseTreePlan, flatten } from '../hooks/lib/landtree'
import { approvalKey, approvalSum } from '../hooks/lib/planstate'

const PLANS = `${ROOT}/.delegation/plans`
const FILE = `${PLANS}/save.json`
const REL = '.delegation/plans/save.json'
const LANDED = `${ROOT}/.delegation/landed`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const URL42 = 'https://github.com/o/r/issues/42'
const acc = { line: 'It saves', check: 'unit' }
const tool = ($: any, input: Record<string, unknown>) => ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__land', ...input } as never)
const text = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
const ghRun = async (argv: string[]) => (argv[0] === 'gh' && argv[1] !== 'repo' ? { exitCode: 0, stdout: `${URL42}\n` } : undefined)
const items = (approved?: { on: string; sum: string }) => [
  { type: 'epic', title: 'Epic', outcome: 'O', acceptance: [acc], children: [
    { type: 'feature', title: 'Save', key: 'save', issue: 10, outcome: 'It saves', acceptance: [acc], paths: ['src/save/**'], ...(approved ? { approved } : {}), children: [
      { type: 'story', title: 'Story', issue: 11, acceptance: [acc], paths: ['src/save/**'], children: [] },
    ] },
  ] },
]
const sumOf = (): string => {
  const parsed = parseTreePlan(JSON.stringify({ version: 2, items: items() }))
  if (!('plan' in parsed)) throw new Error(parsed.errors.join(';'))
  return approvalSum(flatten(parsed.plan.items).find(n => n.key === 'save')!)
}
const planText = () => JSON.stringify({ version: 2, items: items({ on: '2026-12-10', sum: sumOf() }) }, null, 2)
const setup = (on: any, opts: { record?: boolean; plan?: boolean } = {}) => {
  const record = opts.record !== false
  const hasPlan = opts.plan !== false
  return world(on, {
    files: { [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards' }), [`${ROOT}/.git/config`]: '[remote "origin"]\n\turl = https://github.com/o/r.git\n', ...(hasPlan ? { [FILE]: planText() } : {}) },
    dirs: hasPlan ? { [PLANS]: ['save.json'] } : {},
    store: record ? { [approvalKey(FILE, 'save')]: { sum: sumOf(), on: '2026-12-10' } } : {},
    run: ghRun,
  })
}
const creates = (w: any) => w.runs.filter((r: any) => r.argv[0] === 'gh' && r.argv[1] === 'issue' && r.argv[2] === 'create')

describe('MOD-633: land inside an approved feature', () => {
  test('a task inside the paths is filed without confirm and added to the plan file', async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    const out = text(await tool($, { type: 'task', title: 'Format it', parent: 11, paths: ['src/save/format.ts'] }))
    expect(creates(w)).toHaveLength(1)
    expect(out).toContain(`filed #42 ${URL42}`)
    const lines = out.split('\n')
    const a = lines.indexOf(`filed without confirm: inside the approved feature "Save" (${REL})`)
    expect(a).toBeGreaterThan(0)
    expect(lines[a + 1]).toBe(`added to the plan ${REL} under "Story"`)
    expect(a + 1).toBe(lines.length - 2)
    const story = JSON.parse(w.files.get(FILE) ?? '').items[0].children[0].children[0]
    expect(story.children).toEqual([{ type: 'task', title: 'Format it', paths: ['src/save/format.ts'], issue: 42 }])
  })

  test('a path outside is refused with the line: no gh, no landed file, with or without confirm or dryRun', async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    const line = `land refused: src/load/x.ts sits outside the approved feature "Save" (#10) in ${REL}; widen its paths and ask the owner to approve it again (/delegation plan approve ${REL} save)`
    for (const extra of [{}, { confirm: true }, { dryRun: true }]) {
      expect(text(await tool($, { type: 'task', title: 'Load it', parent: 11, paths: ['src/load/x.ts'], ...extra }))).toBe(line)
    }
    expect(w.runs.some(r => r.argv[0] === 'gh' && r.argv[1] !== 'repo')).toBe(false)
    expect([...w.files.keys()].some(k => k.startsWith(LANDED))).toBe(false)
  })

  test('an approval not recorded here: the preview, nothing filed', async ($, on) => {
    const w = setup(on, { record: false })
    await $.session.start(sessionStart)
    const out = text(await tool($, { type: 'task', title: 'Format it', parent: 11, paths: ['src/save/format.ts'] }))
    expect(out.split('\n').pop()).toBe('nothing filed: call land again with confirm: true once the person says yes')
    expect(w.runs.some(r => r.argv[0] === 'gh' && r.argv[1] !== 'repo')).toBe(false)
  })

  test('dryRun stays a dry run and the plan file is unchanged', async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    const out = text(await tool($, { type: 'task', title: 'Format it', parent: 11, paths: ['src/save/format.ts'], dryRun: true }))
    expect(out).toContain('nothing was filed or dispatched')
    expect(w.runs.some(r => r.argv[0] === 'gh' && r.argv[1] !== 'repo')).toBe(false)
    expect(w.files.get(FILE)).toBe(planText())
  })

  test('no plan folder: the existing preview', async ($, on) => {
    const w = setup(on, { plan: false })
    await $.session.start(sessionStart)
    const out = text(await tool($, { type: 'task', title: 'Format it', parent: 11, paths: ['src/save/format.ts'] }))
    expect(out.split('\n').pop()).toBe('nothing filed: call land again with confirm: true once the person says yes')
    expect(w.runs.some(r => r.argv[0] === 'gh' && r.argv[1] !== 'repo')).toBe(false)
  })
})
