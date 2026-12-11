import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, agentResult, sessionStart, commandInput, composeInput, brainSpawn, spawnCallOf, ROOT, SCRATCH, NOW, type RunAnswer } from './harness'
import { records, argvs, delivered, resultText, MB, nativeRun } from './hookskit'
import { MAP_CAPS, addBounded, setBounded } from '../hooks/lib/cut'
import { landLine } from '../hooks/lib/mergecmd'
import { PRESSURE_BYTES, storeBytes, type StoreEntry } from '../hooks/lib/retention'

describe('MOD-35: a merged task is not woken for, an accept is on the ledger, a verdict row is written once', () => {
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const REPORT = '[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=1234abcd gate=pass files=a/x.ts]]'
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const delegationCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const ledgerOf = (w: { files: Map<string, string> }) =>
    (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
  /** The verifier's repo, with origin/main answering the ancestor check: exit 0 merged, 1 not. */
  const runWith = (ancestor: number) => {
    const base = nativeRun({ gate: 0 })
    return (argv: string[]): RunAnswer | undefined =>
      argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? (argv.at(-1) === 'origin/main' ? { exitCode: ancestor, stdout: '' } : { exitCode: 0, stdout: '' }) : base(argv)
  }
  const ran = () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never

  test('a consistent hand-back whose sha is on origin/main submits no wake and logs the skip', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: runWith(0), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(w.submitted).toEqual([])
    expect(w.debugLogs.some(l => l.includes('wake skipped: T-4 already merged'))).toBe(true)
    expect(delivered(w)).toContain('chassis-delegation: T-4 attempt 1/3 consistent') // the row is still posted
    expect(ledgerOf(w).filter(r => r.kind === 'accept')).toHaveLength(1)
    expect(ledgerOf(w).find(r => r.kind === 'accept')).toMatchObject({ task: 'T-4', attempt: 1, how: 'merged' })
  })

  test('a consistent hand-back not yet merged submits its wake as today', { options: { ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: runWith(1), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(w.submitted).toHaveLength(1)
    expect(w.debugLogs.some(l => l.includes('wake skipped'))).toBe(false)
    expect(ledgerOf(w).filter(r => r.kind === 'accept')).toHaveLength(0)
  })

  test('MOD-60: a refuted hand-back whose sha is only an ancestor of origin/main (no work committed) is still woken for, and writes no accept row', { options: { ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const base = nativeRun() // gate red: the claim gate=pass is refuted
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: argv => (argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? { exitCode: 0, stdout: '' } : base(argv)), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(w.submitted).toHaveLength(1)
    expect(w.submitted[0]?.text).toContain('refuted')
    expect(ledgerOf(w).filter(r => r.kind === 'accept')).toHaveLength(0)
  })

  test('MOD-60: a refuted hand-back whose card on origin/main reads merged submits no wake, logs the skip and still posts its row', { options: { ...GM } }, async ($, on) => {
    const base = nativeRun() // gate red: the claim gate=pass is refuted
    const run = (argv: string[]): RunAnswer | undefined => {
      if (argv[3] === 'ls-tree') return { exitCode: 0, stdout: 'agents/tasks/T-4-the-card.md\n' }
      if (argv[3] === 'show') return { exitCode: 0, stdout: '---\nstatus: merged\n---\nbody' }
      return base(argv)
    }
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run, agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(w.submitted).toEqual([])
    expect(w.debugLogs.some(l => l.includes('wake skipped: T-4 already merged'))).toBe(true)
    expect(delivered(w)).toContain('refuted')
    expect(ledgerOf(w).some(r => r.verdict === 'refuted')).toBe(true)
  })

  test('MOD-60: a refuted hand-back not merged submits its wake', { options: { ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const base = nativeRun()
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: argv => (argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? { exitCode: 1, stdout: '' } : base(argv)), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(w.submitted).toHaveLength(1)
    expect(w.submitted[0]?.text).toContain('refuted')
  })

  test('MOD-60: a non-consistent hand-back for a task accepted by hand submits no wake', { options: { ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const base = nativeRun() // gate red: refuted
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: argv => (argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? { exitCode: 1, stdout: '' } : base(argv)), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(w.submitted).toHaveLength(1) // not merged, not accepted yet: woken as today
    await $.session.start(sessionStart)
    await $.command.run(delegationCmd('accept T-4 by hand'))
    w.submitted.length = 0
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(w.submitted).toEqual([])
  })

  const mainEnd = () => ({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer' }) as never

  test('MOD-42: a consistent wake held while the brain\'s turn is open is dropped when the task is merged by the turn\'s end', { options: { ...GM, wakeOnVerdict: true } }, async ($, on) => {
    let ancestor = 1
    const base = nativeRun({ gate: 0 })
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: argv => (argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? (argv.at(-1) === 'origin/main' ? { exitCode: ancestor, stdout: '' } : { exitCode: 0, stdout: '' }) : base(argv)), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.start({ text: '', turnId: 'turn-main' } as never)
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(w.submitted).toEqual([]) // held: the brain's turn is open
    ancestor = 0 // the brain reads the verdict and merges in this turn
    await $.turn.complete(mainEnd())
    expect(w.submitted).toEqual([])
    expect(w.debugLogs.some(l => l.includes('wake skipped: T-4 merged before delivery'))).toBe(true)
    expect(ledgerOf(w).filter(r => r.kind === 'accept')).toHaveLength(1)
  })

  test('MOD-42: a consistent wake still unmerged at the turn\'s end is submitted then; a refuted one is never dropped', { options: { review: 'on-frontier', ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: runWith(1), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.start({ text: '', turnId: 'turn-main' } as never)
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(w.submitted).toEqual([])
    await $.turn.complete(mainEnd())
    expect(w.submitted).toHaveLength(1)
    expect(w.submitted[0]?.text).toContain('next=accept')
  })

  test('MOD-42/MOD-60: a refuted wake is still delivered at the turn\'s end when only the sha reads as merged', { options: { ...GM, wakeOnVerdict: true } }, async ($, on) => {
    const base = nativeRun()
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: argv => (argv[3] === 'merge-base' && argv[4] === '--is-ancestor' ? { exitCode: 0, stdout: '' } : base(argv)), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.start({ text: '', turnId: 'turn-main' } as never)
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(w.submitted).toEqual([])
    await $.turn.complete(mainEnd())
    expect(w.submitted).toHaveLength(1)
    expect(w.submitted[0]?.text).toContain('refuted')
    expect(ledgerOf(w).filter(r => r.kind === 'accept')).toHaveLength(0)
  })

  test('/delegation accept appends one accept row with how accepted, and a second accept appends none', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: runWith(1), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    await $.session.start(sessionStart)
    // MOD-94: the spawn's own row is on the ledger too, and the accept reads past it
    expect(ledgerOf(w).filter(r => r.event === 'spawn')).toHaveLength(1)
    await $.command.run(delegationCmd('accept T-4 looks right'))
    const accepts = () => ledgerOf(w).filter(r => r.kind === 'accept')
    expect(accepts()).toHaveLength(1)
    expect(accepts()[0]).toMatchObject({ kind: 'accept', task: 'T-4', attempt: 1, sha: expect.any(String), how: 'accepted' })
    expect(typeof accepts()[0]?.at).toBe('number')
    await $.command.run(delegationCmd('accept T-4'))
    expect(accepts()).toHaveLength(1)
  })

  test('a hand-back delivered twice (notification and tool result) leaves exactly one verdict row on the ledger', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: runWith(1), agentId: 'agent-4' })
    on('tool.call', { tool: 'Agent' }, () => agentResult('Done.\n' + REPORT, 'agent-4'))
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Agent', description: 'T-4', prompt: `Your brief is the file ${BRIEF}.` })
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    expect(ledgerOf(w).filter(r => r.verdict === 'consistent')).toHaveLength(1)
  })

  test('the write guard: the same (task, attempt, sha, verdict) is never appended twice, even from a ledger that already holds it', { options: { ...GM } }, async ($, on) => {
    const row = { task: 'T-4', subtask: 'main', attempt: 1, kind: 'spawn', sha: '1234abcd', verdict: 'consistent', next: 'accept' }
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody', [`${ROOT}/.delegation/ledger.jsonl`]: JSON.stringify(row) + '\n' }, run: runWith(1), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    // MOD-459 (#695): the ledger judged attempt 1 and holds no store record, so this spawn is attempt 2 (the ledger floor); the guard holds per attempt
    expect(ledgerOf(w).filter(r => r.verdict === 'consistent' && r.attempt === 1)).toHaveLength(1)
    expect(ledgerOf(w).filter(r => r.verdict === 'consistent' && r.attempt === 2)).toHaveLength(1)
  })

  test('the brain\'s `gh pr merge agent/frontend/T-4 --rebase` appends an accept row with how merged, once', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: runWith(1), agentId: 'agent-4' })
    on('tool.call', { tool: 'Bash' }, ran)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'gh pr merge agent/frontend/T-4 --rebase' } as never)
    const accepts = () => ledgerOf(w).filter(r => r.kind === 'accept')
    expect(accepts()).toHaveLength(1)
    expect(accepts()[0]).toMatchObject({ task: 'T-4', attempt: 1, how: 'merged' })
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'gh pr merge agent/frontend/T-4 --rebase' } as never)
    expect(accepts()).toHaveLength(1)
  })

  test('MOD-542: the joined landing line run by hand records the merge once', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: runWith(1), agentId: 'agent-4' })
    on('tool.call', { tool: 'Bash' }, ran)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    const line = landLine({ worktree: '/r-T-4', branch: 'agent/frontend/T-4', ownerRepo: 'acme/app', defaultBranch: 'main', title: 'A title', prFile: '/r/.delegation/T-4/pr.md', id: 'T-4' })
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: line } as never)
    const accepts = () => ledgerOf(w).filter(r => r.kind === 'accept')
    expect(accepts()).toHaveLength(1)
    expect(accepts()[0]).toMatchObject({ task: 'T-4', attempt: 1, how: 'merged' })
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: line } as never)
    expect(accepts()).toHaveLength(1)
  })

  test('a Bash command that is not a merge of a recorded task appends nothing', { options: { ...GM } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: runWith(1), agentId: 'agent-4' })
    on('tool.call', { tool: 'Bash' }, ran)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Done.\n' + REPORT))
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'gh pr merge agent/frontend/NOPE-9 --rebase' } as never)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: 'gh pr view agent/frontend/T-4' } as never)
    expect(ledgerOf(w).filter(r => r.kind === 'accept')).toHaveLength(0)
  })
})

describe('MOD-44: the brain delegates into another local repo (repo set to an absolute path)', () => {
  const CARD_TOOL = 'mcp__chassis-delegation__card'
  const DISPATCH = 'mcp__chassis-delegation__dispatch'
  const OTHER = '/other'
  const WT = `${OTHER}-T-1`
  const CARDS = `${ROOT}/.delegation/cards/other`
  const CARD_NAME = 'T-1-the-first-version.md'
  const CARD = [
    '---',
    'id: T-1',
    'title: The first version',
    'domain: ops',
    'tier: standard',
    'status: queued',
    `repo: ${OTHER}`,
    'scope: [src/**, tests/**]',
    'forbid: []',
    'red_test: none',
    'gate: test',
    'budget: 2-attempts',
    '---',
    '## Why',
    '',
    'A new sibling repo with its own gates.',
    '',
  ].join('\n')
  const BRIEFS = { briefDir: `${SCRATCH}/briefs` }
  const BRIEF = `${SCRATCH}/briefs/T-1.brief.md`
  const HEAD = 'abcdef1' + '2'.repeat(33)
  const BRANCH = 'agent/ops/T-1'
  // /other: a checkout (a .git folder), a package.json with a test script, no .chassis-delegation.json
  const otherFiles = (): Record<string, string> => ({ [`${OTHER}/package.json`]: '{"scripts":{"test":"node --test"}}' })
  const otherDirs = (): Record<string, string[]> => ({ [OTHER]: ['package.json'], [`${OTHER}/.git`]: [], [`${ROOT}/agents/tasks`]: ['README.md'], [CARDS]: [] })
  const given = {
    title: 'The first version',
    why: 'A new sibling repo that needs its first version.',
    doneWhen: ['npm test passes'],
    scope: ['src/**', 'tests/**'],
    redTest: 'npm test',
    repo: OTHER,
  }
  const asked = (w: { files: Map<string, string> }, prefix: string) => [...w.files.keys()].filter(k => k.startsWith(prefix))
  // the worker's repo answered from memory: a branch of /other, a delta of src/a.ts, the gate green
  const otherRun = (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npm') return { exitCode: 0, stdout: 'ok\n' }
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ''
    if (sub[0] === 'fetch' || sub[0] === 'worktree') return { exitCode: 0, stdout: '' }
    if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref') return { exitCode: 0, stdout: `${BRANCH}\n` }
    if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'rev-parse' && last === 'origin/main') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'rev-parse') return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'diff') return { exitCode: 0, stdout: sub.includes('--name-status') ? 'A\tsrc/a.ts\n' : 'src/a.ts\n' }
    if (sub[0] === 'status') return { exitCode: 0, stdout: '' }
    return undefined
  }

  test('the card tool with repo /other writes the card under the session .delegation/cards/other/, and its dry run names the detected gate', { options: BRIEFS }, async ($, on) => {
    const w = world(on, { files: otherFiles(), dirs: otherDirs(), store: { 'delegation.agentTypes': ['general-purpose'] } })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: CARD_TOOL, ...given } as never))
    const path = `${CARDS}/OPS-1-the-first-version.md`
    expect(w.files.get(path)).toContain('id: OPS-1\n')
    expect(w.files.get(path)).toContain(`repo: ${OTHER}\n`)
    expect(out).toContain(`wrote ${path}`)
    expect(out).toContain('repo: /other (config: none, gate: npm test)')
    expect(out).toContain(` gate=test repo=${OTHER} `)
    // the session's own board stays clean; the dry run runs no git and spawns nothing
    expect(asked(w, `${ROOT}/agents/tasks/`)).toEqual([])
    expect(w.files.get(`${SCRATCH}/briefs/OPS-1.brief.md`) ?? '').toContain(`repo=${OTHER}`)
    // the card tool reads /other's origin/main card folder and remote agent branches for the next id; nothing else
    expect(argvs(w).filter(a => a[0] === 'git' && a[3] !== 'rev-parse')).toEqual([
      ['git', '-C', OTHER, 'ls-tree', '--name-only', 'origin/main', 'agents/tasks/'],
      ['git', '-C', OTHER, 'for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/agent/'],
    ])
    expect(w.spawns).toHaveLength(0)
    // a second card takes the next id: ids do not collide with the session's own board
    const again = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: CARD_TOOL, ...given, title: 'Another thing' } as never))
    expect(again).toContain(`wrote ${CARDS}/OPS-2-another-thing.md`)
  })

  test('a repo with its own .chassis-delegation.json supplies the gate map and the card folder: the card goes there', { options: BRIEFS }, async ($, on) => {
    const w = world(on, {
      files: { ...otherFiles(), [`${OTHER}/.chassis-delegation.json`]: JSON.stringify({ gateMap: { build: 'npm run build', test: 'npm test' }, cardDir: 'docs/cards', domains: ['web'] }) },
      dirs: { ...otherDirs(), [`${OTHER}/docs/cards`]: ['README.md'] },
      store: { 'delegation.agentTypes': ['general-purpose'] },
    })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: CARD_TOOL, ...given, gate: 'build' } as never))
    expect(out).toContain('repo: /other (config: its own, gate: npm run build)')
    expect(asked(w, `${OTHER}/docs/cards/WEB-1`)).toHaveLength(1)
    expect(asked(w, CARDS)).toEqual([])
    expect(out).toContain(' gate=build repo=/other ')
    // its domains name the branch it may be cut on
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: CARD_TOOL, ...given, domain: 'ops' } as never))).toContain('domain ops is not one of web')
  })

  test('repo as a relative path, the session root, a folder that is no checkout: refused in one line, nothing written', { options: BRIEFS }, async ($, on) => {
    const w = world(on, { files: { ...otherFiles(), [`${CARDS}/${CARD_NAME}`]: CARD }, dirs: { ...otherDirs(), [CARDS]: [CARD_NAME], [ROOT]: [], [`${ROOT}/.git`]: [], '/plain': [] } })
    await $.session.start(sessionStart)
    const before = w.files.size
    const rel = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: CARD_TOOL, ...given, repo: '../other' } as never))
    expect(rel).toBe('card refused: repo ../other is not an absolute path; give the folder of a git checkout, e.g. /Users/you/other (or worktree, here, none)')
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: CARD_TOOL, ...given, repo: 'other' } as never))).toContain('is not an absolute path')
    const same = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: CARD_TOOL, ...given, repo: ROOT } as never))
    expect(same).toBe(`card refused: repo ${ROOT} is the session's own repo; leave repo unset to delegate here`)
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: CARD_TOOL, ...given, repo: `${ROOT}/` } as never))).toContain("is the session's own repo")
    const plain = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: CARD_TOOL, ...given, repo: '/plain' } as never))
    expect(plain).toBe('card refused: repo /plain is not a git checkout (no .git in it)')
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: CARD_TOOL, ...given, repo: '/nowhere' } as never))).toContain('is not a git checkout')
    expect(w.files.size).toBe(before)
    // dispatch says the same, and runs nothing
    for (const [repo, why] of [['../other', 'is not an absolute path'], [ROOT, "is the session's own repo"], ['/plain', 'is not a git checkout']] as const) {
      const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: DISPATCH, task: 'T-1', repo } as never))
      expect(text).toContain(`refused repo ${repo}`)
      expect(text).toContain(why)
    }
    const viaCommand = await $.command.run(commandInput('T-1 --repo ../other'))
    expect(String(viaCommand.text)).toContain('refused repo ../other')
    expect(argvs(w).filter(a => a[0] === 'git' && a[3] !== 'rev-parse')).toEqual([])
    expect(w.spawns).toHaveLength(0)
  })

  test('dispatch with repo /other fetches in /other, cuts /other-T-1 from its origin/main, and the spawn block names the brief', { options: BRIEFS }, async ($, on) => {
    const w = world(on, { files: { ...otherFiles(), [`${CARDS}/${CARD_NAME}`]: CARD }, dirs: { ...otherDirs(), [CARDS]: [CARD_NAME] }, run: otherRun, store: { 'delegation.agentTypes': ['general-purpose', 'ops'] } })
    await $.session.start(sessionStart)
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: DISPATCH, task: 'T-1', repo: OTHER } as never))
    expect(argvs(w).filter(a => a[0] === 'git')).toEqual([
      ['git', '-C', OTHER, 'fetch', '-q', 'origin', 'main'],
      ['git', '-C', OTHER, 'worktree', 'add', '-q', '-b', BRANCH, WT, 'origin/main'],
      ['git', '-C', OTHER, 'ls-tree', '--name-only', 'origin/main', 'agents/tasks/'],
      ['git', '-C', OTHER, 'rev-parse', 'origin/main'],
    ])
    expect(w.runs.every(r => r.cwd === undefined || r.cwd === OTHER || r.cwd === ROOT)).toBe(true)
    const header = (w.files.get(BRIEF) ?? '').split('\n')[0] ?? ''
    expect(header).toContain(` gate=test repo=${OTHER} `)
    expect(w.files.get(BRIEF)).toContain(`Work in ${WT} on ${BRANCH}; card ${CARDS}/${CARD_NAME}.`)
    expect(text).toContain(`3. worktree ${WT} on ${BRANCH} from origin/main`)
    expect(spawnCallOf(text)).toMatchObject({ prompt: `Your brief is the file ${BRIEF}. Read it whole, then follow it exactly.` })
    expect(w.spawns).toHaveLength(0)
  })

  test('the card the card tool wrote dispatches by its id alone (dispatch: true, then the dispatch tool with no repo)', { options: BRIEFS }, async ($, on) => {
    const w = world(on, { files: otherFiles(), dirs: otherDirs(), run: otherRun, store: { 'delegation.agentTypes': ['general-purpose', 'ops'] } })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: CARD_TOOL, ...given, dispatch: true } as never))
    expect(argvs(w).filter(a => a[0] === 'git' && a[3] !== 'rev-parse').map(a => a.slice(0, 5))).toEqual([
      ['git', '-C', OTHER, 'ls-tree', '--name-only'],
      ['git', '-C', OTHER, 'for-each-ref', '--format=%(refname:short)'],
      ['git', '-C', OTHER, 'fetch', '-q'],
      ['git', '-C', OTHER, 'worktree', 'add'],
      ['git', '-C', OTHER, 'ls-tree', '--name-only'],
    ])
    expect(spawnCallOf(out)).toMatchObject({ description: 'OPS-1 standard sonnet' })
    // the same task again, named by id only: the card is found where the tool wrote it, in /other's worktree
    const again = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: DISPATCH, task: 'OPS-1', dryRun: true } as never))
    expect(again).toContain(` gate=test repo=${OTHER} `)
  })

  test('a hand-back from that worker is verified in /other-T-1 against /other origin/main and its gate; the records stay the session\'s', { options: { ...BRIEFS, verdictVerbosity: 'full' } }, async ($, on) => {
    const w = world(on, { files: { ...otherFiles(), [`${CARDS}/${CARD_NAME}`]: CARD }, dirs: { ...otherDirs(), [CARDS]: [CARD_NAME], [WT]: [] }, run: otherRun, agentId: 'agent-4', listAgents: true, store: { 'delegation.agentTypes': ['general-purpose', 'ops'] } })
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: DISPATCH, task: 'T-1', repo: OTHER } as never))
    await brainSpawn($, out)
    expect(w.spawns[0]).toMatchObject({ cwd: WT })
    // the mod's running list names the repo beside the task
    const section = (await $.prompt.compose(composeInput(['Agent']))).sections.at(-1)?.text ?? ''
    expect(section).toContain('running: T-1 [other]')
    const before = w.runs.length
    const REPORT = `[[report v=1 task=T-1 subtask=main branch=${BRANCH} pr=none sha=${HEAD} gate=pass red=none files=src/a.ts]]`
    await $.turn.complete(turnInput('agent-4', `Done.\n${REPORT}`))
    const verifying = w.runs.slice(before).map(r => r.argv)
    // every git read of the verify is in the worktree; the merged check asks /other's origin/main; the session root's only read is the card listing the card route falls back to (MOD-533)
    expect(verifying.filter(a => a[0] === 'git').filter(a => a[2] !== WT && a[2] !== OTHER).map(a => a.slice(3, 5))).toEqual([['ls-tree', '--name-only']])
    expect(verifying.filter(a => a[0] === 'git' && a[2] === OTHER).map(a => a.slice(3, 5))).toEqual([['worktree', 'lock'], ['worktree', 'unlock'], ['merge-base', '--is-ancestor'], ['log', '--cherry-mark'], ['ls-tree', '--name-only']])
    expect(verifying.some(a => a[0] === 'git' && a.includes('origin/main'))).toBe(true)
    // the gate is /other's own detected gate, run in /other-T-1
    const gate = w.runs.slice(before).find(r => r.argv[0] === 'npm')
    expect(gate?.argv).toEqual(['npm', 'test'])
    expect(gate?.cwd).toBe(WT)
    const row = delivered(w)
    expect(row).toContain('chassis-delegation: verdict=consistent task=T-1 attempt=1/2')
    expect(row).toContain('claim files: held — files= matches the sha delta exactly')
    // the attempt record's root is that repo, under that repo's key (MOD-97); the ledger row goes to the session
    expect(records(w, 'T-1')).toEqual([])
    expect(records(w, `T-1@${OTHER}`)[0]).toMatchObject({ task: 'T-1', attempt: 1, verdict: 'consistent', root: OTHER })
    expect(w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').toContain('"task":"T-1"')
    expect(w.files.has(`${OTHER}/.delegation/ledger.jsonl`)).toBe(false)
  })

  test('the id alone finds a card on one of the session\'s boards for another repo when nothing remembered it, and the card\'s own repo: is the one used', { options: BRIEFS }, async ($, on) => {
    const w = world(on, { files: { ...otherFiles(), [`${CARDS}/${CARD_NAME}`]: CARD }, dirs: { ...otherDirs(), [CARDS]: [CARD_NAME], [`${ROOT}/.delegation/cards`]: ['other'], '/third': [], '/third/.git': [] }, run: otherRun, store: { 'delegation.agentTypes': ['general-purpose', 'ops'] } })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput('T-1'))).text)
    expect(out).toContain(`1. card ${CARDS}/${CARD_NAME} (status queued, domain ops)`)
    expect(out).toContain('repo: /other (config: none, gate: npm test)')
    expect(argvs(w).filter(a => a[0] === 'git').map(a => a.slice(0, 5))).toEqual([
      ['git', '-C', OTHER, 'fetch', '-q'],
      ['git', '-C', OTHER, 'worktree', 'add'],
      ['git', '-C', OTHER, 'ls-tree', '--name-only'],
      ['git', '-C', OTHER, 'rev-parse', 'origin/main'],
    ])
    // a dispatch that names another folder looks for the card on that folder's board, and says where
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: DISPATCH, task: 'T-1', repo: '/third', dryRun: true } as never))).toContain(`no card folder at ${ROOT}/.delegation/cards/third`)
  })

  test('--verify on a task for another repo judges /other-T-1 at the sha, with /other\'s gate, and spawns nothing', { options: { ...BRIEFS, verdictVerbosity: 'full' } }, async ($, on) => {
    const w = world(on, { files: { ...otherFiles(), [`${CARDS}/${CARD_NAME}`]: CARD }, dirs: { ...otherDirs(), [CARDS]: [CARD_NAME], [WT]: [] }, run: otherRun, store: { 'delegation.agentTypes': ['general-purpose', 'ops'] } })
    await $.session.start(sessionStart)
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: DISPATCH, task: 'T-1', repo: OTHER } as never)
    const before = w.runs.length
    const out = String((await $.command.run(commandInput(`T-1 --verify ${HEAD}`))).text)
    expect(out).toContain(`/dispatch T-1 --verify ${HEAD}: no spawn — the verifier ran on worktree ${WT} at ${HEAD.slice(0, 7)} (base origin/main)`)
    expect(out).toContain('chassis-delegation: verdict=consistent task=T-1 attempt=1 (verify, counted 0/2)')
    const after = w.runs.slice(before).map(r => r.argv)
    expect(after.filter(a => a[0] === 'git').filter(a => a[2] === ROOT)).toEqual([])
    expect(w.runs.slice(before).find(r => r.argv[0] === 'npm')?.cwd).toBe(WT)
    expect(w.spawns).toHaveLength(0)
    expect(records(w, `T-1@${OTHER}`).map(x => [x.attempt, x.kind, x.verdict, x.root])).toEqual([[1, 'verify', 'consistent', OTHER]])
  })

  test('the git guard refuses a commit or a push on /other main exactly as on the session root', async ($, on) => {
    const branchOf = (argv: string[]) => (argv[3] === 'rev-parse' && argv[4] === '--abbrev-ref' ? { exitCode: 0, stdout: argv[2] === OTHER ? 'main\n' : 'agent/ops/T-1\n' } : undefined)
    const w = world(on, { run: branchOf })
    const passed = () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never
    on('tool.call', { tool: 'Bash' }, passed)
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: `git -C ${OTHER} commit -m x` } as never)).deny).toBe('chassis-delegation: no commit on main; branch first (git checkout -b agent/<domain>/<id>)')
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: `cd ${OTHER} && git push` } as never)).deny).toContain('no push on main')
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: `git -C ${WT} commit -m x` } as never)).deny).toBeUndefined()
    expect((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: `git -C ${OTHER} push origin main` } as never)).deny).toContain('no push on main')
    expect(w.runs.length).toBeGreaterThan(0)
  })
})

describe('MOD-89 (#157, #159): the store stays under the host cap', () => {
  const DAY = 24 * 60 * 60 * 1000
  const status = { command: 'delegation', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never
  const spawnRec = (key: string, task: string, at: number, extra: Record<string, unknown> = {}) => ({ key, task, subtask: 'main', adhoc: false, attempt: 1, lineage: 1, tier: 'standard', alias: 'sonnet', budget: 2, purpose: 'build', description: task, subagentType: 'general-purpose', agentId: `ag-${key}`, at, ...extra })
  const attemptRec = (task: string, key: string, at: number, verdict: string) => [{ task, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict, at, toolUseId: key, agentId: `ag-${key}` }]

  test('session.start prunes a closed task older than 7 days through $.store.delete, keeps a running one as old and a fresh one, and says so once', async ($, on) => {
    const old = NOW - 8 * DAY
    const w = world(on, {
      store: {
        'delegation.tasks.T-OLD': attemptRec('T-OLD', 'k-old', old, 'consistent'),
        'delegation.spawn.k-old': spawnRec('k-old', 'T-OLD', old, { verdictAttempt: 1 }),
        'delegation.agent.ag-k-old': 'k-old',
        'delegation.tasks.T-RUN': attemptRec('T-RUN', 'k-run', old, 'consistent'),
        'delegation.spawn.k-run': spawnRec('k-run', 'T-RUN', old, { attempt: 2 }),
        'delegation.agent.ag-k-run': 'k-run',
        'delegation.tasks.T-NEW': attemptRec('T-NEW', 'k-new', NOW - DAY, 'consistent'),
        'delegation.recent.sess-0': [{ task: 'T-OLD', attempt: 1, verdict: 'consistent', line: 'x', at: old }],
      },
    })
    w.agents.push({ id: 'ag-k-run', type: 'general-purpose', description: 'T-RUN', status: 'running' })
    await $.session.start(sessionStart)
    // MOD-117: the seeded bare keys moved to this root's key at the start, and the prune walked those
    expect(w.store.has('delegation.tasks.T-OLD')).toBe(false)
    expect(w.store.has(`delegation.tasks.T-OLD@${ROOT}`)).toBe(false)
    expect(w.store.has('delegation.spawn.k-old')).toBe(false)
    expect(w.store.has('delegation.agent.ag-k-old')).toBe(false)
    expect(w.store.has('delegation.spawn.k-run')).toBe(true)
    expect(w.store.has(`delegation.tasks.T-RUN@${ROOT}`)).toBe(true)
    expect(w.store.has(`delegation.tasks.T-NEW@${ROOT}`)).toBe(true)
    expect(w.store.has('delegation.recent.sess-0')).toBe(true)
    const line = /store: pruned 3 records \(\d+\.\d\d MiB to \d+\.\d\d MiB of 4 MiB\)/
    expect(delivered(w)).toMatch(line)
    expect(w.debugLogs.some(l => line.test(l))).toBe(true)
    // nothing left to prune: a second start says nothing more
    const rows = w.appended.length
    await $.session.start(sessionStart)
    expect(w.appended.slice(rows).some(a => a.text.startsWith('store: pruned'))).toBe(false)
  })

  test('MOD-427: a store over the pressure line whose bytes belong to an open task ends the prune with that task\'s posted verdict text two hours old cut to its summary line, and the prune record holds the size after', async ($, on) => {
    const block = `first line of the verdict\n${'x'.repeat(3.7 * 1024 * 1024)}`
    const posted = `T-RUN@${ROOT}:1:1`
    const w = world(on, {
      store: {
        'delegation.spawn.k-run': spawnRec('k-run', 'T-RUN', NOW - 2 * 60 * 60 * 1000, { verdictBlock: block, verdictLine: 'first line of the verdict' }),
        'delegation.agent.ag-k-run': 'k-run',
        [`delegation.posted.${posted}`]: true,
        [`delegation.postedRow.${posted}`]: 'T-RUN consistent',
      },
    })
    w.agents.push({ id: 'ag-k-run', type: 'general-purpose', description: 'T-RUN', status: 'running' })
    await $.session.start(sessionStart)
    const rec = w.store.get('delegation.spawn.k-run') as Record<string, unknown>
    expect(rec.verdictSummary).toBe('first line of the verdict')
    expect('verdictBlock' in rec || 'verdictLine' in rec).toBe(false)
    expect(w.store.has(`delegation.postedRow.${posted}`)).toBe(false)
    const entries = [...w.store.entries()].filter(([k]) => k !== 'delegation.prune')
    const size = storeBytes(entries as StoreEntry[])
    const prune = w.store.get('delegation.prune') as { bytes: number }
    expect(prune.bytes).toBeLessThan(PRESSURE_BYTES)
    // the record is the size after the slimming (the migration marker and the prune record itself are written around it)
    expect(Math.abs(prune.bytes - size)).toBeLessThan(2000)
    expect(w.debugLogs.some(l => /1 posted verdicts cut to their summary line/.test(l))).toBe(true)
  })

  test('MOD-186: pruning a closed task\'s outside record empties the listing file it names, and only under .delegation/outside/', async ($, on) => {
    const old = NOW - 8 * DAY
    const file = `${ROOT}/.delegation/outside/T-OLD.json`
    const w = world(on, {
      files: { [file]: '[{"root":"/x","entries":[]}]', '/elsewhere/keep.json': 'keep' },
      store: {
        'delegation.tasks.T-OLD': attemptRec('T-OLD', 'k-old', old, 'consistent'),
        'delegation.spawn.k-old': spawnRec('k-old', 'T-OLD', old, { verdictAttempt: 1 }),
        'delegation.outside.T-OLD': { at: old, briefPath: '/b', file, files: 1 },
        'delegation.tasks.T-ODD': attemptRec('T-ODD', 'k-odd', old, 'consistent'),
        'delegation.spawn.k-odd': spawnRec('k-odd', 'T-ODD', old, { verdictAttempt: 1 }),
        'delegation.outside.T-ODD': { at: old, briefPath: '/b', file: '/elsewhere/keep.json', files: 1 },
      },
    })
    await $.session.start(sessionStart)
    expect([...w.store.keys()].some(k => k.startsWith('delegation.outside.'))).toBe(false)
    expect(w.files.get(file)).toBe('')
    expect(w.files.get('/elsewhere/keep.json')).toBe('keep')
  })

  test('a spawn record no longer keeps the prompt text', async ($, on) => {
    const w = world(on)
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-1 subtask=main purpose=build tier=standard]]\nDo it, at length.' }))
    const rec = w.store.get('delegation.spawn.toolu_01ABCDEFGH') as Record<string, unknown>
    expect(rec).toMatchObject({ task: 'T-1', description: 'task' })
    expect('prompt' in rec).toBe(false)
  })

  test('a refused $.store.set: the first makes a toast and one row, later ones count; /delegation shows the size and the count', async ($, on) => {
    const w = world(on, { skip: ['store.set'] })
    on('store.set', (_$, e) => {
      if (e.key.startsWith('delegation.spawn.')) return { deny: 'store over 4 MiB' } as never // the host refuses: the store would pass 4 MiB
      w.store.set(e.key, JSON.parse(JSON.stringify(e.value)))
      return { value: undefined } as never
    })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-1 subtask=main purpose=build tier=standard]]\nDo it.' }))
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-2 subtask=main purpose=build tier=standard]]\nDo it.', tool_use_id: 'toolu_02ABCDEFGH' }))
    const said = delivered(w).split('\n').filter(l => l.startsWith('store write failed: '))
    expect(said.length).toBe(1)
    expect(said[0]).toContain('store write failed: delegation.spawn.toolu_01ABCDEFGH (')
    expect(said[0]).toContain('store over 4 MiB')
    expect(said[0]).toContain('); new workers may have no verdict until the store is pruned')
    expect(w.toasts.filter(t => t.includes('store write failed: ')).length).toBe(1)
    const text = String((await $.command.run(status)).text)
    expect(text).toMatch(/^store: \d+\.\d\d MiB of 4 MiB$/m)
    expect(text).toContain('store: 2 writes refused this session (last delegation.spawn.toolu_02ABCDEFGH)')
  })

  test('MOD-429: a spawn record refused on a held lock is saved by the retry: the host refuses the first set with the lock text, accepts the second, and after the clock passes 200 ms the record is in the store with no row and no toast', async ($, on) => {
    const w = world(on, { skip: ['store.set'] })
    let spawnTries = 0
    on('store.set', (_$, e) => {
      if (e.key.startsWith('delegation.spawn.') && spawnTries++ === 0) return { deny: 'Lock file is already being held' } as never
      w.store.set(e.key, JSON.parse(JSON.stringify(e.value)))
      return { value: undefined } as never
    })
    await $.session.start(sessionStart)
    const spawned = $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-1 subtask=main purpose=build tier=standard]]\nDo it.' }))
    for (let i = 0; i < 3; i++) await w.clock.advance(250)
    await spawned
    expect(spawnTries).toBe(2)
    expect(w.store.get('delegation.spawn.toolu_01ABCDEFGH')).toBeDefined()
    expect(delivered(w).split('\n').filter(l => l.startsWith('store write failed: '))).toEqual([])
    expect(w.toasts.filter(t => t.includes('store write failed: ')).length).toBe(0)
  })

  test('/delegation shows the store size and no refused line when every write went in', async ($, on) => {
    world(on)
    await $.session.start(sessionStart)
    const text = String((await $.command.run(status)).text)
    expect(text).toMatch(/^store: \d+\.\d\d MiB of 4 MiB$/m)
    expect(text).not.toContain('writes refused')
  })
})

describe('MOD-92 (#168): concurrent agent.spawn events are decided one at a time, inside the budget, and an abort stops the decision', () => {
  const brief = (task: string, subtask = 'main') => `[[brief v=1 task=${task} subtask=${subtask} purpose=build tier=standard]]\nDo it.`
  const BRIEF_FILE = `${SCRATCH}/briefs/T-3.brief.md`
  const queueOf = (w: { state: Map<string, unknown> }) => (w.state.get('chassis-delegation.queue') ?? []) as Record<string, unknown>[]
  const workersOf = (w: { state: Map<string, unknown> }) => (w.state.get('chassis-delegation.workers') ?? []) as Record<string, unknown>[]

  test('three spawns in one message with two workers live and maxWorkers 2: each is decided once, queued in the order made', { options: { maxWorkers: 2 } }, async ($, on) => {
    const w = world(on, { listAgents: true, files: { [BRIEF_FILE]: brief('T-3') } })
    await $.agent.spawn(spawnInput({ prompt: brief('T-1'), tool_use_id: 'toolu_A0000001' }))
    await $.agent.spawn(spawnInput({ prompt: brief('T-2'), tool_use_id: 'toolu_B0000002' }))
    // the first names its brief file (one read more than the others): it is still decided first
    const res = await Promise.all([
      $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF_FILE}. Read it whole.`, tool_use_id: 'toolu_C0000003' })),
      $.agent.spawn(spawnInput({ prompt: brief('T-4'), tool_use_id: 'toolu_D0000004' })),
      $.agent.spawn(spawnInput({ prompt: brief('T-5'), tool_use_id: 'toolu_E0000005' })),
    ])
    expect(w.spawns).toHaveLength(2)
    expect(res.map(r => r.deny?.split(' — ')[0])).toEqual(['queued: T-3', 'queued: T-4', 'queued: T-5'])
    expect(queueOf(w).map(q => q.task)).toEqual(['T-3', 'T-4', 'T-5'])
    expect(res[2]?.deny).toContain('2 live: T-1, T-2; 3 queued: T-3, T-4, T-5')
  })

  test('three spawns at once with maxWorkers 2 and no worker live: the first two made start, the third queues; no record is lost and no attempt number is shared', { options: { maxWorkers: 2 } }, async ($, on) => {
    const w = world(on, { listAgents: true, files: { [BRIEF_FILE]: brief('T-3') } })
    const res = await Promise.all([
      $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF_FILE}. Read it whole.`, tool_use_id: 'toolu_C0000003' })),
      $.agent.spawn(spawnInput({ prompt: brief('T-3', 'b'), tool_use_id: 'toolu_D0000004' })),
      $.agent.spawn(spawnInput({ prompt: brief('T-5'), tool_use_id: 'toolu_E0000005' })),
    ])
    expect(res.map(r => r.deny === undefined)).toEqual([true, true, false])
    expect(res[2]?.deny).toMatch(/^queued: T-5 — /)
    expect(w.spawns).toHaveLength(2)
    // both subtasks of T-3 are on its record, attempt 1 each, each its own agent
    expect(records(w, 'T-3').map(r => [r.subtask, r.attempt, r.agentId])).toEqual([
      ['main', 1, res[0]?.agentId],
      ['b', 1, res[1]?.agentId],
    ])
    expect(res[0]?.agentId).not.toBe(res[1]?.agentId)
    expect(workersOf(w).map(x => [x.task, x.subtask, x.attempt])).toEqual([
      ['T-3', 'main', 1],
      ['T-3', 'b', 1],
    ])
    expect(queueOf(w).map(q => q.task)).toEqual(['T-5'])
  })

  test('the signal aborted mid-decision: the hook stops there; it starts nothing, records nothing, and the next spawn is decided at once', { plugins: [{ name: 'impatient', tier: 'prepend', register(on) {
    // a hook above that settles first: it gives up on the spawn after one (mock) second
    on('agent.spawn', ($, e, next) =>
      new Promise(resolve => {
        const late = $.clock.after(1000, () => resolve({ deny: 'impatient: gave up' }))
        next(e).then(
          r => (late.cancel(), resolve(r)),
          err => (late.cancel(), resolve({ deny: String(err) })),
        )
      }),
    )
  } }] }, async ($, on) => {
    let hold = true
    const w = world(on, { listAgents: true, skip: ['agent.list'] })
    // $.agent.list answers late while `hold`: the decision is in flight at its slot check
    on('agent.list', async () => {
      if (hold) await w.clock.sleep(20_000)
      return { value: w.agents.map(a => ({ ...a })) } as never
    })
    const first = $.agent.spawn(spawnInput({ prompt: brief('T-8'), tool_use_id: 'toolu_F0000008' }))
    await w.clock.settle()
    await w.clock.advance(1000)
    expect((await first).deny).toBe('impatient: gave up')
    hold = false
    // the aborted decision holds no slot, no lock and no turn: the next spawn of the task starts with no clock moved
    const second = $.agent.spawn(spawnInput({ prompt: brief('T-8'), tool_use_id: 'toolu_G0000009' }))
    await w.clock.settle()
    expect(w.spawns).toHaveLength(1)
    expect((await second).deny).toBeUndefined()
    // the late answer comes: the aborted decision does nothing with it
    await w.clock.advance(20_000)
    await w.clock.settle()
    expect(w.spawns).toHaveLength(1)
    expect(records(w, 'T-8').map(r => [r.attempt, r.toolUseId])).toEqual([[1, 'toolu_G0000009']])
  })
})

// MOD-171: /delegation merge prints each amend the brief carried
describe('MOD-171: merge lists the amends the brief carried', () => {
  const ID = 'MOD-1'
  const WT = `${ROOT}-${ID}`
  const CARD_NAME = `${ID}-a-thing.md`
  const HEAD = 'def5678def5678def5678def5678def5678def56'
  const CARD = ['---', `id: ${ID}`, 'title: The thing works', 'domain: mod', 'tier: standard', 'status: queued', 'scope: [hooks/register.ts]', 'gate: validate', '---', '## Why', '', 'Because.', '', '## Done when', '', '- The thing works.', ''].join('\n')
  const BRIEF_PATH = `${ROOT}/.delegation/briefs/${ID}.brief.md`
  const BRIEF = [`[[brief v=1 task=${ID} subtask=main purpose=build tier=standard model=sonnet scope=hooks/register.ts]]`, '', 'body', '[[amend v=1 scope+=docs/a.md reason=the doc needed a line]]', '[[amend v=1 scope+=tests/b.ts forbid-=tests/** reason=a test file]]', ''].join('\n')
  const PORCELAIN = [`worktree ${ROOT}`, 'HEAD 1111111111111111111111111111111111111111', 'branch refs/heads/main', '', `worktree ${WT}`, `HEAD ${HEAD}`, `branch refs/heads/agent/mod/${ID}`, ''].join('\n')
  const answers = (argv: string[]): RunAnswer | undefined => {
    const j = argv.join(' ')
    if (j === `git -C ${ROOT} worktree list --porcelain`) return { exitCode: 0, stdout: PORCELAIN }
    if (j === `git -C ${ROOT} check-ignore -q -- docs/cards/${CARD_NAME}`) return { exitCode: 1, stdout: '' }
    if (j === `git -C ${ROOT} rev-parse --abbrev-ref HEAD`) return { exitCode: 0, stdout: 'main\n' }
    if (j === `git -C ${ROOT} status --porcelain`) return { exitCode: 0, stdout: `?? docs/cards/${CARD_NAME}\n` }
    if (j === `git -C ${ROOT} remote get-url origin`) return { exitCode: 0, stdout: 'git@github.com:acme/acme-app.git\n' }
    if (j === `git -C ${WT} rev-parse HEAD`) return { exitCode: 0, stdout: `${HEAD}\n` }
    return undefined
  }
  const setup = (on: Parameters<typeof world>[0], brief?: string) =>
    world(on, {
      files: {
        [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: { validate: 'claude plugin validate {worktree}' }, domains: ['mod'], cardDir: 'docs/cards' }),
        [`${ROOT}/docs/cards/${CARD_NAME}`]: CARD,
        [`${ROOT}/.delegation/ledger.jsonl`]: JSON.stringify({ task: ID, subtask: 'main', attempt: 1, kind: 'spawn', verdict: 'consistent', sha: 'abc1234', next: 'accept' }) + '\n',
        ...(brief ? { [BRIEF_PATH]: brief } : {}),
      },
      dirs: { [`${ROOT}/docs/cards`]: [CARD_NAME] },
      store: { [`delegation.tasks.${ID}`]: [{ task: ID, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 60_000, sha: 'abc1234', root: ROOT, sessionId: 'sess-1' }] },
      run: answers,
    })
  const mergeIn = (args: string) => ({ command: 'delegation', args: `merge ${args}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never

  test('red: a brief with two amend blocks prints one line each, in order, before the success line; pr.md gains ## Amends', async ($, on) => {
    const w = setup(on, BRIEF)
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeIn(ID))).text)
    const lines = out.split('\n')
    const a = lines.findIndex(l => l.startsWith('amend: '))
    expect(a).toBeGreaterThanOrEqual(0)
    expect(lines[a]).toBe('amend: scope+=docs/a.md (the doc needed a line) — check these paths in the diff')
    expect(lines[a + 1]).toBe('amend: scope+=tests/b.ts forbid-=tests/** (a test file) — check these paths in the diff')
    expect(a).toBeLessThan(lines.findIndex(l => l.includes('rebased onto')))
    const pr = w.files.get(`${ROOT}/.delegation/${ID}/pr.md`) ?? ''
    const at = pr.indexOf('## Amends')
    expect(at).toBeGreaterThan(pr.indexOf('## Done when'))
    expect(at).toBeLessThan(pr.indexOf('## Verdict'))
    expect(pr).toContain('- scope+=docs/a.md (the doc needed a line)')
    expect(pr).toContain('- scope+=tests/b.ts forbid-=tests/** (a test file)')
  })

  test('a brief with no amends changes neither output', async ($, on) => {
    const w = setup(on, BRIEF.split('\n').filter(l => !l.startsWith('[[amend')).join('\n'))
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeIn(ID))).text)
    expect(out).not.toContain('amend:')
    expect(w.files.get(`${ROOT}/.delegation/${ID}/pr.md`) ?? '').not.toContain('## Amends')
  })

  test('--finish prints no amend line', async ($, on) => {
    setup(on, BRIEF)
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeIn(`${ID} --finish`))).text)
    expect(out).not.toContain('amend:')
  })
})

// MOD-248: the module maps that grew all session are bounded; the oldest-inserted entry goes first
describe('MOD-248: bounded module maps', () => {
  test('after 10x the cap of distinct ids each map holds at most its cap, newest kept', () => {
    expect(MAP_CAPS).toEqual({ handedBackPosted: 200, taskRepos: 200, offered: 200, handbacks: 200, gateTails: 200 })
    for (const name of ['handedBackPosted', 'offered'] as const) {
      const cap = MAP_CAPS[name]
      const s = new Set<string>()
      for (let i = 0; i < cap * 10; i++) addBounded(s, `k${i}`, cap)
      expect(s.size).toBeLessThanOrEqual(cap)
      expect(s.has(`k${cap * 10 - 1}`)).toBe(true)
      expect(s.has('k0')).toBe(false)
    }
    for (const name of ['taskRepos', 'handbacks', 'gateTails'] as const) {
      const cap = MAP_CAPS[name]
      const m = new Map<string, number>()
      for (let i = 0; i < cap * 10; i++) setBounded(m, `k${i}`, i, cap)
      expect(m.size).toBeLessThanOrEqual(cap)
      expect(m.get(`k${cap * 10 - 1}`)).toBe(cap * 10 - 1)
      expect(m.has('k0')).toBe(false)
    }
  })
})
