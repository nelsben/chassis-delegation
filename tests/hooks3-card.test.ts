import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, usage, sessionStart, composeInput, brainSpawn, spawnCallOf, ROOT, SCRATCH, NOW } from './harness'
import { argvs, delivered, resultText } from './hookskit'

describe('GH-111: the card tool', () => {
  const TOOL = 'mcp__chassis-delegation__card'
  const cfgFile = JSON.stringify({ gateMap: { test: 'npm test' } })
  const given = {
    title: 'The rom reader returns the header size',
    why: 'The decompiler cannot tell how big a header is.',
    doneWhen: ['read_header(path) returns the size'],
    scope: ['game_decompiler/**', 'tests/**'],
    redTest: 'python3 -m unittest tests.test_rom',
  }
  const setup = (on: Parameters<typeof world>[0], files: Record<string, string> = {}) =>
    world(on, { files: { [`${ROOT}/.chassis-delegation.json`]: cfgFile, ...files }, dirs: { [`${ROOT}/agents/tasks`]: ['README.md'] }, store: { 'delegation.agentTypes': ['general-purpose'] } })

  test('writes the card, returns the dry-run header and the one-line summary, spawns nothing', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    expect(w.tools).toContain('card')
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))
    const path = `${ROOT}/agents/tasks/OPS-1-the-rom-reader-returns-the-header.md`
    expect(w.files.get(path)).toContain('id: OPS-1\n')
    expect(out).toContain(`wrote ${path}`)
    expect(out).toContain('OPS-1 · standard → sonnet · scope game_decompiler/**, tests/** · gate test · red: python3 -m unittest tests.test_rom · 2 attempts · $10 ceiling')
    expect(out).toContain('```\n[[brief v=1 task=OPS-1 subtask=main purpose=build tier=standard model=sonnet scope=game_decompiler/**,tests/** forbid= red_test="python3 -m unittest tests.test_rom" gate=test spend=10 budget=2-attempts report=chassis.report.v1]]\n```')
    expect(out.trimEnd().endsWith('Say go and Claude dispatches OPS-1.')).toBe(true)
    expect(w.files.has(`${SCRATCH}/briefs/OPS-1.brief.md`)).toBe(true)
    expect(w.spawns).toHaveLength(0)
    // a second task takes the next id, and the first card is never overwritten
    const again = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given, title: 'Another thing' } as never))
    expect(again).toContain(`wrote ${ROOT}/agents/tasks/OPS-2-another-thing.md`)
    expect(w.files.get(path)).toContain('id: OPS-1\n')
    expect(w.spawns).toHaveLength(0)
  })

  test('MOD-87: an id that owns a brief or a ledger row is taken, so a deleted card never gets its old brief back', async ($, on) => {
    const ledger = ['{"task":"OPS-4","verdict":"pass"}', 'not json at all', '{"verdict":"pass"}', ''].join('\n')
    const w = world(on, {
      files: { [`${ROOT}/.chassis-delegation.json`]: cfgFile, [`${ROOT}/.delegation/ledger.jsonl`]: ledger, [`${ROOT}/.delegation/briefs/OPS-3.brief.md`]: 'old brief' },
      dirs: { [`${ROOT}/agents/tasks`]: ['README.md', 'OPS-1-a.md', 'OPS-2-b.md'], [`${ROOT}/.delegation/briefs`]: ['OPS-3.brief.md'] },
      store: { 'delegation.agentTypes': ['general-purpose'] },
    })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))
    expect(out).toContain(`wrote ${ROOT}/agents/tasks/OPS-5-the-rom-reader-returns-the-header.md`)
    expect(w.files.get(`${ROOT}/.delegation/briefs/OPS-3.brief.md`)).toBe('old brief')
  })

  test('MOD-94: a spawn row on the ledger still marks its id as taken', async ($, on) => {
    const ledger = JSON.stringify({ event: 'spawn', task: 'OPS-3', subtask: 'main', attempt: 1, lineage: 1, budget: 2, tier: 'standard', alias: 'sonnet', purpose: 'build', at: 1 }) + '\n'
    world(on, {
      files: { [`${ROOT}/.chassis-delegation.json`]: cfgFile, [`${ROOT}/.delegation/ledger.jsonl`]: ledger },
      dirs: { [`${ROOT}/agents/tasks`]: ['README.md', 'OPS-1-a.md', 'OPS-2-b.md'] },
      store: { 'delegation.agentTypes': ['general-purpose'] },
    })
    await $.session.start(sessionStart)
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))).toContain(`wrote ${ROOT}/agents/tasks/OPS-4-the-rom-reader-returns-the-header.md`)
  })

  test('a refusal writes nothing and says what to change', async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    const before = w.files.size
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given, scope: ['the decompiler'] } as never))
    expect(out).toContain('scope must be globs, e.g. game_decompiler/**, tests/test_rom.py')
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given, gate: 'nope' } as never))).toContain('gate nope is not in gateMap; the ids are test')
    expect(w.files.size).toBe(before)
    expect(w.spawns).toHaveLength(0)
  })

  test('MOD-29: the dry run prints a forbid that collides with a done-when path, and the card is still written', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given, doneWhen: ['`artifacts/kit/index.html` exists'], forbid: ['artifacts/*.html'] } as never))
    expect(out).toContain('warning: forbid covers paths done-when names: artifacts/kit/index.html (artifacts/*.html)')
    const path = `${ROOT}/agents/tasks/OPS-1-the-rom-reader-returns-the-header.md`
    expect(out).toContain(`wrote ${path}`)
    expect(w.files.get(path)).toContain('forbid: [artifacts/*.html]\n')
    expect(w.spawns).toHaveLength(0)
  })

  test('with dispatch: true it dispatches the card it wrote: the spawn block, for the brain to make (MOD-12)', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given, dispatch: true } as never))
    expect(out).toContain(`wrote ${ROOT}/agents/tasks/OPS-1-the-rom-reader-returns-the-header.md`)
    expect(out).toContain('4. spawn prepared:')
    expect(out).not.toContain('Say go and Claude dispatches')
    expect(w.spawns).toHaveLength(0)
    expect(spawnCallOf(out)).toMatchObject({ description: 'OPS-1 standard sonnet' })
    await brainSpawn($, out)
    expect(w.spawns).toHaveLength(1)
  })

  test('GH-114: the dry run asks the classifier once and prints it beside the card tier; dispatch does not ask; the config turns it off', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { classify: 'economy', files: { [`${ROOT}/.chassis-delegation.json`]: cfgFile }, dirs: { [`${ROOT}/agents/tasks`]: ['README.md'] }, store: { 'delegation.agentTypes': ['general-purpose'] } })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))
    expect(out).toContain('card says standard · classifier says economy')
    expect(out.indexOf('card says standard')).toBeGreaterThan(out.indexOf('OPS-1 · standard'))
    expect(out.indexOf('card says standard')).toBeLessThan(out.indexOf('```'))
    expect(w.store.get(`delegation.classifier.OPS-1@${ROOT}`)).toEqual({ card: 'standard', classifier: 'economy' })
  })

  test('GH-114: the classifier agrees, is not asked on dispatch, and is off with classifierSecondOpinion false; the first attempt record carries it', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    let asked = 0
    const w = world(on, { skip: ['model.classify'], files: { [`${ROOT}/.chassis-delegation.json`]: cfgFile }, dirs: { [`${ROOT}/agents/tasks`]: ['README.md'] }, store: { 'delegation.agentTypes': ['general-purpose'] } })
    on('model.classify', () => {
      asked++
      return { value: 'standard' } as never
    })
    await $.session.start(sessionStart)
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))).toContain('card says standard · classifier agrees')
    expect(asked).toBe(1)
    await brainSpawn($, resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given, title: 'Another thing', dispatch: true } as never)))
    expect(asked).toBe(1)
    expect(w.spawns).toHaveLength(1)
  })

  test('GH-114: classifierSecondOpinion false: no classifier call, no line', { options: { briefDir: `${SCRATCH}/briefs`, classifierSecondOpinion: false } }, async ($, on) => {
    const w = world(on, { classify: 'economy', files: { [`${ROOT}/.chassis-delegation.json`]: cfgFile }, dirs: { [`${ROOT}/agents/tasks`]: ['README.md'] }, store: { 'delegation.agentTypes': ['general-purpose'] } })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))
    expect(out).not.toContain('classifier')
    expect(w.store.has('delegation.classifier.OPS-1')).toBe(false)
    expect(w.store.has(`delegation.classifier.OPS-1@${ROOT}`)).toBe(false)
  })

  test('GH-114: /delegation names what each alias resolves to and when it moved', async ($, on) => {
    world(on, { store: { 'delegation.alias.haiku': { id: 'claude-haiku-5-5', since: NOW - 1000, previous: { id: 'claude-haiku-4-5-20251001', until: NOW - 2000 } }, 'delegation.alias.sonnet': 'claude-sonnet-5-5' } })
    await $.session.start(sessionStart)
    const out = await $.command.run({ command: 'delegation', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)
    expect(out.text).toContain('aliases: haiku → claude-haiku-5-5 (since ')
    expect(out.text).toContain('sonnet → claude-sonnet-5-5')
    expect(out.text).toContain('cards now run on Haiku 5.5; re-run the economy cases of tests/eval/classifier-cases.jsonl')
  })

  test('a baseRef alone does not mean repo=here: with origin/main the card is a worktree card', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, {
      files: { [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: { test: 'npm test' }, baseRef: 'develop' }) },
      dirs: { [`${ROOT}/agents/tasks`]: [] },
      store: { 'delegation.agentTypes': ['general-purpose'] },
    })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))
    const card = w.files.get(`${ROOT}/agents/tasks/OPS-1-the-rom-reader-returns-the-header.md`) ?? ''
    expect(card).not.toContain('repo: here')
    expect(out).not.toContain(' repo=here')
  })

  test('repo=here: the card folder is in the brief ignore= and nothing about committing is said', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, {
      files: { [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: { test: 'npm test' }, baseRef: 'main' }) },
      dirs: { [`${ROOT}/agents/tasks`]: [] },
      // no remote: origin/main does not resolve, so the card tool works in the shared checkout
      run: argv => (argv.join(' ').endsWith('rev-parse --abbrev-ref HEAD') ? { exitCode: 0, stdout: 'main\n' } : argv.join(' ').endsWith('rev-parse --verify --quiet origin/main') ? { exitCode: 1, stdout: '' } : undefined),
      store: { 'delegation.agentTypes': ['general-purpose'] },
    })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, ...given } as never))
    expect(out).toContain('repo=here base=main ignore=.delegation/**,agents/tasks/** ')
    expect(out).not.toMatch(/commit/i)
    expect(w.spawns).toHaveLength(0)
  })
})

describe('GH-113: the brain spend and delegate-only', () => {
  const FABLE = 'claude-fable-5-1'
  const SONNET = 'claude-sonnet-5-5'
  const delegation = { command: 'delegation', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never
  const mainTurn = (u: ReturnType<typeof usage>) => ({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer', usage: u }) as never
  const passed = () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never
  const OPTS = { options: { delegateOnly: 'deny' } }

  test('a main-loop turn.complete on fable adds to the brain spend; /delegation splits brain from workers', async ($, on) => {
    world(on, { model: FABLE })
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(usage(FABLE, 100_000, 10_000, 500_000, 20_000))) // $2.025
    await $.turn.complete(mainTurn(usage(FABLE, 0, 0)))
    const out = await $.command.run(delegation)
    expect(out.text).toContain('brain: fable $2.02 over 2 turns · workers $0.00 (0 attempts) · brain share 100%')
  })

  test('MOD-48: after a turn with three identical Bash runs, /delegation shows 3 run-or-poll calls and the average context; at 300K the third raises one warn row', async ($, on) => {
    const w = world(on, { model: FABLE })
    w.context = { window: 1_000_000, percent: 30 }
    on('tool.call', { tool: 'Bash' }, passed)
    await $.session.start(sessionStart)
    for (let i = 0; i < 3; i++) await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: './bench.sh --scene 3 --frames 600 --out /tmp/one.csv' } as never)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 900_000, 0)))
    const out = await $.command.run(delegation)
    expect(out.text).toContain('3 run-or-poll')
    expect(out.text).toContain('300K')
    expect(w.appended.filter(a => a.text.includes('bench.sh --scene 3'))).toHaveLength(1)
  })

  test('MOD-53: two brain turns ending above 400K append the fresh-session row once', async ($, on) => {
    const w = world(on, { model: FABLE })
    w.context = { window: 1_000_000, percent: 51 }
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 510_000, 0)))
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 520_000, 0)))
    const rows = w.appended.filter(a => a.text.includes('start a fresh session at the next phase boundary'))
    expect(rows).toHaveLength(1)
    expect(rows[0]?.text).toContain('brain context 510K (threshold 400K)')
  })

  test('MOD-53: below the threshold, no row', async ($, on) => {
    const w = world(on, { model: FABLE })
    w.context = { window: 1_000_000, percent: 39 }
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 1_000, 390_000, 0)))
    expect(w.appended.filter(a => a.text.includes('fresh session'))).toHaveLength(0)
  })

  test('MOD-37: another session\'s attempt is not this one\'s workers; an ad hoc spawn is its own figure', async ($, on) => {
    const other = { task: 'T-77', subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: 5, usd: 50, sessionId: 'sess-other', root: '/elsewhere' }
    const w = world(on, { model: FABLE, store: { 'delegation.tasks.T-77': [other] } })
    w.usd = 9
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(usage(FABLE, 100_000, 10_000, 500_000, 20_000))) // $2.025
    await $.agent.spawn(spawnInput({ prompt: 'Look around and tell me what you find.' })) // agent-1, ad hoc
    await $.turn.complete(turnInput('agent-1', 'found', usage(SONNET, 1_000_000, 0))) // $2.00
    const text = (await $.command.run(delegation)).text
    expect(text).toContain('workers $0.00 (0 attempts)')
    expect(text).toContain('ad hoc $2.00 (1 agents)')
    expect(text).toContain('unattributed $4.97')
    expect(text).toContain('brain share 22%')
    expect(w.store.get('delegation.adhoc')).toMatchObject([{ sessionId: 'sess-1' }])
  })

  test('MOD-47: main-loop turns before and after a session-id change (or a mod reload) all count in the brain record', async ($, on) => {
    const opts = { model: FABLE, sessionId: 'sess-1' }
    const w = world(on, opts)
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(usage(FABLE, 100_000, 10_000, 500_000, 20_000)))
    await $.turn.complete(mainTurn(usage(FABLE, 100_000, 10_000, 500_000, 20_000)))
    // a resume: a new session id and a session state that starts empty
    opts.sessionId = 'sess-2'
    w.state.clear()
    await $.turn.complete(mainTurn(usage(FABLE, 100_000, 10_000, 500_000, 20_000)))
    // a reload of the mod: the state view is gone, the session is the same
    w.state.clear()
    await $.turn.complete(mainTurn(usage(FABLE, 100_000, 10_000, 500_000, 20_000)))
    const out = await $.command.run(delegation)
    expect(out.text).toContain('brain: fable $8.10 over 4 turns')
  })

  test('MOD-47: an ad hoc agent resumed once is counted once, however many times a turn.complete reaches the hook', async ($, on) => {
    const w = world(on, { model: FABLE })
    w.usd = 20
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(usage(FABLE, 0, 0))) // the brain line shows once the brain has a turn
    await $.agent.spawn(spawnInput({ prompt: 'Look around and tell me what you find.' })) // agent-1, ad hoc
    const first = usage(SONNET, 1_000_000, 0) // $2.00
    await $.turn.complete(turnInput('agent-1', 'found', first, 'turn-a'))
    await $.turn.complete(turnInput('agent-1', 'found', first, 'turn-a')) // the same turn, delivered again
    await $.turn.complete(turnInput('agent-1', 'and more', usage(SONNET, 500_000, 0), 'turn-b')) // the resume (SendMessage): $1.00
    await $.turn.complete(turnInput('agent-1', 'and more', usage(SONNET, 500_000, 0), 'turn-b'))
    const text = (await $.command.run(delegation)).text
    expect(text).toContain('ad hoc $3.00 (1 agents)')
  })

  test('a worker turn.complete never counts as the brain', async ($, on) => {
    const w = world(on, { model: FABLE })
    await $.session.start(sessionStart)
    await $.turn.complete(turnInput('agent-9', 'working', usage(SONNET, 1_000_000, 0)))
    expect(w.state.get('chassis-delegation.brain')).toBeUndefined()
  })

  test('delegateOnly deny: the main loop cannot edit source, and the denial names the card tool', OPTS, async ($, on) => {
    const w = world(on, { model: FABLE })
    on('tool.call', { tool: 'Edit' }, passed)
    on('tool.call', { tool: 'Write' }, passed)
    await $.session.start(sessionStart)
    const r = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Edit', file_path: `${ROOT}/hooks/lib/a.ts`, old_string: 'a', new_string: 'b' } as never)
    expect(r.deny).toBe('chassis-delegation: delegateOnly is on: the brain does not edit source. Describe the task and call the card tool, or set delegateOnly off.')
    expect(r.deny).toContain('card tool')
    // under the card folder, docs/ and .delegation/ it runs
    const card = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Write', file_path: `${ROOT}/agents/tasks/T-1.md`, content: 'x' } as never)
    expect(card.deny).toBeUndefined()
    const doc = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Write', file_path: `${ROOT}/docs/a.md`, content: 'x' } as never)
    expect(doc.deny).toBeUndefined()
    // every brain edit counts, allowed or not
    expect((w.state.get('chassis-delegation.brain') as { edits: number }).edits).toBe(3)
    const out = await $.command.run(delegation)
    expect(out.text).toContain('brain edits: 3')
  })

  test('delegateOnly deny: a Bash write into the root is denied, a read is not', OPTS, async ($, on) => {
    world(on, { model: FABLE })
    on('tool.call', { tool: 'Bash' }, passed)
    await $.session.start(sessionStart)
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'echo x > src/a.ts' } as never)).deny).toContain('delegateOnly is on')
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: "sed -i 's/a/b/' src/a.ts" } as never)).deny).toContain('delegateOnly is on')
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'cat src/a.ts | head' } as never)).deny).toBeUndefined()
  })

  test('MOD-8: delegateOnly deny: a variable pointing outside the root is no write in it; $PWD is', OPTS, async ($, on) => {
    world(on, { model: FABLE })
    on('tool.call', { tool: 'Bash' }, passed)
    await $.session.start(sessionStart)
    const outside = "M=/elsewhere/memory; cat >> $M/p.md <<'EOF'\nhi\nEOF"
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: outside } as never)).deny).toBeUndefined()
    const pwd = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'echo x > $PWD/hooks/x.ts' } as never)
    expect(pwd.deny).toContain('card tool')
  })

  test('MOD-9: delegateOnly deny: a cd out of the root, then a relative write, is no write in the root; a cd into it is', OPTS, async ($, on) => {
    world(on, { model: FABLE })
    on('tool.call', { tool: 'Bash' }, passed)
    await $.session.start(sessionStart)
    const out = `cd ${ROOT}-MOD-8 && rm -rf .claude-plugin/types && cp -R ${ROOT}/.claude-plugin/types .claude-plugin/ && echo x > hooks/x.ts`
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: out } as never)).deny).toBeUndefined()
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'cd /elsewhere/wt && echo x > a.md' } as never)).deny).toBeUndefined()
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: `cd ${ROOT} && echo x > hooks/x.ts` } as never)).deny).toContain('card tool')
  })

  test('MOD-9: delegateOnly deny: git -C outside the root commits freely; in the root the staged paths are judged', OPTS, async ($, on) => {
    let staged = 'docs/cards/X.md\n'
    const w = world(on, { model: FABLE, run: argv => (argv.slice(0, 4).join(' ') === `git -C ${ROOT} diff` && argv.includes('--cached') ? { exitCode: 0, stdout: staged } : undefined) })
    on('tool.call', { tool: 'Bash' }, passed)
    await $.session.start(sessionStart)
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'git -C /elsewhere/repo commit -m x' } as never)).deny).toBeUndefined()
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'git commit -m x' } as never)).deny).toBeUndefined()
    expect(argvs(w).some(a => a.includes('--cached'))).toBe(true)
    staged = 'hooks/lib/brain.ts\n'
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'git commit -m x' } as never)).deny).toContain('card tool')
  })

  test('a worker tool.call is untouched, and so is a sonnet brain', OPTS, async ($, on) => {
    const w = world(on, { model: FABLE })
    on('tool.call', { tool: 'Edit' }, passed)
    await $.session.start(sessionStart)
    const edit = { tool: 'Edit', file_path: `${ROOT}/hooks/lib/a.ts`, old_string: 'a', new_string: 'b' }
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ ...edit, agentId: 'agent-3' } as never)).deny).toBeUndefined()
    expect(w.state.get('chassis-delegation.brain')).toBeUndefined()
    w.model = SONNET
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit as never)).deny).toBeUndefined()
  })

  test('delegateOnly off (the default): nothing is denied', async ($, on) => {
    world(on, { model: FABLE })
    on('tool.call', { tool: 'Edit' }, passed)
    await $.session.start(sessionStart)
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Edit', file_path: `${ROOT}/hooks/lib/a.ts`, old_string: 'a', new_string: 'b' } as never)).deny).toBeUndefined()
  })

  test('delegateOnly warn: the edit runs and one row per turn says so', { options: { delegateOnly: 'warn' } }, async ($, on) => {
    const w = world(on, { model: FABLE })
    on('tool.call', { tool: 'Edit' }, passed)
    await $.session.start(sessionStart)
    const edit = { tool: 'Edit', file_path: `${ROOT}/hooks/lib/a.ts`, old_string: 'a', new_string: 'b' } as never
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)).deny).toBeUndefined()
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)).deny).toBeUndefined()
    const text = delivered(w)
    expect(text).toContain('chassis-delegation: the brain edited hooks/lib/a.ts itself; a card would have delegated it (delegateOnly=warn)')
    expect(text.split('the brain edited').length - 1).toBe(1)
    await $.turn.complete(mainTurn(usage(FABLE, 1, 1)))
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(edit)
    expect(delivered(w).split('the brain edited').length - 1).toBe(2)
  })

  test('posture: a fable brain with delegateOnly on is told so at the top of the delegation state; off or a sonnet brain is not', OPTS, async ($, on) => {
    const w = world(on, { model: FABLE })
    await $.session.start(sessionStart)
    const section = (await $.prompt.compose(composeInput(['Agent']))).sections.at(-1)
    expect(section?.text.split('\n').slice(0, 3)).toEqual([
      'Delegation state (chassis-delegation):',
      'You are the brain on a premium model. Build work goes to workers through the card tool; you read the repo to write cards, verify hand-backs, and read diffs.',
      'Do not edit source or run the test suite yourself.',
    ])
    expect((section?.text.split('\n').length ?? 99)).toBeLessThanOrEqual(40)
    w.model = SONNET
    const none = (await $.prompt.compose(composeInput(['Agent']))).sections.map(s => s.text).join('\n')
    expect(none).not.toContain('You are the brain on a premium model')
  })

  test('the dashboard text carries the split and a brain row in spend by model', async ($, on) => {
    world(on, { model: FABLE, panesUnplaced: 'no panes here' })
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(usage(FABLE, 100_000, 10_000, 500_000, 20_000)))
    const out = await $.command.run({ command: 'delegation', args: 'dashboard', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)
    expect(out.text).toContain('Spend split: brain $2.02 / workers $0.00')
    expect(out.text).toContain('brain · fable · $2.02 · 630k tok · 1 turn')
  })
})
