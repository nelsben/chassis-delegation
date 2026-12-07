// MOD-549: where the repo file's `early` list names modResume, the mod sends the first resume itself for a verdict refuted on the gate, the red test or the sha, or one that asks the worker to prove a claim. Engine tests (autoEscalate off throughout unless named); the pure deciding function is in tests/node/modresume.node.mjs.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, spawnInput, turnInput, brainSpawn, usage, ROOT, SCRATCH } from './harness'
import { records, delivered, nativeRun } from './hookskit'

const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
const PROMPT = `Your brief is the file ${BRIEF}.`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const GATE = { prettier: 'npx prettier --check {files}' }
const REPORT = (sha: string, files = 'a/x.ts', gate = 'pass') => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=${gate} files=${files}]]`
const FULL = { options: { verdictVerbosity: 'full' } } as const
const RED = 'claim gate: failed — gate=pass claimed but the gate is RED at 1234abcd'
const SEND_TAIL = 'resume agent=agent-4 — SendMessage it the verifier lines below'

type On = Parameters<typeof world>[0]
type Over = { header?: string; early?: string[]; gateMap?: boolean; run?: ReturnType<typeof nativeRun>; says?: string; refuse?: string; options?: Record<string, unknown> }

const recentOf = (w: { store: Map<string, unknown> }) => (w.store.get('delegation.recent.sess-1') ?? []) as { owed?: string; line: string }[]
const rows = (w: { appended: { type: string; text: string }[]; logs: string[] }) => [...w.appended.filter(a => a.type === 'user').map(a => a.text), ...w.logs].filter(t => t.startsWith('chassis-delegation: verdict='))
const ledgerOf = (w: { files: Map<string, string> }) => (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)

/** The worker hands back once; `refuse` makes the host refuse the mod's send with that reason. Returns the world and what the mod sent. */
const handBack = async ($: any, on: On, o: Over = {}) => {
  const sends: string[] = []
  const w = world(on, {
    files: { [BRIEF]: (o.header ?? HEADER) + '\nbody', [REPO_FILE]: JSON.stringify({ ...(o.gateMap === false ? {} : { gateMap: GATE }), early: o.early ?? ['modResume'] }) },
    run: o.run ?? nativeRun(),
    agentId: 'agent-4',
    ...(o.refuse !== undefined ? { skip: ['session.send'] } : {}),
  })
  if (o.refuse !== undefined) {
    ;(on as unknown as (n: string, h: unknown) => void)('session.send', (_$: unknown, e: { text: string }) => (sends.push(e.text), { isDelivered: false, reason: o.refuse }))
  }
  await $.session.start(sessionStart)
  await $.agent.spawn(spawnInput({ prompt: PROMPT }))
  await $.turn.complete(turnInput('agent-4', o.says ?? 'Done.\n' + REPORT('1234abcd')))
  return { w, sent: () => (o.refuse !== undefined ? sends : w.sent.map(m => m.text)) }
}

describe('MOD-549: modResume', () => {
  test('modResume named, autoEscalate off: a verdict refuted on the gate sends the worker one message and the row says resumed by the mod', FULL, async ($, on) => {
    const { w, sent } = await handBack($, on)
    expect(w.sent).toHaveLength(1)
    expect(w.sent[0]?.to).toBe('agent-4')
    expect(w.sent[0]?.text).toContain(RED)
    expect(w.sent[0]?.text).toContain('Fix what failed in the same worktree')
    expect(sent()).toHaveLength(1)
    const row = rows(w)[0] ?? ''
    expect(row.split('\n')[0]).toContain('verdict=refuted task=T-4 attempt=1/3')
    expect(row.split('\n')[0]).toContain('next=resumed by the mod agent=agent-4')
    expect(row).not.toContain('(autoEscalate)')
    // counted as any resume, and marked as the mod's
    expect(records(w, 'T-4').map(r => [r.attempt, r.kind, r.lineage, r.verdict, r.by])).toEqual([[1, 'spawn', 1, 'refuted', undefined], [2, 'resume', 1, 'pending', 'mod']])
    // no owed row is left for the verdict
    expect(recentOf(w).at(-1)?.owed).toBeUndefined()
  })

  test('the ledger row of the resume attempt carries by: mod; the first attempt\'s does not', FULL, async ($, on) => {
    const { w } = await handBack($, on)
    await $.turn.complete(turnInput('agent-4', 'Fixed.\n' + REPORT('5678abcd'), undefined, 'turn-2'))
    const led = ledgerOf(w).filter(r => r.task === 'T-4' && typeof r.verdict === 'string')
    expect(led.map(r => [r.attempt, r.by])).toEqual([[1, undefined], [2, 'mod']])
  })

  test('a verdict refuted on scope sends nothing: the row and the owed row are as without modResume', FULL, async ($, on) => {
    const { w } = await handBack($, on, { run: nativeRun({ gate: 0, delta: 'A\tc/y.ts\n' }), says: 'Done.\n' + REPORT('1234abcd', 'c/y.ts') })
    expect(w.sent).toHaveLength(0)
    const row = rows(w)[0] ?? ''
    expect(row.split('\n')[0]).toContain('verdict=refuted')
    expect(row.split('\n')[0]).toContain('next=resume agent=agent-4 — amend: [[amend v=1 scope+=')
    expect(row).not.toContain('by the mod')
    expect(recentOf(w).at(-1)?.owed).toContain('T-4: resume agent=agent-4')
    expect(records(w, 'T-4')).toHaveLength(1)
  })

  test('a no-report sends nothing', FULL, async ($, on) => {
    const { w } = await handBack($, on, { says: 'All done, the gate is green.' })
    expect(w.sent).toHaveLength(0)
    expect(rows(w)[0]).toContain('verdict=no-report')
    expect(rows(w)[0]).not.toContain('by the mod')
    expect(records(w, 'T-4')).toHaveLength(1)
  })

  test('a consistent verdict whose report says the gate failed sends nothing', FULL, async ($, on) => {
    const { w } = await handBack($, on, { run: nativeRun({ gate: 1 }), says: 'Done.\n' + REPORT('1234abcd', 'a/x.ts', 'fail') })
    expect(w.sent).toHaveLength(0)
    const row = rows(w)[0] ?? ''
    expect(row.split('\n')[0]).toContain('verdict=consistent')
    expect(row).not.toContain('by the mod')
    expect(records(w, 'T-4')).toHaveLength(1)
  })

  test('a gate failure that holds an amend lifting a forbid sends nothing: the approval is the main assistant\'s', FULL, async ($, on) => {
    const amend = '[[amend v=1 forbid-=b/** reason=the fix lives in b]]'
    const { w } = await handBack($, on, { says: 'Done.\n' + amend + '\n' + REPORT('1234abcd') })
    expect(w.sent).toHaveLength(0)
    const row = rows(w)[0] ?? ''
    expect(row).toContain('amend needs approval:')
    expect(row.split('\n')[0]).toContain('next=approve the amend')
    expect(row).not.toContain('by the mod')
    expect(recentOf(w).at(-1)?.owed).toContain('approve the amend')
  })

  test('an unverified verdict whose advice is to prove named claims sends the prove text and says resumed by the mod', FULL, async ($, on) => {
    const { w } = await handBack($, on, { gateMap: false })
    expect(w.sent).toHaveLength(1)
    expect(w.sent[0]?.text).toContain('came back unverified. These claims could not be checked:')
    expect(rows(w)[0]?.split('\n')[0]).toContain('verdict=unverified task=T-4 attempt=1/3')
    expect(rows(w)[0]?.split('\n')[0]).toContain('next=resumed by the mod agent=agent-4')
    expect(records(w, 'T-4')[1]).toMatchObject({ attempt: 2, kind: 'resume', by: 'mod' })
    expect(recentOf(w).at(-1)?.owed).toBeUndefined()
  })

  test('at the budget nothing is sent and the row holds the stop line', FULL, async ($, on) => {
    const { w } = await handBack($, on, { header: HEADER.replace('budget=3-attempts', 'budget=1-attempts') })
    expect(w.sent).toHaveLength(0)
    const row = rows(w)[0] ?? ''
    expect(row.split('\n')[0]).toContain('next=stop — budget exhausted for T-4 (1 attempts)')
    expect(row).not.toContain('by the mod')
    expect(records(w, 'T-4')).toHaveLength(1)
  })

  test('with neither switch nothing is sent and the row is the advice', FULL, async ($, on) => {
    const { w } = await handBack($, on, { early: [] })
    expect(w.sent).toHaveLength(0)
    const row = rows(w)[0] ?? ''
    expect(row.split('\n')[0]).toContain(`next=${SEND_TAIL}`)
    expect(row).not.toContain('by the mod')
    expect(recentOf(w).at(-1)?.owed).toContain(`T-4: ${SEND_TAIL.split(' — ')[0]}`)
  })

  test('a send that is not delivered leaves the advice followed by the reason, and the owed row', FULL, async ($, on) => {
    const { w, sent } = await handBack($, on, { refuse: 'agent busy' })
    expect(sent()).toHaveLength(1)
    expect(w.sent).toHaveLength(0)
    const row = rows(w)[0] ?? ''
    expect(row.split('\n')[0]).toContain(`next=${SEND_TAIL} (the mod could not deliver the resume: agent busy)`)
    expect(row).not.toContain('by the mod agent')
    expect(recentOf(w).at(-1)?.owed).toContain('T-4: resume agent=agent-4')
    // nothing was delivered: no resume attempt, no mark
    expect(records(w, 'T-4')).toHaveLength(1)
  })

  test('autoEscalate on, modResume also named: the wording is exactly today\'s', { options: { verdictVerbosity: 'full', autoEscalate: true } }, async ($, on) => {
    const { w } = await handBack($, on)
    expect(w.sent).toHaveLength(1)
    expect(rows(w)[0]?.split('\n')[0]).toContain('next=resumed agent=agent-4 (autoEscalate)')
    expect(rows(w)[0]).not.toContain('by the mod')
    expect(recentOf(w).at(-1)?.owed).toBeUndefined()
  })

  test('a resume the main assistant sends itself is recorded with no by field', FULL, async ($, on) => {
    const { w } = await handBack($, on, { early: [] })
    const sent = (await $.session.send({ to: 'agent-4', text: 'fix the gate', origin: { kind: 'model' } } as never)) as { isDelivered?: boolean }
    expect(sent.isDelivered).toBe(true)
    const resume = records(w, 'T-4')[1]
    expect(resume).toMatchObject({ attempt: 2, kind: 'resume' })
    expect(resume).not.toHaveProperty('by')
  })

  describe('a review refute', () => {
    const REVIEW_REFUTED = ['confirmed: a/x.ts gains the parser — a/x.ts:12', 'refuted: the gate passes — ran npx prettier --check a/x.ts, exit 1', '[[review v=1 task=T-4 confirmed=1 refuted=1 unverifiable=0]]'].join('\n')
    test('with modResume named and autoEscalate off sends the worker nothing, and its row is as today', { options: { verdictVerbosity: 'full', review: 'on', wakeOnVerdict: true } }, async ($, on) => {
      const { w } = await handBack($, on, { run: nativeRun({ gate: 0 }) })
      expect(w.sent).toHaveLength(0)
      await brainSpawn($, delivered(w), { tool_use_id: 'toolu_REVIEW01' })
      const m = { a: w.appended.length, l: w.logs.length }
      await $.turn.complete(turnInput('agent-2', REVIEW_REFUTED, usage('claude-haiku-4-5', 40_000, 2_000)))
      const row = [...w.appended.slice(m.a).map(x => x.text), ...w.logs.slice(m.l)].join('\n')
      expect(row).toContain('confirmed=1 refuted=1 unverifiable=0')
      expect(row).toContain('next=resume agent=agent-4')
      expect(row).not.toContain('by the mod')
      expect(w.sent).toHaveLength(0)
      expect(recentOf(w).at(-1)?.owed).toBe('T-4: resume agent=agent-4')
      expect(records(w, 'T-4').filter(r => r.kind === 'resume')).toHaveLength(0)
    })
  })
})
