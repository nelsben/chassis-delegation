// MOD-459 (#695): after a store prune drops a task's records, the next spawn is numbered from the ledger, and a reviewer whose record
// is gone is answered from its ledger review row, not "the reviewer stopped".
import { expect } from 'claude-code/testing'
import { test } from './harness'
import type { TestBody } from 'claude-code/testing'
import { world, spawnInput, turnInput, sessionStart, ROOT, SCRATCH, type RunAnswer } from './harness'

type Tester = Parameters<TestBody>[0]
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const cfg = (args: string) => ({ command: 'delegation', args: `config ${args}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
const set = async ($: Tester, field: string, value: string) => {
  const out = String((await $.command.run(cfg(`${field} ${value}`))).text)
  expect(out.startsWith(`${field} = `)).toBe(true)
}
const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
const REPORT = (sha: string) => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=pass files=a/x.ts]]`
const GATES = JSON.stringify({ gateMap: { prettier: 'npx prettier --check {files}' } })
const MB = "b".repeat(40)
const nativeRun = () => {
  let head = ""
  return (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === "npx") return { exitCode: 0, stdout: "" }
    if (argv[0] !== "git") return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ""
    if (sub[0] === "rev-parse" && last.endsWith("^{commit}")) {
      head = last.slice(0, -"^{commit}".length).padEnd(40, "0")
      return { exitCode: 0, stdout: `${head}\n` }
    }
    if (sub[0] === "rev-parse" && sub[1] === "--verify") return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === "rev-parse" && last === "HEAD" && sub[1] !== "--abbrev-ref") return { exitCode: 0, stdout: `${head}\n` }
    if (sub[0] === "merge-base" && sub[1] !== "--is-ancestor") return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === "diff") return { exitCode: 0, stdout: "A\ta/x.ts\n" }
    return undefined
  }
}
const modWorld = (on: unknown, files: Record<string, string>) => world(on as never, { files: { [BRIEF]: HEADER + '\nbody', [REPO_FILE]: GATES, ...files }, run: nativeRun(), agentId: 'agent-4' })
const start = async ($: Tester, on: unknown) => {
  ;(on as (n: string, h: unknown) => void)('session.version', () => ({ value: { version: '2.1.332' } }))
  return $.session.start(sessionStart)
}
const ledgerRows = (w: { files: Map<string, string> }) => (w.files.get(LEDGER) ?? '').split('\n').filter(l => l.trim() !== '').map(l => JSON.parse(l) as Record<string, unknown>)
const dropKeys = (w: { store: Map<string, unknown> }, pick: (k: string) => boolean) => {
  for (const k of [...w.store.keys()]) if (pick(k)) w.store.delete(k)
}
const verdictTool = async ($: Tester) => {
  const r = (await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__verdict', task: 'T-4', waitSeconds: 0 } as never)) as { result?: unknown; text?: string }
  return typeof r.result === 'string' ? r.result : r.text ?? ''
}
const LEDGER_ATTEMPT = (attempt: number, at: number) => JSON.stringify({ event: 'spawn', task: 'T-4', subtask: 'main', attempt, lineage: attempt, budget: 3, tier: 'standard', alias: 'sonnet', purpose: 'build', at, sessionId: 'old' })

test('MOD-459 the task records gone, its ledger holding attempts 1 and 2: the next spawn is attempt 3', async ($, on) => {
  const w = modWorld(on, { [LEDGER]: LEDGER_ATTEMPT(1, 100) + '\n' + LEDGER_ATTEMPT(2, 200) + '\n' })
  await start($, on)
  await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
  const spawns = ledgerRows(w).filter(r => r.event === 'spawn' && r.task === 'T-4')
  expect(spawns.at(-1)).toMatchObject({ attempt: 3 })
})

test('MOD-459 with reviewSpawn mod: the reviewer record gone, its review row in the ledger: the answer carries the review counts from the ledger, not "the reviewer stopped"', async ($, on) => {
  const w = modWorld(on, {})
  await start($, on)
  await set($, 'review', 'on')
  await set($, 'reviewSpawn', 'mod')
  await set($, 'verdictVerbosity', 'full')
  await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
  await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd')))
  const verdict = ledgerRows(w).find(r => r.verdict === 'consistent' && r.task === 'T-4')
  expect(verdict).toBeDefined()
  const at = Number(verdict?.at ?? 0)
  // the store records go (the attempt and the reviewer's); the ledger keeps the spawn, the verdict and the reviewer's review row
  dropKeys(w, k => k.startsWith('delegation.') && !k.startsWith('delegation.prune') && !k.startsWith('delegation.brain'))
  const review = JSON.stringify({ task: 'T-4', subtask: 'main', attempt: 1, kind: 'review', lineage: 1, budget: 3, alias: 'sonnet', verdict: 'reviewed', at: at + 1000, verdictAt: at + 1000, review: { confirmed: 3, refuted: 0, unverifiable: 0 }, next: 'accept' })
  w.files.set(LEDGER, ledgerRows(w).map(r => JSON.stringify(r)).join('\n') + '\n' + review + '\n')
  const answer = await verdictTool($)
  expect(answer).toContain('(from the ledger: the store had no record)')
  expect(answer).toContain('confirmed')
  expect(answer).not.toContain('the reviewer stopped')
})
