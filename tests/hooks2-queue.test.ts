import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, agentResult, sessionStart, commandInput, ROOT, SCRATCH, type RunAnswer } from './harness'
import { records, resultText, isVerifyStart, nativeRun } from './hookskit'
import { FIXTURE_CARD, FIXTURE_CARD_NAME } from './fixtures/sample-card'

// MOD-550: the repo file that names modResume, the one switch of the mod's own resume
const MOD_RESUME = { [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ early: ['modResume'] }) }

describe('GH-16: a nested child repo is its own root', () => {
  test("the parent's .chassis-delegation.json is never consulted when the session root is the child", async ($, on) => {
    const PARENT = ROOT.slice(0, ROOT.lastIndexOf('/'))
    const reads: string[] = []
    const w = world(on, { files: { [`${PARENT}/.chassis-delegation.json`]: JSON.stringify({ tierMap: { standard: 'opus' }, baseRef: 'develop' }) }, skip: ['fs.read'] })
    on('fs.read', (_$, e) => {
      reads.push(e.path)
      const text = w.files.get(e.path)
      if (text === undefined) throw new Error(`ENOENT: ${e.path}`)
      return { value: text } as never
    })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-8 subtask=main tier=standard]]\nDo it.' }))
    expect(w.spawns[0]?.model).toBe('sonnet') // not the parent's tierMap
    const status = await $.command.run({ command: 'delegation', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)
    expect(status.text).toContain(`config: no .chassis-delegation.json in ${ROOT}`)
    expect(status.text).toContain('base: origin/main → main → origin/master → master · repo=here ignore: .delegation/**')
    expect(reads).toContain(`${ROOT}/.chassis-delegation.json`)
    expect(reads.some(p => p.startsWith(`${PARENT}/.chassis-delegation.json`))).toBe(false)
  })
})

describe('GH-1: the adopter review leftovers (items 2, 5, 6, 8)', () => {
  const NO_BRIEF = 'no brief: no scope=/gate=/red_test= to check against'
  const CARDLESS = (sha: string, task?: string) =>
    `[[report v=1${task ? ` task=${task} subtask=main` : ''} branch=agent/mod/GH-77 pr=none sha=${sha} gate=pass files=a/x.ts]]`
  /** A green worker repo where the sha resolves but is not an ancestor of the branch. */
  const offBranch = () => {
    const run = nativeRun({ gate: 0 })
    return (argv: string[]): RunAnswer | undefined => (argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? { exitCode: 1, stdout: '' } : run(argv))
  }
  const verdictRows = (w: { appended: { type: string; text: string }[]; logs: string[] }) =>
    [...w.appended.filter(a => a.type === 'user').map(a => a.text), ...w.logs].filter(t => t.startsWith('chassis-delegation: verdict='))

  test('item 2: a plain Agent spawn with no header whose report names a sha off the branch is refuted, not "no brief header"', { options: { verdictVerbosity: 'full' } }, async ($, on) => {
    const w = world(on, { classify: 'standard', agentId: 'agent-c', run: offBranch() })
    on('tool.call', { tool: 'Agent' }, () => agentResult('Fixed the flake.\n' + CARDLESS('1234abcd', 'GH-77'), 'agent-c'))
    await $.agent.spawn(spawnInput({ prompt: 'Fix the flaky date test.' }))
    const r = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Agent', description: 'fix', prompt: 'Fix the flaky date test.' })
    const context = (r.context ?? []).join('\n')
    expect(context).not.toContain('no brief header')
    expect(context).toContain('chassis-delegation: verdict=refuted task=GH-77 attempt=1/2')
    expect(context.split('\n')[0]).toMatch(/ next=check the diff$/)
    expect(context).toContain('claim branch: held — refs/heads/agent/mod/GH-77')
    expect(context).toContain('claim sha: failed — sha 1234abcd exists but is NOT reachable on agent/mod/GH-77')
    expect(context).toContain(`claim scope: unchecked — ${NO_BRIEF}`)
    expect(context).toContain('claim files: held — files= matches the sha delta exactly')
    expect(context).toContain(`claim gate: unchecked — ${NO_BRIEF}`)
    expect(context).toContain(`claim red: unchecked — ${NO_BRIEF}`)
    expect(context).toContain('claim pr: held — no PR claimed')
    // the tree is the session root (the spawn named no cwd); no gate runs without a brief
    expect(w.runs.filter(x => isVerifyStart(x.argv))[0]?.argv.slice(0, 3)).toEqual(['git', '-C', ROOT])
    expect(w.runs.some(x => x.argv[0] === 'npx')).toBe(false)
    expect(records(w, 'GH-77')[0]).toMatchObject({ task: 'GH-77', subtask: 'main', attempt: 1, verdict: 'refuted', reportGate: 'pass', adhoc: true, agentId: 'agent-c' })
    const ledger = (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').trim().split('\n')
    expect(ledger).toHaveLength(1)
    expect(JSON.parse(ledger[0] ?? '{}')).toMatchObject({ task: 'GH-77', attempt: 1, verdict: 'refuted', next: 'check the diff' })
    expect(w.sent).toHaveLength(0)
  })

  test('item 2: a background ad hoc hand-back with a report and no task= is verified in the spawn cwd, recorded under adhoc-<key>, and posted', { options: { verdictVerbosity: 'full' } }, async ($, on) => {
    const WT = '/work/tidy'
    const w = world(on, { classify: 'standard', agentId: 'agent-c', dirs: { [WT]: [] }, run: nativeRun({ gate: 0 }) })
    await $.agent.spawn(spawnInput({ prompt: 'Tidy the README.', cwd: WT }))
    await $.turn.complete(turnInput('agent-c', 'Done.\n' + CARDLESS('1234abcd')))
    const row = verdictRows(w)[0] ?? ''
    expect(row.split('\n')[0]).toMatch(/^chassis-delegation: verdict=unverified task=adhoc-ABCDEFGH attempt=1\/2 .*next=check the diff$/)
    expect(row).toContain('claim sha: held')
    expect(w.runs.filter(x => isVerifyStart(x.argv))[0]?.argv.slice(0, 3)).toEqual(['git', '-C', WT])
    expect(records(w, 'adhoc-ABCDEFGH')[0]).toMatchObject({ attempt: 1, verdict: 'unverified', adhoc: true })
    // never a resume or a respawn: there is no brief to resume against
    expect(w.sent).toHaveLength(0)
    expect(w.spawns).toHaveLength(1)
  })

  // MOD-154 (#246): a cardless ad hoc hand-back that commits nothing has no sha, patch or card for the retire sweep; its owed row names the way out
  const adhocCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const adhocOwed = async ($: any, on: any) => {
    const WT = '/work/tidy'
    const w = world(on, { classify: 'standard', agentId: 'agent-c', dirs: { [WT]: [] }, run: nativeRun({ gate: 0 }) })
    await $.agent.spawn(spawnInput({ prompt: 'Tidy the README.', cwd: WT }))
    await $.turn.complete(turnInput('agent-c', 'Done.\n' + CARDLESS('1234abcd')))
    await $.session.start(sessionStart)
    return w
  }

  test('MOD-154: a cardless ad hoc hand-back judged check the diff leaves an owed row that names /delegation accept; the verdict next= is unchanged', { options: { verdictVerbosity: 'full' } }, async ($, on) => {
    const w = await adhocOwed($, on)
    expect(verdictRows(w)[0]?.split('\n')[0]).toMatch(/ next=check the diff$/)
    const out = String((await $.command.run(adhocCmd(''))).text)
    expect(out).toContain('owed: adhoc-ABCDEFGH: check the diff (ad hoc: clears with /delegation accept adhoc-ABCDEFGH)')
  })

  test('MOD-154: /delegation accept <id> clears the hinted ad hoc row; so does --owed', { options: { verdictVerbosity: 'full' } }, async ($, on) => {
    await adhocOwed($, on)
    const accepted = String((await $.command.run(adhocCmd('accept adhoc-ABCDEFGH looked'))).text)
    expect(accepted).toContain('accepted adhoc-ABCDEFGH')
    expect(String((await $.command.run(adhocCmd(''))).text)).not.toContain('owed: adhoc-ABCDEFGH')
  })

  test('MOD-154: /delegation accept --owed clears the hinted ad hoc row', { options: { verdictVerbosity: 'full' } }, async ($, on) => {
    await adhocOwed($, on)
    expect(String((await $.command.run(adhocCmd('accept --owed'))).text)).toContain('retired 1 owed row (adhoc-ABCDEFGH)')
    expect(String((await $.command.run(adhocCmd(''))).text)).not.toContain('owed: adhoc-ABCDEFGH')
  })

  const BRIEF = `${SCRATCH}/briefs/T-5.brief.md`
  const HEADER = (budget = 3) => `[[brief v=1 task=T-5 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=${budget}-attempts report=chassis.report.v1]]`
  const REPORT = '[[report v=1 task=T-5 subtask=main branch=agent/frontend/T-5 pr=none sha=1234abcd gate=pass files=a/x.ts]]'
  const PROVE = 'resume agent=agent-5 — prove: gate (gate not re-run: prettier (not in gateMap))'

  test('item 5: an unverified verdict advises a resume naming the unchecked claims; the resume counts against the budget', { options: { verdictVerbosity: 'full' } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER() + '\nbody' }, run: nativeRun({ gate: 0 }), agentId: 'agent-5' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-5', REPORT))
    const row = verdictRows(w)[0] ?? ''
    expect(row.split('\n')[0]).toBe(`chassis-delegation: verdict=unverified task=T-5 attempt=1/3 usd=~0.00 model=claude-sonnet-5-5 · gate not re-run (not in gateMap) next=${PROVE}`)
    expect(row).not.toContain('check by hand')
    const sent = (await $.session.send({ to: 'agent-5', text: 'prove the gate', origin: { kind: 'model' } } as never)) as { isDelivered?: boolean }
    expect(sent.isDelivered).toBe(true)
    expect(records(w, 'T-5').map(r => [r.attempt, r.kind, r.lineage, r.verdict])).toEqual([[1, 'spawn', 1, 'unverified'], [2, 'resume', 1, 'pending']])
  })

  test('item 5: where early names modResume the mod performs that resume, sending the unchecked claim lines', { options: { verdictVerbosity: 'full' } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER() + '\nbody', ...MOD_RESUME }, run: nativeRun({ gate: 0 }), agentId: 'agent-5' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-5', REPORT))
    expect(verdictRows(w)[0]?.split('\n')[0]).toContain('verdict=unverified task=T-5 attempt=1/3 usd=~0.00 model=claude-sonnet-5-5 · gate not re-run (not in gateMap) next=resumed by the mod agent=agent-5')
    expect(w.sent).toHaveLength(1)
    expect(w.sent[0]?.text).toContain('claim gate: unchecked — gate not re-run: prettier (not in gateMap)')
    expect(w.sent[0]?.text).not.toContain('claim branch: held')
    expect(records(w, 'T-5').map(r => [r.attempt, r.kind, r.verdict])).toEqual([[1, 'spawn', 'unverified'], [2, 'resume', 'pending']])
  })

  test('item 5: past the budget an unverified verdict keeps "check by hand"', { options: { verdictVerbosity: 'full' } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER(1) + '\nbody' }, run: nativeRun({ gate: 0 }), agentId: 'agent-5' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-5', REPORT))
    expect(verdictRows(w)[0]?.split('\n')[0]).toContain('verdict=unverified task=T-5 attempt=1/1 usd=~0.00 model=claude-sonnet-5-5 · gate not re-run (not in gateMap) next=check by hand — unverified is not a pass')
  })

  const WARN = 'warning: budget "frontier-60m" is not <n>-attempts; using the default 2'

  test('item 6: a card budget of frontier-60m warns once in the /dispatch output; the brief takes the default budget and the card tier', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: { [`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`]: FIXTURE_CARD }, dirs: { [`${ROOT}/agents/tasks`]: [FIXTURE_CARD_NAME] } })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput('BE-101 --dry-run'))).text)
    expect(out.split(WARN)).toHaveLength(2)
    const header = (w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? '').split('\n')[0] ?? ''
    expect(header).toContain(' tier=frontier model=opus ')
    expect(header).toContain(' budget=2-attempts ')
  })

  test("item 6: the spawn hook logs the same line to debug when a header's budget= is malformed", async ($, on) => {
    const w = world(on)
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-6 subtask=main tier=standard budget=frontier-60m]]\nDo it.' }))
    expect(w.debugLogs).toContain(`chassis-delegation: T-6: ${WARN}`)
    expect(w.store.get('delegation.spawn.toolu_01ABCDEFGH')).toMatchObject({ budget: 2, tier: 'standard' })
    expect(w.spawns[0]?.model).toBe('sonnet')
  })

  const TIER_WARN = 'warning: tier "deep" is not economy, standard, frontier or premium; dispatched at standard'
  const cardAt = (tier: string) => FIXTURE_CARD.replace('tier: frontier', `tier: ${tier}`)

  test('GH-108: a card tier the mod does not know is named once and dispatched at standard', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: { [`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`]: cardAt('deep') }, dirs: { [`${ROOT}/agents/tasks`]: [FIXTURE_CARD_NAME] } })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput('BE-101 --dry-run'))).text)
    expect(out.split(TIER_WARN)).toHaveLength(2)
    expect((w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? '').split('\n')[0]).toContain(' tier=standard model=sonnet ')
  })

  test('GH-108: a card tier that is a model name dispatches at its tier, no warning', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: { [`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`]: cardAt('opus') }, dirs: { [`${ROOT}/agents/tasks`]: [FIXTURE_CARD_NAME] } })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput('BE-101 --dry-run'))).text)
    expect(out).not.toContain('warning: tier')
    expect((w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? '').split('\n')[0]).toContain(' tier=frontier model=opus ')
  })

  test('GH-108: the spawn hook maps a header tier= of a model name and logs the warning for an unknown one', async ($, on) => {
    const w = world(on)
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-8 subtask=main tier=opus]]\nDo it.' }))
    expect(w.spawns[0]?.model).toBe('opus')
    expect(w.debugLogs.filter(l => l.includes('warning: tier'))).toEqual([])
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-9 subtask=main tier=deep]]\nDo it.', tool_use_id: 'toolu_0900000009' }))
    expect(w.debugLogs).toContain(`chassis-delegation: T-9: ${TIER_WARN}`)
    expect(w.spawns[1]?.model).toBe('sonnet')
  })

  test('item 8: a header tier or a caller model makes no classify call; the debug line names the source', async ($, on) => {
    let calls = 0
    const w = world(on, { skip: ['model.classify'] })
    on('model.classify', () => {
      calls += 1
      return { value: 'frontier' } as never
    })
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-7 subtask=main tier=economy]]\nDo it.' }))
    expect(calls).toBe(0)
    expect(w.debugLogs).toContain("chassis-delegation: T-7: tier=economy picked by the brief header's tier= (no classify call)")
    await $.agent.spawn(spawnInput({ prompt: 'Look around.', model: 'haiku', tool_use_id: 'toolu_0200000002' }))
    expect(calls).toBe(0)
    expect(w.debugLogs).toContain("chassis-delegation: adhoc-00000002: tier=economy picked by the caller's model hint (haiku) (no classify call)")
    await $.agent.spawn(spawnInput({ prompt: 'Work out why the race happens.', tool_use_id: 'toolu_0300000003' }))
    expect(calls).toBe(1)
    expect(w.debugLogs).toContain('chassis-delegation: adhoc-00000003: tier=frontier picked by the classifier (classify called)')
  })

  const FABLE = 'tier=frontier → opus (fable requested; fable is never spawned by the mod; allow it with the allowFable option in /config)'

  test('item 8: a brief naming model=fable (or tier=premium) spawns opus, says so in the notice, and the record keeps requestedAlias', async ($, on) => {
    const w = world(on)
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-8 subtask=main tier=frontier model=fable budget=3-attempts]]\nDo it.' }))
    expect(w.spawns[0]?.model).toBe('opus')
    expect(w.notices.at(-1)).toBe(`${FABLE} · attempt 1/3`)
    expect(records(w, 'T-8')[0]).toMatchObject({ tier: 'frontier', alias: 'opus', requestedAlias: 'fable' })
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-9 subtask=main tier=premium model=fable budget=3-attempts]]\nDo it.', tool_use_id: 'toolu_0200000002' }))
    expect(w.spawns[1]?.model).toBe('opus')
    expect(w.notices.at(-1)).toBe(`${FABLE} · attempt 1/3`)
    expect(records(w, 'T-9')[0]).toMatchObject({ tier: 'frontier', alias: 'opus', requestedAlias: 'fable' })
    // the caller naming fable
    await $.agent.spawn(spawnInput({ prompt: 'Review this.', model: 'claude-fable-1', tool_use_id: 'toolu_0300000003' }))
    expect(w.spawns[2]?.model).toBe('opus')
    expect(w.notices.at(-1)).toBe(FABLE)
    expect(((w.store.get('delegation.adhoc') ?? []) as Record<string, unknown>[]).at(-1)).toMatchObject({ tier: 'frontier', alias: 'opus', requestedAlias: 'fable' })
    // a brief that never names fable keeps its plain notice and no requestedAlias
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-10 subtask=main tier=frontier budget=3-attempts]]\nDo it.', tool_use_id: 'toolu_0400000004' }))
    expect(w.notices.at(-1)).toBe('tier=frontier → opus (brief) · attempt 1/3')
    expect(records(w, 'T-10')[0]?.requestedAlias).toBeUndefined()
  })
})

describe('GH-101: the queue never holds a phantom', () => {
  const brief = (task: string) => `[[brief v=1 task=${task} subtask=main purpose=build tier=standard]]\nDo it.`
  const queueOf = (w: { state: Map<string, unknown> }) => (w.state.get('chassis-delegation.queue') ?? []) as Record<string, unknown>[]
  const BRIEFS = { options: { briefDir: `${SCRATCH}/briefs` } }
  const cardFiles = { [`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`]: FIXTURE_CARD }
  const cardDirs = { [`${ROOT}/agents/tasks`]: [FIXTURE_CARD_NAME] }
  const offered = { 'delegation.agentTypes': ['general-purpose', 'backend', 'frontend'] }
  const TOOL = 'mcp__chassis-delegation__dispatch'

  test('(a) both workers hand back: the queued task is said ready once, the brain starts it, with a toast naming it (MOD-12)', async ($, on) => {
    const w = world(on, { listAgents: true })
    await $.agent.spawn(spawnInput({ prompt: brief('T-1'), tool_use_id: 'toolu_A0000001' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-2'), tool_use_id: 'toolu_B0000002' }))
    const queued = await $.agent.spawn(spawnInput({ prompt: brief('T-9'), tool_use_id: 'toolu_C0000009' }))
    expect(queued.deny).toContain('queued: T-9 — the mod will tell you when a slot frees')
    await $.turn.complete(turnInput('agent-1', '[[report v=1 task=T-1 subtask=main branch=b pr=none sha=abc1234 gate=pass files=a]]'))
    await $.turn.complete(turnInput('agent-2', '[[report v=1 task=T-2 subtask=main branch=b pr=none sha=abc1234 gate=pass files=a]]'))
    expect(w.spawns).toHaveLength(2)
    const ready = w.appended.filter(a => a.text.includes('ready: T-9 — run its spawn block'))
    expect(ready).toHaveLength(1)
    expect(queueOf(w).map(q => q.task)).toEqual(['T-9'])
    await $.agent.spawn(spawnInput({ prompt: brief('T-9'), tool_use_id: 'toolu_D0000009' }))
    expect(w.spawns).toHaveLength(3)
    expect(queueOf(w)).toEqual([])
    expect(w.toasts.some(t => /^T-9 started after \d+ min in queue$/.test(t))).toBe(true)
  })

  test('(b) a second dispatch of a queued task says already queued and queues nothing more', BRIEFS, async ($, on) => {
    const w = world(on, { files: cardFiles, dirs: cardDirs, listAgents: true, store: offered })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: brief('T-1'), tool_use_id: 'toolu_A0000001' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-2'), tool_use_id: 'toolu_B0000002' }))
    const first = await $.command.run(commandInput('BE-101 --scope app/**'))
    expect(first.text).toContain('queued (position 1)')
    const again = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    expect(again).toMatch(/queued: BE-101 — the mod will tell you when a slot frees; already queued since \d\d:\d\d \(position 1\)/)
    const viaCommand = await $.command.run(commandInput('BE-101 --scope app/**'))
    expect(viaCommand.text).toMatch(/already queued since \d\d:\d\d \(position 1\)/)
    expect(queueOf(w)).toHaveLength(1)
    expect(w.spawns).toHaveLength(2)
  })

  test('(c) a by-hand spawn of a queued task takes its queued place', async ($, on) => {
    const w = world(on, { listAgents: true })
    await $.agent.spawn(spawnInput({ prompt: brief('T-1'), tool_use_id: 'toolu_A0000001' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-2'), tool_use_id: 'toolu_B0000002' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-9'), tool_use_id: 'toolu_C0000009' }))
    expect(queueOf(w)).toHaveLength(1)
    // a worker dies with no turn.complete: the slot is free, nothing has drained yet
    const dead = w.agents.find(a => a.id === 'agent-1')
    if (dead) dead.status = 'completed'
    const res = await $.agent.spawn(spawnInput({ prompt: brief('T-9'), tool_use_id: 'toolu_D0000009' }))
    expect(res.deny).toBeUndefined()
    expect(w.spawns).toHaveLength(3)
    expect(queueOf(w)).toEqual([])
  })

  test('(d) the queued refusal names live agents and queued rows apart', { options: { maxWorkers: 1 } }, async ($, on) => {
    const w = world(on, { listAgents: true })
    await $.agent.spawn(spawnInput({ prompt: brief('BE-310'), tool_use_id: 'toolu_A0000001' }))
    const res = await $.agent.spawn(spawnInput({ prompt: brief('BE-314'), tool_use_id: 'toolu_B0000002' }))
    expect(res.deny).toBe('queued: BE-314 — the mod will tell you when a slot frees (1 live: BE-310; 1 queued: BE-314; limit: maxWorkers 1 from the host options) — queued: position 1 of 1 (maxWorkers 1 running)')
    expect(w.spawns).toHaveLength(1)
  })
})

describe('MOD-1: one proof of red per task, and --verify at the last attempt\'s own sha re-judges it', () => {
  const BRIEF = `${ROOT}/.delegation/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** red_test="npx vitest run a/x.test.ts" gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const CARD_NAME = 'T-4-the-thing.md'
  const CARD = '---\nid: T-4\ntitle: The thing\ndomain: frontend\ntier: standard\nstatus: queued\nscope: [a/**]\nforbid: [b/**]\nred_test: npx vitest run a/x.test.ts\ngate: prettier\nbudget: 3-attempts\n---\n## Why\nA card for the red proof.\n'
  const WT = `${ROOT}-T-4`
  const RED_1 = '.delegation/T-4/red-1.txt'
  const RED_TEXT = 'FAIL a/x.test.ts\n  ✗ adds two numbers\n    AssertionError: expected 3 to be 4\n'
  const REPORT = (sha: string, red: string) => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=pass red=${red} files=a/x.ts]]`
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const rows = (w: { appended: { type: string; text: string }[]; logs: string[] }) =>
    [...w.appended.filter(a => a.type === 'user').map(a => a.text), ...w.logs].filter(t => t.startsWith('chassis-delegation: verdict='))
  const setup = (on: Parameters<typeof world>[0], gate: { v: number }, extra: Record<string, string> = {}) => {
    const repo = nativeRun({ gate: 0 })
    return world(on, {
      files: { [BRIEF]: HEADER + '\nbody', [`${WT}/${RED_1}`]: RED_TEXT, [`${ROOT}/agents/tasks/${CARD_NAME}`]: CARD, ...extra },
      dirs: { [WT]: [], [`${WT}/.delegation/T-4`]: ['red-1.txt'], [`${ROOT}/agents/tasks`]: [CARD_NAME] },
      run: argv => (argv[0] === 'npx' ? { exitCode: gate.v, stdout: gate.v ? 'a/x.ts: not formatted\n' : '' } : argv[3] === 'diff' && !argv.includes('--name-status') ? { exitCode: 0, stdout: 'a/x.ts\n' } : repo(argv)),
      agentId: 'agent-4',
    })
  }

  test('--verify at the sha attempt 1 handed back re-judges attempt 1: no attempt 2, red held, no budget line', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const gate = { v: 1 }
    const w = setup(on, gate)
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.`, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd', RED_1)))
    expect(rows(w)[0]).toContain('verdict=refuted task=T-4 attempt=1/3')
    gate.v = 0
    const out = String((await $.command.run(commandInput('T-4 --verify 1234abcd'))).text)
    expect(out.split('\n')[0]).toBe('re-judging attempt 1/3 at 1234abcd')
    expect(out).toContain('claim red: held')
    expect(out).toContain('verdict=consistent task=T-4 attempt=1/3')
    expect(out).not.toContain('budget exhausted')
    expect(records(w, 'T-4').map(r => [r.attempt, r.verdict])).toEqual([[1, 'consistent']])
    expect(w.spawns).toHaveLength(1)
  })

  describe('MOD-147: a re-judge reads the newest red file', () => {
    const RED_2 = '.delegation/T-4/red-2.txt'
    const PASSING = 'PASS a/x.test.ts\n  ok adds two numbers\n'
    const FAILING = 'FAIL a/x.test.ts\n  \u2717 adds three numbers\n    AssertionError: expected 6 to be 7\n'
    const handBack = async ($: Parameters<typeof setup>[0] extends never ? never : any, w: ReturnType<typeof setup>) => {
      await $.session.start(sessionStart)
      await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.`, cwd: WT }))
      await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd', RED_1)))
      expect(rows(w)[0]).toContain('verdict=unverified')
    }

    test('(1) a newer red-N.txt than the recorded one is the red the re-judge reads, said on a red: line', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
      const w = setup(on, { v: 0 })
      w.files.set(`${WT}/${RED_1}`, PASSING)
      await handBack($, w)
      w.files.set(`${WT}/${RED_2}`, FAILING)
      const out = String((await $.command.run(commandInput('T-4 --verify 1234abcd'))).text)
      const lines = out.split('\n')
      const redLine = lines.findIndex(l => l === `red: ${RED_2} (newer than the attempt's ${RED_1})`)
      expect(redLine).toBeGreaterThan(0)
      expect(lines[redLine + 1]).toMatch(/^\/dispatch T-4 --verify 1234abcd: no spawn/)
      expect(lines[redLine + 2]).toContain(`red=${RED_2}`)
      expect(out).not.toContain(`red=${RED_1}`)
      expect(out).not.toContain('claim red: unchecked')
      expect(records(w, 'T-4').map(r => [r.attempt, r.red])).toEqual([[1, RED_2]])
    })

    test('(2) no newer file: the recorded red is used and no red: line is printed', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
      const w = setup(on, { v: 0 })
      w.files.set(`${WT}/${RED_1}`, PASSING)
      await handBack($, w)
      const out = String((await $.command.run(commandInput('T-4 --verify 1234abcd'))).text)
      expect(out).not.toMatch(/^red: /m)
      expect(out).toContain(`red=${RED_1}`)
      expect(records(w, 'T-4').map(r => [r.attempt, r.red])).toEqual([[1, RED_1]])
    })

    test('(3) a verify at a new sha, not a re-judge, still takes the newest red and prints no red: line', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
      const w = setup(on, { v: 0 })
      w.files.set(`${WT}/${RED_1}`, PASSING)
      await handBack($, w)
      w.files.set(`${WT}/${RED_2}`, FAILING)
      const out = String((await $.command.run(commandInput('T-4 --verify 5678abcd'))).text)
      expect(out).not.toMatch(/^red: /m)
      expect(out).toContain(`red=${RED_2}`)
    })
  })

  test("a resume hand-back at a new sha whose red= is attempt 1's held file is held on red", { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const gate = { v: 1 }
    const w = setup(on, gate, MOD_RESUME)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.`, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1234abcd', RED_1)))
    expect(rows(w)[0]).toContain('claim red: held')
    gate.v = 0
    await $.turn.complete(turnInput('agent-4', 'Docs.\n' + REPORT('5678abcd', RED_1)))
    expect(rows(w)[1]).toContain("claim red: held — attempt 1's proof, reused (one proof per task)")
    expect(rows(w)[1]).toContain('verdict=consistent task=T-4 attempt=2/3')
  })

  // MOD-41: the brain resumes a worker after a consistent verdict (SendMessage, not advised by the mod)
  // (the verdict rows: MOD-94's spawn row is the spawn's, not a judged attempt's)
  const ledgerRows = (w: { files: Map<string, string> }) =>
    (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>).filter(r => r.event !== 'spawn')

  test('MOD-41: a hand-back at a new sha after a consistent verdict is attempt 2/3 and writes one ledger row; at the same sha again it writes nothing', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const gate = { v: 0 }
    const w = setup(on, gate)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.`, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1111111', RED_1)))
    expect(rows(w)[0]).toContain('verdict=consistent task=T-4 attempt=1/3')
    expect(ledgerRows(w)).toHaveLength(1)
    await $.turn.complete(turnInput('agent-4', 'Fixed.\n' + REPORT('2222222', RED_1)))
    expect(rows(w)).toHaveLength(2)
    expect(rows(w)[1]).toContain('verdict=consistent task=T-4 attempt=2/3')
    expect(ledgerRows(w)).toHaveLength(2)
    expect(ledgerRows(w)[1]).toMatchObject({ task: 'T-4', attempt: 2, kind: 'resume', verdict: 'consistent' })
    expect(records(w, 'T-4').map(r => [r.attempt, r.kind, r.lineage, r.verdict])).toEqual([[1, 'spawn', 1, 'consistent'], [2, 'resume', 1, 'consistent']])
    // the same hand-back again, and the first sha again: nothing new
    await $.turn.complete(turnInput('agent-4', 'Fixed.\n' + REPORT('2222222', RED_1)))
    expect(rows(w)).toHaveLength(2)
    expect(ledgerRows(w)).toHaveLength(2)
    expect(records(w, 'T-4')).toHaveLength(2)
  })

  test('MOD-41: a hand-back past the budget is judged, and its row says the budget is spent', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const gate = { v: 0 }
    const w = setup(on, gate)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.`, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT('1111111', RED_1)))
    await $.turn.complete(turnInput('agent-4', 'Again.\n' + REPORT('2222222', RED_1)))
    await $.turn.complete(turnInput('agent-4', 'Again.\n' + REPORT('3333333', RED_1)))
    gate.v = 1
    await $.turn.complete(turnInput('agent-4', 'Again.\n' + REPORT('4444444', RED_1)))
    expect(rows(w)).toHaveLength(4)
    expect(rows(w)[3]).toContain('verdict=refuted task=T-4 attempt=4 (budget 3)')
    expect(rows(w)[3]).toContain('next=stop — budget exhausted')
    expect(ledgerRows(w).filter(r => r.kind !== 'advisor-cue')).toHaveLength(4) // MOD-367: the refuted attempt 4 also writes one advisor-cue row
  })
})
