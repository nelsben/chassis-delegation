import { expect, describe } from 'claude-code/testing'
import { test, world, sessionStart, usage, composeInput, ROOT } from './harness'
import { renderState, isEmptyState, compactBlock, appendInstructions, composeSection, emptySnapshot, owedRowsFrom, splitOwed, KEEP_VERBATIM, SECTION_ID, ACT_POSTURE, actPending, isRespawnOwed, type StateSnapshot } from '../hooks/lib/compaction'

// 2026-10-03 14:00Z
const AT = Date.UTC(2026, 9, 3, 14, 0)

const busy = (): StateSnapshot => ({
  ...emptySnapshot(),
  running: [{ task: 'BE-101', tier: 'frontier', agentId: 'agent-1', at: AT }],
  pending: [{ task: 'OPS-232', agentId: 'agent-2' }],
  recent: [
    { line: 'chassis-delegation: OPS-230 attempt 1/3 consistent · sonnet · next=accept', at: AT },
    { line: 'chassis-delegation: OPS-231 attempt 1/3 refuted on scope (x) · sonnet · next=resume agent=agent-9', at: AT },
  ],
  queued: [{ task: 'FE-227', position: 1 }],
  owed: ['OPS-231: resume agent=agent-9'],
  debrief: { at: AT, agentId: 'agent-7', path: '/h/.claude/harness/debriefs/2026-10-03-x.json' },
  prs: ['#926'],
})

describe('the delegation state', () => {
  test('nothing running, pending, queued or owed is empty, whatever the history says', () => {
    expect(isEmptyState(emptySnapshot())).toBe(true)
    expect(isEmptyState({ ...emptySnapshot(), recent: busy().recent, debrief: busy().debrief })).toBe(true)
    expect(isEmptyState(busy())).toBe(false)
    expect(isEmptyState({ ...emptySnapshot(), owed: ['T-1: respawn at frontier'] })).toBe(false)
  })

  test('renders each part as one line', () => {
    const lines = renderState(busy())
    expect(lines[0]).toBe('Delegation state (chassis-delegation):')
    expect(lines).toContain('- running: BE-101 frontier agent agent-1 since 2026-10-03 14:00Z')
    expect(lines).toContain('- pending verdict: OPS-232 agent agent-2')
    expect(lines).toContain('- queued: FE-227 (position 1)')
    expect(lines).toContain('- owed: OPS-231: resume agent=agent-9')
    expect(lines).toContain('- verdict: chassis-delegation: OPS-230 attempt 1/3 consistent · sonnet · next=accept')
    expect(lines).toContain('- last debrief: 2026-10-03 14:00Z agent agent-7 — /h/.claude/harness/debriefs/2026-10-03-x.json')
    expect(lines).toContain('- PRs named in reports: #926')
  })

  test('MOD-12: a queued row a free slot waits for reads ready, the rest stay queued', () => {
    const s = { ...busy(), queued: [{ task: 'FE-227', position: 1, ready: 'ready: FE-227 — run its spawn block (/dispatch FE-227 prints it again)' }, { task: 'FE-228', position: 2 }] }
    const lines = renderState(s)
    expect(lines).toContain('- ready: FE-227 — run its spawn block (/dispatch FE-227 prints it again)')
    expect(lines).not.toContain('- queued: FE-227 (position 1)')
    expect(lines).toContain('- queued: FE-228 (position 2)')
  })

  test('at most 40 lines and the last 5 verdicts, however much there is', () => {
    const s = busy()
    s.running = Array.from({ length: 30 }, (_, i) => ({ task: `T-${i}`, tier: 'standard', agentId: `a-${i}`, at: AT }))
    s.recent = Array.from({ length: 30 }, (_, i) => ({ line: `v${i}`, at: AT }))
    const lines = renderState(s)
    expect(lines.length).toBeLessThanOrEqual(40)
    expect(lines.filter(l => l.startsWith('- verdict: '))).toEqual(['- verdict: v25', '- verdict: v26', '- verdict: v27', '- verdict: v28', '- verdict: v29'])
  })
})

describe('MOD-547: a fault line in the state', () => {
  const FAULT = 'target work has no copy on the remote'
  test('a snapshot with one fault renders a fault line that says target work has no copy on the remote', () => {
    const lines = renderState({ ...busy(), faults: [FAULT] })
    expect(lines).toContain(`- fault: ${FAULT}`)
    const at = lines.indexOf(`- fault: ${FAULT}`)
    expect(lines[at + 1]).toBe('- owed: OPS-231: resume agent=agent-9')
  })

  test('a snapshot that holds only a fault is not empty, and its section is shown', () => {
    const s = { ...emptySnapshot(), faults: [FAULT] }
    expect(isEmptyState(s)).toBe(false)
    expect(composeSection(s)?.text.split('\n')).toEqual(['Delegation state (chassis-delegation):', `- fault: ${FAULT}`])
  })

  test('no faults, or an empty list, renders exactly as before', () => {
    expect(renderState({ ...busy(), faults: [] })).toEqual(renderState(busy()))
    expect(isEmptyState({ ...emptySnapshot(), faults: [] })).toBe(true)
    expect(renderState(busy()).some(l => l.startsWith('- fault:'))).toBe(false)
  })
})

describe('session.compact instructions', () => {
  test('KEEP VERBATIM, then the state block; appended to what was there', () => {
    expect(KEEP_VERBATIM).toBe(
      'KEEP VERBATIM: (1) the delegation state below; (2) the brief and report contracts `[[brief v=1 …]]` / `[[report v=1 …]]`; (3) every card held for the person and every item the person owes.',
    )
    const block = compactBlock(busy(), '/s/scratchpad')
    expect(block.split('\n')[0]).toBe(KEEP_VERBATIM)
    expect(block).toContain('Release recipe: the FOLDnn scripts in /s/scratchpad')
    expect(block).toContain('- running: BE-101 frontier agent agent-1 since 2026-10-03 14:00Z')
    expect(compactBlock(emptySnapshot())).toContain('Delegation state (chassis-delegation): nothing running, nothing owed.')
    expect(appendInstructions('keep the plan', 'B')).toBe('keep the plan\nB')
    expect(appendInstructions(undefined, 'B')).toBe('\nB')
  })
})

describe('the prompt.compose section', () => {
  test('present only when the state is not empty, session-scoped, under the mod id', () => {
    expect(composeSection(emptySnapshot())).toBeUndefined()
    const section = composeSection(busy())
    expect(section?.id).toBe(SECTION_ID)
    expect(SECTION_ID).toBe('chassis-delegation:state')
    expect(section?.scope).toBe('session')
    expect(section?.text.split('\n')[0]).toBe('Delegation state (chassis-delegation):')
    expect((section?.text ?? '').split('\n').length).toBeLessThanOrEqual(40)
  })
})

describe('MOD-4: the block keeps the live rows in full and counts the rest', () => {
  const HOUR = 3600_000
  const NOW = AT + 100 * HOUR
  const row = (task: string, at: number, extra: object = {}) => ({ task, attempt: 1, verdict: 'refuted', line: `l ${task}`, at, owed: `${task}: resume`, ...extra })
  test('a retired task has no owed row', () => {
    const rows = owedRowsFrom([row('A-1', AT), row('A-2', AT)], new Set(), new Set(['A-1']))
    expect(rows.map(r => r.task)).toEqual(['A-2'])
  })
  test('owed rows not yet checked or younger than 24 hours are live; the checked old ones are counted', () => {
    const rows = [
      { task: 'A-1', text: 'A-1: resume', at: NOW - HOUR, checked: true },
      { task: 'A-2', text: 'A-2: respawn', at: NOW - 30 * HOUR },
      { task: 'A-3', text: 'A-3: check by hand', at: NOW - 30 * HOUR, checked: true },
      { task: 'A-4', text: 'A-4: resume', at: NOW - 48 * HOUR, checked: true },
    ]
    expect(splitOwed(rows, NOW)).toEqual({ live: ['A-1: resume', 'A-2: respawn'], older: ['A-3', 'A-4'] })
  })
  test('renderState prints the live owed rows, then one older-owed line; the cap holds', () => {
    const s = { ...emptySnapshot(), running: [{ task: 'B-1', tier: 'standard', agentId: 'a1' }], owed: ['A-1: resume'], owedOlder: ['A-3', 'A-4'] }
    const lines = renderState(s)
    expect(lines).toEqual(['Delegation state (chassis-delegation):', '- running: B-1 standard agent a1', '- owed: A-1: resume', '- 2 older owed rows: A-3, A-4'])
    expect(isEmptyState({ ...emptySnapshot(), owedOlder: ['A-3'] })).toBe(false)
    expect(renderState({ ...emptySnapshot(), owed: Array.from({ length: 60 }, (_, i) => `A-${i}: resume`), owedOlder: ['Z-1'] }).length).toBeLessThanOrEqual(40)
    expect(compactBlock(s)).toContain('- 2 older owed rows: A-3, A-4')
    expect(composeSection(s)?.text.split('\n').at(-1)).toBe('- 2 older owed rows: A-3, A-4')
  })
})

describe('MOD-556 (#825): the waiting line of the state', () => {
  const LINE = 'waiting: 3 passed with no closing record, oldest 2 d'
  test('renderState prints the waiting line after the older-owed line and before the proposals line', () => {
    const s = { ...emptySnapshot(), owed: ['A-1: resume'], owedOlder: ['A-3', 'A-4'], waiting: LINE, proposalsOpen: 2 }
    expect(renderState(s)).toEqual(['Delegation state (chassis-delegation):', '- owed: A-1: resume', '- 2 older owed rows: A-3, A-4', `- ${LINE}`, '- 2 debrief proposals open \u2014 /delegation debrief apply'])
    expect(renderState({ ...emptySnapshot(), waiting: LINE })).toEqual(['Delegation state (chassis-delegation):', `- ${LINE}`])
  })
  test('isEmptyState is false for a snapshot with a waiting line', () => {
    expect(isEmptyState(emptySnapshot())).toBe(true)
    expect(isEmptyState({ ...emptySnapshot(), waiting: LINE })).toBe(false)
  })
})

describe('MOD-15: the posture line for a brain that has a call to make', () => {
  const READY = 'ready: BE-9 — run its spawn block (/dispatch BE-9 prints it again)'
  const RESPAWN = 'T-4: respawn at frontier — same brief /s/briefs/T-4.brief.md, make the spawn block below (it names the model)'
  const lines = (s: StateSnapshot, posture: readonly string[] = []) => (composeSection(s, posture)?.text ?? '').split('\n')

  test('a ready row, or an owed respawn, carries the posture line once, right under the header', () => {
    for (const s of [{ ...emptySnapshot(), queued: [{ task: 'BE-9', position: 1, ready: READY }] }, { ...emptySnapshot(), owed: [RESPAWN] }]) {
      expect(actPending(s)).toBe(true)
      const out = lines(s)
      expect(out[0]).toBe('Delegation state (chassis-delegation):')
      expect(out[1]).toBe(ACT_POSTURE)
      expect(out.filter(l => l === ACT_POSTURE)).toHaveLength(1)
    }
    expect(ACT_POSTURE).toContain('without asking the person')
    expect(ACT_POSTURE).toContain('over-spend')
  })

  test('not while a row only waits, a resume or a check is owed, or nothing is ready', () => {
    for (const s of [
      { ...emptySnapshot(), queued: [{ task: 'BE-9', position: 1 }] },
      { ...emptySnapshot(), owed: ['T-4: resume agent=agent-9', 'T-5: check by hand — unverified is not a pass', 'T-6: verify sha=abc1234'] },
      { ...emptySnapshot(), running: [{ task: 'T-1', tier: 'standard', agentId: 'a1' }] },
    ]) {
      expect(actPending(s)).toBe(false)
      expect(lines(s)).not.toContain(ACT_POSTURE)
    }
    expect(composeSection(emptySnapshot())).toBeUndefined()
  })

  test('an owed respawn is told from the other owed rows by its advice', () => {
    expect(isRespawnOwed(RESPAWN)).toBe(true)
    expect(isRespawnOwed('T-1/ui: respawn at standard — same prompt, make the spawn block below (it names the model)')).toBe(true)
    expect(isRespawnOwed('T-4: resume agent=agent-9')).toBe(false)
    expect(isRespawnOwed('T-4: stop — budget exhausted for T-4 (3 attempts); raise budget= to continue')).toBe(false)
  })

  test('a premium brain keeps its own posture lines first; the cap of 40 lines holds', () => {
    const s = { ...emptySnapshot(), queued: [{ task: 'BE-9', position: 1, ready: READY }], owed: Array.from({ length: 60 }, (_, i) => `A-${i}: resume`) }
    const out = lines(s, ['You are the brain on a premium model.'])
    expect(out.slice(0, 3)).toEqual(['Delegation state (chassis-delegation):', 'You are the brain on a premium model.', ACT_POSTURE])
    expect(out.length).toBeLessThanOrEqual(40)
  })
})

describe('MOD-344: the brain record counts the compactions', () => {
  const OFF = { options: { autoDebrief: false } }
  const FABLE = 'claude-fable-5-1'
  const BRAIN_KEY = 'delegation.brain.0'
  const doneTurn = (u: ReturnType<typeof usage>) => ({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer', usage: u }) as never
  const compact = (over: object) => ({ trigger: 'auto', messages: [{ role: 'user', text: 'hi', toolUses: [] }], ...over }) as never

  test('an auto compaction of the main conversation counts one, with the tokens it ran at', OFF, async ($, on) => {
    const w = world(on, { model: FABLE })
    w.context = { window: 1000000, percent: 24, tokens: 240000 }
    await $.session.start(sessionStart)
    await $.turn.complete(doneTurn(usage(FABLE, 1000, 10)))
    await $.session.compact(compact({}))
    const rec = w.store.get(BRAIN_KEY) as { compactions?: number; compactTokens?: number }
    expect(rec.compactions).toBe(1)
    expect(rec.compactTokens).toBe(240000)
  })

  test('a precompute, or a subagent compaction, does not move the count', OFF, async ($, on) => {
    const w = world(on, { model: FABLE })
    await $.session.start(sessionStart)
    await $.turn.complete(doneTurn(usage(FABLE, 1000, 10)))
    await $.session.compact(compact({ trigger: 'precompute' }))
    await $.session.compact(compact({ agentId: 'agent-1' }))
    expect((w.store.get(BRAIN_KEY) as { compactions?: number }).compactions ?? 0).toBe(0)
  })
})

describe('MOD-543: the step on a running worker line of the state (pure)', () => {
  test('the line ends with the step when given, and is as before without one', () => {
    const base = { ...emptySnapshot(), running: [{ task: 'BE-1', tier: 'standard', agentId: 'agent-1', at: Date.UTC(2026, 9, 3, 14, 0) }] }
    expect(renderState(base)).toContain('- running: BE-1 standard agent agent-1 since 2026-10-03 14:00Z')
    const stepped = { ...base, running: [{ ...base.running[0]!, step: 'gate run 2' }] }
    expect(renderState(stepped)).toContain('- running: BE-1 standard agent agent-1 since 2026-10-03 14:00Z · gate run 2')
  })
})

describe('MOD-638: the state section shows a held post as a fault', () => {
  const PUBLIC = '{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}'
  const REASON = 'o/r is public and your redaction list is empty; nothing is posted there until it is set: /delegation config redact <words> (the product, customer, employer and repo names you must never publish)'
  const boot = (on: any) =>
    world(on, {
      files: { [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], cardDir: 'docs/cards' }), [`${ROOT}/.git/config`]: '[remote "origin"]\n\turl = https://github.com/o/r.git\n' },
      run: async (argv: string[]) => (argv[0] !== 'gh' ? undefined : argv[1] === 'repo' ? { exitCode: 0, stdout: PUBLIC } : argv[2] === 'create' ? { exitCode: 0, stdout: 'https://github.com/o/r/issues/42\n' } : { exitCode: 0, stdout: '' }),
    })
  const land = ($: any) => ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__land', type: 'bug', title: 'T', confirm: true } as never)
  const stateOf = async ($: any): Promise<string> => ((await $.prompt.compose(composeInput(['Agent']))).sections as { id: string; text: string }[]).find(s => s.id === 'chassis-delegation:state')?.text ?? ''
  test('after a refused land on a public repo with an empty list the state holds the fault line', async ($, on) => {
    boot(on)
    await $.session.start(sessionStart)
    expect(await stateOf($)).not.toContain('fault:')
    await land($)
    expect((await stateOf($)).split('\n')).toContain(`- fault: ${REASON}`)
  })
  test('with a word in the list there is no refusal and no fault line', { options: { redact: 'globex' } }, async ($, on) => {
    boot(on)
    await $.session.start(sessionStart)
    await land($)
    expect(await stateOf($)).not.toContain('fault:')
  })
})
