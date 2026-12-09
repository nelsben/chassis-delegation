// MOD-453 (#663): lesson proposals in the engine. With lessonProposals off, an attempt-2 review asks for no lesson and
// writes no pending file. With it on, a proposal the ledger supports (the same class on two cards) is held as a pending
// line and noted on the review row; `/delegation lesson <domain> --approve <n>` moves that line into the lessons file.
import { expect, describe } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, usage, brainSpawn, spawnCallOf, sessionStart, ROOT, SCRATCH, type SpawnCall } from './harness'
import { delivered, nativeRun } from './hookskit'

type Tester = Parameters<TestBody>[0]
type On = Parameters<TestBody>[1]

const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
const BRIEF_TEXT = `${HEADER}\nDomain: frontend.\nbody`
const REPORT = (sha: string) => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=pass files=a/x.ts]]`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const GATEMAP = '{"prettier":"npx prettier --check {files}"}'
const OPTIONS = (lessonProposals: 'on' | 'off') => ({ review: 'on' as const, verdictVerbosity: 'full' as const, wakeOnVerdict: true, gateMap: GATEMAP, lessonProposals })
const commandOf = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never

// T-9 failed attempt 1 on scope and passed attempt 2; T-4 failed attempt 1 on scope, so its attempt 2 is the one reviewed.
const SEED = [
  { task: 'T-9', subtask: 'main', attempt: 1, kind: 'spawn', verdict: 'refuted', firstFailed: 'scope' },
  { task: 'T-9', subtask: 'main', attempt: 2, kind: 'resume', verdict: 'consistent' },
  { task: 'T-4', subtask: 'main', attempt: 1, kind: 'spawn', verdict: 'refuted', firstFailed: 'scope' },
]
const FIRST_ATTEMPT = { attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', source: 'brief', verdict: 'refuted', firstFailed: 'scope', at: 1 }
const LESSON = '[[lesson v=1 task=T-4 class=scope cites=T-9#1 confidence=medium cue="when the brief names a file outside scope" lesson="List every touched file in the scope line before handing back."]]'
const REVIEW_TEXT = ['confirmed: a/x.ts gains the parser — a/x.ts:12', LESSON, '[[review v=1 task=T-4 confirmed=1 refuted=0 unverifiable=0]]'].join('\n')

/** The attempt-2 review: the worker hands back, the brain starts the reviewer (its prompt is returned), the reviewer answers `text`. */
const reviewed = async ($: Tester, on: On, text: string, briefText: string = BRIEF_TEXT) => {
  const w = world(on as never, {
    files: { [BRIEF]: briefText, [LEDGER]: SEED.map(r => JSON.stringify(r)).join('\n') + '\n' },
    store: { 'delegation.tasks.T-4': [FIRST_ATTEMPT] },
    run: nativeRun({ gate: 0 }),
    agentId: 'agent-4',
  })
  await $.session.start(sessionStart)
  await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
  await $.turn.complete(turnInput('agent-4', 'Added the parser.\n' + REPORT('1234abcd')))
  const prompt = (spawnCallOf(delivered(w)) as SpawnCall).prompt
  await brainSpawn($, delivered(w), { tool_use_id: 'toolu_REVIEW01' })
  await $.turn.complete(turnInput('agent-2', text, usage('claude-haiku-4-5', 40_000, 2_000)))
  return { w, prompt }
}
const ledgerRows = (w: { files: Map<string, string> }) => (w.files.get(LEDGER) ?? '').split('\n').filter(l => l.trim() !== '').map(l => JSON.parse(l) as Record<string, unknown>)
const fileEnding = (w: { files: Map<string, string> }, end: string) => [...w.files.entries()].find(([k]) => k.endsWith(end))

describe('MOD-453: lesson proposals in the engine', () => {
  test('with lessonProposals off: the attempt-2 review asks for no lesson, and the hand-back writes no pending file or lesson row', { options: OPTIONS('off') }, async ($: Tester, on: On) => {
    const { w, prompt } = await reviewed($, on, REVIEW_TEXT)
    expect(prompt).not.toContain('## Lesson (optional)')
    expect(fileEnding(w, '.pending.md')).toBeUndefined()
    expect(ledgerRows(w).some(r => r.kind === 'lesson')).toBe(false)
  })

  test('with lessonProposals on: the review asks for a lesson, and a supported proposal is held as a pending line and noted', { options: OPTIONS('on') }, async ($: Tester, on: On) => {
    const { w, prompt } = await reviewed($, on, REVIEW_TEXT)
    expect(prompt).toContain('## Lesson (optional)')
    expect(prompt).toContain('T-9#1 scope')
    const pending = fileEnding(w, 'frontend.pending.md')?.[1] ?? ''
    expect(pending).toContain('# Pending lessons: frontend')
    expect(pending).toContain('List every touched file in the scope line before handing back. (cue: when the brief names a file outside scope; class scope; evidence T-9#1; confidence medium; from T-4)')
    expect(ledgerRows(w).some(r => r.kind === 'lesson' && r.lesson === 'pending')).toBe(true)
    expect([...w.store.values()].map(v => JSON.stringify(v)).join('\n')).toContain('note: lesson proposed: ')
  })

  test('with lessonProposals on and no Domain line in the brief: no pending file, and a refused lesson row with the reason', { options: OPTIONS('on') }, async ($: Tester, on: On) => {
    const { w } = await reviewed($, on, REVIEW_TEXT, `${HEADER}\nbody`)
    expect(fileEnding(w, '.pending.md')).toBeUndefined()
    const row = ledgerRows(w).find(r => r.kind === 'lesson')
    expect(row?.lesson).toBe('refused')
    expect(row?.reason).toBe('no Domain line in the brief')
  })

  test('--approve 1 moves the pending line into the lessons file', { options: OPTIONS('on') }, async ($: Tester, on: On) => {
    const { w } = await reviewed($, on, REVIEW_TEXT)
    expect(fileEnding(w, 'frontend.pending.md')).toBeDefined()
    const answer = String((await $.command.run(commandOf('lesson frontend --approve 1'))).text)
    expect(answer).toContain('lesson added to ')
    expect(fileEnding(w, 'frontend.md')?.[1]).toContain('- ')
    expect(fileEnding(w, 'frontend.md')?.[1]).toContain('List every touched file in the scope line before handing back. (from T-4; evidence T-9#1)')
    expect(fileEnding(w, 'frontend.pending.md')?.[1]).not.toContain('List every touched file')
  })
})
