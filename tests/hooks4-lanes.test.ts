import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import type { TestBody } from 'claude-code/testing'
import { world, spawnInput, turnInput, sessionStart, commandInput, DEBRIEF_TEMPLATE, composeInput, brainSpawn, spawnCallOf, stepInput, paneProps, ROOT, SCRATCH, NOW, type RunAnswer } from './harness'
import { records, argvs, delivered, resultText, nativeRun } from './hookskit'
import { FIXTURE_CARD, FIXTURE_CARD_NAME } from './fixtures/sample-card'
import { MOD_VERSION } from '../hooks/lib/version'

describe('MOD-23: exclusive resources and fan-out', () => {
  type Dollar = Parameters<NonNullable<Parameters<typeof test>[2]>>[0]
  const OPTIONS = { briefDir: `${SCRATCH}/briefs`, verdictVerbosity: 'full' as const, gateMap: '{"check":"checker {outdir}"}' }
  const run = (argv: string[]): RunAnswer | undefined => (argv[0] === 'checker' ? { exitCode: 0, stdout: 'checked\n' } : undefined)
  const queueOf = (w: { state: Map<string, unknown> }) => (w.state.get('chassis-delegation.queue') ?? []) as Record<string, unknown>[]
  const stateOf = async ($: Dollar) => String((await $.prompt.compose(composeInput(['Agent']))).sections.find(x => x.id === 'chassis-delegation:state')?.text ?? '')
  const POSTURE = 'without asking the person'
  const postureLines = (text: string) => text.split('\n').filter(l => l.includes(POSTURE))
  const tasksDir = `${ROOT}/agents/tasks`
  // two research cards that both need the one live Blender
  const cardText = (id: string, title: string, folder: string) =>
    ['---', `id: ${id}`, `title: ${title}`, 'domain: ops', 'tier: standard', 'status: queued', 'repo: none', `scope: [${folder}/**]`, 'forbid: [/out/notes/shared.md]', 'resources: [blender-live]', 'red_test: none', 'gate: check', 'budget: 2-attempts', '---', '## Why', '', 'One live Blender, one open file.', ''].join('\n')
  const HAIR = 'OPS-8-extract-the-hair-model.md'
  const EYES = 'OPS-9-extract-the-eye-model.md'
  const REPORT = (task: string) => `[[report v=1 task=${task} subtask=main branch=none pr=none sha=none gate=pass red=none files=none]]`
  const setup = (on: Parameters<typeof world>[0]) =>
    world(on, {
      files: { [`${tasksDir}/${HAIR}`]: cardText('OPS-8', 'Extract the hair model', '/out/hair'), [`${tasksDir}/${EYES}`]: cardText('OPS-9', 'Extract the eye model', '/out/eyes') },
      dirs: { [tasksDir]: [HAIR, EYES] },
      trees: ['/out/hair', '/out/eyes'],
      run,
      listAgents: true,
      store: { 'delegation.agentTypes': ['general-purpose', 'ops'] },
    })

  test('dispatching a second card that needs a held resource prints the waiting line and spawns nothing; the first card’s hand-back carries ready: for it', { options: { ...OPTIONS, wakeOnVerdict: true } }, async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    const first = String((await $.command.run(commandInput('OPS-8'))).text)
    expect((w.files.get(`${SCRATCH}/briefs/OPS-8.brief.md`) ?? '').split('\n')[0]).toContain(' resources=blender-live ')
    await brainSpawn($, first)
    expect(w.spawns).toHaveLength(1)
    // a free slot, but the one Blender is in use: the second card waits, naming the first
    const second = String((await $.command.run(commandInput('OPS-9'))).text)
    expect(second).toContain('queued: OPS-9 — waiting for resource blender-live (held by OPS-8)')
    expect(second).toContain('queued (position 1)')
    expect(spawnCallOf(second)).toBeUndefined()
    expect(w.spawns).toHaveLength(1)
    expect(queueOf(w).map(q => q.task)).toEqual(['OPS-9'])
    // asked again, it keeps its place
    const again = String((await $.command.run(commandInput('OPS-9'))).text)
    expect(again).toMatch(/queued: OPS-9 — waiting for resource blender-live \(held by OPS-8\); already queued since \d\d:\d\d \(position 1\)/)
    expect(queueOf(w)).toHaveLength(1)
    expect(delivered(w)).not.toContain('ready: OPS-9')
    // the first card hands back: the hand-back that frees the resource says ready for the second
    await $.turn.complete(turnInput('agent-1', `Done.\n${REPORT('OPS-8')}`))
    expect(delivered(w)).toContain('ready: OPS-9 — run its spawn block (/dispatch OPS-9 prints it again)')
    expect(w.submitted.at(-1)?.text).toContain('ready: OPS-9 — run its spawn block')
    // the brain makes the spawn and the row leaves the queue
    await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
    expect(w.spawns).toHaveLength(2)
    expect(queueOf(w)).toEqual([])
  })

  test('a brain spawn of a brief whose resource is held is queued with the waiting line; a brief with no resources is not held up', async ($, on) => {
    const w = world(on, { listAgents: true })
    const brief = (task: string, over = '') => `[[brief v=1 task=${task} subtask=main purpose=build tier=standard${over}]]\nDo it.`
    await $.agent.spawn(spawnInput({ prompt: brief('T-1', ' resources=blender-live'), tool_use_id: 'toolu_A0000001' }))
    const held = await $.agent.spawn(spawnInput({ prompt: brief('T-2', ' resources=blender-live'), tool_use_id: 'toolu_B0000002' }))
    expect(held.deny).toBe('queued: T-2 — waiting for resource blender-live (held by T-1)')
    expect(w.spawns).toHaveLength(1)
    expect(records(w, 'T-2')).toEqual([])
    // a slot is free, so nothing is ready, and the state names what the row waits for
    const waiting = await stateOf($)
    expect(waiting).toContain('- queued: T-2 (position 1) — waiting for resource blender-live (held by T-1)')
    expect(waiting).not.toContain('ready: T-2')
    expect(postureLines(waiting)).toEqual([])
    // a card with no resources is not held up behind it
    const free = await $.agent.spawn(spawnInput({ prompt: brief('T-3'), tool_use_id: 'toolu_C0000003' }))
    expect(free.deny).toBeUndefined()
    expect(w.spawns).toHaveLength(2)
    // T-1 hands back: T-2 is ready, and the posture line says to make its call
    await $.turn.complete(turnInput('agent-1', `Done.\n${REPORT('T-1')}`))
    expect(delivered(w)).toContain('ready: T-2 — run its spawn block (/dispatch T-2 prints it again)')
    const ready = await stateOf($)
    expect(ready).toContain('- ready: T-2 — run its spawn block')
    expect(postureLines(ready)).toHaveLength(1)
    // the brain spawns it; it now holds the resource, and a third card that wants it waits for T-2
    await $.agent.spawn(spawnInput({ prompt: brief('T-2', ' resources=blender-live'), tool_use_id: 'toolu_D0000002' }))
    expect(w.spawns).toHaveLength(3)
    expect(queueOf(w)).toEqual([])
    const third = await $.agent.spawn(spawnInput({ prompt: brief('T-4', ' resources=blender-live'), tool_use_id: 'toolu_E0000004' }))
    expect(third.deny).toBe('queued: T-4 — waiting for resource blender-live (held by T-2)')
  })

  test('two queued cards that both hold a resource: only the first is said ready when the holder hands back', async ($, on) => {
    const w = world(on, { listAgents: true })
    const brief = (task: string, over = '') => `[[brief v=1 task=${task} subtask=main purpose=build tier=standard${over}]]\nDo it.`
    await $.agent.spawn(spawnInput({ prompt: brief('T-1', ' resources=blender-live'), tool_use_id: 'toolu_A0000001' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-2', ' resources=blender-live'), tool_use_id: 'toolu_B0000002' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-3', ' resources=blender-live'), tool_use_id: 'toolu_C0000003' }))
    expect(queueOf(w).map(q => q.task)).toEqual(['T-2', 'T-3'])
    await $.turn.complete(turnInput('agent-1', `Done.\n${REPORT('T-1')}`))
    expect(delivered(w)).toContain('ready: T-2 — run its spawn block')
    expect(delivered(w)).not.toContain('ready: T-3')
    const state = await stateOf($)
    expect(state).toContain('- queued: T-3 (position 2) — waiting for resource blender-live (held by T-2)')
  })

  test('MOD-24: a shared resource alone no longer refuses a repo=here dispatch: the in-flight card is not a live worker holding it, so the card is dispatched and its brief carries the resource', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const card = FIXTURE_CARD.replace('status: queued', 'status: queued\nrepo: here\nresources: [blender-live]')
    const path = `${ROOT}/.delegation/briefs/GH-19.brief.md`
    const w = world(on, {
      files: { [`${tasksDir}/${FIXTURE_CARD_NAME}`]: card, [path]: '[[brief v=1 task=GH-19 subtask=main tier=standard scope=src/** forbid= gate=node repo=here resources=blender-live]]\nbody' },
      dirs: { [tasksDir]: [FIXTURE_CARD_NAME] },
      run: argv => (argv[3] === 'rev-parse' && argv[4] === '--abbrev-ref' ? { exitCode: 0, stdout: 'main\n' } : undefined),
      store: {
        'delegation.agentTypes': ['general-purpose', 'backend', 'frontend'],
        'delegation.tasks.GH-19': [{ task: 'GH-19', subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'pending', at: 1, briefPath: path, here: ROOT }],
      },
    })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput('BE-101 --scope app/billing/Rate*.ts'))).text)
    expect(out).not.toContain('refused')
    expect(out).not.toContain('--force-overlap')
    expect(spawnCallOf(out)).toBeDefined()
    expect((w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? '').split('\n')[0]).toContain(' resources=blender-live ')
  })

  describe('the posture line covers a pending review spawn block', () => {
    const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
    const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=2-attempts report=chassis.report.v1]]'
    const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }

    test('owed review: one posture line right under the header, naming the reviewer’s call; gone once the brain makes it', { options: { review: 'on', verdictVerbosity: 'full', ...GM } }, async ($, on) => {
      const verifier = nativeRun({ gate: 0 })
      // the work is not on origin/main (MOD-4's retire check): the owed row stays
      const run = (argv: string[]): RunAnswer | undefined => (argv.includes('--is-ancestor') && argv.at(-1) === 'origin/main' ? { exitCode: 1, stdout: '' } : verifier(argv))
      const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run, agentId: 'agent-4' })
      await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
      await $.turn.complete(turnInput('agent-4', 'Added the parser.\n[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=1234abcd gate=pass files=a/x.ts]]'))
      expect(delivered(w)).toContain('next=review')
      const owed = await stateOf($)
      expect(owed).toContain('- owed: T-4: review')
      expect(postureLines(owed)).toHaveLength(1)
      expect(postureLines(owed)[0]).toContain('a pending review block’s Agent call')
      expect(owed.indexOf(POSTURE)).toBeLessThan(owed.indexOf('- owed: T-4: review')) // right under the header
      // the brain makes the reviewer's call: the review is no longer owed, and the posture line goes
      await brainSpawn($, delivered(w), { tool_use_id: 'toolu_REVIEW01' })
      w.agents.push({ id: 'agent-2', type: 'general-purpose', description: 'T-4 review economy haiku', status: 'running' })
      const running = await stateOf($)
      expect(running).not.toContain('owed: T-4: review')
      expect(postureLines(running)).toEqual([])
    })
  })

  describe('the card tool writes lanes', () => {
    const TOOL = 'mcp__chassis-delegation__card'
    const lanesInput = {
      title: 'Extract the avatar parts',
      why: 'One live Blender with one open file: the lanes take turns.',
      doneWhen: ['each part is in its lane folder'],
      redTest: 'none',
      repo: 'none',
      gate: 'check',
      forbid: ['/out/notes/shared.md'],
      resources: ['blender-live'],
      lanes: [
        { title: 'Extract the hair model', scope: ['/out/hair/**'] },
        { title: 'Extract the eye model', scope: ['/out/eyes/**'], doneWhen: ['eyes.glb is in /out/eyes'] },
      ],
    }
    const empty = (on: Parameters<typeof world>[0]) =>
      world(on, { dirs: { [tasksDir]: ['README.md'] }, trees: ['/out/hair', '/out/eyes'], run, listAgents: true, store: { 'delegation.agentTypes': ['general-purpose', 'ops'] } })

    test('the dry run writes one card per lane and prints every lane’s header, then says go for all of them', { options: OPTIONS }, async ($, on) => {
      const w = empty(on)
      await $.session.start(sessionStart)
      const out = resultText(await $.tool.call({ tool: TOOL, ...lanesInput } as never))
      const hair = w.files.get(`${tasksDir}/OPS-1-extract-the-hair-model.md`) ?? ''
      const eyes = w.files.get(`${tasksDir}/OPS-2-extract-the-eye-model.md`) ?? ''
      expect(hair).toContain('id: OPS-1\n')
      expect(eyes).toContain('id: OPS-2\n')
      for (const text of [hair, eyes]) {
        expect(text).toContain('\nresources: [blender-live]\n')
        expect(text).toContain('\nforbid: [/out/notes/shared.md]\n')
        expect(text).toContain('\nrepo: none\n')
        expect(text).toContain('One live Blender with one open file: the lanes take turns.')
      }
      expect(hair).toContain('\nscope: [/out/hair/**]\n')
      expect(eyes).toContain('\nscope: [/out/eyes/**]\n')
      expect(eyes).toContain('- eyes.glb is in /out/eyes')
      expect(out).toContain(`wrote ${tasksDir}/OPS-1-extract-the-hair-model.md`)
      expect(out).toContain(`wrote ${tasksDir}/OPS-2-extract-the-eye-model.md`)
      // every lane's header, each with its own output folder and the shared forbid and resource
      expect((out.match(/\[\[brief v=1 /g) ?? []).length).toBe(2)
      expect(out).toContain('task=OPS-1 ')
      expect(out).toContain('task=OPS-2 ')
      expect(out).toContain(' scope=/out/hair/** forbid=/out/notes/shared.md ')
      expect(out).toContain(' scope=/out/eyes/** forbid=/out/notes/shared.md ')
      expect(out).toContain(' outdir=/out/hair ')
      expect(out).toContain(' outdir=/out/eyes ')
      expect((out.match(/ resources=blender-live /g) ?? []).length).toBe(2)
      expect(out.trimEnd().endsWith('Say go and Claude dispatches OPS-1, OPS-2.')).toBe(true)
      expect(w.spawns).toHaveLength(0)
    })

    test('overlapping lane scopes are refused naming both lanes, and nothing is written', { options: OPTIONS }, async ($, on) => {
      const w = empty(on)
      await $.session.start(sessionStart)
      const before = w.files.size
      const out = resultText(await $.tool.call({ tool: TOOL, ...lanesInput, lanes: [{ title: 'Extract the hair model', scope: ['/out/avatar/**'] }, { title: 'Extract the eye model', scope: ['/out/avatar/eyes/**'] }] } as never))
      expect(out).toContain('card refused:')
      expect(out).toContain('Extract the hair model')
      expect(out).toContain('Extract the eye model')
      expect(w.files.size).toBe(before)
      expect(w.spawns).toHaveLength(0)
    })

    test('dispatch: true dispatches every lane: the first runs, and the second waits for the resource they share', { options: OPTIONS }, async ($, on) => {
      const w = empty(on)
      await $.session.start(sessionStart)
      const out = resultText(await $.tool.call({ tool: TOOL, ...lanesInput, dispatch: true } as never))
      const sections = out.split(/^--- OPS-\d+ ---$/m)
      expect(sections).toHaveLength(3)
      expect(spawnCallOf(sections[1] as string)).toMatchObject({ description: 'OPS-1 standard sonnet' })
      expect(spawnCallOf(sections[2] as string)).toMatchObject({ description: 'OPS-2 standard sonnet' })
      expect(w.spawns).toHaveLength(0)
      await brainSpawn($, sections[1] as string)
      expect(w.spawns).toHaveLength(1)
      const second = await brainSpawn($, sections[2] as string)
      expect(second.deny).toBe('queued: OPS-2 — waiting for resource blender-live (held by OPS-1)')
      expect(w.spawns).toHaveLength(1)
    })
  })
})

describe('MOD-24: a repo=here card that shares a resource is queued, not refused', () => {
  const OPTIONS = { briefDir: `${SCRATCH}/briefs` }
  const tasksDir = `${ROOT}/agents/tasks`
  const onMain = (argv: string[]): RunAnswer | undefined => (argv[3] === 'rev-parse' && argv[4] === '--abbrev-ref' ? { exitCode: 0, stdout: 'main\n' } : undefined)
  const queueOf = (w: { state: Map<string, unknown> }) => (w.state.get('chassis-delegation.queue') ?? []) as Record<string, unknown>[]
  const hereCard = (id: string, title: string, scope: string) =>
    ['---', `id: ${id}`, `title: ${title}`, 'domain: ops', 'tier: standard', 'status: queued', 'repo: here', `scope: [${scope}]`, 'forbid: [docs/**]', 'resources: [blender-live]', 'red_test: none', 'gate: node', 'budget: 2-attempts', '---', '## Why', '', 'One live Blender, one open file.', ''].join('\n')
  const HAIR = 'OPS-8-extract-the-hair-model.md'
  const EYES = 'OPS-9-extract-the-eye-model.md'
  const setup = (on: Parameters<typeof world>[0], hairScope: string, eyesScope: string) =>
    world(on, {
      files: { [`${tasksDir}/${HAIR}`]: hereCard('OPS-8', 'Extract the hair model', hairScope), [`${tasksDir}/${EYES}`]: hereCard('OPS-9', 'Extract the eye model', eyesScope) },
      dirs: { [tasksDir]: [HAIR, EYES] },
      run: onMain,
      listAgents: true,
      store: { 'delegation.agentTypes': ['general-purpose', 'ops'] },
    })
  const PANE_PROPS = paneProps(120)
  const seen = async (ui: { find: (q: never) => Promise<unknown> }, text: RegExp): Promise<boolean> => {
    try {
      return (await ui.find({ type: 'Text', text } as never)) !== undefined
    } catch {
      return false
    }
  }

  test('two repo=here cards with disjoint scopes that share blender-live: the second dispatch prints the waiting line, no refusal, no spawn block; the pane’s open item names the resource', { options: OPTIONS }, async ($, on) => {
    const w = setup(on, 'src/hair/**', 'src/eyes/**')
    await $.session.start(sessionStart)
    const first = String((await $.command.run(commandInput('OPS-8'))).text)
    expect(first).not.toContain('refused')
    await brainSpawn($, first)
    expect(w.spawns).toHaveLength(1)
    expect(records(w, 'OPS-8')[0]).toMatchObject({ here: ROOT })
    // a free slot, an in-flight repo=here card with a disjoint scope, but the one Blender is in use: queued, not refused
    const second = String((await $.command.run(commandInput('OPS-9'))).text)
    expect(second).not.toContain('refused')
    expect(second).not.toContain('--force-overlap')
    expect(second).toContain('queued: OPS-9 — waiting for resource blender-live (held by OPS-8)')
    expect(second).toContain('queued (position 1)')
    expect(spawnCallOf(second)).toBeUndefined()
    expect(w.spawns).toHaveLength(1)
    expect(queueOf(w).map(q => q.task)).toEqual(['OPS-9'])
    // the band's item for the queued card carries the resource it waits for, and not the slot wording
    const ui = await $.ui.mount({ plugin: 'chassis-delegation', surface: 'terminal', component: 'Pane', requestId: 'delegation-dash', props: PANE_PROPS })
    expect(await seen(ui, /OPS-9: queued \(position 1\) — waits for blender-live \(held by OPS-8\)/)).toBe(true)
    expect(await seen(ui, /OPS-9: queued .*starts when a worker slot frees/)).toBe(false)
  })

  test('two repo=here cards with overlapping scopes are still refused, as before; --force-overlap dispatches with the scope warning and the card then waits for the resource', { options: OPTIONS }, async ($, on) => {
    const w = setup(on, 'src/**', 'src/eyes/**')
    await $.session.start(sessionStart)
    await brainSpawn($, String((await $.command.run(commandInput('OPS-8'))).text))
    expect(w.spawns).toHaveLength(1)
    const refused = String((await $.command.run(commandInput('OPS-9'))).text)
    expect(refused).toContain('/dispatch OPS-9: refused — OPS-9 scope src/eyes/** overlaps in-flight OPS-8 scope src/** in the shared checkout; both would claim the same paths (pass --force-overlap to dispatch anyway)')
    expect(refused).not.toContain('holds resource')
    expect(refused).not.toContain('queued:')
    expect(w.files.has(`${SCRATCH}/briefs/OPS-9.brief.md`)).toBe(false)
    expect(queueOf(w)).toEqual([])
    const forced = String((await $.command.run(commandInput('OPS-9 --force-overlap'))).text)
    expect(forced).toContain('   warning: OPS-9 scope src/eyes/** overlaps in-flight OPS-8 scope src/** in the shared checkout (--force-overlap: dispatched anyway)')
    expect(forced).toContain('queued: OPS-9 — waiting for resource blender-live (held by OPS-8)')
    expect(queueOf(w).map(q => q.task)).toEqual(['OPS-9'])
  })
})

describe('MOD-310: a sibling in-flight scope= does not fail a repo=here resume', () => {
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const onMain = (argv: string[]): RunAnswer | undefined => (argv[3] === 'rev-parse' && argv[4] === '--abbrev-ref' ? { exitCode: 0, stdout: 'main\n' } : undefined)

  test('GH-19 is in flight with scope src/** and has reported no files: its unreported src/b.ts is subtracted and named (scope), and the worker files= holds', { options: { briefDir: `${SCRATCH}/briefs`, verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const briefPath = `${SCRATCH}/briefs/BE-102.brief.md`
    const siblingPath = `${ROOT}/.delegation/briefs/GH-19.brief.md`
    const PORCELAIN = [' M app/billing/RateA.ts', ' M src/b.ts', ''].join('\0')
    const run = (argv: string[]): RunAnswer | undefined => {
      if (argv[0] === 'npx') return { exitCode: 0, stdout: 'ok\n' }
      if (argv[3] === 'status') return { exitCode: 0, stdout: PORCELAIN }
      return onMain(argv)
    }
    const w = world(on, {
      files: {
        [briefPath]: '[[brief v=1 task=BE-102 subtask=main purpose=build tier=standard model=sonnet scope=app/billing/** forbid= gate=prettier repo=here budget=3-attempts report=chassis.report.v1]]\nbody',
        [siblingPath]: '[[brief v=1 task=GH-19 subtask=main tier=standard scope=src/** forbid= gate=node repo=here]]\nbody',
      },
      run,
      agentId: 'agent-310',
      store: { 'delegation.tasks.GH-19': [{ task: 'GH-19', subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'pending', at: 1, briefPath: siblingPath, here: ROOT }] },
    })
    ;(on as unknown as (n: string, h: unknown) => void)('tool.call', async () => ({ result: 'ok' }))
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${briefPath}.` }))
    await $.turn.complete(turnInput('agent-310', '[[report v=1 task=BE-102 subtask=main branch=main pr=none sha=HEAD gate=pass files=app/billing/RateA.ts]]'))
    const row = delivered(w)
    expect(row).toContain('ignored: 0 paths by ignore=, 1 path belonging to GH-19 (scope) (src/b.ts)')
    expect(row).toContain('claim scope: held')
    expect(row).toContain('claim files: held — files= matches the dirty-tree delta exactly')
  })
})

describe('MOD-28: the mod reads its templates once, at load, and says when the folder is newer than the code', () => {
  type Tester = Parameters<TestBody>[0]
  const OPTIONS = { briefDir: `${SCRATCH}/briefs` }
  const files = (): Record<string, string> => ({ [`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`]: FIXTURE_CARD })
  const dirs = { [`${ROOT}/agents/tasks`]: [FIXTURE_CARD_NAME] }
  const delegation = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  /** The folder the mod loaded from, as /delegation says it (the status reads no template, so this loads nothing). */
  const rootOf = async ($: Tester) => /loaded from (\S+)/.exec(String((await $.command.run(delegation(''))).text))?.[1] ?? ''
  const gitRuns = (w: { runs: { argv: string[] }[] }) => argvs(w).filter(a => a[0] === 'git')

  test('a brief.md changed in the folder after the load is not read: dispatch renders the template as loaded', { options: OPTIONS }, async ($, on) => {
    const w = world(on, { files: files(), dirs })
    await $.session.start(sessionStart)
    const root = await rootOf($)
    expect(root).not.toBe('')
    // a pull under the running session: the folder now holds a newer brief.md, with a section this code never rendered
    w.files.set(`${root}/hooks/templates/brief.md`, 'FROM THE FOLDER NOW {{id}}\n{{#none}}a section the loaded code never rendered{{/none}}\n{{body}}')
    await $.command.run(commandInput('BE-101 --dry-run'))
    const brief = w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? ''
    expect(brief).toContain(`Work in ${ROOT}-BE-101 on agent/backend/BE-101;`)
    expect(brief).not.toContain('FROM THE FOLDER NOW')
    expect(brief).not.toContain('{{')
  })

  test('a template holding a section the code does not know: dispatch is refused naming the marker and the template; no brief, no worktree, no spawn', { options: OPTIONS }, async ($, on) => {
    const w = world(on, { files: files(), dirs, store: { 'delegation.agentTypes': ['general-purpose', 'backend'] } })
    const root = await rootOf($)
    const template = `${root}/hooks/templates/brief.md`
    w.files.set(template, 'Work in {{worktree}}.\n{{#mystery}}only when the mystery applies{{/mystery}}\n{{body}}')
    await $.session.start(sessionStart) // the load reads the folder's copy, mystery section and all
    const out = String((await $.command.run(commandInput('BE-101 --scope app/**'))).text)
    expect(out).toContain('/dispatch BE-101: refused')
    expect(out).toContain('{{#mystery}}')
    expect(out).toContain(template)
    expect(w.files.has(`${SCRATCH}/briefs/BE-101.brief.md`)).toBe(false)
    expect(gitRuns(w)).toEqual([])
    expect(w.spawns).toHaveLength(0)
    expect(spawnCallOf(out)).toBeUndefined()
    // a dry run is refused the same way: the brief is never shown
    const dry = String((await $.command.run(commandInput('BE-101 --dry-run'))).text)
    expect(dry).toContain('{{#mystery}}')
    expect(dry).not.toContain('[[brief v=1')
  })

  test('a card body that quotes a marker is not a leftover: only the template is scanned', { options: OPTIONS }, async ($, on) => {
    const quoting = FIXTURE_CARD.replace('## Why', '## Why\n\nThe old brief carried raw {{#none}} and {{/repo}} markers.')
    const w = world(on, { files: { [`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`]: quoting }, dirs })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput('BE-101 --dry-run'))).text)
    expect(out).not.toContain('refused')
    expect(w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? '').toContain('raw {{#none}} and {{/repo}} markers')
  })

  test('a brief template that cannot be read at load is reported once at load; dispatch says so when used, without reading the folder again', { options: OPTIONS }, async ($, on) => {
    const w = world(on, { files: files(), dirs, noBriefTemplate: true })
    await $.session.start(sessionStart)
    const root = await rootOf($)
    const briefReads = () => w.reads.filter(r => r.endsWith('/templates/brief.md'))
    expect(briefReads()).toEqual([`${root}/hooks/templates/brief.md`])
    expect(w.toasts.filter(t => t.includes('brief.md'))).toHaveLength(1)
    const out = String((await $.command.run(commandInput('BE-101 --dry-run'))).text)
    expect(out).toContain('/dispatch BE-101: the brief template could not be read')
    expect(out).toContain('it failed to load when the mod started')
    // once at load: dispatch neither read the folder again nor toasted again
    expect(briefReads()).toHaveLength(1)
    expect(w.toasts.filter(t => t.includes('brief.md'))).toHaveLength(1)
  })

  test('the debrief agent is given the loaded debrief.md in its prompt, not a path to read in the folder', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const w = world(on, { listAgents: true })
    await $.session.start(sessionStart)
    const root = await rootOf($)
    w.files.set(`${root}/hooks/templates/debrief.md`, 'CHANGED AFTER THE LOAD')
    await $.command.run(delegation('debrief'))
    const prompt = String(w.spawns[0]?.prompt)
    expect(prompt).toContain(DEBRIEF_TEMPLATE)
    expect(prompt).not.toContain('CHANGED AFTER THE LOAD')
    expect(prompt).not.toContain('exactly as written in')
  })

  test('a debrief.md that cannot be read: /delegation debrief says so and starts nothing, claiming no watermark', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const w = world(on, { listAgents: true, noDebriefTemplate: true })
    await $.session.start(sessionStart)
    expect(w.toasts.filter(t => t.includes('debrief.md'))).toHaveLength(1)
    const out = String((await $.command.run(delegation('debrief'))).text)
    expect(out).toContain('debrief not started')
    expect(out).toContain('debrief template could not be read')
    expect(w.spawns).toHaveLength(0)
    expect(w.store.get('delegation.debrief.sess-1')).toBeUndefined()
  })

  test('a review.md that cannot be read is reported once at load', { options: { review: 'on' } }, async ($, on) => {
    const w = world(on, { noReviewTemplate: true })
    await $.session.start(sessionStart)
    expect(w.toasts.filter(t => t.includes('review.md'))).toHaveLength(1)
    expect(w.toasts.filter(t => t.includes('brief.md') || t.includes('debrief.md'))).toHaveLength(0)
  })

  test('/delegation says when hooks/lib/version.ts on disk names another version than the one running', async ($, on) => {
    const w = world(on)
    await $.session.start(sessionStart)
    const first = String((await $.command.run(delegation(''))).text)
    const root = /loaded from (\S+)/.exec(first)?.[1] ?? ''
    // no version.ts to read (a folder cut down): no line
    expect(first).not.toContain('code: running')
    w.files.set(`${root}/hooks/lib/version.ts`, `export const MOD_VERSION = '${MOD_VERSION}'\n`)
    expect(String((await $.command.run(delegation(''))).text)).not.toContain('code: running')
    // the folder is pulled under the session: it names 9.9.9 (read as text, never imported)
    w.files.set(`${root}/hooks/lib/version.ts`, "// The mod's version\nexport const MOD_VERSION = '9.9.9'\n")
    const out = String((await $.command.run(delegation(''))).text)
    expect(out).toContain(`code: running ${MOD_VERSION}, folder holds 9.9.9 — reload the window to run it`)
    // under the mod line, in the status block
    expect(out.indexOf('code: running')).toBeGreaterThan(out.indexOf(`mod: chassis-delegation ${MOD_VERSION}`))
  })
})

describe('MOD-31: after a debrief, the mod asks whether to post its findings', () => {
  const delegation = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const FOLDER = `${ROOT}/.delegation/debriefs`
  const DEBRIEF = `${FOLDER}/2026-10-10-mod-run.json`
  const FINDINGS = `${FOLDER}/2026-10-10-mod-run.findings.json`
  const REPO_FILE = `${ROOT}/.chassis-delegation.json`
  const one = (over: Record<string, unknown>) => ({ kind: 'went_wrong', surface: '/delegation accept', fault_class: 'bug', severity: 'P2', title: 'Accepted row stayed owed', body: 'It came back.', evidence: ['e1'], ...over })
  const two = [one({}), one({ surface: '/delegation debrief', title: 'Debrief wrote findings late' })]
  const isCreate = (argv: string[]) => argv[0] === 'gh' && argv[1] === 'issue' && argv[2] === 'create'
  let nextIssue = 40
  const ghRun = (argv: string[]) => {
    if (argv[0] === 'gh' && argv[2] === 'list') return { exitCode: 0, stdout: '[]' }
    if (isCreate(argv)) return { exitCode: 0, stdout: `https://github.com/owner/mod/issues/${nextIssue++}\n` }
    return { exitCode: 0, stdout: '' }
  }
  const shown = (w: { appended: { text: string }[]; logs: string[] }) => [...w.appended.map(a => a.text), ...w.logs].join('\n')
  const handBack = async ($: any, w: ReturnType<typeof world>) => {
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    return w
  }
  const files = (findings: unknown[], extra: Record<string, unknown> = {}) => ({ [DEBRIEF]: JSON.stringify({ summary: 'x', mod_findings: findings, ...extra }), [REPO_FILE]: '{"issueRepo":"owner/mod"}' })
  const QUESTION = 'post 2 findings to owner/mod? say yes to post them all, scrubbed, or name some (/delegation debrief post 1,3); nothing is posted without a yes'

  test('unset (ask): the hand-back ends with the question naming 2, runs no gh issue create, and the state section carries the ask-once line', { options: { autoEval: false, redact: 'globex', wakeOnVerdict: true } }, async ($, on) => {
    nextIssue = 40
    const w = world(on, { listAgents: true, files: files(two), run: ghRun })
    await handBack($, w)
    const rows = w.appended.map(a => a.text)
    expect(rows[rows.length - 1]?.split('\n').pop()).toBe(QUESTION)
    expect(w.runs.filter(r => isCreate(r.argv))).toHaveLength(0)
    const section = (await $.prompt.compose(composeInput(['Agent']))).sections.find(s => s.id === 'chassis-delegation:state')
    expect(section?.text).toContain('Ask the person once whether to post them')
    expect(section?.text).toContain("never post without an explicit yes in the person's own words")
    expect(w.submitted.map(s => s.text)).toContain(QUESTION)
  })

  test('MOD-62: the question lands in an open turn and a main-loop step follows: no wake is submitted', { options: { autoEval: false, redact: 'globex', wakeOnVerdict: true } }, async ($, on) => {
    const w = world(on, { listAgents: true, files: files(two), run: ghRun })
    const mainEnd = () => ({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer' }) as never
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.start({ text: '', turnId: 'turn-main' } as never)
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    expect(w.appended.map(a => a.text).join('\n')).toContain(QUESTION)
    for await (const chunk of $.turn.step(stepInput(undefined))) void chunk
    await $.turn.complete(mainEnd())
    expect(w.submitted).toEqual([])
    expect(w.debugLogs.some(l => l.includes('wake skipped: row read in the turn'))).toBe(true)
  })

  test('MOD-62: the same question with no later main-loop step is submitted at the turn\'s end', { options: { autoEval: false, redact: 'globex', wakeOnVerdict: true } }, async ($, on) => {
    const w2 = world(on, { listAgents: true, files: files(two), run: ghRun })
    const mainEnd = () => ({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer' }) as never
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.start({ text: '', turnId: 'turn-main' } as never)
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    await $.turn.complete(mainEnd())
    expect(w2.submitted.map(s => s.text)).toContain(QUESTION)
  })

  test('ask with wakeOnVerdict off: the question is printed and nothing is submitted', { options: { autoEval: false, redact: 'globex', wakeOnVerdict: false } }, async ($, on) => {
    const w = world(on, { listAgents: true, files: files(two), run: ghRun })
    await handBack($, w)
    expect(shown(w)).toContain(QUESTION)
    expect(w.submitted).toEqual([])
  })

  test('host findings and proposals are not in the question; a covered finding is not counted', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
    const host = one({ surface: 'the host app', title: 'Host thing broke' })
    const covered = JSON.stringify([{ number: 4, title: 'Accepted row stayed owed again', body: '**Surface:** /delegation accept' }])
    const w = world(on, { listAgents: true, files: files([...two, host], { proposed_harness_changes: [{ target: 'CLAUDE.md', proposed_diff_summary: 'x' }] }), run: (argv: string[]) => (argv[0] === 'gh' && argv[2] === 'list' ? { exitCode: 0, stdout: covered } : ghRun(argv)) })
    await handBack($, w)
    const rows = w.appended.map(a => a.text)
    expect(rows[rows.length - 1]).toContain('post 1 findings to owner/mod?')
  })

  test('auto: exactly two gh issue create calls, both printed, the numbers recorded; no question', { options: { autoEval: false, redact: 'globex', postFindings: 'auto' } }, async ($, on) => {
    nextIssue = 40
    const w = world(on, { listAgents: true, files: files(two), run: ghRun })
    await handBack($, w)
    expect(w.runs.filter(r => isCreate(r.argv))).toHaveLength(2)
    const text = shown(w)
    expect(text).toContain('#40 https://github.com/owner/mod/issues/40')
    expect(text).toContain('#41 https://github.com/owner/mod/issues/41')
    expect(text).not.toContain('say yes to post them all')
    expect(JSON.parse(w.files.get(FINDINGS) ?? '{}').findings.map((f: { issue?: number }) => f.issue)).toEqual([40, 41])
  })

  test('auto posts at most 5 per debrief and says how many stay drafts', { options: { autoEval: false, redact: 'globex', postFindings: 'auto' } }, async ($, on) => {
    nextIssue = 40
    const seven = Array.from({ length: 7 }, (_, i) => one({ surface: '/delegation accept', title: `Distinct finding number ${i} alpha${i}` }))
    const w = world(on, { listAgents: true, files: files(seven), run: ghRun })
    await handBack($, w)
    expect(w.runs.filter(r => isCreate(r.argv))).toHaveLength(5)
    expect(shown(w)).toContain('2 more stay drafts')
  })

  test('auto with the redact list empty posts nothing, prints the set-redact line and asks', { options: { autoEval: false, postFindings: 'auto' } }, async ($, on) => {
    const w = world(on, { listAgents: true, files: files(two), run: ghRun })
    await handBack($, w)
    expect(w.runs.filter(r => isCreate(r.argv))).toHaveLength(0)
    expect(shown(w)).toContain('/delegation config redact')
    expect(shown(w)).toContain(QUESTION)
  })

  test('off: no question, no posting, the drafts are still listed', { options: { autoEval: false, redact: 'globex', postFindings: 'off' } }, async ($, on) => {
    const w = world(on, { listAgents: true, files: files(two), run: ghRun })
    await handBack($, w)
    expect(w.runs.filter(r => isCreate(r.argv))).toHaveLength(0)
    expect(shown(w)).toContain(`drafts: ${FINDINGS}`)
    expect(shown(w)).not.toContain('say yes to post them all')
    expect(w.submitted).toEqual([])
    const section = (await $.prompt.compose(composeInput(['Agent']))).sections.find(s => s.id === 'chassis-delegation:state')
    expect(section?.text ?? '').not.toContain('Ask the person once')
  })

  test('/delegation prints the post findings line beside the issues line', { options: { autoEval: false, postFindings: 'auto' } }, async ($, on) => {
    world(on, { files: { [REPO_FILE]: '{"issueRepo":"owner/mod"}' } })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation(''))).text)
    expect(out).toContain('post findings: auto → owner/mod')
    expect(out.indexOf('issues: owner/mod')).toBeLessThan(out.indexOf('post findings: auto'))
  })
})
