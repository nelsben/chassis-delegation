// MOD-449 (#651): a card dispatched into another repo takes review and reviewSpawn from that repo's own config when it sets them,
// else the session's. The dispatch names the settings when they differ; a consistent hand-back starts the reviewer through the mod
// when the other repo says reviewSpawn mod while the session's is brain.
import { expect } from 'claude-code/testing'
import { test } from './harness'
import type { TestBody } from 'claude-code/testing'
import { world, spawnInput, turnInput, sessionStart, commandInput, ROOT, SCRATCH, type RunAnswer } from './harness'

type Tester = Parameters<TestBody>[0]
const OTHER = '/other'
const NAME = 'T-4-the-thing.md'
const CARD = '---\nid: T-4\ntitle: The thing\ndomain: frontend\ntier: standard\nstatus: queued\nscope: [a/**]\nforbid: [b/**]\ngate: prettier\nbudget: 3-attempts\n---\n## Why\nA card.\n'
const GATE_MAP = { prettier: 'npx prettier --check {files}' }
const otherConfig = (extra: Record<string, unknown>) => JSON.stringify({ cardDir: 'docs/cards', domains: ['frontend'], gateMap: GATE_MAP, ...extra })
const cfg = (args: string) => ({ command: 'delegation', args: `config ${args}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
const set = async ($: Tester, field: string, value: string) => {
  const out = String((await $.command.run(cfg(`${field} ${value}`))).text)
  expect(out.startsWith(`${field} = `)).toBe(true)
}
const start = async ($: Tester, on: unknown) => {
  ;(on as (n: string, h: unknown) => void)('session.version', () => ({ value: { version: '2.1.332' } }))
  return $.session.start(sessionStart)
}
// a repo with a config keeps its cards in its own cardDir; one without has them on the session's board, .delegation/cards/<its folder name>/
const BOARD = `${ROOT}/.delegation/cards/other`
const files = (config: string | undefined): Record<string, string> => ({
  [config !== undefined ? `${OTHER}/docs/cards/${NAME}` : `${BOARD}/${NAME}`]: CARD,
  ...(config !== undefined ? { [`${OTHER}/.chassis-delegation.json`]: config } : {}),
  [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: GATE_MAP }),
})
const dirs = (config: string | undefined): Record<string, string[]> => ({ [OTHER]: [], [`${OTHER}/.git`]: [], ...(config !== undefined ? { [`${OTHER}/docs/cards`]: [NAME] } : { [BOARD]: [NAME] }) })
const dry = async ($: Tester) => String((await $.command.run(commandInput(`T-4 --dry-run --repo ${OTHER}`))).text)
const NOTE_START = "note: this card uses other's review settings:"

test('MOD-449 a dry run for a repo whose config sets reviewSpawn mod names the settings when they differ from the session\'s', async ($, on) => {
  world(on as never, { files: files(otherConfig({ reviewSpawn: 'mod' })), dirs: dirs(otherConfig({ reviewSpawn: 'mod' })), run: () => undefined })
  await start($, on)
  await set($, 'review', 'on-frontier')
  const out = await dry($)
  expect(out).toContain(`   note: this card uses other's review settings: review on-frontier, reviewSpawn mod (this session's: review on-frontier, reviewSpawn brain)`)
  const lines = out.split('\n')
  const at = lines.findIndex(l => l.startsWith(`   repo: ${OTHER} `))
  expect(at).toBeGreaterThan(-1)
  expect(lines[at + 1]).toContain(NOTE_START)
})

test('MOD-449 a repo with no config prints no note', async ($, on) => {
  world(on as never, { files: files(undefined), dirs: dirs(undefined), run: () => undefined })
  await start($, on)
  const out = await dry($)
  expect(out).toContain(`repo: ${OTHER} (config: none`)
  expect(out).not.toContain('note: this card uses')
})

test('MOD-449 a repo whose config sets the same values as the session\'s prints no note', async ($, on) => {
  world(on as never, { files: files(otherConfig({ review: 'on-frontier', reviewSpawn: 'brain' })), dirs: dirs(otherConfig({})), run: () => undefined })
  await start($, on)
  const out = await dry($)
  expect(out).toContain(`repo: ${OTHER} (config: its own`)
  expect(out).not.toContain('note: this card uses')
})

// ---- the verdict path ------------------------------------------------------------------------------
const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const header = (repo: string) => `[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier repo=${repo} budget=3-attempts report=chassis.report.v1]]`
const REPORT = (sha: string) => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=pass files=a/x.ts]]`
const MB = 'b'.repeat(40)
const nativeRun = () => {
  let head = ''
  return (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npx') return { exitCode: 0, stdout: '' }
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ''
    if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) {
      head = last.slice(0, -'^{commit}'.length).padEnd(40, '0')
      return { exitCode: 0, stdout: `${head}\n` }
    }
    if (sub[0] === 'rev-parse' && sub[1] === '--verify') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'rev-parse' && last === 'HEAD' && sub[1] !== '--abbrev-ref') return { exitCode: 0, stdout: `${head}\n` }
    if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'diff') return { exitCode: 0, stdout: 'A\ta/x.ts\n' }
    return undefined
  }
}
const verdictTool = async ($: Tester) => {
  const r = (await $.tool.call({ tool: 'mcp__chassis-delegation__verdict', task: 'T-4', waitSeconds: 0 } as never)) as { result?: unknown; text?: string }
  return typeof r.result === 'string' ? r.result : r.text ?? ''
}
const reviewSpawns = (w: { spawns: unknown[] }) => w.spawns.filter(s => String((s as { prompt?: unknown }).prompt ?? '').startsWith('[[review-of v=1 task=T-4'))
const handBack = async ($: Tester, on: unknown, config: string | undefined) => {
  const w = world(on as never, { files: { ...files(config), [BRIEF]: header(OTHER) + '\nbody' }, dirs: dirs(config), run: nativeRun(), agentId: 'agent-4', store: { [`delegation.taskRepo.T-4@${ROOT}`]: OTHER } })
  await start($, on)
  await set($, 'review', 'on')
  await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
  await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
  return { w, answer: await verdictTool($) }
}

test('MOD-449 a consistent hand-back for a repo whose config says reviewSpawn mod starts the reviewer through the mod, though the session\'s is brain', async ($, on) => {
  const { w, answer } = await handBack($, on, otherConfig({ reviewSpawn: 'mod' }))
  expect(reviewSpawns(w)).toHaveLength(1)
  expect(answer).toContain('review still running after 0s; call verdict again')
  expect(answer).not.toContain('make this Agent call')
})

test('MOD-449 the same hand-back for a repo with no config keeps the session\'s brain: the verdict carries the reviewer\'s spawn block', async ($, on) => {
  const { w, answer } = await handBack($, on, undefined)
  expect(reviewSpawns(w)).toHaveLength(0)
  expect(answer).toContain('spawn: Agent')
})
