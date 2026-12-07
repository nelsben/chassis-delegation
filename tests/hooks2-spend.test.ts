import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, sessionStart, commandInput, composeInput, brainSpawn, spawnCallOf, ROOT, type RunAnswer } from './harness'
import { records, MB } from './hookskit'

describe('GH-104: spend guards', () => {
  const BRIEF = `${ROOT}/.delegation/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const CARD_NAME = 'T-4-the-thing.md'
  const CARD = '---\nid: T-4\ntitle: The thing\ndomain: frontend\ntier: standard\nstatus: queued\nscope: [a/**]\nforbid: [b/**]\nred_test: none\ngate: prettier\nbudget: 3-attempts\n---\n## Why\nA card for the spend guards.\n'
  const WT = `${ROOT}-T-4`
  const BRANCH = 'agent/frontend/T-4'
  const HEAD = 'abcdef1' + '2'.repeat(33)
  const SHORT = HEAD.slice(0, 7)
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const PROMPT = `Your brief is the file ${BRIEF}. Read it whole, then follow it exactly.`
  const WORK_PRESENT = `work present at ${SHORT} on ${BRANCH}: verify it (next=verify sha=${HEAD})`
  /**
   * The worker's worktree, answered from memory: HEAD is HEAD on BRANCH, `ahead`
   * commits past origin/main (the base), the tree clean unless `dirty`, the delta
   * a/x.ts, the gate (npx …) red unless `gate` says otherwise.
   */
  const worker = (o: { ahead?: number; dirty?: boolean; gate?: number } = {}) => (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npx') return { exitCode: o.gate ?? 1, stdout: 'a/x.ts: not formatted\n' }
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ''
    if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref') return { exitCode: 0, stdout: `${BRANCH}\n` }
    if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'rev-parse' && last === 'origin/main') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'rev-parse') return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${MB}\n` }
    // MOD-4: the work is not on origin/main yet (its owed row stays)
    if (sub[0] === 'merge-base' && last === 'origin/main') return { exitCode: 1, stdout: '' }
    // the delta as either spelling asks for it: --name-only (this base), --name-status (a rename-aware verifier)
    if (sub[0] === 'diff') return { exitCode: 0, stdout: sub.includes('--name-status') ? 'M\ta/x.ts\n' : 'a/x.ts\n' }
    if (sub[0] === 'log') return { exitCode: 0, stdout: Array.from({ length: o.ahead ?? 2 }, (_, i) => `${i + 3}`.repeat(40)).join('\n') + (o.ahead === 0 ? '' : '\n') }
    if (sub[0] === 'status') return { exitCode: 0, stdout: o.dirty ? ' M a/x.ts\n' : '' }
    return undefined
  }
  // The rows that reached the conversation (the kit logs a plugin's refused append), never the debug log.
  const posted = (w: { logs: string[]; debugLogs: string[]; appended: { type: string; text: string }[] }) => {
    const debug = new Set(w.debugLogs)
    // MOD-74: the started and handed-back rows are not verdict rows
    return [...w.appended.filter(a => a.type === 'user').map(a => a.text), ...w.logs.filter(l => !debug.has(l) && l.startsWith('chassis-delegation: '))].filter(t => !/^chassis-delegation: \S+ (started|resumed|started from queue|handed back) · /.test(t))
  }
  const files = (extra: Record<string, string> = {}) => ({ [BRIEF]: HEADER + '\nbody', [`${ROOT}/agents/tasks/${CARD_NAME}`]: CARD, ...extra })
  // MOD-550: the repo file that names modResume, the one switch of the mod's own resume
  const MOD_RESUME = { [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ early: ['modResume'] }) }
  const dirs = { [WT]: [], [`${ROOT}/agents/tasks`]: [CARD_NAME] }

  test('(a, c) a no-report then a respawn stays at the brief tier; the notice names the model and the attempt', async ($, on) => {
    const w = world(on, { files: files(), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT }))
    expect(w.notices.at(-1)).toBe('tier=standard → sonnet (brief) · attempt 1/3')
    await $.turn.complete(turnInput('agent-4', 'I ran out of road.'))
    expect(records(w, 'T-4')[0]).toMatchObject({ attempt: 1, verdict: 'no-report' })
    // the brain respawns by hand: a no-report is a reporting defect, not a reason to go one tier up
    const r = await $.agent.spawn(spawnInput({ prompt: PROMPT, tool_use_id: 'toolu_02RESPAWN' }))
    expect(r.deny).toBeUndefined()
    expect(w.spawns[1]?.model).toBe('sonnet')
    expect(w.notices.at(-1)).toBe('tier=standard → sonnet (brief) · attempt 2/3')
    expect(records(w, 'T-4').map(x => [x.attempt, x.kind, x.tier, x.source])).toEqual([
      [1, 'spawn', 'standard', 'brief'],
      [2, 'spawn', 'standard', 'brief'],
    ])
    // the debug line keeps the tier source
    expect(w.debugLogs).toContain("chassis-delegation: T-4: tier=standard picked by the brief header's tier= (no classify call)")
  })

  test('(a) no-report: the advice is a resume the main assistant sends; a second no-report advises a respawn at the SAME tier (MOD-12: the brain makes it)', { options: { verdictVerbosity: 'full' } }, async ($, on) => {
    const w = world(on, { files: files(), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT }))
    await $.turn.complete(turnInput('agent-4', 'Working on it.'))
    // the mod sends nothing for a no-report: the row advises the resume and the main assistant sends it (MOD-550)
    expect(w.sent).toHaveLength(0)
    expect(posted(w)[0]?.split('\n')[0]).toContain('next=resume agent=agent-4')
    const sent = (await $.session.send({ to: 'agent-4', text: 'send the report line', origin: { kind: 'model' } } as never)) as { isDelivered?: boolean }
    expect(sent.isDelivered).toBe(true)
    await $.turn.complete(turnInput('agent-4', 'Still working on it.'))
    expect(posted(w)[1]?.split('\n')[0]).toBe(`chassis-delegation: verdict=no-report task=T-4 attempt=2/3 usd=~0.00 model=claude-sonnet-5-5 next=respawn at standard — same brief ${BRIEF}, make the spawn block below (it names the model)`)
    // the row carries the spawn block at the same tier; the brain makes it
    expect(spawnCallOf(posted(w)[1] ?? '')).toMatchObject({ model: 'sonnet', description: 'T-4 standard sonnet' })
    expect(w.spawns).toHaveLength(1)
    await brainSpawn($, posted(w)[1] ?? '', { tool_use_id: 'toolu_03RESPAWN' })
    expect(w.spawns[1]?.model).toBe('sonnet')
    expect(records(w, 'T-4').map(x => [x.attempt, x.kind, x.tier, x.source, x.verdict])).toEqual([
      [1, 'spawn', 'standard', 'brief', 'no-report'],
      [2, 'resume', 'standard', 'resume', 'no-report'],
      [3, 'spawn', 'standard', 'brief', 'pending'],
    ])
  })

  test('(b) work present in the worktree (commits ahead of the base, a clean tree): no resume, no respawn; the row says verify it', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: worker(), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    // the worker finished, but its report line never reached the mod
    await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.'))
    expect(w.sent).toHaveLength(0)
    expect(w.spawns).toHaveLength(1)
    const row = posted(w)[0] ?? ''
    expect(row.split('\n')[0]).toBe(`chassis-delegation: T-4 attempt 1/3 no-report · 🔵 sonnet · ~$0.00 · next=verify sha=${HEAD}`)
    expect(row).toContain(WORK_PRESENT)
    expect(records(w, 'T-4').map(x => [x.attempt, x.kind, x.verdict, x.sha ?? null])).toEqual([
      [1, 'spawn', 'no-report', null],
      [2, 'verify', 'work-present', HEAD],
    ])
    // only allowlisted git reads, in the worker's worktree
    expect(w.runs.every(x => x.argv[0] === 'git' && (x.argv[2] === WT ? ['rev-parse', 'status', 'log'] : ['ls-tree']).includes(x.argv[3] ?? ''))).toBe(true) // MOD-60: the merged check lists origin/main's cards from the repo root
    // the delegation state says what is owed
    const section = (await $.prompt.compose(composeInput(['Agent']))).sections.at(-1)?.text ?? ''
    expect(section).toContain(`- owed: T-4: verify sha=${HEAD}`)
    // a respawn by hand is not spawned either, and records nothing new
    const again = await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT, tool_use_id: 'toolu_02AGAIN' }))
    expect(again.deny).toContain(WORK_PRESENT)
    expect(w.spawns).toHaveLength(1)
    expect(records(w, 'T-4')).toHaveLength(2)
  })

  // MOD-4: an owed row retires by itself when the work is on origin/main, or by hand
  const delegationCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const owedWorkPresent = async ($: any, on: any, ancestor: number) => {
    const base = worker()
    const w = world(on, { files: files(), dirs, run: argv => (argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? { exitCode: ancestor, stdout: '' } : base(argv)), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.'))
    return w
  }

  test('MOD-4: after an owed attempt whose sha is an ancestor of origin/main, /delegation prints no row for it and the record says retired: merged', { options: { ...GM } }, async ($, on) => {
    const w = await owedWorkPresent($, on, 0)
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegationCmd(''))).text)
    expect(out).not.toContain('owed: T-4')
    expect(records(w, 'T-4').at(-1)).toMatchObject({ retired: 'merged' })
    expect(w.runs.some(x => x.argv.includes('--is-ancestor') && x.argv.includes('origin/main') && x.argv.includes(HEAD))).toBe(true)
    const section = (await $.prompt.compose(composeInput(['Agent']))).sections.at(-1)?.text ?? ''
    expect(section).not.toContain('- owed: T-4') // MOD-367: the section is always present now, with the recent verdict line
  })

  test('MOD-4: a sha that is not on origin/main keeps its row, and the check runs once per 15 minutes', { options: { ...GM } }, async ($, on) => {
    const w = await owedWorkPresent($, on, 1)
    await $.session.start(sessionStart)
    expect(String((await $.command.run(delegationCmd(''))).text)).toContain(`- owed: T-4: verify sha=${HEAD}`)
    // MOD-154: a carded task's owed row carries no ad hoc hint
    expect(String((await $.command.run(delegationCmd(''))).text)).not.toContain('ad hoc: clears')
    const n = () => w.runs.filter(x => x.argv.includes('--is-ancestor')).length
    const first = n()
    expect(first).toBeGreaterThan(0)
    await $.command.run(delegationCmd(''))
    expect(n()).toBe(first)
  })

  test('MOD-4: /delegation accept <id> [note] records it on the last attempt, retires the row, prints one line; an unknown id changes nothing', { options: { ...GM } }, async ($, on) => {
    const w = await owedWorkPresent($, on, 1)
    await $.session.start(sessionStart)
    const before = JSON.stringify(records(w, 'T-4'))
    const none = String((await $.command.run(delegationCmd('accept NOPE-9 fine'))).text)
    expect(none.split('\n')).toHaveLength(1)
    expect(JSON.stringify(records(w, 'T-4'))).toBe(before)
    const out = String((await $.command.run(delegationCmd('accept T-4 reviewed by hand'))).text)
    expect(out.split('\n')).toHaveLength(1)
    expect(out).toContain('T-4')
    expect(records(w, 'T-4').at(-1)).toMatchObject({ retired: 'accepted', accepted: { note: 'reviewed by hand' } })
    expect(String((await $.command.run(delegationCmd(''))).text)).not.toContain('owed: T-4')
  })

  // MOD-101 (#158): work cherry-picked onto the session's current branch retires the row; accept takes several ids or --owed
  const cherryRun = (answer: string) => {
    const base = worker()
    return (argv: string[]): RunAnswer | undefined =>
      argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? { exitCode: 1, stdout: '' } : argv[3] === 'log' && argv.includes('--cherry-mark') ? { exitCode: 0, stdout: answer } : base(argv)
  }
  const owedWith = async ($: any, on: any, run: (argv: string[]) => RunAnswer | undefined, f = files()) => {
    const w = world(on, { files: f, dirs, run, agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.'))
    await $.session.start(sessionStart)
    return w
  }

  test('MOD-101: a sha whose patch is on the current branch by cherry-pick (the cherry log marks it =) retires the owed row', { options: { ...GM } }, async ($, on) => {
    const w = await owedWith($, on, cherryRun(`=${'1'.repeat(40)}\n`))
    const out = String((await $.command.run(delegationCmd(''))).text)
    expect(out).not.toContain('owed: T-4')
    expect(records(w, 'T-4').at(-1)).toMatchObject({ retired: 'merged' })
    expect(w.runs.some(x => x.argv[3] === 'log' && x.argv.includes('--cherry-mark') && x.argv.includes(`HEAD...${HEAD}`))).toBe(true)
  })

  test('MOD-101: a sha whose patch is not on the current branch (the cherry log marks it >) stays owed', { options: { ...GM } }, async ($, on) => {
    const w = await owedWith($, on, cherryRun(`=${'1'.repeat(40)}\n>${HEAD}\n`))
    expect(String((await $.command.run(delegationCmd(''))).text)).toContain(`- owed: T-4: verify sha=${HEAD}`)
    expect(records(w, 'T-4').at(-1)?.retired).toBeUndefined()
  })

  for (const status of ['merged', 'landed']) {
    test(`MOD-101: a card reading ${status} in the working tree retires the row`, { options: { ...GM } }, async ($, on) => {
      const w = await owedWith($, on, cherryRun(`>${HEAD}\n`), { ...files(), [`${ROOT}/agents/tasks/${CARD_NAME}`]: CARD.replace('status: queued', `status: ${status}`) })
      expect(String((await $.command.run(delegationCmd(''))).text)).not.toContain('owed: T-4')
      expect(records(w, 'T-4').at(-1)).toMatchObject({ retired: 'merged' })
    })
  }

  test('MOD-101: /delegation accept A B C [note] retires each named id, one line per id; an unknown id says so and the rest retire', { options: { ...GM } }, async ($, on) => {
    const w = await owedWith($, on, cherryRun(`>${HEAD}\n`))
    const t4 = records(w, 'T-4')
    w.store.set(`delegation.tasks.T-5@${ROOT}`, t4.map(r => ({ ...r, task: 'T-5' })))
    const out = String((await $.command.run(delegationCmd('accept T-4 NOPE-9 T-5 landed by hand'))).text).split('\n')
    expect(out).toHaveLength(3)
    expect(out[0]).toContain('T-4')
    expect(out[1]).toContain('NOPE-9')
    expect(out[1]).toContain('no attempts recorded')
    expect(out[2]).toContain('T-5')
    expect(records(w, 'T-4').at(-1)).toMatchObject({ retired: 'accepted', accepted: { note: 'landed by hand' } })
    expect(records(w, 'T-5').at(-1)).toMatchObject({ retired: 'accepted', accepted: { note: 'landed by hand' } })
    const again = String((await $.command.run(delegationCmd('accept T-4 T-5'))).text).split('\n')
    expect(again).toHaveLength(2)
    expect(again[0]).toContain('already')
  })

  test('MOD-101: /delegation accept --owed [note] retires every owed row of the session and says how many', { options: { ...GM } }, async ($, on) => {
    const w = await owedWith($, on, cherryRun(`>${HEAD}\n`))
    const recentKey = [...w.store.keys()].find(k => k.startsWith('delegation.recent'))
    expect(recentKey).toBeDefined()
    w.store.set(`delegation.tasks.T-5@${ROOT}`, records(w, 'T-4').map(r => ({ ...r, task: 'T-5' })))
    w.store.set(recentKey as string, [...((w.store.get(recentKey as string) ?? []) as object[]), { task: 'T-5', attempt: 1, verdict: 'work-present', line: 'x', at: Date.now(), owed: 'T-5: verify sha=abc' }])
    const out = String((await $.command.run(delegationCmd('accept --owed swept'))).text)
    expect(out).toContain('retired 2')
    expect(records(w, 'T-4').at(-1)).toMatchObject({ retired: 'accepted', accepted: { note: 'swept' } })
    expect(records(w, 'T-5').at(-1)).toMatchObject({ retired: 'accepted' })
    expect(String((await $.command.run(delegationCmd('accept --owed'))).text)).toContain('retired 0')
  })

  test('MOD-101: /delegation accept OPS-1 landed by hand is still one id with the note', { options: { ...GM } }, async ($, on) => {
    const w = await owedWith($, on, cherryRun(`>${HEAD}\n`))
    w.store.set(`delegation.tasks.OPS-1@${ROOT}`, records(w, 'T-4').map(r => ({ ...r, task: 'OPS-1' })))
    const out = String((await $.command.run(delegationCmd('accept OPS-1 landed by hand'))).text)
    expect(out.split('\n')).toHaveLength(1)
    expect(records(w, 'OPS-1').at(-1)).toMatchObject({ retired: 'accepted', accepted: { note: 'landed by hand' } })
  })

  test('(b) /dispatch --verify <sha> runs the verifier on the branch head with a synthetic report, no spawn; the work-present attempt takes the verdict', { options: { review: 'on-frontier', verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: worker({ gate: 0 }), agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'All done.'))
    expect(records(w, 'T-4').at(-1)).toMatchObject({ attempt: 2, verdict: 'work-present' })
    const out = String((await $.command.run(commandInput(`T-4 --verify ${HEAD}`))).text)
    expect(out).toContain(`[[report v=1 task=T-4 subtask=main branch=${BRANCH} pr=none sha=${HEAD} gate=pass files=a/x.ts]]`)
    expect(out).toContain('chassis-delegation: verdict=consistent task=T-4 attempt=2 (verify, counted 1/3)')
    expect(out).toContain('next=accept')
    expect(out).toContain('claim files: held — files= matches the sha delta exactly')
    expect(w.runs.filter(x => x.argv[0] === 'npx').map(x => x.cwd)).toEqual([WT])
    expect(w.spawns).toHaveLength(1)
    expect(w.sent).toHaveLength(0)
    expect(records(w, 'T-4').map(x => [x.attempt, x.kind, x.verdict])).toEqual([
      [1, 'spawn', 'no-report'],
      [2, 'verify', 'consistent'],
    ])
  })

  test('(b) --verify with no work-present attempt judges a new verify attempt; a red gate refutes it, nothing spawns', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: worker() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput(`T-4 --verify ${SHORT}`))).text)
    expect(out).toContain(`/dispatch T-4 --verify ${SHORT}: no spawn — the verifier ran on worktree ${WT} at ${SHORT} (base origin/main)`)
    expect(out).toContain('chassis-delegation: verdict=refuted task=T-4 attempt=1 (verify, counted 0/3)')
    expect(out).toContain(`claim gate: failed — gate=pass claimed but the gate is RED at ${SHORT} (exit 1; output /repo/acme-app/.delegation/T-4/verify-gate-1.txt)`)
    expect(out).toContain(`next=respawn at frontier — same brief ${BRIEF}`)
    expect(records(w, 'T-4').map(x => [x.attempt, x.kind, x.verdict, x.sha])).toEqual([[1, 'verify', 'refuted', SHORT]])
    expect(w.spawns).toHaveLength(0)
  })

  test('(b) --verify waits for a worker still running in the tree; a bad sha or a missing brief is refused before any git runs', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: worker(), agentId: 'agent-4', listAgents: true })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    const runs = w.runs.length
    expect(String((await $.command.run(commandInput(`T-4 --verify ${SHORT}`))).text)).toBe(`/dispatch T-4 --verify ${SHORT}: attempt 1 of T-4 is still running (agent agent-4); --verify judges finished work`)
    expect(String((await $.command.run(commandInput('T-4 --verify HEAD'))).text)).toBe('refused --verify HEAD: name the branch head as a 7-40 character hex sha')
    w.files.delete(BRIEF)
    expect(String((await $.command.run(commandInput(`T-4 --verify ${SHORT}`))).text)).toContain(`/dispatch T-4 --verify ${SHORT}: no brief for T-4 under ${ROOT}/.delegation/briefs`)
    expect(w.runs.length).toBe(runs)
    expect(records(w, 'T-4')).toHaveLength(1)
  })

  test('(b) the sha the verifier already judged is not work present: a refuted attempt is still resumed', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: files(MOD_RESUME), dirs, run: worker(), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', `Done.\n[[report v=1 task=T-4 subtask=main branch=${BRANCH} pr=none sha=${SHORT} gate=pass files=a/x.ts]]`))
    expect(records(w, 'T-4')[0]).toMatchObject({ verdict: 'refuted', sha: SHORT })
    expect(w.sent).toHaveLength(1)
    expect(posted(w)[0]).not.toContain('work present')
  })

  test('(b) a dirty tree is not work present: the advice is a resume, and nothing is sent', { options: { ...GM } }, async ($, on) => {
    const dirty = world(on, { files: files(), dirs, run: worker({ dirty: true }), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'Half done.'))
    expect(dirty.sent).toHaveLength(0)
    expect(posted(dirty)[0]).toContain('next=resume agent=agent-4')
    expect(posted(dirty)[0]).not.toContain('work present')
    expect(records(dirty, 'T-4').map(x => x.verdict)).toEqual(['no-report'])
  })

  test('(b) no commits ahead of the base: the advice is a resume, and nothing is sent', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: worker({ ahead: 0 }), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'Nothing yet.'))
    expect(w.sent).toHaveLength(0)
    expect(posted(w)[0]).toContain('next=resume agent=agent-4')
    expect(posted(w)[0]).not.toContain('work present')
  })

  test('(b) repo=here: no look at the worktree, the advice is a resume and nothing is sent', { options: { ...GM } }, async ($, on) => {
    const here = HEADER.replace(' budget=', ' repo=here budget=')
    const w = world(on, { files: { ...files(), [BRIEF]: here + '\nbody' }, dirs, run: worker(), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: ROOT }))
    await $.turn.complete(turnInput('agent-4', 'All done.'))
    expect(w.sent).toHaveLength(0)
    expect(posted(w)[0]).toContain('next=resume agent=agent-4')
    expect(w.runs.some(x => x.argv[3] === 'log')).toBe(false)
  })

  test('(c) /dispatch line 4 names the model and the attempt', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [`${ROOT}/agents/tasks/${CARD_NAME}`]: CARD }, dirs: { [`${ROOT}/agents/tasks`]: [CARD_NAME] }, agentId: 'agent-7' })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput('T-4'))).text)
    expect(out).toMatch(/^4\. spawn prepared: general-purpose on sonnet · tier=standard \(brief\) · attempt 1\/3 — nothing runs until the Agent call below is made$/m)
    expect(w.spawns).toHaveLength(0)
    await brainSpawn($, out)
    expect(w.spawns[0]?.model).toBe('sonnet')
  })

  test('MOD-170: the lead appends a held scope+= block, then dispatch verify=<sha> judges the work consistent', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const AMEND_C = '[[amend v=1 scope+=c/x.ts reason=the helper lives in c]]'
    const run = worker({ gate: 0 })
    const wide = (argv: string[]): RunAnswer | undefined =>
      argv[3] === 'diff' ? { exitCode: 0, stdout: argv.includes('--name-status') ? 'M\ta/x.ts\nM\tc/x.ts\n' : 'a/x.ts\nc/x.ts\n' } : run(argv)
    const w = world(on, { files: { ...files(), [`${ROOT}/.chassis-delegation.json`]: '{"scopeAmends":"ask"}' }, dirs, run: wide })
    await $.session.start(sessionStart)
    const refuted = String((await $.command.run(commandInput(`T-4 --verify ${SHORT}`))).text)
    expect(refuted).toContain('claim scope: failed — out-of-scope path: c/x.ts')
    w.files.set(BRIEF, HEADER + '\nbody\n' + AMEND_C + '\n')
    const out = String((await $.command.run(commandInput(`T-4 --verify ${SHORT}`))).text)
    expect(out).toContain('verdict=consistent task=T-4')
    expect(out).toContain('amendment: #1 scope+=c/x.ts')
  })
})
