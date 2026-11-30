import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, usage, sessionStart, commandInput, composeInput, brainSpawn, ROOT, SCRATCH, type RunAnswer } from './harness'
import { records, delivered, MB, nativeRun } from './hookskit'

describe('GH-107 (MOD-12): a ready task the brain spawns, refused, keeps its place at the head of the queue unless retrying cannot cure it', () => {
  const brief = (task: string) => `[[brief v=1 task=${task} subtask=main purpose=build tier=standard]]\nDo it.`
  const queueOf = (w: { state: Map<string, unknown> }) => (w.state.get('chassis-delegation.queue') ?? []) as Record<string, unknown>[]
  const report = (task: string) => `[[report v=1 task=${task} subtask=main branch=b pr=none sha=abc1234 gate=pass files=a]]`
  const rowsOf = (w: { appended: { type: string; text: string }[] }) => w.appended.filter(a => a.type === 'user').map(a => a.text)

  test('(a) one worker hands back: A is ready, B stays queued at position 2', async ($, on) => {
    const w = world(on, { listAgents: true })
    await $.agent.spawn(spawnInput({ prompt: brief('T-1'), tool_use_id: 'toolu_A0000001' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-2'), tool_use_id: 'toolu_B0000002' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-8'), tool_use_id: 'toolu_C0000008' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-9'), tool_use_id: 'toolu_D0000009' }))
    expect(queueOf(w).map(q => q.task)).toEqual(['T-8', 'T-9'])
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    expect(w.spawns).toHaveLength(2)
    const rows = w.appended.map(a => a.text).join('\n')
    expect(rows).toContain('ready: T-8 — run its spawn block')
    expect(rows).not.toContain('ready: T-9')
    await $.agent.spawn(spawnInput({ prompt: brief('T-8'), tool_use_id: 'toolu_E0000008' }))
    expect(String(w.spawns[2]?.prompt)).toContain('task=T-8')
    expect(queueOf(w).map(q => q.task)).toEqual(['T-9'])
  })

  const BRIEF = `${ROOT}/.delegation/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const WT = `${ROOT}-T-4`
  const BRANCH = 'agent/frontend/T-4'
  const HEAD = 'abcdef1' + '2'.repeat(33)
  const worker = (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npx') return { exitCode: 1, stdout: 'a/x.ts: not formatted\n' }
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ''
    if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref') return { exitCode: 0, stdout: `${BRANCH}\n` }
    if (sub[0] === 'rev-parse' && last === 'origin/main') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'rev-parse') return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'diff') return { exitCode: 0, stdout: sub.includes('--name-status') ? 'M\ta/x.ts\n' : 'a/x.ts\n' }
    if (sub[0] === 'log') return { exitCode: 0, stdout: `${'3'.repeat(40)}\n${'4'.repeat(40)}\n` }
    if (sub[0] === 'status') return { exitCode: 0, stdout: '' }
    return undefined
  }

  test('(b) the brain spawns ready A and is refused for work present: A leaves the queue, and B is ready', { options: { gateMap: '{"prettier":"npx prettier --check {files}"}' } }, async ($, on) => {
    const w = world(on, { listAgents: true, run: worker, files: { [BRIEF]: HEADER + '\nbody' }, dirs: { [WT]: [] } })
    await $.agent.spawn(spawnInput({ prompt: brief('T-1'), tool_use_id: 'toolu_A0000001' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-2'), tool_use_id: 'toolu_B0000002' }))
    const PROMPT = `Your brief is the file ${BRIEF}. Read it whole, then follow it exactly.`
    const a = { prompt: PROMPT, description: 'task', subagentType: 'general-purpose', cwd: WT, task: 'T-4', subtask: 'main', at: 1000 }
    const b = { prompt: brief('T-9'), description: 'task', subagentType: 'general-purpose', task: 'T-9', subtask: 'main', at: 2000 }
    w.state.set('chassis-delegation.queue', [a, b])
    // T-4 already had an attempt: its worktree holds finished work
    w.store.set(`delegation.tasks.T-4@${ROOT}`, [{ attempt: 1, subtask: 'main', kind: 'spawn', tier: 'standard', alias: 'sonnet', verdict: 'no-report', source: 'brief', purpose: 'build', briefPath: BRIEF }])
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    expect(w.appended.map(x => x.text).join('\n')).toContain('ready: T-4 — run its spawn block')
    const refused = await $.agent.spawn(spawnInput({ prompt: PROMPT, tool_use_id: 'toolu_E0000004' }))
    expect(refused.deny).toContain('T-4 not spawned — work present at')
    expect(w.spawns).toHaveLength(2)
    expect(queueOf(w).map(q => q.task)).toEqual(['T-9'])
    const composed = await $.prompt.compose(composeInput(['Agent']))
    expect(composed.sections.find(x => x.id === 'chassis-delegation:state')?.text).toContain('- ready: T-9 — run its spawn block (/dispatch T-9 prints it again)')
  })
  test('(c) a transient refusal of the brain spawn keeps A at the head; each task is said ready once, however often slots free', { options: { gateMap: '{"prettier":"npx prettier --check {files}"}' } }, async ($, on) => {
    const w = world(on, { listAgents: true, run: worker, spawnDeny: e => (String(e.prompt).includes('T-4') ? 'the engine is busy' : undefined) })
    await $.agent.spawn(spawnInput({ prompt: brief('T-1'), tool_use_id: 'toolu_A0000001' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-2'), tool_use_id: 'toolu_B0000002' }))
    const a = { prompt: brief('T-4'), description: 'task', subagentType: 'general-purpose', task: 'T-4', subtask: 'main', at: 1000 }
    const b = { prompt: brief('T-9'), description: 'task', subagentType: 'general-purpose', task: 'T-9', subtask: 'main', at: 2000 }
    w.state.set('chassis-delegation.queue', [a, b])
    await $.turn.complete(turnInput('agent-1', report('T-1')))
    await $.turn.complete(turnInput('agent-2', report('T-2')))
    const rows = w.appended.map(x => x.text).join('\n')
    expect(rows.split('ready: T-4 — ')).toHaveLength(2)
    expect(rows.split('ready: T-9 — ')).toHaveLength(2)
    const refused = await $.agent.spawn(spawnInput({ prompt: brief('T-4'), tool_use_id: 'toolu_E0000004' }))
    expect(refused.deny).toBe('the engine is busy')
    expect(queueOf(w).map(q => q.task)).toEqual(['T-4', 'T-9'])
  })
})

describe('GH-105: a dispatch given --base <sha> writes base= into the brief, and the verifier diffs from it', () => {
  const CARD_NAME = 'T-4-the-thing.md'
  const CARD = '---\nid: T-4\ntitle: The thing\ndomain: frontend\ntier: standard\nstatus: queued\nscope: [a/**]\nforbid: [b/**]\nred_test: none\ngate: prettier\nbudget: 3-attempts\n---\n## Why\nA card stacked on an unpushed sibling.\n'
  const BASE = 'd'.repeat(40)
  const HEAD = 'abcdef1' + '2'.repeat(33)
  const BRANCH = 'agent/frontend/T-4'
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const files = () => ({ [`${ROOT}/agents/tasks/${CARD_NAME}`]: CARD })
  const dirs = { [`${ROOT}/agents/tasks`]: [CARD_NAME] }
  // The worktree is cut from BASE, which itself changed b/y.ts. The branch adds a/x.ts on top of it.
  // Diffed from BASE the delta is a/x.ts; diffed from origin/main it would also hold the base's b/y.ts.
  const stacked = (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npx') return { exitCode: 0, stdout: 'ok\n' }
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ''
    if (sub[0] === 'fetch' || sub[0] === 'worktree') return { exitCode: 0, stdout: '' }
    if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref') return { exitCode: 0, stdout: `${BRANCH}\n` }
    if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'rev-parse' && last === 'origin/main') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'rev-parse') return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${sub[1] === BASE ? BASE : MB}\n` }
    if (sub[0] === 'diff') {
      const fromBase = sub.includes(BASE)
      const rows = fromBase ? ['A\ta/x.ts'] : ['A\ta/x.ts', 'A\tb/y.ts']
      return { exitCode: 0, stdout: (sub.includes('--name-status') ? rows : rows.map(r => r.split('\t')[1])).join('\n') + '\n' }
    }
    if (sub[0] === 'status') return { exitCode: 0, stdout: '' }
    return undefined
  }

  test('the header carries base=<sha>, and a hand-back on top of a base that changed a forbidden path is verified, the scope line naming the base', { options: { briefDir: `${SCRATCH}/briefs`, verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: stacked, agentId: 'agent-4' })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput(`T-4 --base ${BASE} --scope a/**`))).text)
    const header = (w.files.get(BRIEF) ?? '').split('\n')[0] ?? ''
    expect(header).toContain(` gate=prettier base=${BASE} spend=10 budget=3-attempts`)
    expect(out).toContain(`3. worktree ${ROOT}-T-4 on ${BRANCH} from ${BASE}`)
    await brainSpawn($, out)
    const REPORT = `[[report v=1 task=T-4 subtask=main branch=${BRANCH} pr=none sha=${HEAD} gate=pass red=none files=a/x.ts]]`
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT}`))
    const row = delivered(w)
    expect(row).toContain('chassis-delegation: verdict=consistent task=T-4 attempt=1/3')
    expect(row).toContain(`claim scope: held — every changed path since ${BASE.slice(0, 7)} is within scope=[a/**], forbid=[b/**] untouched`)
    expect(row).toContain('claim files: held — files= matches the sha delta exactly')
  })

  test('a dispatch with no --base writes no base=; a later dispatch naming one sets it on the reused brief', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: stacked, agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.command.run(commandInput('T-4 --scope a/**'))
    const header = (w.files.get(BRIEF) ?? '').split('\n')[0] ?? ''
    expect(header).not.toContain(' base=')
    const again = String((await $.command.run(commandInput(`T-4 --base ${BASE}`))).text)
    expect(again).toContain(`reused, base= set to ${BASE}`)
    expect((w.files.get(BRIEF) ?? '').split('\n')[0]).toContain(` base=${BASE} `)
  })
})

describe('MOD-2: a dispatch that names a base writes it into an existing brief', () => {
  const CARD_NAME = 'T-4-the-thing.md'
  const CARD = '---\nid: T-4\ntitle: The thing\ndomain: frontend\ntier: standard\nstatus: queued\nscope: [a/**]\nforbid: [b/**]\nred_test: none\ngate: prettier\nbudget: 3-attempts\n---\n## Why\nStacked.\n'
  const BASE = 'd'.repeat(40)
  const BASE2 = 'c'.repeat(40)
  const HEAD = 'abcdef1' + '2'.repeat(33)
  const BRANCH = 'agent/frontend/T-4'
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const files = () => ({ [`${ROOT}/agents/tasks/${CARD_NAME}`]: CARD })
  const dirs = { [`${ROOT}/agents/tasks`]: [CARD_NAME] }
  const worktrees: string[][] = []
  const stacked = (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npx') return { exitCode: 0, stdout: 'ok\n' }
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ''
    if (sub[0] === 'worktree') {
      worktrees.push(sub)
      return { exitCode: 0, stdout: '' }
    }
    if (sub[0] === 'fetch') return { exitCode: 0, stdout: '' }
    if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref') return { exitCode: 0, stdout: `${BRANCH}\n` }
    if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'rev-parse' && last === 'origin/main') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'rev-parse') return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${sub[1] === BASE ? BASE : MB}\n` }
    if (sub[0] === 'diff') {
      const rows = sub.includes(BASE) ? ['A\ta/x.ts'] : ['A\ta/x.ts', 'A\tb/y.ts']
      return { exitCode: 0, stdout: (sub.includes('--name-status') ? rows : rows.map(r => r.split('\t')[1])).join('\n') + '\n' }
    }
    if (sub[0] === 'status') return { exitCode: 0, stdout: '' }
    return undefined
  }
  const header = (w: { files: Map<string, string> }) => (w.files.get(BRIEF) ?? '').split('\n')[0] ?? ''

  test('a dry run writes no base=; the dispatch with base=<sha> sets it and says so, then a second base replaces it', { options: { briefDir: `${SCRATCH}/briefs`, ...GM } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: stacked, agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.command.run(commandInput('T-4 --dry-run --scope a/**'))
    expect(header(w)).not.toContain(' base=')
    const before = w.files.get(BRIEF) ?? ''
    const out = String((await $.command.run(commandInput(`T-4 --base ${BASE}`))).text)
    expect(header(w)).toContain(` base=${BASE} `)
    expect(out).toContain(`reused, base= set to ${BASE}`)
    expect(out).not.toContain('the verifier diffs against')
    expect(out).toContain(`from ${BASE}`)
    expect((w.files.get(BRIEF) ?? '').split('\n').slice(1)).toEqual(before.split('\n').slice(1))
    const again = String((await $.command.run(commandInput(`T-4 --dry-run --base ${BASE2}`))).text)
    expect(again).toContain(`reused, base= replaced ${BASE} → ${BASE2}`)
    expect(header(w).split(' base=').length).toBe(2)
  })

  test('a dispatch with no base against a reused brief that carries base= cuts the worktree from it', { options: { briefDir: `${SCRATCH}/briefs`, ...GM } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: stacked, agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.command.run(commandInput(`T-4 --dry-run --base ${BASE} --scope a/**`))
    expect(header(w)).toContain(` base=${BASE} `)
    worktrees.length = 0
    const out = String((await $.command.run(commandInput('T-4'))).text)
    expect(out).toContain(`3. worktree ${ROOT}-T-4 on ${BRANCH} from ${BASE}`)
    expect(worktrees.at(-1)?.at(-1)).toBe(BASE)
  })

  test('a hand-back on a brief dry-run first holds scope once the dispatch wrote the base', { options: { briefDir: `${SCRATCH}/briefs`, verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: stacked, agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.command.run(commandInput('T-4 --dry-run --scope a/**'))
    await brainSpawn($, String((await $.command.run(commandInput(`T-4 --base ${BASE}`))).text))
    const REPORT = `[[report v=1 task=T-4 subtask=main branch=${BRANCH} pr=none sha=${HEAD} gate=pass red=none files=a/x.ts]]`
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT}`))
    const row = delivered(w)
    expect(row).toContain('verdict=consistent task=T-4')
    expect(row).toContain(`claim scope: held — every changed path since ${BASE.slice(0, 7)} is within scope=[a/**]`)
  })
})

describe('GH-106: a per-attempt spend ceiling', () => {
  const BRIEF = `${SCRATCH}/briefs/T-6.brief.md`
  const HEADER = '[[brief v=1 task=T-6 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier spend=2 budget=3-attempts report=chassis.report.v1]]'
  const REPORT = (sha: string) => `[[report v=1 task=T-6 subtask=main branch=agent/frontend/T-6 pr=none sha=${sha} gate=pass files=a/x.ts]]`
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const SONNET = 'claude-sonnet-5-5' // $2 in, $10 out per million
  const turnUsage = (inTok: number, outTok = 0) => usage(SONNET, inTok, outTok)
  type Body = Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>
  const boot = async ($: Parameters<Body>[0], on: Parameters<Body>[1]) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: nativeRun(), agentId: 'agent-6' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    return w
  }
  const rows = (w: { appended: { type: string; text: string }[]; logs: string[] }) =>
    [...w.appended.filter(a => a.type === 'user').map(a => ({ text: a.text })), ...w.logs.map(text => ({ text }))].filter(r => r.text.startsWith('chassis-delegation: verdict='))
  const wrapUps = (w: { sent: { to: unknown; text: string }[] }) => w.sent.filter(m => m.text.includes('wrap up'))

  test('(a) a worker crossing its spend= gets one wrap-up message, once', { options: { ...GM } }, async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(turnInput('agent-6', 'working', turnUsage(600_000, 100_000))) // $2.20
    expect(wrapUps(w)).toHaveLength(1)
    expect(wrapUps(w)[0]?.to).toBe('agent-6')
    expect(wrapUps(w)[0]?.text).toBe('chassis-delegation: you have spent about $2.20 of a $2 ceiling; wrap up now and hand back with the report line')
    expect(records(w, 'T-6')[0]).toMatchObject({ verdict: 'pending', attempt: 1 }) // not a resume, not charged, not judged: the worker carries on
    await $.turn.complete(turnInput('agent-6', 'still working', turnUsage(100_000))) // $2.40
    expect(wrapUps(w)).toHaveLength(1)
    expect(records(w, 'T-6')[0]).toMatchObject({ attempt: 1, verdict: 'no-report' }) // its next turn is judged as ever
  })

  test('(b) twice the ceiling: the over-spend row, the attempt verdict over-spend, no escalation', { options: { ...GM } }, async ($, on) => {
    const w = await boot($, on)
    await $.turn.complete(turnInput('agent-6', 'working', turnUsage(600_000, 100_000)))
    await $.turn.complete(turnInput('agent-6', 'still working', turnUsage(1_000_000))) // $4.20
    expect(records(w, 'T-6')[0]).toMatchObject({ verdict: 'over-spend', usd: 4.2 })
    expect(delivered(w)).toContain('T-6 attempt 1/3 over-spend · $4.20 of $2 · next=check the worktree (work may be present: /dispatch T-6 --verify <sha>)')
    expect(w.aborted).toEqual([]) // the engine hands no turn id for a subagent
    expect(wrapUps(w)).toHaveLength(1)
    await $.turn.complete(turnInput('agent-6', 'more', turnUsage(1_000_000)))
    expect(delivered(w).split('over-spend ·').length - 1).toBe(1) // once
    expect(w.sent.filter(m => m.text.includes('resum'))).toHaveLength(0)
  })

  test('(b) a worker whose turn.start carried its agentId is aborted at twice the ceiling', { options: { ...GM } }, async ($, on) => {
    const w = await boot($, on)
    await $.turn.start({ text: '', turnId: 'turn-w6', agentId: 'agent-6' } as never)
    await $.turn.complete(turnInput('agent-6', 'working', turnUsage(2_200_000))) // $4.40 at once
    expect(w.aborted).toEqual(['turn-w6'])
    expect(records(w, 'T-6')[0]).toMatchObject({ verdict: 'over-spend' })
  })

  test('(c) the verdict row and the ledger carry the worker own cost, not the session delta', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = await boot($, on)
    w.usd = 16 // other workers moved the session: $14.50 of growth
    await $.turn.complete(turnInput('agent-6', REPORT('1234abcd'), turnUsage(500_000, 50_000))) // $1.50
    expect(rows(w)[0]?.text.split('\n')[0]).toContain('usd=1.50')
    expect(rows(w)[0]?.text.split('\n')[0]).not.toContain('~')
    expect(records(w, 'T-6')[0]).toMatchObject({ usd: 1.5 })
  })

  test('without a usage the row falls back to the session delta, marked ~', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = await boot($, on)
    w.usd = 4.5
    await $.turn.complete(turnInput('agent-6', REPORT('1234abcd')))
    expect(rows(w)[0]?.text.split('\n')[0]).toContain('usd=~3.00')
  })

})
