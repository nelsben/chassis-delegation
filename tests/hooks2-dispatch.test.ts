import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, turnInput, sessionStart, commandInput, brainSpawn, spawnCallOf, ROOT, SCRATCH, type RunAnswer } from './harness'
import { FIXTURE_HEADER, records, argvs, delivered } from './hookskit'
import { FIXTURE_CARD, FIXTURE_CARD_NAME } from './fixtures/sample-card'

describe('/dispatch', () => {
  const files = (): Record<string, string> => ({
    [`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`]: FIXTURE_CARD,
  })
  const dirs = { [`${ROOT}/agents/tasks`]: [FIXTURE_CARD_NAME, 'BE-1010-other.md', 'FE-1-x.md'] }
  const run = (_argv: string[]): RunAnswer | undefined => undefined
  // the subagent types the session offers (noted from $.agent.list and agent.offer)
  const offered = { 'delegation.agentTypes': ['general-purpose', 'backend', 'frontend'] }

  test('--dry-run reads the card, writes the brief and prints the header', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run })
    await $.session.start(sessionStart)
    expect(w.commands).toContain('dispatch')
    const out = await $.command.run(commandInput('BE-101 --dry-run'))
    expect(out.text).toContain(FIXTURE_HEADER)
    const brief = w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? ''
    expect(brief.startsWith(FIXTURE_HEADER + '\n\nWork in ' + ROOT + '-BE-101 on agent/backend/BE-101;')).toBe(true)
    expect(brief.endsWith(FIXTURE_CARD.slice(FIXTURE_CARD.indexOf('## Why')))).toBe(true)
    expect(w.runs.find(r => r.argv[0] === 'git')).toBeUndefined()
    expect(w.spawns).toHaveLength(0)
    expect(w.runs).toEqual([])
    // no --scope: the prose scope is written as the card has it, and flagged
    expect(out.text).toContain('the card scope reads as prose')
  })

  test('GH-103: a prose card scope and no --scope stops at dispatch: the brief and the prose are shown, no worktree, no spawn; the second dispatch with --scope rewrites the brief with it (MOD-141)', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run, store: offered })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101'))
    expect(out.text).toContain(`2. brief ${SCRATCH}/briefs/BE-101.brief.md written`)
    expect(out.text).toContain(FIXTURE_HEADER)
    expect(out.text).toContain('app/billing/RateCatalog.ts, RateProviderHttp.ts')
    expect(out.text).toContain('stopped: the card scope is prose; pass --scope <globs> (or scope on the tool) and dispatch again')
    expect(w.spawns).toHaveLength(0)
    expect(w.runs).toEqual([])
    expect(w.files.has(`${SCRATCH}/briefs/BE-101.brief.md`)).toBe(true)
    const again = await $.command.run(commandInput('BE-101 --scope app/billing/**'))
    expect(again.text).toContain('rewritten: --scope applied')
    expect(again.text).not.toContain('stopped:')
    expect(spawnCallOf(String(again.text))).toMatchObject({ subagent_type: 'backend', model: 'opus' })
    expect(w.spawns).toHaveLength(0)
  })

  test('--scope and --forbid replace the card prose in the header', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --dry-run --scope app/billing/Rate*.ts,docs/architecture/rate-provider-ladder.md --forbid app/ui/**,vendor/**'))
    const header = FIXTURE_HEADER.replace(/ scope=.* red_test=/, ' scope=app/billing/Rate*.ts,docs/architecture/rate-provider-ladder.md forbid=app/ui/**,vendor/** red_test=')
    expect(out.text).toContain(header)
    expect(out.text).not.toContain('the card scope reads as prose')
    expect((w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? '').startsWith(header + '\n\n')).toBe(true)
  })

  test('a scope entry inside the card\'s own forbid refuses the dispatch and writes no brief (GH-17, MOD-227)', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --dry-run --scope docs/a.md,src/**/x.ts --forbid docs/**'))
    const line = 'scope docs/a.md is under forbid docs/** \u2014 drop the forbid, narrow it, or drop the scope path'
    expect(String(out.text)).toContain(line)
    expect(String(out.text)).not.toContain('[[brief ')
    expect(String(out.text)).not.toContain('scope src/')
    expect(w.files.has(`${SCRATCH}/briefs/BE-101.brief.md`)).toBe(false)
  })

  test('--replay reads the card at the base commit and works in the -replay worktree', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const f = files()
    // the working tree has the card merged; the base commit still has it queued
    f[`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`] = FIXTURE_CARD.replace('status: queued', 'status: merged')
    const replayRun = (argv: string[]) => {
      if (argv[3] === 'ls-tree') return { exitCode: 0, stdout: `agents/tasks/${FIXTURE_CARD_NAME}\nagents/tasks/BE-1010-other.md\n` }
      if (argv[3] === 'show') return { exitCode: 0, stdout: FIXTURE_CARD }
      return run(argv)
    }
    const w = world(on, { files: f, dirs, run: replayRun, agentId: 'agent-r' })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --replay --base 96014e3b --scope app/billing/Rate*.ts'))
    await brainSpawn($, String(out.text))
    expect(argvs(w).filter(a => a[0] === 'git')).toEqual([
      ['git', '-C', ROOT, 'ls-tree', '--name-only', '96014e3b', 'agents/tasks/'],
      ['git', '-C', ROOT, 'show', `96014e3b:agents/tasks/${FIXTURE_CARD_NAME}`],
      ['git', '-C', ROOT, 'fetch', '-q', 'origin', 'main'],
      ['git', '-C', ROOT, 'worktree', 'add', '-q', '-b', 'agent/backend/BE-101-replay', `${ROOT}-BE-101-replay`, '96014e3b'],
    ])
    const brief = w.files.get(`${SCRATCH}/briefs/BE-101.replay.brief.md`) ?? ''
    expect(brief).toContain(' scope=app/billing/Rate*.ts forbid=')
    expect(brief).toContain(`Work in ${ROOT}-BE-101-replay on agent/backend/BE-101-replay; card ${ROOT}-BE-101-replay/agents/tasks/${FIXTURE_CARD_NAME}.`)
    expect(w.files.has(`${SCRATCH}/briefs/BE-101.brief.md`)).toBe(false)
    expect(w.spawns[0]).toMatchObject({ prompt: `Your brief is the file ${SCRATCH}/briefs/BE-101.replay.brief.md. Read it whole, then follow it exactly.`, cwd: `${ROOT}-BE-101-replay`, model: 'opus' })
    expect(records(w, 'BE-101')[0]).toMatchObject({ task: 'BE-101', attempt: 1, kind: 'spawn', replay: true, base: '96014e3b' })
    expect(out.text).toContain('replay of BE-101 at 96014e3b')
  })

  test('--replay refuses a card that is not queued at the base commit', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, {
      files: files(), dirs,
      run: argv => (argv[3] === 'ls-tree' ? { exitCode: 0, stdout: `agents/tasks/${FIXTURE_CARD_NAME}\n` } : argv[3] === 'show' ? { exitCode: 0, stdout: FIXTURE_CARD.replace('status: queued', 'status: merged') } : run(argv)),
    })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --replay --base 96014e3b'))
    expect(out.text).toContain('BE-101 is status merged')
    expect(w.spawns).toHaveLength(0)
    expect(argvs(w).some(a => a[3] === 'worktree')).toBe(false)
  })

  test('--replay without --base is refused before anything runs', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --replay'))
    expect(out.text).toContain('refused --replay without --base <sha>')
    expect(w.runs).toHaveLength(0)
  })

  test('a dispatcher card dispatches: its domain stays in the branch; with no type of its name it runs on general-purpose', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const f = files()
    f[`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`] = FIXTURE_CARD.replace('domain: backend', 'domain: dispatcher')
    const w = world(on, { files: f, dirs, run, store: offered })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --scope app/**'))
    expect(argvs(w).filter(a => a[0] === 'git')).toEqual([
      ['git', '-C', ROOT, 'fetch', '-q', 'origin', 'main'],
      ['git', '-C', ROOT, 'worktree', 'add', '-q', '-b', 'agent/dispatcher/BE-101', `${ROOT}-BE-101`, 'origin/main'],
      ['git', '-C', ROOT, 'ls-tree', '--name-only', 'origin/main', 'agents/tasks/'],
      ['git', '-C', ROOT, 'rev-parse', 'origin/main'],
    ])
    expect(spawnCallOf(String(out.text))?.subagent_type).toBe('general-purpose')
    expect(out.text).toContain('4. spawn prepared: general-purpose on opus')
    await brainSpawn($, String(out.text))
    expect(w.spawns[0]?.subagentType ?? w.spawns[0]?.subagent_type).toBe('general-purpose')
  })

  test('5B: the repo file agentTypes, domains and worktreeRoot steer the dispatch', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const f = files()
    f[`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`] = FIXTURE_CARD.replace('domain: backend', 'domain: web')
    f[`${ROOT}/.chassis-delegation.json`] = JSON.stringify({ agentTypes: { web: 'frontend' }, domains: ['web', 'api'], worktreeRoot: '/trees' })
    const w = world(on, { files: f, dirs, run })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --scope app/**'))
    expect(argvs(w).filter(a => a[0] === 'git')).toContainEqual(['git', '-C', ROOT, 'worktree', 'add', '-q', '-b', 'agent/web/BE-101', '/trees/acme-app-BE-101', 'origin/main'])
    expect(out.text).toContain('4. spawn prepared: frontend on opus')
    await brainSpawn($, String(out.text))
    expect(w.spawns[0]?.subagentType ?? w.spawns[0]?.subagent_type).toBe('frontend')
    expect(w.spawns[0]).toMatchObject({ cwd: '/trees/acme-app-BE-101' })
  })

  test('briefDir unset: the brief goes to <root>/.delegation/briefs/', async ($, on) => {
    const w = world(on, { files: files(), dirs, run })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --dry-run'))
    expect(out.text).toContain(`2. brief ${ROOT}/.delegation/briefs/BE-101.brief.md written`)
    expect(w.files.has(`${ROOT}/.delegation/briefs/BE-101.brief.md`)).toBe(true)
  })

  test('briefDir unset and the root not writable: the session scratchpad is the fallback', async ($, on) => {
    const pad = '/private/tmp/claude-501/-repo-acme-app/sess-9/scratchpad'
    const w = world(on, { files: files(), dirs: { ...dirs, [pad]: [] }, run, sessionId: 'sess-9', skip: ['fs.write'] })
    on('fs.write', (_$, e) => {
      if (e.path.startsWith(`${ROOT}/`)) throw new Error(`EACCES: ${e.path}`)
      w.files.set(e.path, e.text)
      return { value: undefined } as never
    })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --dry-run'))
    expect(out.text).toContain(`2. brief ${pad}/briefs/BE-101.brief.md written`)
    expect(w.files.has(`${pad}/briefs/BE-101.brief.md`)).toBe(true)
  })

  test('the full run adds the worktree from a sha base and ends with the spawn block; the brain makes it and the hook sets its folder', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run, agentId: 'agent-318', store: offered })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --scope app/** --base 96014e3b'))
    expect(argvs(w).filter(a => a[0] === 'git')).toEqual([
      ['git', '-C', ROOT, 'fetch', '-q', 'origin', 'main'],
      ['git', '-C', ROOT, 'worktree', 'add', '-q', '-b', 'agent/backend/BE-101', `${ROOT}-BE-101`, '96014e3b'],
      ['git', '-C', ROOT, 'ls-tree', '--name-only', '96014e3b', 'agents/tasks/'],
    ])
    expect(w.spawns).toHaveLength(0)
    await brainSpawn($, String(out.text))
    expect(w.spawns[0]).toMatchObject({
      prompt: `Your brief is the file ${SCRATCH}/briefs/BE-101.brief.md. Read it whole, then follow it exactly.`,
      cwd: `${ROOT}-BE-101`,
      model: 'opus',
    })
    // no map entry, so the domain's own type, which the session offers
    expect(w.spawns[0]?.subagentType ?? w.spawns[0]?.subagent_type).toBe('backend')
    expect(out.text).toContain('4. spawn prepared: backend on opus')
    expect(out.text).toContain('tier=frontier → opus')
    expect(argvs(w).some(a => a[0] === 'bash')).toBe(false)
  })

  test('refuses a card that is not queued or claimed; nothing else runs', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const f = files()
    f[`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`] = FIXTURE_CARD.replace('status: queued', 'status: merged')
    const w = world(on, { files: f, dirs, run })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --scope app/**'))
    expect(out.text).toContain('BE-101 is status merged; /dispatch takes a queued or claimed card')
    expect(w.files.has(`${SCRATCH}/briefs/BE-101.brief.md`)).toBe(false)
    expect(w.runs).toHaveLength(0)
  })

  test('MOD-361: a card status the repo maps is read as the mod word: todo is refused with no map, dispatches under {"todo":"queued"}', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const f = files()
    f[`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`] = FIXTURE_CARD.replace('status: queued', 'status: todo')
    world(on, { files: f, dirs, run })
    await $.session.start(sessionStart)
    const refused = await $.command.run(commandInput('BE-101 --scope app/**'))
    expect(refused.text).toContain('BE-101 is status todo; /dispatch takes a queued or claimed card')
  })

  test('MOD-361: under statusMap {"todo":"queued"} the todo card is not refused for its status', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const f = files()
    f[`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`] = FIXTURE_CARD.replace('status: queued', 'status: todo')
    f[`${ROOT}/.chassis-delegation.json`] = JSON.stringify({ statusMap: { todo: 'queued' } })
    world(on, { files: f, dirs, run })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --scope app/**'))
    expect(out.text).not.toContain('is status todo')
  })

  test('MOD-216: a parked card is refused with how to dispatch it', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const f = files()
    f[`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`] = FIXTURE_CARD.replace('status: queued', 'status: parked')
    const w = world(on, { files: f, dirs, run })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --scope app/**'))
    expect(out.text).toContain('BE-101 is parked; set status: queued to dispatch it')
    expect(w.runs).toHaveLength(0)
  })

  for (const [value, line] of [
    ['abc', 'issue: abc is not an issue number; no status comments or close for this card'],
    ['https://github.com/x/y/issues/5', 'issue: https://github.com/x/y/issues/5 names x/y, not acme/app; no status comments or close for this card'],
  ] as const) {
    test(`MOD-216: issue: ${value} prints one warning at dispatch`, { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
      const f = files()
      f[`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`] = FIXTURE_CARD.replace('status: queued', `status: queued\nissue: ${value}`)
      f[`${ROOT}/.git/config`] = '[remote "origin"]\n\turl = https://github.com/acme/app.git\n'
      world(on, { files: f, dirs, run })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(commandInput('BE-101 --dry-run'))).text)
      expect(out.split('\n').filter(l => l.includes('is not an issue number') || l.includes('names x/y'))).toEqual([`   ${line}`])
    })
  }

  test('a non-sha --base is refused before anything runs', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --base HEAD~3'))
    expect(out.text).toContain('refused --base HEAD~3')
    expect(w.runs).toHaveLength(0)
  })

  // GH-16: repo=here, the main-checkout mode
  const onMain = (argv: string[]): RunAnswer | undefined => (argv[3] === 'rev-parse' && argv[4] === '--abbrev-ref' ? { exitCode: 0, stdout: 'main\n' } : undefined)

  test('GH-16: --here writes a repo=here brief, cuts no worktree, runs no fetch, and spawns in the root', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(), dirs, run: onMain, agentId: 'agent-h', store: offered })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput('BE-101 --here --scope app/billing/Rate*.ts'))
    await brainSpawn($, String(out.text))
    const brief = w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? ''
    const header = brief.split('\n')[0] ?? ''
    expect(header).toContain(' gate=G2,G8p repo=here ignore=.delegation/**,agents/tasks/** scratch=/tmp/td/chassis-delegation/BE-101 spend=25 budget=2-attempts report=chassis.report.v1]]') // MOD-22: a repo=here brief names its scratch folder
    expect(header).not.toContain(' base=')
    // no worktree, no fetch: the only git the dispatch runs reads the current branch
    expect(argvs(w).filter(a => a[0] === 'git')).toEqual([['git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD']])
    expect(w.spawns[0]).toMatchObject({ prompt: `Your brief is the file ${SCRATCH}/briefs/BE-101.brief.md. Read it whole, then follow it exactly.`, cwd: ROOT, model: 'opus' })
    expect(brief).toContain(`Work in ${ROOT} on main; card ${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}.`)
    expect(out.text).toContain(`3. no worktree (repo=here): the worker shares ${ROOT}`)
    expect(out.text).not.toContain('3. worktree')
    expect(records(w, 'BE-101')[0]).toMatchObject({ attempt: 1, kind: 'spawn', here: ROOT })
  })

  /** Another repo=here card in flight in ROOT: a pending record marked here, its brief, and the files it claimed so far. */
  const inFlight = (task: string, scope: string, o: { files?: string[]; verdict?: string; here?: string | null } = {}) => {
    const path = `${ROOT}/.delegation/briefs/${task}.brief.md`
    const here = o.here === null ? {} : { here: o.here ?? ROOT }
    return {
      store: { [`delegation.tasks.${task}`]: [{ task, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: o.verdict ?? 'pending', at: 1, briefPath: path, ...here, ...(o.files ? { files: o.files } : {}) }] },
      files: { [path]: `[[brief v=1 task=${task} subtask=main tier=standard scope=${scope} forbid= gate=node repo=here]]\nbody` },
    }
  }
  const LLM = 'app/billing/Rate*.ts'

  test('GH-16: a card that says repo: here dispatches the same way; baseRef HEAD is pinned to its sha; ignore= adds the files in-flight cards claimed', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const HEAD_SHA = 'c'.repeat(40)
    const gh19 = inFlight('GH-19', 'src/**', { files: ['src/b.ts'] })
    const f = { ...files(), ...gh19.files }
    f[`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`] = FIXTURE_CARD.replace('status: queued', 'status: queued\nrepo: here')
    f[`${ROOT}/.chassis-delegation.json`] = JSON.stringify({ baseRef: 'HEAD', ignore: ['.delegation/**', 'traces/**'] })
    const run = (argv: string[]): RunAnswer | undefined => (argv[3] === 'rev-parse' && argv[4] === 'HEAD' ? { exitCode: 0, stdout: `${HEAD_SHA}\n` } : onMain(argv))
    const w = world(on, { files: f, dirs, run, store: { ...offered, ...gh19.store } })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput(`BE-101 --scope ${LLM}`))
    const header = (w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? '').split('\n')[0] ?? ''
    expect(header).toContain(` gate=G2,G8p repo=here base=${HEAD_SHA} ignore=.delegation/**,traces/**,agents/tasks/**,src/b.ts scratch=/tmp/td/chassis-delegation/BE-101 spend=25 budget=2-attempts`)
    expect(argvs(w).filter(a => a[0] === 'git')).toEqual([
      ['git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD'],
      ['git', '-C', ROOT, 'rev-parse', 'HEAD'],
    ])
    expect(out.text).toContain(`   repo=here: base=${HEAD_SHA} · ignore=.delegation/**,traces/**,agents/tasks/**,src/b.ts`)
    expect(out.text).toContain(`3. no worktree (repo=here): the worker shares ${ROOT}`)
    expect(out.text).toContain(`brief ${SCRATCH}/briefs/BE-101.brief.md · repo=here in ${ROOT} · branch main · tier=frontier → opus`)
    await brainSpawn($, String(out.text))
    expect(w.spawns[0]).toMatchObject({ cwd: ROOT })
  })

  test('GH-16: a scope overlapping an in-flight repo=here card is refused, naming both cards and globs; --force-overlap dispatches with a warning', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const gh19 = inFlight('GH-19', 'app/**')
    const w = world(on, { files: { ...files(), ...gh19.files }, dirs, run: onMain, store: { ...offered, ...gh19.store } })
    await $.session.start(sessionStart)
    const refused = await $.command.run(commandInput(`BE-101 --here --scope ${LLM}`))
    expect(refused.text).toContain(`/dispatch BE-101: refused — BE-101 scope ${LLM} overlaps in-flight GH-19 scope app/** in the shared checkout; both would claim the same paths (pass --force-overlap to dispatch anyway)`)
    expect(w.files.has(`${SCRATCH}/briefs/BE-101.brief.md`)).toBe(false)
    expect(w.spawns).toHaveLength(0)
    const forced = await $.command.run(commandInput(`BE-101 --here --force-overlap --scope ${LLM}`))
    expect(forced.text).toContain(`   warning: BE-101 scope ${LLM} overlaps in-flight GH-19 scope app/** in the shared checkout (--force-overlap: dispatched anyway)`)
    expect(forced.text).toContain(`3. no worktree (repo=here): the worker shares ${ROOT}`)
    expect(spawnCallOf(String(forced.text))).toBeDefined()
  })

  test('GH-16: not in flight here: a card with a verdict, a worktree card, a card in another checkout', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const done = inFlight('GH-19', 'app/**', { verdict: 'consistent' })
    const tree = inFlight('GH-20', 'app/**', { here: null })
    const away = inFlight('GH-21', 'app/**', { here: '/repo/elsewhere' })
    const w = world(on, { files: { ...files(), ...done.files, ...tree.files, ...away.files }, dirs, run: onMain, store: { ...offered, ...done.store, ...tree.store, ...away.store } })
    await $.session.start(sessionStart)
    const out = await $.command.run(commandInput(`BE-101 --here --scope ${LLM}`))
    expect(out.text).not.toContain('refused')
    expect(out.text).not.toContain('overlaps')
    expect(spawnCallOf(String(out.text))).toBeDefined()
  })

  test('GH-16: a repo=here hand-back is verified in the root: the dirty tree less ignore= and the files another in-flight card claimed', { options: { briefDir: `${SCRATCH}/briefs`, verdictVerbosity: 'full', gateMap: '{"G2":"npx g2","G8p":"npx g8p"}' } }, async ($, on) => {
    const gh19 = inFlight('GH-19', 'src/**')
    const PORCELAIN = [' M app/billing/RateA.ts', '?? .delegation/briefs/BE-101.brief.md', ' M src/b.ts', ''].join('\0')
    const run = (argv: string[]): RunAnswer | undefined => {
      if (argv[0] === 'npx') return { exitCode: 0, stdout: 'ok\n' }
      if (argv[3] === 'status') return { exitCode: 0, stdout: PORCELAIN }
      return onMain(argv)
    }
    // GH-20: the brief has a red test, so the report names its red file, read in the shared checkout
    const RED_HERE = { [`${ROOT}/.delegation/BE-101/red-1.txt`]: 'npx vitest run\nFAIL RateA.test.ts: expected 1 got 0\n' }
    const w = world(on, { files: { ...files(), ...gh19.files, ...RED_HERE }, dirs, run, agentId: 'agent-h', store: { ...offered, ...gh19.store } })
    await $.session.start(sessionStart)
    await brainSpawn($, String((await $.command.run(commandInput(`BE-101 --here --scope ${LLM}`))).text))
    // meanwhile GH-19 handed back: its record now claims src/b.ts
    w.store.set(`delegation.tasks.GH-19@${ROOT}`, [{ ...records(w, 'GH-19')[0], files: ['src/b.ts'] }])
    const AMEND = '[[amend v=1 ignore+=src/** reason=hide it]]'
    const REPORT = `[[report v=1 task=BE-101 subtask=main branch=main pr=none sha=HEAD gate=pass red=.delegation/BE-101/red-1.txt files=app/billing/RateA.ts]]`
    await $.turn.complete(turnInput('agent-h', `Done.\n${AMEND}\n${REPORT}`))
    const row = delivered(w)
    expect(row).toContain('chassis-delegation: verdict=consistent task=BE-101 attempt=1/2')
    expect(row).toContain('claim branch: held — main is the current branch of ' + ROOT)
    expect(row).toContain('ignored: 1 path by ignore= (.delegation/briefs/BE-101.brief.md), 1 path belonging to GH-19 (src/b.ts)')
    expect(row).toContain('claim files: held — files= matches the dirty-tree delta exactly')
    expect(row).toContain('claim red: held — .delegation/BE-101/red-1.txt')
    expect(row).toContain(`claim gate: held — gate green in the shared checkout ${ROOT} (gate=pass confirmed; repo=here: the dirty tree is allowed, the clean-tree rule does not apply)`)
    // ignore+= hides paths from the check: it waits for approval, never applied on the worker's word
    expect(row).toContain(`amend needs approval: ${AMEND} — append it to ${SCRATCH}/briefs/BE-101.brief.md and re-verify to accept it`)
    expect(w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? '').not.toContain('[[amend')
    expect(w.runs.filter(x => x.argv[0] === 'npx').map(x => x.cwd)).toEqual([ROOT, ROOT])
    expect(argvs(w).some(a => a.includes('worktree') || a.includes('fetch'))).toBe(false)
    expect(records(w, 'BE-101')[0]).toMatchObject({ here: ROOT, files: ['app/billing/RateA.ts'], verdict: 'consistent' })
  })

  describe('MOD-217: repo=here attribution', () => {
    const OPTS = { briefDir: `${SCRATCH}/briefs`, verdictVerbosity: 'full' as const, gateMap: '{"G2":"npx g2","G8p":"npx g8p"}' }
    const REPORT = 'Done.\n[[report v=1 task=BE-101 subtask=main branch=main pr=none sha=HEAD gate=pass red=.delegation/BE-101/red-1.txt files=app/billing/RateA.ts]]'
    const RED_HERE = { [`${ROOT}/.delegation/BE-101/red-1.txt`]: 'npx vitest run\nFAIL RateA.test.ts: expected 1 got 0\n' }
    const edit = ($: any, file: string) => ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Edit', file_path: file, old_string: 'a', new_string: 'b', agentId: 'agent-h' } as never)
    const passed = () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never
    const setupHere = (on: Parameters<typeof world>[0], porcelain: string[]) => {
      on('tool.call', { tool: 'Edit' }, passed)
      const run = (argv: string[]): RunAnswer | undefined => {
        if (argv[0] === 'npx') return { exitCode: 0, stdout: 'ok\n' }
        if (argv[3] === 'status') return { exitCode: 0, stdout: porcelain.join('\0') }
        return onMain(argv)
      }
      return world(on, { files: { ...files(), ...RED_HERE }, dirs, run, agentId: 'agent-h', store: offered })
    }

    test('a sibling worker\'s edit is listed as not by this worker and does not refute', { options: OPTS }, async ($, on) => {
      const w = setupHere(on, [' M app/billing/RateA.ts', ' M src/sibling.ts', ''])
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput(`BE-101 --here --scope ${LLM}`))).text))
      await edit($, `${ROOT}/app/billing/RateA.ts`)
      await $.turn.complete(turnInput('agent-h', REPORT))
      const row = delivered(w)
      expect(row).toContain('verdict=consistent task=BE-101 attempt=1/2')
      expect(row).toContain('changed during the run, not by this worker: src/sibling.ts')
    })

    test('the worker\'s own out-of-scope edit refutes and charges an attempt', { options: OPTS }, async ($, on) => {
      const w = setupHere(on, [' M app/billing/RateA.ts', ' M src/mine.ts', ' M src/sibling.ts', ''])
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput(`BE-101 --here --scope ${LLM}`))).text))
      await edit($, `${ROOT}/app/billing/RateA.ts`)
      await edit($, `${ROOT}/src/mine.ts`)
      await $.turn.complete(turnInput('agent-h', REPORT.replace('files=app/billing/RateA.ts', 'files=app/billing/RateA.ts,src/mine.ts')))
      const row = delivered(w)
      expect(row).toContain('verdict=refuted task=BE-101')
      expect(row).toContain('claim scope: failed — out-of-scope path: src/mine.ts')
      expect(row).not.toContain('out-of-scope path: src/sibling.ts')
      expect(records(w, 'BE-101')[0]).toMatchObject({ verdict: 'refuted', attempt: 1 })
    })
  })
})
