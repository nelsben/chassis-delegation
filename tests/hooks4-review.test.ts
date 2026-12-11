import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import type { TestBody } from 'claude-code/testing'
import { world, spawnInput, turnInput, usage, agentResult, sessionStart, commandInput, brainSpawn, spawnCallOf, workerCall, stepInput, ROOT, SCRATCH, type SpawnCall } from './harness'
import { records, delivered, resultText, nativeRun } from './hookskit'

describe('MOD-21: an optional reviewer stage after a consistent verdict', () => {
  type Tester = Parameters<TestBody>[0]
  type On = Parameters<TestBody>[1]
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=2-attempts report=chassis.report.v1]]'
  const REPORT = (sha: string) => `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${sha} gate=pass files=a/x.ts]]`
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const FULL = { verdictVerbosity: 'full', wakeOnVerdict: true, ...GM }
  const ON = { options: { review: 'on', ...FULL } }
  const ledgerOf = (w: { files: Map<string, string> }) => (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
  const kinds = (w: { store: Map<string, unknown> }, kind: string) => records(w, 'T-4').filter(r => r.kind === kind)
  const recentOf = (w: { store: Map<string, unknown> }) => (w.store.get('delegation.recent.sess-1') ?? []) as { owed?: string; line: string }[]
  const REVIEW_REFUTED = ['confirmed: a/x.ts gains the parser — a/x.ts:12', 'refuted: the gate passes — ran npx prettier --check a/x.ts, exit 1', '[[review v=1 task=T-4 confirmed=1 refuted=1 unverifiable=0]]'].join('\n')
  const REVIEW_CLEAN = ['confirmed: a/x.ts gains the parser — a/x.ts:12', 'confirmed: the README is untouched — git diff --stat', 'unverifiable: CI is green — no network here', '[[review v=1 task=T-4 confirmed=2 refuted=0 unverifiable=1]]'].join('\n')
  /** What reached the engine's own tool, past every hook of the mod (the Bash command as it would run). */
  let bottom: { tool: unknown; command?: unknown; agentId?: unknown }[] = []
  /** What the mod delivered after a mark: the appended rows, then the log lines. */
  const mark = (w: { appended: unknown[]; logs: string[] }) => ({ a: w.appended.length, l: w.logs.length })
  const since = (w: { appended: { text: string }[]; logs: string[] }, m: { a: number; l: number }) => [...w.appended.slice(m.a).map(x => x.text), ...w.logs.slice(m.l)].join('\n')
  const delegationText = async ($: Tester) => String((await $.command.run({ command: 'delegation', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)).text)

  // The worker hands back a consistent report (agent-4); a review spawn, when the brain makes it, is agent-2.
  const handBack = async ($: Tester, on: On, over: { header?: string; cwd?: string; dirs?: Record<string, string[]>; agentSays?: string; files?: Record<string, string> } = {}) => {
    const w = world(on, { files: { [BRIEF]: (over.header ?? HEADER) + '\nbody', ...over.files }, ...(over.dirs ? { dirs: over.dirs } : {}), run: nativeRun({ gate: 0 }), agentId: 'agent-4' })
    bottom = []
    // the engine's own tool, at the bottom; an Agent call goes on to a test's own hook
    ;(on as unknown as (n: string, h: unknown) => void)('tool.call', async (_$: unknown, e: { tool: unknown; command?: unknown; agentId?: unknown }, next: (x: unknown) => unknown) => {
      if (e.tool === 'Agent') return next(e)
      bottom.push({ tool: e.tool, command: e.command, agentId: e.agentId })
      return { result: 'ok' }
    })
    // a foreground Agent call: the reviewer's answer comes back in its result (hooks are registered before the first $ call)
    if (over.agentSays !== undefined) on('tool.call', { tool: 'Agent' }, () => agentResult(over.agentSays as string, 'agent-2'))
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.`, ...(over.cwd ? { cwd: over.cwd } : {}) }))
    await $.turn.complete(turnInput('agent-4', 'Added the parser. It reads a/x.ts and the gate passes.\n' + REPORT('1234abcd')))
    return w
  }
  const review = async ($: Tester, w: Parameters<typeof delivered>[0]) => brainSpawn($, delivered(w), { tool_use_id: 'toolu_REVIEW01' })
  const reviewed = async ($: Tester, on: On, text: string, header?: string) => {
    const w = await handBack($, on, header ? { header } : {})
    await review($, w)
    const m = mark(w)
    await $.turn.complete(turnInput('agent-2', text, usage('claude-haiku-4-5', 40_000, 2_000)))
    return { w, row: since(w, m) }
  }

  test('MOD-422: a brief with outdir= opens the output folder to the reviewer, read only', ON, async ($, on) => {
    const OUT = '/Users/someone/out/T-4'
    const w = await handBack($, on, { header: HEADER.replace(' report=', ` outdir=${OUT} report=`) })
    const call = spawnCallOf(delivered(w)) as SpawnCall
    expect(call.prompt).toContain(`the brief and the card's output folder ${OUT}.`)
    expect(call.prompt).toContain(`${OUT} is yours to read and never to write`)
  })

  test('MOD-422: a brief with no outdir= gives the reviewer the tree and the brief, as before', ON, async ($, on) => {
    const w2 = await handBack($, on)
    const call2 = spawnCallOf(delivered(w2)) as SpawnCall
    expect(call2.prompt).toContain(' and the brief.\nEdit nothing.')
    expect(call2.prompt).not.toContain('output folder')
  })

  test('review off in the repo file (MOD-166: the default is on): a consistent hand-back says next=accept and prints no spawn block', { options: FULL }, async ($, on) => {
    const w = await handBack($, on, { files: { [`${ROOT}/.chassis-delegation.json`]: '{"review":"off"}' } })
    expect(delivered(w)).toContain('chassis-delegation: verdict=consistent task=T-4 attempt=1/2 usd=~0.00 model=claude-sonnet-5-5 next=accept')
    expect(delivered(w)).not.toContain('spawn: Agent')
    expect(delivered(w)).not.toContain('review')
    expect(w.spawns).toHaveLength(1)
    expect(kinds(w, 'review')).toHaveLength(0)
    expect(await delegationText($)).not.toContain('review:') // MOD-271: the effort line says 'review medium' whatever the review option
  })

  test('MOD-426: the spawn block is stored once, in verdictSpawn, and dropped when the reviewer spawns', ON, async ($, on) => {
    const w = await handBack($, on)
    const spawns = () => [...w.store].filter(([k]) => k.startsWith('delegation.spawn.')).map(([, v]) => v as Record<string, unknown>)
    const worker = () => spawns().find(r => r.agentId === 'agent-4') as Record<string, unknown>
    expect(String(worker().verdictBlock)).not.toContain('[[review-of')
    expect(String(worker().verdictLine)).not.toContain('[[review-of')
    expect(String(worker().verdictSpawn)).toContain('[[review-of')
    const rows = [...w.store].filter(([k]) => k.startsWith('delegation.postedRow.')).map(([, v]) => String(v))
    expect(rows.length).toBeGreaterThan(0)
    for (const r of rows) expect(r).not.toContain('[[review-of')
    const answer = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__verdict', task: 'T-4', waitSeconds: 0 } as never))
    expect(answer).toContain('[[review-of v=1 task=T-4')
    expect(answer).toContain('Edit nothing.')
    await review($, w)
    expect(worker().verdictSpawn).toBe('')
  })

  test('review on: a consistent hand-back prints next=review and the reviewer spawn block, one tier below the worker', ON, async ($, on) => {
    const w = await handBack($, on)
    const row = delivered(w)
    expect(row).toContain('chassis-delegation: verdict=consistent task=T-4 attempt=1/2 usd=~0.00 model=claude-sonnet-5-5 next=review')
    expect(row).not.toContain('next=accept')
    const call = spawnCallOf(row) as SpawnCall
    expect(call.model).toBe('haiku')
    expect(call.subagent_type).toBe('general-purpose')
    expect(call.description).toBe('T-4 review economy haiku')
    expect(call.prompt.split('\n')[0]).toBe('[[review-of v=1 task=T-4 subtask=main attempt=1 worker=agent-4 sha=1234abcd]]')
    expect(call.prompt).toContain(`read the brief ${BRIEF}`)
    expect(call.prompt).toContain('Added the parser.')
    expect(call.prompt).toContain('Edit nothing.')
    // the brain is woken with the same text; the review is owed until it is made
    expect(w.submitted[0]?.text).toContain('next=review')
    expect(w.submitted[0]?.text).toContain('spawn: Agent')
    expect(ledgerOf(w).at(-1)).toMatchObject({ task: 'T-4', attempt: 1, verdict: 'consistent', next: 'review' })
    expect(recentOf(w).at(-1)?.owed).toBe('T-4: review')
  })

  test('the one-line row carries the block too, and /delegation says review is on', { options: { review: 'on', ...GM } }, async ($, on) => {
    const w = await handBack($, on)
    expect(delivered(w)).toContain('chassis-delegation: T-4 attempt 1/2 consistent · 🔵 sonnet')
    expect(delivered(w)).toContain('next=review')
    expect(spawnCallOf(delivered(w))?.model).toBe('haiku')
    expect(await delegationText($)).toContain('review: on')
  })

  test('on-frontier: a standard card is accepted as before', { options: { review: 'on-frontier', ...FULL } }, async ($, on) => {
    const w = await handBack($, on)
    expect(delivered(w)).toContain('next=accept')
    expect(delivered(w)).not.toContain('spawn: Agent')
  })

  test('on-frontier: a frontier card is reviewed, by a sonnet', { options: { review: 'on-frontier', ...FULL } }, async ($, on) => {
    const w = await handBack($, on, { header: HEADER.replace('tier=standard model=sonnet', 'tier=frontier model=opus') })
    expect(delivered(w)).toContain('next=review')
    expect(spawnCallOf(delivered(w))?.model).toBe('sonnet')
    expect(spawnCallOf(delivered(w))?.description).toBe('T-4 review standard sonnet')
  })

  test('the repo file sets the option: review on in .chassis-delegation.json', { options: { ...FULL } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody', [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ review: 'on' }) }, run: nativeRun({ gate: 0 }), agentId: 'agent-4' })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Added the parser.\n' + REPORT('1234abcd')))
    expect(delivered(w)).toContain('next=review')
  })

  test('review changes nothing for a refuted hand-back', ON, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: nativeRun({ gate: 1 }), agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', REPORT('1234abcd')))
    expect(delivered(w)).toContain('verdict=refuted')
    expect(delivered(w)).not.toContain('next=review')
    expect(delivered(w)).not.toContain('spawn: Agent')
  })

  test('the reviewer is recorded as an attempt of kind review, and it never counts against budget=', ON, async ($, on) => {
    const w = await handBack($, on)
    const r = await review($, w)
    expect(r.deny).toBeUndefined()
    expect(w.spawns[1]?.model).toBe('haiku')
    expect(w.notices.at(-1)).toBe('tier=economy → haiku (review) · effort medium')
    expect(kinds(w, 'review')).toEqual([
      expect.objectContaining({ task: 'T-4', subtask: 'main', attempt: 1, kind: 'review', lineage: 1, tier: 'economy', alias: 'haiku', source: 'review', verdict: 'pending', agentId: 'agent-2', toolUseId: 'toolu_REVIEW01', briefPath: BRIEF }),
    ])
    // budget=2-attempts: the worker has used one; the reviewer is not a second
    const again = await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.`, tool_use_id: 'toolu_02WORKER' }))
    expect(again.deny).toBeUndefined()
    expect(kinds(w, 'spawn').map(x => x.attempt)).toEqual([1, 2])
    // the budget really spent, the denial counts the worker attempts alone
    const third = await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.`, tool_use_id: 'toolu_03WORKER' }))
    expect(third.deny).toContain('budget exhausted for T-4 (2 attempts)')
  })

  test('the reviewer runs where the worker ran and steps at medium; the worker record is left as it was', ON, async ($, on) => {
    const wt = `${ROOT}-T-4`
    const w = await handBack($, on, { cwd: wt, dirs: { [wt]: [] } })
    await review($, w)
    expect(w.spawns[1]).toMatchObject({ cwd: wt })
    for await (const chunk of $.turn.step(stepInput('agent-2', 'xhigh'))) void chunk
    expect(w.steps.at(-1)).toEqual({ agentId: 'agent-2', effort: 'medium' }) // MOD-271
    expect(kinds(w, 'spawn')[0]?.effort).toBeUndefined()
    expect(kinds(w, 'review')[0]?.effort).toBeUndefined()
  })

  test('while the reviewer runs the task is pending, not a worker holding a slot, and the review is no longer owed', ON, async ($, on) => {
    const w = await handBack($, on)
    w.agents.push({ id: 'agent-4', type: 'general-purpose', description: 'T-4', status: 'completed' })
    await review($, w)
    w.agents.push({ id: 'agent-2', type: 'general-purpose', description: 'T-4 review economy haiku', status: 'running' })
    const state = await delegationText($)
    expect(state).toContain('pending verdict: T-4 agent agent-2')
    expect(state).not.toContain('running: T-4')
    expect(state).not.toContain('owed: T-4: review')
  })

  test('/dispatch T-4 --verify <sha> is reviewed like a hand-back when its verdict is consistent', { options: { review: 'on', ...FULL } }, async ($, on) => {
    const wt = `${ROOT}-T-4`
    const card = '---\nid: T-4\ntitle: The thing\ndomain: frontend\ntier: standard\nstatus: queued\nscope: [a/**]\nforbid: [b/**]\nred_test: none\ngate: prettier\nbudget: 2-attempts\n---\n## Why\nA card.\n'
    const repo = nativeRun({ gate: 0 })
    const w = world(on, {
      files: { [`${ROOT}/.delegation/briefs/T-4.brief.md`]: HEADER + '\nbody', [`${ROOT}/agents/tasks/T-4-the-thing.md`]: card },
      dirs: { [wt]: [], [`${ROOT}/agents/tasks`]: ['T-4-the-thing.md'] },
      run: argv => (argv[3] === 'diff' && !argv.includes('--name-status') ? { exitCode: 0, stdout: 'a/x.ts\n' } : repo(argv)),
    })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(commandInput('T-4 --verify 1234abcd'))).text)
    expect(out).toContain('verdict=consistent task=T-4 attempt=1 (verify, counted 0/2)')
    expect(out).toContain('next=review')
    const call = spawnCallOf(out) as SpawnCall
    expect(call.model).toBe('haiku')
    expect(call.prompt.split('\n')[0]).toBe('[[review-of v=1 task=T-4 subtask=main attempt=1 sha=1234abcd handback=report-only]]')
    expect(w.spawns).toHaveLength(0)
  })

  test('MOD-424: a by-hand verify at another sha after a refuted review is a re-check: the prompt lists the refuted rows, not the whole card', ON, async ($, on) => {
    const wt = `${ROOT}-T-4`
    const card = '---\nid: T-4\ntitle: The thing\ndomain: frontend\ntier: standard\nstatus: queued\nscope: [a/**]\nforbid: [b/**]\nred_test: none\ngate: prettier\nbudget: 2-attempts\n---\n## Why\nA card.\n'
    const repo = nativeRun({ gate: 0 })
    const w = world(on, {
      files: { [`${ROOT}/.delegation/briefs/T-4.brief.md`]: HEADER + '\nbody', [`${ROOT}/agents/tasks/T-4-the-thing.md`]: card },
      dirs: { [wt]: [], [`${ROOT}/agents/tasks`]: ['T-4-the-thing.md'] },
      run: argv => (argv[3] === 'diff' && !argv.includes('--name-status') ? { exitCode: 0, stdout: 'a/x.ts\n' } : repo(argv)),
    })
    await $.session.start(sessionStart)
    // the first review: a verify at 1234abcd, its reviewer refutes a row
    const first = String((await $.command.run(commandInput('T-4 --verify 1234abcd'))).text)
    await brainSpawn($, first, { tool_use_id: 'toolu_REVIEW01' })
    // a by-hand verify makes no worker spawn, so the reviewer is the first spawn: agent-1
    await $.turn.complete(turnInput('agent-1', REVIEW_REFUTED, usage('claude-haiku-4-5', 40_000, 2_000)))
    // the by-hand verify at 5678efab: the review after the refuted one
    const second = String((await $.command.run(commandInput('T-4 --verify 5678efab'))).text)
    expect(second).toContain('next=review')
    const call = spawnCallOf(second) as SpawnCall
    expect(call.prompt.split('\n')[0]).toMatch(/handback=report-only recheck=1\]\]$/)
    expect(call.prompt).toContain('Refuted before:')
    expect(call.prompt).toContain('refuted: the gate passes — ran npx prettier --check a/x.ts, exit 1')
    expect(call.prompt).not.toContain('Take each Done-when statement of the card as one claim')
    expect(w.spawns).toHaveLength(1) // the first reviewer only: the second verify spawns nothing
  })

  test('a review template the mod cannot read: next=accept with the reason (a review never blocks on its own failure)', { options: { review: 'on', ...FULL } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, run: nativeRun({ gate: 0 }), agentId: 'agent-4', noReviewTemplate: true })
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', 'Added the parser.\n' + REPORT('1234abcd')))
    expect(delivered(w)).toContain('next=accept')
    expect(delivered(w)).toContain('note: review not run — the review template could not be read')
    expect(delivered(w)).not.toContain('spawn: Agent')
    expect(recentOf(w).at(-1)?.owed).toBeUndefined()
  })

  describe('the reviewer never edits', () => {
    const tool = async ($: Tester, w: Parameters<typeof workerCall>[1], agentId: string, input: Record<string, unknown>) => {
      const out = await workerCall($ as never, w, agentId, input)
      return out.seen ? out.result.deny : 'unseen'
    }

    test('Edit, Write, MultiEdit and NotebookEdit are refused with one line saying a reviewer never edits', ON, async ($, on) => {
      const w = await handBack($, on)
      await review($, w)
      for (const input of [
        { tool: 'Edit', file_path: `${ROOT}/a/x.ts`, old_string: 'a', new_string: 'b' },
        { tool: 'Write', file_path: `${ROOT}/a/x.ts`, content: 'x' },
        { tool: 'MultiEdit', file_path: `${ROOT}/a/x.ts`, edits: [] },
        { tool: 'NotebookEdit', notebook_path: `${ROOT}/a/n.ipynb`, new_source: 'x' },
        { tool: 'Write', file_path: '/tmp/notes.md', content: 'x' },
      ]) {
        const deny = await tool($, w, 'agent-2', input)
        expect(deny).toContain('a reviewer never edits')
        expect(deny).toContain('T-4')
        expect(deny?.includes('\n')).toBe(false)
      }
      expect(bottom.filter(b => b.agentId === 'agent-2')).toEqual([])
    })

    test('a Bash command the delegateOnly lexer counts as a write is refused: a redirection, sed -i, tee, cp, a commit; reads run', ON, async ($, on) => {
      const w = await handBack($, on)
      await review($, w)
      for (const command of ['echo x > a/x.ts', "sed -i 's/a/b/' a/x.ts", 'cat a/x.ts | tee a/y.ts', 'cp a/x.ts a/z.ts', 'git commit -am fix', 'git diff HEAD~1 && echo done >> notes.txt']) {
        expect(await tool($, w, 'agent-2', { tool: 'Bash', command })).toContain('a reviewer never edits')
      }
      for (const command of ['git diff HEAD~1 -- a/x.ts', 'git show 1234abcd:a/x.ts', 'cat a/x.ts', 'grep -n parser a/x.ts', 'git log --oneline -3 2>/dev/null']) {
        expect(await tool($, w, 'agent-2', { tool: 'Bash', command })).toBeUndefined()
      }
      expect(await tool($, w, 'agent-2', { tool: 'Read', file_path: `${ROOT}/a/x.ts` })).toBeUndefined()
      // the hand-back itself is never refused
      expect(await tool($, w, 'agent-2', { tool: 'SubagentHandback', message: REVIEW_CLEAN })).toBeUndefined()
    })

    test('a reviewer in the worker worktree: a write there is refused too, not only one in the session root', ON, async ($, on) => {
      const wt = `${ROOT}-T-4`
      const w = await handBack($, on, { cwd: wt, dirs: { [wt]: [] } })
      await review($, w)
      expect(await tool($, w, 'agent-2', { tool: 'Bash', command: `echo x > ${wt}/a/x.ts` })).toContain('a reviewer never edits')
      expect(await tool($, w, 'agent-2', { tool: 'Bash', command: `cd ${wt} && echo x > a/x.ts` })).toContain('a reviewer never edits')
      expect(await tool($, w, 'agent-2', { tool: 'Bash', command: `git -C ${wt} commit -m x` })).toContain('a reviewer never edits')
      expect(await tool($, w, 'agent-2', { tool: 'Bash', command: `git -C ${wt} diff HEAD~1` })).toBeUndefined()
    })

    test('MOD-539: a reviewer\'s Bash write outside the temporary folder is refused with one outside line; a temporary-folder write, a read and a commit-free git read run; a worker is not refused by it', ON, async ($, on) => {
      const w = await handBack($, on)
      await review($, w)
      const deny = await tool($, w, 'agent-2', { tool: 'Bash', command: 'echo x > /elsewhere/notes.txt' })
      expect(deny).toContain('outside the temporary folder')
      expect(deny).toContain('/elsewhere/notes.txt')
      expect(deny).toContain('T-4')
      expect(deny?.includes('\n')).toBe(false)
      for (const command of ['git log --oneline -3 2>/dev/null', 'git show 1234abcd:a/x.ts > /tmp/x.txt', 'echo x > $TMPDIR/x.txt', 'f=$(mktemp); git diff > "$f"']) {
        expect(await tool($, w, 'agent-2', { tool: 'Bash', command })).toBeUndefined()
      }
      expect(await tool($, w, 'agent-4', { tool: 'Bash', command: 'echo x > /elsewhere/notes.txt' })).toBeUndefined()
    })

    test('the worker and the brain keep their tools: only the reviewer is held', ON, async ($, on) => {
      const w = await handBack($, on)
      await review($, w)
      expect(await tool($, w, 'agent-4', { tool: 'Write', file_path: `${ROOT}/a/x.ts`, content: 'x' })).toBeUndefined()
      expect(await tool($, w, 'agent-4', { tool: 'Bash', command: 'echo x > a/x.ts' })).toBeUndefined()
      expect(((await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Write', file_path: `${ROOT}/a/x.ts`, content: 'x' } as never)) as { deny?: string }).deny).toBeUndefined()
    })

    test('the reviewer is not given the worker identity in its Bash environment; a worker still is', ON, async ($, on) => {
      const w = await handBack($, on)
      await review($, w)
      await workerCall($ as never, w, 'agent-2', { tool: 'Bash', command: 'git diff HEAD~1' })
      await workerCall($ as never, w, 'agent-4', { tool: 'Bash', command: 'git status' })
      expect(bottom.find(b => b.agentId === 'agent-2')?.command).toBe('git diff HEAD~1')
      expect(String(bottom.find(b => b.agentId === 'agent-4')?.command)).toContain('CHASSIS_SESSION_ID=T-4-a1')
    })
  })

  describe('the reviewer hands back', () => {
    test('refuted=0: next=accept with the confirmed and unverifiable counts; the record and the ledger carry them', ON, async ($, on) => {
      const { w, row } = await reviewed($, on, REVIEW_CLEAN)
      expect(row).toContain('chassis-delegation: review task=T-4 attempt=1/2')
      expect(row).toContain('confirmed=2 refuted=0 unverifiable=1')
      expect(row).toContain('next=accept')
      expect(row).toContain('review: 2 confirmed, 1 unverifiable')
      expect(row).not.toContain('next=resume')
      expect(kinds(w, 'review')[0]).toMatchObject({ verdict: 'reviewed', review: { confirmed: 2, refuted: 0, unverifiable: 1 } })
      expect(typeof kinds(w, 'review')[0]?.usd).toBe('number')
      expect(ledgerOf(w).at(-1)).toMatchObject({ task: 'T-4', kind: 'review', verdict: 'reviewed', review: { confirmed: 2, refuted: 0, unverifiable: 1 }, next: 'accept', agentId: 'agent-2' })
      expect(recentOf(w).at(-1)?.owed).toBeUndefined() // nothing is owed any more
      expect(w.submitted.at(-1)?.text).toContain('next=accept')
    })

    test('the one-line row reads: reviewed, the reviewer, its cost, the counts, next=accept', { options: { review: 'on', ...GM } }, async ($, on) => {
      const { row } = await reviewed($, on, REVIEW_CLEAN)
      expect(row).toMatch(/chassis-delegation: T-4 attempt 1\/2 reviewed · 🟢 haiku · ~?\$0\.\d\d · review: 2 confirmed, 1 unverifiable · next=accept/)
    })

    test('refuted=1: next=resume naming the worker, and the refuted row quoted (the confirmed ones are not)', ON, async ($, on) => {
      const { w, row } = await reviewed($, on, REVIEW_REFUTED)
      expect(row).toContain('confirmed=1 refuted=1 unverifiable=0')
      expect(row).toContain('next=resume agent=agent-4')
      expect(row).toContain('refuted: the gate passes — ran npx prettier --check a/x.ts, exit 1')
      expect(row).not.toContain('a/x.ts gains the parser')
      expect(row).not.toContain('next=accept')
      expect(kinds(w, 'review')[0]).toMatchObject({ verdict: 'reviewed', review: { confirmed: 1, refuted: 1, unverifiable: 0 } })
      expect(w.sent).toHaveLength(0) // a review refute always goes to the main assistant: advice only
      expect(recentOf(w).at(-1)?.owed).toBe('T-4: resume agent=agent-4')
    })

    test('the one-line row quotes the refuted row under it', { options: { review: 'on', ...GM } }, async ($, on) => {
      const { row } = await reviewed($, on, REVIEW_REFUTED)
      expect(row).toMatch(/chassis-delegation: T-4 attempt 1\/2 reviewed · 🟢 haiku · .*review: 1 confirmed, 1 refuted, 0 unverifiable · next=resume agent=agent-4\n/)
      expect(row).toContain('refuted: the gate passes — ran npx prettier --check a/x.ts, exit 1')
    })

    test('the brain sends the worker the refuted rows: that message is the worker\'s second attempt, and the reviewer did not spend it', ON, async ($, on) => {
      const { w } = await reviewed($, on, REVIEW_REFUTED)
      // budget=2-attempts: one worker attempt so far; counting the review it would be two and this would be refused
      const sent = (await $.session.send({ to: 'agent-4', text: 'refuted: the gate passes — ran npx prettier --check a/x.ts, exit 1', origin: { kind: 'model' } } as never)) as { isDelivered?: boolean; reason?: string }
      expect(sent.isDelivered).toBe(true)
      expect([...kinds(w, 'spawn'), ...kinds(w, 'resume')].map(r => [r.attempt, r.kind, r.lineage])).toEqual([[1, 'spawn', 1], [2, 'resume', 1]])
    })

    test('a review refute sends the worker nothing: the row carries the advice and the owed row, and no resume is recorded (MOD-550)', { options: { review: 'on', ...FULL } }, async ($, on) => {
      const { w, row } = await reviewed($, on, REVIEW_REFUTED)
      expect(row).toContain('next=resume agent=agent-4 — SendMessage it the refuted rows below')
      expect(row).not.toContain('resumed')
      expect(w.sent).toHaveLength(0)
      expect(recentOf(w).at(-1)?.owed).toBe('T-4: resume agent=agent-4')
      expect(kinds(w, 'resume')).toHaveLength(0)
    })

    test('a worker that hands back again is reviewed again: the second consistent verdict prints a new block for the new sha', { options: { review: 'on', ...FULL } }, async ($, on) => {
      const { w } = await reviewed($, on, REVIEW_REFUTED)
      // the main assistant sends the resume the row advises (the refuted rows)
      const sent = (await $.session.send({ to: 'agent-4', text: 'refuted: the gate passes — ran npx prettier --check a/x.ts, exit 1', origin: { kind: 'model' } } as never)) as { isDelivered?: boolean }
      expect(sent.isDelivered).toBe(true)
      await $.turn.complete(turnInput('agent-4', 'Fixed the gate. The prettier check on a/x.ts now passes.\n' + REPORT('5678abcd')))
      expect(delivered(w)).toContain('chassis-delegation: verdict=consistent task=T-4 attempt=2/2')
      expect(delivered(w)).toContain('[[review-of v=1 task=T-4 subtask=main attempt=2 worker=agent-4 sha=5678abcd]]')
    })

    test('refuted>0 with the budget spent: check by hand, not a resume the budget would refuse', { options: { review: 'on', ...FULL } }, async ($, on) => {
      const { w, row } = await reviewed($, on, REVIEW_REFUTED, HEADER.replace('budget=2-attempts', 'budget=1-attempts'))
      expect(row).toContain('next=check by hand')
      expect(row).toContain('budget')
      expect(row).toContain('refuted: the gate passes')
      expect(row).not.toContain('next=resume')
      expect(kinds(w, 'review')[0]).toMatchObject({ verdict: 'reviewed', review: { refuted: 1 } })
    })

    test('no review block: next=accept with `review: no review block` (the review never blocks on its own failure)', ON, async ($, on) => {
      const { w, row } = await reviewed($, on, 'Looks fine to me. confirmed: a/x.ts gains the parser — a/x.ts:12')
      expect(row).toContain('next=accept')
      expect(row).toContain('review: no review block')
      expect(kinds(w, 'review')[0]).toMatchObject({ verdict: 'reviewed' })
      expect(kinds(w, 'review')[0]?.review).toBeUndefined()
      expect(ledgerOf(w).at(-1)).toMatchObject({ kind: 'review', verdict: 'reviewed', next: 'accept' })
    })

    test('a malformed review block with no refuted row is no block', ON, async ($, on) => {
      const { row } = await reviewed($, on, 'confirmed: all of it — a:1\n[[review v=1 task=T-4 confirmed=2 refuted=lots unverifiable=0]]')
      expect(row).toContain('next=accept')
      expect(row).toContain('review: no review block')
      expect(row).not.toContain('next=resume')
    })

    const NO_LINE = 'confirmed: a/x.ts gains the parser — a/x.ts:12\nrefuted: the gate passes — ran npx prettier --check a/x.ts, exit 1'
    const ROWS_LINE = "no review line: the counts are read from the reviewer's rows"

    test('MOD-622: a refuted row and no review line is a refuting review, counts read from the rows', ON, async ($, on) => {
      const { w, row } = await reviewed($, on, NO_LINE)
      expect(row).toContain('next=resume agent=agent-4')
      expect(row).toContain('refuted: the gate passes')
      expect(row).toContain(ROWS_LINE)
      expect(row).not.toContain('next=accept')
      expect(row).not.toContain('no review block')
      expect(kinds(w, 'review')[0]).toMatchObject({ verdict: 'reviewed', review: { confirmed: 1, refuted: 1, unverifiable: 0 } })
    })

    test('MOD-622: the same with the budget spent says check by hand', { options: { review: 'on', ...FULL } }, async ($, on) => {
      const { row } = await reviewed($, on, NO_LINE, HEADER.replace('budget=2-attempts', 'budget=1-attempts'))
      expect(row).toContain('next=check by hand')
      expect(row).toContain(ROWS_LINE)
    })

    test('MOD-622: a malformed block with a refuted row is read from the rows', ON, async ($, on) => {
      const { row } = await reviewed($, on, 'refuted: all of it — a:1\n[[review v=1 task=T-4 confirmed=2 refuted=lots unverifiable=0]]')
      expect(row).toContain('next=resume agent=agent-4')
      expect(row).toContain(ROWS_LINE)
    })

    test('a foreground reviewer is judged from its Agent result, like a foreground worker', ON, async ($, on) => {
      const w = await handBack($, on, { agentSays: REVIEW_REFUTED })
      await review($, w)
      const r = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Agent', description: 'T-4 review economy haiku', prompt: 'x', tool_use_id: 'toolu_REVIEW01' } as never)
      const context = (r.context ?? []).join('\n')
      expect(context).toContain('chassis-delegation: review task=T-4 attempt=1/2')
      expect(context).toContain('next=resume agent=agent-4')
      expect(context).toContain('refuted: the gate passes')
      expect(kinds(w, 'review')[0]).toMatchObject({ verdict: 'reviewed', review: { refuted: 1 } })
    })

    test('one review is posted once: a second turn.complete does not post or ledger it again', ON, async ($, on) => {
      const { w } = await reviewed($, on, REVIEW_CLEAN)
      const rows = () => w.appended.flatMap(a => a.text.split('\n')).filter(l => l.startsWith('chassis-delegation: review task=T-4'))
      expect(rows()).toHaveLength(1)
      await $.turn.complete(turnInput('agent-2', REVIEW_CLEAN))
      expect(rows()).toHaveLength(1)
      expect(ledgerOf(w).filter(l => l.kind === 'review')).toHaveLength(1)
    })
  })
})
