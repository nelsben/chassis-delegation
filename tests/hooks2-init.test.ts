import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import type { TestBody } from 'claude-code/testing'
import { world, spawnInput, turnInput, agentResult, sessionStart, ROOT, SCRATCH, type RunAnswer } from './harness'
import { records, argvs, delivered, resultText, nativeRun } from './hookskit'
import { MOD_VERSION } from '../hooks/lib/version'

describe('GH-6: an inline [[brief]] header and no brief file', () => {
  const INLINE = '[[brief v=1 task=FE-232 subtask=e2e purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const BODY = 'Write the e2e test for the checkout flow.\nCommit and hold.'
  const PROMPT = `${INLINE}\n\n${BODY}`
  const WRITTEN = `${ROOT}/.delegation/briefs/FE-232.e2e.brief.md`
  // the issue's sha: a real short sha padded out to 40 hex with invented digits
  const PADDED = '1234abcd' + 'e'.repeat(32)
  const REPORT = (sha: string) => `[[report v=1 task=FE-232 subtask=e2e branch=agent/frontend/FE-232 pr=none sha=${sha} gate=pass files=a/x.ts]]`
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  /** A green worker repo where the sha resolves but is not an ancestor of the branch. */
  const offBranch = () => {
    const run = nativeRun({ gate: 0 })
    return (argv: string[]): RunAnswer | undefined => (argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? { exitCode: 1, stdout: '' } : run(argv))
  }

  test('a complete inline header is written to the brief folder and the hand-back is verified: a sha not on the branch is refuted', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = world(on, { agentId: 'agent-6', run: offBranch() })
    await $.agent.spawn(spawnInput({ prompt: PROMPT }))
    expect(w.files.get(WRITTEN)).toBe(`${INLINE}\n\n${BODY}\n`)
    expect(records(w, 'FE-232')[0]).toMatchObject({ subtask: 'e2e', briefPath: WRITTEN, tier: 'standard', source: 'brief' })
    expect(w.store.get('delegation.spawn.toolu_01ABCDEFGH')).toMatchObject({ briefPath: WRITTEN })
    await $.turn.complete(turnInput('agent-6', 'Done.\n' + REPORT(PADDED)))
    const row = delivered(w)
    expect(row).not.toContain('no brief file named')
    expect(row).toContain('chassis-delegation: verdict=refuted task=FE-232/e2e attempt=1/3')
    expect(row).toContain(`claim sha: failed — sha ${PADDED} exists but is NOT reachable on agent/frontend/FE-232`)
    expect(records(w, 'FE-232')[0]).toMatchObject({ verdict: 'refuted', reportGate: 'pass' })
  })

  test('a brief file already at that path is reused, never overwritten, and its amend blocks count', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const AMEND = '[[amend v=1 scope+=c/y.ts reason=the fixture lives in c]]'
    const held = `${INLINE}\n\nan earlier attempt's body\n${AMEND}\n`
    const w = world(on, { agentId: 'agent-6', files: { [WRITTEN]: held }, run: offBranch() })
    await $.agent.spawn(spawnInput({ prompt: PROMPT }))
    expect(w.files.get(WRITTEN)).toBe(held)
    await $.turn.complete(turnInput('agent-6', REPORT(PADDED)))
    expect(w.files.get(WRITTEN)).toBe(held)
    expect(delivered(w)).toContain('amendment: #1 scope+=c/y.ts — reason: the fixture lives in c')
    expect(delivered(w)).toContain('chassis-delegation: verdict=refuted task=FE-232/e2e')
  })

  test('a named brief file still wins over the inline header: nothing is written', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const named = `${SCRATCH}/briefs/FE-232.brief.md`
    const w = world(on, { agentId: 'agent-6', files: { [named]: INLINE + '\nbody' }, run: offBranch() })
    await $.agent.spawn(spawnInput({ prompt: `${INLINE}\nYour brief is the file ${named}.` }))
    expect(w.files.has(WRITTEN)).toBe(false)
    expect(records(w, 'FE-232')[0]).toMatchObject({ briefPath: named })
  })

  test('an incomplete inline header writes nothing; the unverified line names the missing field', { options: { verdictVerbosity: 'full', ...GM } }, async ($, on) => {
    const w = world(on, { agentId: 'agent-6', run: offBranch() })
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=FE-233 subtask=main tier=standard scope=a/**]]\nDo it.' }))
    expect([...w.files.keys()].some(p => p.endsWith('.brief.md'))).toBe(false)
    await $.turn.complete(turnInput('agent-6', REPORT(PADDED).replace(/FE-232/g, 'FE-233').replace('subtask=e2e', 'subtask=main')))
    expect(delivered(w)).toContain('chassis-delegation: verdict=unverified task=FE-233')
    expect(delivered(w)).toContain('note: no brief file named in the prompt; the inline header lacks gate= (or repo=none); verify skipped')
    expect(w.runs.some(r => r.argv[0] === 'git' && !['ls-tree'].includes(r.argv[3] ?? ''))).toBe(false) // MOD-60: the merged check lists origin/main's cards
  })

  test('scope and gate both missing are both named; repo=none stands in for a gate', { options: { verdictVerbosity: 'full' } }, async ($, on) => {
    const w = world(on, { agentId: 'agent-6' })
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=FE-234 subtask=main tier=standard]]\nDo it.' }))
    await $.turn.complete(turnInput('agent-6', '[[report v=1 task=FE-234 subtask=main branch=x pr=none sha=1234abcd gate=pass files=a/x.ts]]'))
    expect(delivered(w)).toContain('note: no brief file named in the prompt; the inline header lacks scope= (or scope_globs=) and gate= (or repo=none); verify skipped')
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=FE-235 subtask=docs tier=standard scope_globs=/notes/** repo=none]]\nWrite the notes.', tool_use_id: 'toolu_02ABCDEFGH' }))
    expect(w.files.get(`${ROOT}/.delegation/briefs/FE-235.docs.brief.md`)).toBe('[[brief v=1 task=FE-235 subtask=docs tier=standard scope_globs=/notes/** repo=none]]\n\nWrite the notes.\n')
  })

  test('a header without task= runs ad hoc; its line names task= instead of "no brief header"', { options: { verdictVerbosity: 'full' } }, async ($, on) => {
    const prompt = '[[brief v=1 tier=economy scope=a/** gate=node]]\nLook around.'
    const w = world(on, { agentId: 'agent-7' })
    on('tool.call', { tool: 'Agent' }, () => agentResult('Done.\n[[report v=1 branch=x pr=none sha=1234abcd gate=pass files=a/x.ts]]', 'agent-7'))
    await $.agent.spawn(spawnInput({ prompt }))
    const r = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Agent', description: 'look', prompt })
    expect((r.context ?? []).join('\n')).toContain('note: no brief file named in the prompt; the inline header lacks task=; verify skipped')
    expect([...w.files.keys()].some(p => p.endsWith('.brief.md'))).toBe(false)
  })
})

describe('5D: the git guard on Bash', () => {
  const branchIs = (branch: string) => (argv: string[]) => (argv[3] === 'rev-parse' && argv[4] === '--abbrev-ref' ? { exitCode: 0, stdout: `${branch}\n` } : undefined)
  const bash = (command: string) => ({ tool: 'Bash', command }) as never
  // the engine takes a tool.call hook's answer as { result } (the Bash record) or { deny }
  const ran = () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never

  test('a commit on main is denied; on agent/ops/X it runs', async ($, on) => {
    const w = world(on, { run: branchIs('main') })
    on('tool.call', { tool: 'Bash' }, ran)
    const r = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(bash('git add -A && git commit -m "x"'))
    expect(r.deny).toBe('chassis-delegation: no commit on main; branch first (git checkout -b agent/<domain>/<id>)')
    expect(w.runs.map(x => x.argv)).toEqual([['git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD']])
  })

  test('on an agent branch the commit passes through', async ($, on) => {
    world(on, { run: branchIs('agent/ops/X') })
    on('tool.call', { tool: 'Bash' }, ran)
    const r = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(bash('git commit -m "x"'))
    expect(r.deny).toBeUndefined()
  })

  test('a push naming main is denied from any branch, without asking git', async ($, on) => {
    const w = world(on, { run: branchIs('agent/ops/X') })
    on('tool.call', { tool: 'Bash' }, ran)
    const r = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(bash('git push origin main'))
    expect(r.deny).toBe('chassis-delegation: no push on main; branch first (git checkout -b agent/<domain>/<id>)')
    expect(w.runs).toEqual([])
  })

  test('the words inside a heredoc body never trigger it', async ($, on) => {
    const w = world(on, { run: branchIs('main') })
    on('tool.call', { tool: 'Bash' }, ran)
    const r = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(bash("cat > notes.md <<'EOF'\nthen git commit -m x and git push origin main\nEOF"))
    expect(r.deny).toBeUndefined()
    expect(w.runs).toEqual([])
  })

  test('gitGuard off: nothing is checked', { options: { gitGuard: false } }, async ($, on) => {
    const w = world(on, { run: branchIs('main') })
    on('tool.call', { tool: 'Bash' }, ran)
    const r = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(bash('git commit -m x'))
    expect(r.deny).toBeUndefined()
    expect(w.runs).toEqual([])
  })
})

describe('5B: /delegation setup --scaffold', () => {
  const delegation = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never

  test('setup --scaffold writes the four files where a check fails; a second run overwrites nothing', async ($, on) => {
    const w = world(on, { files: { [`${ROOT}/.gitignore`]: 'node_modules/\n' } })
    await $.session.start(sessionStart)
    expect(w.commands).toContain('delegation')
    expect(w.tools).not.toContain('init')
    expect(w.tools).toHaveLength(9)
    const out = await $.command.run(delegation('setup --scaffold'))
    expect(out.text).toContain('✗ ')
    expect(out.text).toContain(`chassis-delegation scaffold in ${ROOT}:`)
    expect(out.text).toContain(`wrote ${ROOT}/agents/tasks/README.md`)
    expect(out.text).toContain(`wrote ${ROOT}/agents/tasks/OPS-000-sample.md`)
    expect(out.text).toContain(`wrote ${ROOT}/.chassis-delegation.json`)
    expect(w.files.get(`${ROOT}/.gitignore`)).toBe('node_modules/\n.delegation/\n')
    expect(w.files.get(`${ROOT}/agents/tasks/OPS-000-sample.md`)).toContain('status: template')
    w.files.set(`${ROOT}/agents/tasks/README.md`, 'mine')
    const again = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__setup', scaffold: true } as never)
    expect(resultText(again)).toContain(`left ${ROOT}/agents/tasks/README.md (exists; never overwritten)`)
    expect(w.files.get(`${ROOT}/agents/tasks/README.md`)).toBe('mine')
    expect(w.files.get(`${ROOT}/.gitignore`)).toBe('node_modules/\n.delegation/\n')
  })

  test('/delegation init and /delegation init <path> get the unknown-word answer, not a pointer, and write nothing', async ($, on) => {
    const w = world(on, { files: { [`${ROOT}/.gitignore`]: 'node_modules/\n' } })
    await $.session.start(sessionStart)
    const before = new Map(w.files)
    const unknown = String((await $.command.run(delegation('zzz-not-a-word'))).text)
    expect(unknown).toContain('usage: /delegation')
    for (const arg of ['init', 'init /other']) {
      const text = String((await $.command.run(delegation(arg))).text)
      expect(text.includes('folded into')).toBe(false)
      expect(text).toBe(unknown)
    }
    expect(w.files).toEqual(before)
  })

  const localCardsLine = (ignored: boolean): TestBody => async ($, on) => {
    const LINE = 'cards: agents/tasks is git-ignored, so cards stay local; /delegation merge marks them merged in place'
    const ignoredWhen = (ignored: boolean) => (argv: string[]): RunAnswer | undefined => {
      if (argv[3] === 'check-ignore') return { exitCode: ignored ? 0 : 1, stdout: '' }
      const rest = argv.slice(3).join(' ')
      if (rest === 'rev-parse --is-inside-work-tree') return { exitCode: 0, stdout: 'true\n' }
      if (rest === 'rev-parse --show-toplevel') return { exitCode: 0, stdout: `${ROOT}\n` }
      if (rest === 'rev-parse --abbrev-ref HEAD') return { exitCode: 0, stdout: 'main\n' }
      if (rest === 'rev-parse --verify --quiet origin/main') return { exitCode: 1, stdout: '' }
      return { exitCode: 0, stdout: '' }
    }
    const files = { [`${ROOT}/package.json`]: '{"scripts":{"test":"node --test"}}', '/usr/bin/git': '', '/usr/bin/node': '', '/usr/bin/npm': '' }
    const w = world(on, { run: ignoredWhen(ignored), files, dirs: { [ROOT]: ['package.json'] } })
    await $.session.start(sessionStart)
    const init = String((await $.command.run(delegation('setup --scaffold'))).text)
    const setup = String((await $.command.run(delegation('setup'))).text)
    expect(init.includes(LINE)).toBe(ignored)
    expect(setup.includes(LINE)).toBe(ignored)
    expect(w.runs.map(r => r.argv.join(' '))).toContain(`git -C ${ROOT} check-ignore -q -- agents/tasks`)
  }
  test('MOD-86: init and setup print the local-cards line when the card folder is git-ignored', localCardsLine(true))
  test('MOD-86: init and setup print no local-cards line when it is not', localCardsLine(false))

  test('GH-109: /delegation setup in an empty folder lists the failing checks and writes nothing', async ($, on) => {
    const w = world(on, { run: () => ({ exitCode: 128, stdout: '', stderr: 'fatal: not a git repository' }) })
    await $.session.start(sessionStart)
    expect(w.commands).toContain('delegation')
    expect(w.tools).toContain('setup')
    const out = await $.command.run(delegation('setup'))
    expect(out.text).toContain(`chassis-delegation setup in ${ROOT}: 1 of 6 required checks hold`)
    expect(out.text).toContain('✗ a git repo: none here\n    fix: git init -b main')
    expect(out.text).toContain('✗ a gate: no test command found')
    expect(out.text).toContain('✗ the tools on PATH: missing git')
    expect(out.text).not.toContain('First card')
    expect(w.files.size).toBe(0)
    expect(w.runs.every(r => r.argv[0] === 'git' && r.argv[1] === '-C')).toBe(true)
  })

  test('GH-109: with the world made green setup writes the four init files and the gate map, and asks for the first task', async ($, on) => {
    const answer = (argv: string[]): RunAnswer | undefined => {
      const rest = argv.slice(3).join(' ')
      if (rest === 'rev-parse --is-inside-work-tree') return { exitCode: 0, stdout: 'true\n' }
      if (rest === 'rev-parse --show-toplevel') return { exitCode: 0, stdout: `${ROOT}\n` }
      if (rest === 'rev-parse --abbrev-ref HEAD') return { exitCode: 0, stdout: 'main\n' }
      if (rest === 'rev-parse --verify --quiet HEAD') return { exitCode: 0, stdout: 'abc1234\n' }
      if (rest === 'rev-parse --verify --quiet origin/main') return { exitCode: 1, stdout: '' }
      return { exitCode: 0, stdout: '' }
    }
    const w = world(on, {
      run: answer,
      files: {
        [`${ROOT}/package.json`]: '{"scripts":{"test":"node --test"}}',
        '/usr/bin/git': '',
        '/usr/bin/node': '',
        '/usr/bin/npm': '',
      },
      dirs: { [ROOT]: ['package.json'] },
    })
    await $.session.start(sessionStart)
    const out = await $.command.run(delegation('setup'))
    expect(out.text).toContain(`chassis-delegation setup in ${ROOT}: 6 of 6 required checks hold`)
    expect(out.text).toContain('· mode: repo=here (no origin/main); setup writes "baseRef": "main" and cards dispatch with --here')
    expect(out.text).toContain(`wrote ${ROOT}/agents/tasks/README.md`)
    expect(out.text).not.toContain('Next: write a card under')
    expect(out.text).not.toContain('update is pending')
    expect(out.text).toContain('config: gateMap.test = npm test')
    expect(out.text).toContain('config: baseRef = main')
    for (const f of ['agents/tasks/README.md', '.chassis-delegation.json', '.gitignore']) expect(w.files.has(`${ROOT}/${f}`)).toBe(true)
    const cfgText = JSON.parse(w.files.get(`${ROOT}/.chassis-delegation.json`) ?? '{}')
    expect(cfgText.gateMap).toEqual({ test: 'npm test' })
    expect(cfgText.baseRef).toBe('main')
    // a second run changes nothing in the config and says what it would have set
    w.files.set(`${ROOT}/.chassis-delegation.json`, '{"gateMap":{"test":"make test"}}')
    const again = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__setup' } as never)
    expect(resultText(again)).toContain('setup would have set "baseRef": "main"')
    expect(resultText(again)).not.toContain('"gateMap"')
    expect(w.files.get(`${ROOT}/.chassis-delegation.json`)).toBe('{"gateMap":{"test":"make test"}}')
  })

  test('GH-111: setup ends by asking for the first task: no card to save, no sample card, no commit step', async ($, on) => {
    const answer = (argv: string[]): RunAnswer | undefined => {
      const rest = argv.slice(3).join(' ')
      if (rest === 'rev-parse --is-inside-work-tree') return { exitCode: 0, stdout: 'true\n' }
      if (rest === 'rev-parse --show-toplevel') return { exitCode: 0, stdout: `${ROOT}\n` }
      if (rest === 'rev-parse --abbrev-ref HEAD') return { exitCode: 0, stdout: 'main\n' }
      if (rest === 'rev-parse --verify --quiet HEAD') return { exitCode: 0, stdout: 'abc1234\n' }
      if (rest === 'rev-parse --verify --quiet origin/main') return { exitCode: 1, stdout: '' }
      if (rest === 'status --porcelain') return { exitCode: 0, stdout: ' M x\n' }
      return { exitCode: 0, stdout: '' }
    }
    const w = world(on, { run: answer, files: { [`${ROOT}/package.json`]: '{"scripts":{"test":"node --test"}}', '/usr/bin/git': '', '/usr/bin/node': '', '/usr/bin/npm': '' }, dirs: { [ROOT]: ['package.json'] } })
    await $.session.start(sessionStart)
    const out = await $.command.run(delegation('setup'))
    expect(out.text).not.toContain('First card: save this as')
    expect(out.text).not.toContain('REPLACE ME')
    expect(out.text).not.toContain('Commit the card')
    expect(out.text).not.toContain('git add -A')
    expect(out.text).not.toContain('Ask the person for the first task')
    expect(String(out.text).trimEnd().split('\n').at(-1)).toBe('Set up. Tell Claude your first task in a sentence, for example: "add a function that reads a file header and returns its size, with a node --test test". Claude writes the card, shows you the brief, and when you say go dispatches it and makes the Agent call that starts the worker; the mod shapes and verifies it.')
    expect(w.files.has(`${ROOT}/agents/tasks/README.md`)).toBe(true)
    expect(w.files.has(`${ROOT}/agents/tasks/OPS-000-sample.md`)).toBe(false)
    const viaTool = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__setup' } as never))
    expect(viaTool.trimEnd().split('\n').at(-1)).toBe('Ask the person for the first task, then call the card tool. On go, call dispatch and make the Agent call its result ends with (the spawn block, verbatim): that call starts the worker.')
    expect(viaTool).toContain('Set up. Tell Claude your first task')
  })

  test('MOD-45: /delegation setup /other scaffolds the other repo with its detected gate and writes nothing in the session root', async ($, on) => {
    const answer = (argv: string[]): RunAnswer | undefined => {
      if (argv[0] !== 'git' || argv[2] !== '/other') return { exitCode: 1, stdout: '' }
      const rest = argv.slice(3).join(' ')
      if (rest === 'rev-parse --is-inside-work-tree') return { exitCode: 0, stdout: 'true\n' }
      if (rest === 'rev-parse --show-toplevel') return { exitCode: 0, stdout: '/other\n' }
      if (rest === 'rev-parse --abbrev-ref HEAD') return { exitCode: 0, stdout: 'main\n' }
      if (rest === 'rev-parse --verify --quiet HEAD') return { exitCode: 0, stdout: 'abc1234\n' }
      if (rest === 'rev-parse --verify --quiet origin/main') return { exitCode: 0, stdout: 'abc1234\n' }
      return { exitCode: 0, stdout: '' }
    }
    const w = world(on, {
      run: answer,
      files: { '/other/package.json': '{"scripts":{"test":"node --test"}}', '/usr/bin/git': '', '/usr/bin/node': '', '/usr/bin/npm': '' },
      dirs: { '/other': ['package.json'], '/other/.git': [] },
    })
    await $.session.start(sessionStart)
    const out = await $.command.run(delegation('setup /other'))
    expect(out.text).toContain('chassis-delegation setup in /other: 6 of 6 required checks hold')
    expect(JSON.parse(w.files.get('/other/.chassis-delegation.json') ?? '{}').gateMap).toEqual({ test: 'npm test' })
    expect(w.files.get('/other/agents/tasks/README.md')).toContain('Task cards')
    expect(w.files.get('/other/.gitignore')).toBe('.delegation/\n')
    expect([...w.files.keys()].filter(k => k.startsWith(`${ROOT}/`))).toEqual([])
    expect(String(out.text).trimEnd().split('\n').at(-1)).toContain('card tool with repo set to /other')
    // the tool takes the same path; a relative path and a folder with no .git are refused in one line, writing nothing
    const rel = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__setup', path: 'other' } as never))
    expect(rel).toContain('not an absolute path')
    expect(rel.trim().split('\n').length).toBe(1)
    const none = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__setup', path: '/nowhere', scaffold: true } as never))
    expect(none).toContain('is not a git checkout')
    expect([...w.files.keys()].filter(k => k.startsWith('/nowhere') || k.startsWith(`${ROOT}/`))).toEqual([])
    const viaInit = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__setup', path: '/other', scaffold: true } as never))
    expect(viaInit).toContain('left /other/.chassis-delegation.json (exists; never overwritten)')
  })

  test('GH-109: /delegation with no config adds the not-set-up line', async ($, on) => {
    world(on)
    await $.session.start(sessionStart)
    const out = await $.command.run(delegation(''))
    expect(out.text).toContain('not set up here: run /delegation setup')
  })

  test('/delegation with no argument prints the state and where the config came from', async ($, on) => {
    world(on)
    await $.session.start(sessionStart)
    const out = await $.command.run(delegation(''))
    expect(out.text).toContain('Delegation state (chassis-delegation): nothing running, queued or owed.')
    expect(out.text).toContain(`config: no .chassis-delegation.json in ${ROOT}`)
    expect(out.text).toContain('git guard on (main, master)')
    expect(String(out.text)).toMatch(/^mod: chassis-delegation \d+\.\d+\.\d+ loaded from \S+/m)
  })
})

describe('MOD-3: /delegation update', () => {
  const delegation = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const CHANGELOG_NEW = '# Changelog\n\n## 0.5.0 — 2026-10-08\n\n- five a\n\n## 0.4.0 — 2026-10-05\n\n- four a\n'
  /** A clone root behind origin/main by two commits, 0.4.0 → 0.5.0; the merge moves the files in. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const behindClone = async ($: any, on: any, opts: { fetchFails?: boolean; dirty?: boolean; folderVersion?: string } = {}) => {
    let merged = false
    const root = { value: '' }
    let files: Map<string, string> | undefined
    const O = 'a'.repeat(40)
    const N = 'b'.repeat(40)
    const w = world(on, {
      run: argv => {
        if (argv[0] !== 'git') return undefined
        const sub = argv.slice(3)
        if (sub[0] === 'fetch') return opts.fetchFails ? { exitCode: 128, stdout: '', stderr: 'fatal: no origin' } : { exitCode: 0, stdout: '' }
        if (sub[0] === 'status') return { exitCode: 0, stdout: opts.dirty ? ' M hooks/register.ts\n' : '' }
        if (sub[0] === 'rev-parse') return { exitCode: 0, stdout: `${merged ? N : O}\n` }
        if (sub[0] === 'log') return { exitCode: 0, stdout: merged ? '' : `${N}\n${O.replace(/a/, 'c')}\n` }
        if (sub[0] === 'merge') {
          merged = true
          files?.set(`${root.value}/.claude-plugin/plugin.json`, '{"version":"0.5.0"}')
          files?.set(`${root.value}/CHANGELOG.md`, CHANGELOG_NEW)
          if (opts.folderVersion) files?.set(`${root.value}/hooks/lib/version.ts`, `export const MOD_VERSION = '${opts.folderVersion}'\n`)
          return { exitCode: 0, stdout: 'Updating\n' }
        }
        return undefined
      },
    })
    files = w.files
    await $.session.start(sessionStart)
    const first = String((await $.command.run(delegation(''))).text)
    root.value = /loaded from (\S+)/.exec(first)?.[1] ?? ''
    w.files.set(`${root.value}/.git`, 'gitdir')
    w.files.set(`${root.value}/.claude-plugin/plugin.json`, '{"version":"0.4.0"}')
    w.files.set(`${ROOT}/.chassis-delegation.json`, '{\n  "maxWorkers": 2\n}\n')
    return { w, N, O }
  }

  test('a clone behind origin/main: fetch then merge --ff-only, the update line and the changelog slice; /delegation afterwards has no update: line', async ($, on) => {
    const { w, N, O } = await behindClone($, on)
    const out = String((await $.command.run(delegation('update'))).text)
    const git = argvs(w).filter(a => a[0] === 'git').map(a => a.slice(3).join(' '))
    const fetchAt = git.findIndex(g => g === 'fetch origin main' || g === 'fetch -q origin main')
    const mergeAt = git.findIndex(g => g === 'merge --ff-only origin/main')
    expect(fetchAt).toBeGreaterThanOrEqual(0)
    expect(mergeAt).toBeGreaterThan(fetchAt)
    expect(out).toContain(`update: 0.4.0 (${O.slice(0, 7)}) → 0.5.0 (${N.slice(0, 7)}), 2 commits`)
    expect(out).toContain('## 0.5.0 — 2026-10-08')
    expect(out).toContain('- five a')
    expect(out).not.toContain('four a')
    expect(out).toContain('config: added')
    expect(out).toContain('delegateOnly')
    expect(String(w.files.get(`${ROOT}/.chassis-delegation.json`))).toContain('"delegateOnly": "warn"')
    const after = String((await $.command.run(delegation(''))).text)
    expect(after).not.toMatch(/^update:/m)
  })

  test('the status line says n commits behind when the clone is behind, and is silent once current', async ($, on) => {
    const { w } = await behindClone($, on)
    const out = String((await $.command.run(delegation(''))).text)
    expect(out).toContain('update: 2 commits behind origin/main · run /delegation update')
    // the fetch is cached for ten minutes
    const fetches = () => argvs(w).filter(a => a[0] === 'git' && a[3] === 'fetch').length
    const n = fetches()
    await $.command.run(delegation(''))
    expect(fetches()).toBe(n)
  })

  test('a dirty tree or a failed fetch refuses with the reason and merges nothing; a failed status fetch is one line', async ($, on) => {
    const { w } = await behindClone($, on, { dirty: true })
    const out = String((await $.command.run(delegation('update'))).text)
    expect(out).toContain('uncommitted')
    expect(argvs(w).some(a => a.includes('merge'))).toBe(false)
  })

  test('a failed fetch: update names it and merges nothing; /delegation says one line, no error', async ($, on) => {
    const { w } = await behindClone($, on, { fetchFails: true })
    const out = String((await $.command.run(delegation('update'))).text)
    expect(out).toContain('fatal: no origin')
    expect(argvs(w).some(a => a.includes('merge'))).toBe(false)
    const st = String((await $.command.run(delegation(''))).text)
    expect(st.split('\n').filter(l => l.startsWith('update:')).length).toBeLessThanOrEqual(1)
  })

  test('MOD-28: a merge that moved the version prints the code line: running the old, the folder holds the new, reload the window', async ($, on) => {
    await behindClone($, on, { folderVersion: '9.9.9' })
    const out = String((await $.command.run(delegation('update'))).text)
    expect(out).toContain(`code: running ${MOD_VERSION}, folder holds 9.9.9 — reload the window to run it`)
    // before the reload line, which says the same thing for a folder outside ~/.claude/dev-mods
    expect(out.indexOf('code: running')).toBeLessThan(out.indexOf('reload: not done'))
  })

  test('MOD-28: an update that moved no version prints no code line', async ($, on) => {
    await behindClone($, on)
    const out = String((await $.command.run(delegation('update'))).text)
    expect(out).not.toContain('code: running')
  })

  test('a plain folder changes nothing and prints the clone command with its own path', async ($, on) => {
    const w = world(on)
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('update'))).text)
    expect(out).toMatch(/git clone \S+ \S+/)
    expect(argvs(w).some(a => a[0] === 'git')).toBe(false)
  })
})

describe('turn.complete', () => {
  test('a background ad hoc agent finishing adds nothing to the conversation', async ($, on) => {
    const w = world(on, { classify: 'standard' })
    await $.agent.spawn(spawnInput({ prompt: 'Find where the brief is rendered.' }))
    await $.turn.complete(turnInput('agent-1', 'It is in dealStrategyBrief.js.'))
    expect(delivered(w)).not.toContain('verdict=')
    expect(w.runs.some(r => r.argv[0] === 'git')).toBe(false)
  })
})
