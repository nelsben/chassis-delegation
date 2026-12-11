import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, turnInput, sessionStart, commandInput, brainSpawn, ROOT, SCRATCH, HOME, type RunAnswer } from './harness'
import { records, argvs, delivered, resultText } from './hookskit'

describe('MOD-22: research cards (repo=none, an output folder outside the repo)', () => {
  const NAME = 'OPS-9-extract-the-hair-model.md'
  const CARD = [
    '---',
    'id: OPS-9',
    'title: Extract the hair model and its renders',
    'domain: ops',
    'tier: standard',
    'status: queued',
    'repo: none',
    'scope: [/out/hair/**, /out/notes/*.md]',
    'forbid: []',
    'red_test: none',
    'gate: check',
    'budget: 2-attempts',
    '---',
    '## Why',
    '',
    'The model is exported outside the repo.',
    '',
  ].join('\n')
  const OPTIONS = { briefDir: `${SCRATCH}/briefs`, verdictVerbosity: 'full' as const, gateMap: '{"check":"checker {outdir}"}' }
  const BRIEF = `${SCRATCH}/briefs/OPS-9.brief.md`
  const OUTSIDE_FILE = `${ROOT}/.delegation/outside/OPS-9_${ROOT.replace(/[^A-Za-z0-9._-]/g, '_')}.json`
  const run = (argv: string[]): RunAnswer | undefined => (argv[0] === 'checker' ? { exitCode: 0, stdout: 'checked\n' } : undefined)
  const REPORT = (extra: string) => `[[report v=1 task=OPS-9 subtask=main branch=none pr=none sha=none gate=pass red=none files=none ${extra}]]`
  // the harness answers the shipped template with a stub; a template of the test's own shows the sections
  const TEMPLATE = '{{#none}}\nrepo=none in {{worktree}}\n{{/none}}\n{{#outdir}}\nOutput folder: {{outdir}}\n{{/outdir}}\n{{#scratch}}\nScratch: {{scratch}} (never in the repo)\n{{/scratch}}\n{{body}}'
  const setup = (on: Parameters<typeof world>[0]) =>
    world(on, {
      files: { [`${ROOT}/agents/tasks/${NAME}`]: CARD, '/out/hair/old.txt': 'x', [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ briefTemplate: '/tpl/brief.md' }), '/tpl/brief.md': TEMPLATE },
      dirs: { [`${ROOT}/agents/tasks`]: [NAME] },
      trees: ['/out/hair', '/out/notes'],
      run,
      agentId: 'agent-r',
      store: { 'delegation.agentTypes': ['general-purpose', 'ops'] },
    })

  test('a repo: none card dispatches with no worktree and no git: the header carries repo=none, outdir= and scratch=, and the listing of every root is recorded', { options: OPTIONS }, async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput('OPS-9'))).text)
    const header = (w.files.get(BRIEF) ?? '').split('\n')[0] ?? ''
    expect(header).toContain(' scope=/out/hair/**,/out/notes/*.md forbid= ')
    expect(header).toContain(` gate=check repo=none outdir=/out/hair scratch=/tmp/td/chassis-delegation/OPS-9 `)
    expect(out).toContain(`3. no worktree (repo=none): the worker runs in ${ROOT} and writes outside the repo`)
    expect(argvs(w).filter(a => a[0] === 'git')).toEqual([])
    const brief = w.files.get(BRIEF) ?? ''
    expect(brief).toContain(`repo=none in ${ROOT}`)
    expect(brief).toContain('Output folder: /out/hair')
    expect(brief).toContain('Scratch: /tmp/td/chassis-delegation/OPS-9 (never in the repo)')
    // MOD-186: the store holds a pointer; the listing is the file under .delegation/outside/
    expect(w.store.get(`delegation.outside.OPS-9@${ROOT}`)).toMatchObject({ file: OUTSIDE_FILE, files: 1 })
    expect(JSON.parse(w.files.get(OUTSIDE_FILE) ?? 'null')).toEqual([
      { root: '/out/hair', entries: [{ path: 'old.txt', size: 1, mtimeMs: 0 }] },
      { root: '/out/notes', entries: [] },
    ])
    await brainSpawn($, out)
    expect(w.spawns[0]).toMatchObject({ cwd: ROOT })
  })

  test('a worker that wrote only under its outdir and named its artefacts is consistent; the gate ran against the outdir; the metrics are recorded', { options: OPTIONS }, async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
    w.files.set('/out/hair/model.glb', 'glTF-binary-bytes')
    w.files.set('/out/notes/findings.md', '# findings')
    await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb,/out/notes/findings.md metrics="tris=1200,len_s=2.4"')}`))
    const row = delivered(w)
    expect(row).toContain('chassis-delegation: verdict=consistent (no repo) task=OPS-9 attempt=1/2')
    expect(row).toContain('claim scope: held — every file in scope; outside delta: 2 changed paths under /out/hair, /out/notes, every one within scope and none in forbid')
    expect(row).toContain('claim artefacts: held — 2 artefacts exist and are not empty: model.glb (17 bytes), /out/notes/findings.md (10 bytes)')
    expect(row).toContain('claim gate: held — checker {outdir} exited 0')
    expect(row).toContain('metrics: tris=1200, len_s=2.4')
    expect(w.runs.filter(r => r.argv[0] === 'checker').map(r => ({ argv: r.argv, cwd: r.cwd }))).toEqual([{ argv: ['checker', '/out/hair'], cwd: ROOT }])
    expect(records(w, 'OPS-9')[0]).toMatchObject({ verdict: 'consistent', metrics: { tris: '1200', len_s: '2.4' } })
  })

  // MOD-185: the mod's own writes in the session checkout are not the worker's
  test('a forbid over the session checkout still holds after the ledger was written and the brief edited between dispatch and hand-back', { options: OPTIONS }, async ($, on) => {
    const w = world(on, {
      files: { [`${ROOT}/agents/tasks/${NAME}`]: CARD.replace('forbid: []', `forbid: [${ROOT}/**]`), '/out/hair/old.txt': 'x', [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ briefTemplate: '/tpl/brief.md' }), '/tpl/brief.md': TEMPLATE },
      dirs: { [`${ROOT}/agents/tasks`]: [NAME] },
      trees: ['/out/hair', '/out/notes', ROOT],
      run,
      agentId: 'agent-r',
      store: { 'delegation.agentTypes': ['general-purpose', 'ops'] },
    })
    await $.session.start(sessionStart)
    await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
    w.files.set(`${ROOT}/.delegation/briefs/OPS-9.brief.md`, 'edited by the lead, longer than before')
    w.files.set(`${ROOT}/.delegation/ledger.jsonl`, '{"row":1}\n')
    w.files.set('/out/hair/model.glb', 'glTF-binary-bytes')
    await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
    const row = delivered(w)
    expect(row).toContain('verdict=consistent (no repo) task=OPS-9')
    expect(row).toContain('ignored ')
    expect(row).toContain('the mod and the lead write')
  })

  // MOD-163: {worktree} in a repo=none gate is the checkout the worker ran in, not the output folder
  describe('MOD-163: where a repo=none gate runs', () => {
    const WT_OPTIONS = { ...OPTIONS, gateMap: '{"check":"checker {outdir}","wt":"validator {worktree}","both":"scanner {worktree} {outdir}"}' }
    const runWt = (argv: string[]): RunAnswer | undefined => (argv[0] === 'checker' || argv[0] === 'validator' || argv[0] === 'scanner' ? { exitCode: 0, stdout: 'ok\n' } : undefined)
    const setupGate = (on: Parameters<typeof world>[0], gate: string) =>
      world(on, {
        files: { [`${ROOT}/agents/tasks/${NAME}`]: CARD.replace('gate: check', `gate: ${gate}`), '/out/hair/old.txt': 'x', [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ briefTemplate: '/tpl/brief.md' }), '/tpl/brief.md': TEMPLATE },
        dirs: { [`${ROOT}/agents/tasks`]: [NAME] },
        trees: ['/out/hair', '/out/notes'],
        run: runWt,
        agentId: 'agent-r',
        store: { 'delegation.agentTypes': ['general-purpose', 'ops'] },
      })

    test('a gate naming {worktree} gets the session root as argv and cwd, and the verdict names the checkout', { options: WT_OPTIONS }, async ($, on) => {
      const w = setupGate(on, 'wt')
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
      w.files.set('/out/hair/model.glb', 'glTF-binary-bytes')
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      expect(w.runs.filter(r => r.argv[0] === 'validator').map(r => ({ argv: r.argv, cwd: r.cwd }))).toEqual([{ argv: ['validator', ROOT], cwd: ROOT }])
      expect(delivered(w)).toContain('gate wt ran in the checkout (repo=none)')
    })

    test('{outdir} still fills with the output folder while {worktree} is the checkout', { options: WT_OPTIONS }, async ($, on) => {
      const w = setupGate(on, 'both')
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
      w.files.set('/out/hair/model.glb', 'glTF-binary-bytes')
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      expect(w.runs.filter(r => r.argv[0] === 'scanner').map(r => r.argv)).toEqual([['scanner', ROOT, '/out/hair']])
    })

    test('the dispatch line names the gate and the root it runs in, and a dry run says the same', { options: WT_OPTIONS }, async ($, on) => {
      setupGate(on, 'wt')
      await $.session.start(sessionStart)
      const out = String((await $.command.run(commandInput('OPS-9'))).text)
      expect(out).toContain(`research card: outdir=/out/hair · scratch=/tmp/td/chassis-delegation/OPS-9 · gate wt runs in ${ROOT}`)
    })
  })

  test('a worker that also wrote a file outside every scope entry is refuted on scope, naming the file and the outside delta', { options: OPTIONS }, async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
    w.files.set('/out/hair/model.glb', 'glTF-binary-bytes')
    w.files.set('/out/notes/scratch.txt', 'left behind')
    await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
    const row = delivered(w)
    expect(row).toContain('verdict=refuted (no repo) task=OPS-9')
    expect(row).toContain('claim scope: failed — out-of-scope path: /out/notes/scratch.txt (outside delta)')
    expect(records(w, 'OPS-9')[0]).toMatchObject({ verdict: 'refuted', firstFailed: 'scope' })
  })

  // MOD-217: scope is charged only for paths the worker wrote
  describe('MOD-217: attribution of the outside delta', () => {
    const write = ($: any, file: string) => ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Write', file_path: file, content: 'x', agentId: 'agent-r' } as never)
    const passed = () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never
    const allowWrites = (on: Parameters<typeof world>[0]) => on('tool.call', { tool: 'Write' }, passed)

    test('a brain edit to an outside file during the run does not refute the worker; it is listed as not by this worker', { options: OPTIONS }, async ($, on) => {
      const w = setup(on)
      allowWrites(on)
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
      await write($, '/out/hair/model.glb')
      w.files.set('/out/hair/model.glb', 'glTF-binary-bytes')
      w.files.set('/out/notes/spec.txt', 'edited by the brain')
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      const row = delivered(w)
      expect(row).toContain('verdict=consistent (no repo) task=OPS-9')
      expect(row).toContain('changed during the run, not by this worker: /out/notes/spec.txt')
    })

    test('the worker\'s own outside write still refutes', { options: OPTIONS }, async ($, on) => {
      const w = setup(on)
      allowWrites(on)
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
      await write($, '/out/hair/model.glb')
      await write($, '/out/notes/scratch.txt')
      w.files.set('/out/hair/model.glb', 'glTF-binary-bytes')
      w.files.set('/out/notes/scratch.txt', 'left behind')
      w.files.set('/out/notes/spec.txt', 'edited by the brain')
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      const row = delivered(w)
      expect(row).toContain('verdict=refuted (no repo) task=OPS-9')
      expect(row).toContain('claim scope: failed — out-of-scope path: /out/notes/scratch.txt (outside delta)')
    })

    test('another task\'s .delegation/<id>/files.txt in a watched folder never counts, with or without a write log', { options: OPTIONS }, async ($, on) => {
      const w = world(on, {
        files: { [`${ROOT}/agents/tasks/${NAME}`]: CARD.replace('forbid: []', 'forbid: [/work/**]'), '/out/hair/old.txt': 'x', [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ briefTemplate: '/tpl/brief.md' }), '/tpl/brief.md': TEMPLATE },
        dirs: { [`${ROOT}/agents/tasks`]: [NAME] },
        trees: ['/out/hair', '/out/notes', '/work'],
        run,
        agentId: 'agent-r',
        store: { 'delegation.agentTypes': ['general-purpose', 'ops'] },
      })
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
      w.files.set('/out/hair/model.glb', 'glTF-binary-bytes')
      w.files.set('/work/MOD-9-wt/.delegation/OTHER-1/files.txt', 'a.ts\n')
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      const row = delivered(w)
      expect(row).toContain('verdict=consistent (no repo) task=OPS-9')
      expect(row).not.toContain('files.txt')
    })
  })

  test('an artefact the report names that is not there is refuted on artefacts, naming it; nothing named is no claim', { options: OPTIONS }, async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
    w.files.set('/out/hair/model.glb', 'glTF-binary-bytes')
    await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb,render.png')}`))
    const row = delivered(w)
    expect(row).toContain('verdict=refuted (no repo) task=OPS-9')
    expect(row).toContain('claim artefacts: failed — missing: render.png (/out/hair/render.png)')
  })

  test('a root that exists but cannot be listed at hand-back leaves the scope claim unchecked: unverified, never held', { options: OPTIONS }, async ($, on) => {
    const w = setup(on)
    await $.session.start(sessionStart)
    await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
    w.files.set('/out/hair/model.glb', 'glTF-binary-bytes')
    // the listing now refuses /out/notes
    w.unreadable.add('/out/notes')
    await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
    const row = delivered(w)
    expect(row).toContain('verdict=unverified (no repo) task=OPS-9')
    expect(row).toContain('claim scope: unchecked — ')
    expect(row).not.toContain('claim scope: held')
  })

  describe('MOD-186: the listing is a file, not a store value', () => {
    const forbidCard = CARD.replace('forbid: []', 'forbid: [/secret/**]')
    const many = (on: Parameters<typeof world>[0], card = forbidCard, extra: Record<string, string> = {}) => {
      const files: Record<string, string> = { [`${ROOT}/agents/tasks/${NAME}`]: card, [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ briefTemplate: '/tpl/brief.md' }), '/tpl/brief.md': TEMPLATE, '/secret/keep.txt': 'k', ...extra }
      for (let i = 0; i < 2000; i++) files[`/out/hair/d${i % 20}/some-long-file-name-${i}.txt`] = 'x'
      return world(on, { files, dirs: { [`${ROOT}/agents/tasks`]: [NAME] }, trees: ['/out/hair', '/out/notes', '/secret'], run, agentId: 'agent-r', store: { 'delegation.agentTypes': ['general-purpose', 'ops'] } })
    }

    test('2000 files: the store value is under 1000 characters and the file holds every entry; a forbid touch is still refuted', { options: OPTIONS }, async ($, on) => {
      const w = many(on)
      await $.session.start(sessionStart)
      const out = String((await $.command.run(commandInput('OPS-9'))).text)
      const saved = w.store.get(`delegation.outside.OPS-9@${ROOT}`)
      expect(JSON.stringify(saved).length).toBeLessThan(1000)
      expect(saved).toMatchObject({ file: OUTSIDE_FILE, files: 2001, briefPath: BRIEF })
      const listed = JSON.parse(w.files.get(OUTSIDE_FILE) ?? '[]') as { root: string; entries: unknown[] }[]
      expect(listed.find(l => l.root === '/out/hair')?.entries).toHaveLength(2000)
      await brainSpawn($, out)
      w.files.set('/secret/keep.txt', 'changed')
      w.files.set('/out/hair/model.glb', 'glTF')
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      expect(delivered(w)).toContain('claim scope: failed — touches forbid path: /secret/keep.txt (outside delta)')
    })

    test('a store value from an older version, with roots inline and no file, still verifies', { options: OPTIONS }, async ($, on) => {
      const w = many(on)
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
      const listed = JSON.parse(w.files.get(OUTSIDE_FILE) ?? '[]')
      w.store.set(`delegation.outside.OPS-9@${ROOT}`, { at: 1, briefPath: BRIEF, roots: listed })
      w.files.delete(OUTSIDE_FILE)
      w.files.set('/secret/keep.txt', 'changed')
      w.files.set('/out/hair/model.glb', 'glTF')
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      expect(delivered(w)).toContain('claim scope: failed — touches forbid path: /secret/keep.txt (outside delta)')
    })

    test('a missing listing file leaves the scope claim unchecked, naming the file', { options: OPTIONS }, async ($, on) => {
      const w = many(on)
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
      w.files.delete(OUTSIDE_FILE)
      w.files.set('/out/hair/model.glb', 'glTF')
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      const row = delivered(w)
      expect(row).toContain('claim scope: unchecked — ')
      expect(row).toContain(OUTSIDE_FILE)
      expect(row).not.toContain('claim scope: held')
    })

    test('a brief that names no outside root drops the key and empties its file', { options: OPTIONS }, async ($, on) => {
      const w = many(on)
      await $.session.start(sessionStart)
      await $.command.run(commandInput('OPS-9'))
      expect(w.files.get(OUTSIDE_FILE)).toBeTruthy()
      w.files.set(`${ROOT}/agents/tasks/${NAME}`, CARD.replace('scope: [/out/hair/**, /out/notes/*.md]', 'scope: [hooks/**]'))
      await $.command.run(commandInput('OPS-9'))
      expect(w.store.has(`delegation.outside.OPS-9@${ROOT}`)).toBe(false)
      expect(w.files.get(OUTSIDE_FILE) ?? '').toBe('')
    })
  })

  describe('MOD-85: a forbid root past 10000 files is watched by modification time', () => {
    const BIG_CARD = CARD.replace('scope: [/out/hair/**, /out/notes/*.md]', 'scope: [/out/hair/**]').replace('forbid: []', 'forbid: [/big/**]')
    const bigSetup = (on: Parameters<typeof world>[0]) => {
      const files: Record<string, string> = { [`${ROOT}/agents/tasks/${NAME}`]: BIG_CARD, [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ briefTemplate: '/tpl/brief.md' }), '/tpl/brief.md': TEMPLATE }
      for (let i = 0; i < 10001; i++) files[`/big/d${i % 50}/f${i}.txt`] = 'x'
      return world(on, { files, dirs: { [`${ROOT}/agents/tasks`]: [NAME] }, trees: ['/out/hair', '/big'], run, agentId: 'agent-r', store: { 'delegation.agentTypes': ['general-purpose', 'ops'] } })
    }

    test('the dispatch records a watermark and says so; a file changed after it refutes scope, naming the file', { options: OPTIONS }, async ($, on) => {
      const w = bigSetup(on)
      await $.session.start(sessionStart)
      const out = String((await $.command.run(commandInput('OPS-9'))).text)
      expect(out).toContain('/big holds more than 10000 files, so changes there will be found by modification time')
      const saved = { roots: JSON.parse(w.files.get(OUTSIDE_FILE) ?? '[]') as Record<string, unknown>[] }
      expect(saved.roots.find(r => r.root === '/big')).toEqual({ root: '/big', since: 1_000_000, files: 10001 })
      await brainSpawn($, out)
      w.files.set('/out/hair/model.glb', 'glTF')
      w.files.set('/big/d3/f3.txt', 'changed')
      w.mtimes.set('/big/d3/f3.txt', 1_005_000)
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      const row = delivered(w)
      expect(row).toContain('verdict=refuted (no repo) task=OPS-9')
      expect(row).toContain('claim scope: failed — touches forbid path: /big/d3/f3.txt (outside delta)')
    })

    test('with nothing changed the scope claim holds, checked by modification time, not unchecked', { options: OPTIONS }, async ($, on) => {
      const w = bigSetup(on)
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
      w.files.set('/out/hair/model.glb', 'glTF')
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      const row = delivered(w)
      expect(row).toContain('claim scope: held — every file in scope; outside delta: 1 changed path under /out/hair, /big, every one within scope and none in forbid (checked by modification time)')
      expect(row).not.toContain('claim scope: unchecked')
    })
  })

  describe('MOD-375 (#514): a root listed in full at dispatch is listed in full at hand-back, so one that grew past 10000 files is still judged', () => {
    const GROW_CARD = CARD.replace('scope: [/out/hair/**, /out/notes/*.md]', 'scope: [/grow/ok/**]').replace('forbid: []', 'forbid: [/grow/no/**]')
    const growSetup = (on: Parameters<typeof world>[0]) => {
      const files: Record<string, string> = { [`${ROOT}/agents/tasks/${NAME}`]: GROW_CARD, '/grow/ok/a.txt': 'x', '/grow/ok/b.txt': 'x', [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ briefTemplate: '/tpl/brief.md' }), '/tpl/brief.md': TEMPLATE }
      return world(on, { files, dirs: { [`${ROOT}/agents/tasks`]: [NAME] }, trees: ['/grow'], run, agentId: 'agent-r', store: { 'delegation.agentTypes': ['general-purpose', 'ops'] } })
    }
    const growInto = (files: Map<string, string>) => {
      for (let i = 0; i < 10001; i++) files.set(`/grow/ok/d${i % 50}/f${i}.txt`, 'x')
      files.set('/grow/ok/model.glb', 'glTF')
    }

    test('a root of two files at dispatch that holds more than 10000 at hand-back is judged: the in-scope growth holds, not unchecked', { options: OPTIONS }, async ($, on) => {
      const w = growSetup(on)
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
      growInto(w.files)
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      const row = delivered(w)
      expect(row).toContain('claim scope: held')
      expect(row).not.toContain('claim scope: unchecked')
      expect(row).not.toContain('was not listed at hand-back')
    })

    test('the same growth with a forbidden file added refutes scope, naming the forbidden file', { options: OPTIONS }, async ($, on) => {
      const w = growSetup(on)
      await $.session.start(sessionStart)
      await brainSpawn($, String((await $.command.run(commandInput('OPS-9'))).text))
      growInto(w.files)
      w.files.set('/grow/no/x.txt', 'x')
      await $.turn.complete(turnInput('agent-r', `Done.\n${REPORT('artefacts=model.glb')}`))
      const row = delivered(w)
      expect(row).toContain('verdict=refuted (no repo) task=OPS-9')
      expect(row).toContain('claim scope: failed — touches forbid path: /grow/no/x.txt (outside delta')
    })
  })

  test('the card tool takes repo none and an absolute scope: the card, the header and the folders', { options: { briefDir: `${SCRATCH}/briefs`, gateMap: '{"check":"checker {outdir}"}' } }, async ($, on) => {
    const w = world(on, { dirs: { [`${ROOT}/agents/tasks`]: ['README.md'] }, trees: ['/out/hair'], store: { 'delegation.agentTypes': ['general-purpose'] } })
    await $.session.start(sessionStart)
    const out = resultText(
      await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({
        tool: 'mcp__chassis-delegation__card',
        title: 'Extract the hair model',
        why: 'The model lives outside the repo.',
        doneWhen: ['model.glb is in the output folder'],
        scope: ['/out/hair/**'],
        redTest: 'none',
        repo: 'none',
        gate: 'check',
      } as never),
    )
    const card = w.files.get(`${ROOT}/agents/tasks/OPS-1-extract-the-hair-model.md`) ?? ''
    expect(card).toContain('\nrepo: none\n')
    expect(card).toContain('\nscope: [/out/hair/**]\n')
    expect(out).toContain(' · repo none · ')
    expect(out).toContain('gate=check repo=none outdir=/out/hair scratch=/tmp/td/chassis-delegation/OPS-1 ')
    expect(w.spawns).toHaveLength(0)
  })

  test('a tilde in scope is expanded to the home folder in the brief header', { options: OPTIONS }, async ($, on) => {
    const w = world(on, {
      files: { [`${ROOT}/agents/tasks/${NAME}`]: CARD.replace('[/out/hair/**, /out/notes/*.md]', '[~/out/hair/**]').replace('forbid: []', 'forbid: [~/secrets/**]') },
      dirs: { [`${ROOT}/agents/tasks`]: [NAME] },
      trees: [`${HOME}/out/hair`],
      store: { 'delegation.agentTypes': ['general-purpose', 'ops'] },
    })
    await $.session.start(sessionStart)
    await $.command.run(commandInput('OPS-9'))
    const header = (w.files.get(BRIEF) ?? '').split('\n')[0] ?? ''
    expect(header).toContain(` scope=${HOME}/out/hair/** forbid=${HOME}/secrets/** `)
    expect(header).toContain(` outdir=${HOME}/out/hair scratch=`)
  })
})
