import { expect, describe } from 'claude-code/testing'
import { test, world, spawnInput, turnInput, sessionStart, ROOT, NOW, type RunAnswer } from './harness'
import { records, MB } from './hookskit'

// MOD-557 (#826): /delegation setaside, and accept and setaside for a passed task whose record is only in the ledger.
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const sha = (n: number) => n.toString(16).padStart(40, 'a')
const delegationCmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
const judged = (task: string, over: Record<string, unknown> = {}) => ({ task, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', next: 'accept', at: NOW - 700_000, verdictAt: NOW - 600_000, sha: sha(1), baseSha: 'b'.repeat(40), root: ROOT, sessionId: 'ended-session', ...over })
const ledgerText = (rows: Record<string, unknown>[]) => rows.map(r => JSON.stringify(r)).join('\n') + '\n'
const ledgerOf = (w: { files: Map<string, string> }) => (w.files.get(LEDGER) ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>)
const acceptRows = (w: { files: Map<string, string> }) => ledgerOf(w).filter(r => r.kind === 'accept')
const notLanded = (argv: string[]): RunAnswer | undefined => {
  if (argv[0] !== 'git') return undefined
  const sub = argv.slice(3)
  if (sub[0] === 'merge-base' && sub[1] === '--is-ancestor') return { exitCode: 1, stdout: '' }
  if (sub[0] === 'log' && sub.includes('--cherry-mark')) return { exitCode: 0, stdout: '' }
  if (sub[0] === 'ls-tree') return { exitCode: 0, stdout: '' }
  if (sub[0] === 'show') return { exitCode: 128, stdout: '' }
  if (sub[0] === 'log' && sub.includes('--format=%H')) return { exitCode: 0, stdout: '' }
  return undefined
}
const run = async ($: { command: { run: (c: never) => Promise<{ text?: unknown }> } }, args: string) => String((await $.command.run(delegationCmd(args))).text)

describe('MOD-557: /delegation setaside and the ledger path', () => {
  // The store path: the T-4 hand-back of tests/hooks2-spend.test.ts (an owed attempt whose sha is not on origin/main)
  const BRIEF = `${ROOT}/.delegation/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const CARD_NAME = 'T-4-the-thing.md'
  const CARD = '---\nid: T-4\ntitle: The thing\ndomain: frontend\ntier: standard\nstatus: queued\nscope: [a/**]\nforbid: [b/**]\nred_test: none\ngate: prettier\nbudget: 3-attempts\n---\n## Why\nA card for the set-aside tests.\n'
  const WT = `${ROOT}-T-4`
  const BRANCH = 'agent/frontend/T-4'
  const HEAD = 'abcdef1' + '2'.repeat(33)
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const PROMPT = `Your brief is the file ${BRIEF}. Read it whole, then follow it exactly.`
  const worker = (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npx') return { exitCode: 1, stdout: 'a/x.ts: not formatted\n' }
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ''
    if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref') return { exitCode: 0, stdout: `${BRANCH}\n` }
    if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'rev-parse' && last === 'origin/main') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'rev-parse') return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'merge-base' && sub[1] === '--is-ancestor') return { exitCode: 1, stdout: '' }
    if (sub[0] === 'merge-base') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'diff') return { exitCode: 0, stdout: sub.includes('--name-status') ? 'M\ta/x.ts\n' : 'a/x.ts\n' }
    if (sub[0] === 'log') return { exitCode: 0, stdout: ['3', '4'].map(c => c.repeat(40)).join('\n') + '\n' }
    if (sub[0] === 'status') return { exitCode: 0, stdout: '' }
    return undefined
  }
  // MOD-558 (#829): the card is not git-ignored (the shared harness answers check-ignore with exit 0, ignored)
  const checkIgnore = (argv: string[]): boolean => argv[0] === 'git' && argv[3] === 'check-ignore'
  const notIgnored = (argv: string[]): RunAnswer | undefined => (checkIgnore(argv) ? { exitCode: 1, stdout: '' } : worker(argv))
  const CARD_PATH = `${ROOT}/agents/tasks/${CARD_NAME}`
  const CARD_REL = `agents/tasks/${CARD_NAME}`
  const owedAttempt = async ($: any, on: any, card = CARD, run = worker) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody', [`${ROOT}/agents/tasks/${CARD_NAME}`]: card }, dirs: { [WT]: [], [`${ROOT}/agents/tasks`]: [CARD_NAME] }, run, agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.'))
    await $.session.start(sessionStart)
    return w
  }

  test('(1) setaside with no reason: the refusal line, the record unchanged, no accept row', { options: { ...GM } }, async ($, on) => {
    const w = await owedAttempt($, on)
    const before = JSON.stringify(records(w, 'T-4'))
    expect(await run($, 'setaside')).toBe('usage: /delegation setaside <id> [<id>…] <reason>')
    expect(await run($, 'setaside T-4')).toBe('/delegation setaside: a reason is required; nothing changed')
    expect(JSON.stringify(records(w, 'T-4'))).toBe(before)
    expect(acceptRows(w)).toHaveLength(0)
  })

  test('(2) setaside with a reason: the record reads set-aside with the note, one ledger row, a second run says already retired', { options: { ...GM } }, async ($, on) => {
    const w = await owedAttempt($, on)
    const attempt = records(w, 'T-4').at(-1)?.attempt
    expect(await run($, 'setaside T-4 superseded by another card')).toBe(`set aside T-4 (attempt ${attempt}): superseded by another card; its owed row is retired; card ${CARD_REL} now reads set-aside`)
    expect(w.files.get(CARD_PATH)).toBe(CARD.replace('status: queued', 'status: set-aside'))
    expect(records(w, 'T-4').at(-1)).toMatchObject({ retired: 'set-aside', accepted: { note: 'superseded by another card' } })
    const rows = acceptRows(w)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ task: 'T-4', how: 'set-aside', note: 'superseded by another card' })
    expect(await run($, 'setaside T-4 again')).toBe('/delegation setaside: T-4 already retired (set-aside); nothing changed')
    expect(acceptRows(w)).toHaveLength(1)
  })

  test('(3) a passed task of an ended session with no store record: accept appends one row from the ledger, and waiting then says none', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: notLanded })
    await $.session.start(sessionStart)
    expect(await run($, 'accept T-1 fine')).toBe('accepted T-1 by hand (attempt 1, from the ledger): fine')
    const rows = acceptRows(w)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ task: 'T-1', subtask: 'main', attempt: 1, sha: sha(1), how: 'accepted' })
    expect('route' in (rows[0] as object)).toBe(false)
    expect('note' in (rows[0] as object)).toBe(false)
    expect(await run($, 'waiting')).toBe('waiting: none')
  })

  test('(4) the same ledger: setaside appends a set-aside row with the note', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: notLanded })
    await $.session.start(sessionStart)
    expect(await run($, 'setaside T-1 not wanted')).toBe('set aside T-1 (attempt 1, from the ledger): not wanted')
    const rows = acceptRows(w)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ task: 'T-1', how: 'set-aside', note: 'not wanted', sha: sha(1) })
    expect('route' in (rows[0] as object)).toBe(false)
    expect(await run($, 'waiting')).toBe('waiting: none')
  })

  test('(5) a task the ledger already closes: both commands say so and append nothing', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1'), { kind: 'accept', task: 'T-1', subtask: 'main', attempt: 1, how: 'accepted', at: NOW - 400_000 }]) }, run: notLanded })
    await $.session.start(sessionStart)
    expect(await run($, 'accept T-1')).toBe('/delegation accept: T-1 already closed in the ledger (accepted); nothing changed')
    expect(await run($, 'setaside T-1 why')).toBe('/delegation setaside: T-1 already closed in the ledger (accepted); nothing changed')
    expect(acceptRows(w)).toHaveLength(1)
  })

  test('(6) an unknown task: no attempts recorded', async ($, on) => {
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]) }, run: notLanded })
    await $.session.start(sessionStart)
    expect(await run($, 'setaside NOPE-9 x')).toBe('/delegation setaside: no attempts recorded for NOPE-9; nothing changed')
    expect(await run($, 'accept NOPE-9 x')).toBe('/delegation accept: no attempts recorded for NOPE-9; nothing changed')
    expect(acceptRows(w)).toHaveLength(0)
  })

  test('(7) accept --owed does not read the ledger: an owed row with no store record and a passed verdict in the ledger appends no accept row', { options: { ...GM } }, async ($, on) => {
    const w = await owedAttempt($, on)
    w.store.delete(`delegation.tasks.T-4@${ROOT}`)
    w.files.set(LEDGER, ledgerText([judged('T-4')]))
    expect(await run($, 'accept --owed')).toBe('/delegation accept --owed: retired 0 owed rows')
    expect(acceptRows(w)).toHaveLength(0)
  })
  test('(8) accept with the card not ignored: the card reads accepted, the answer is the id line and the commit line, and the mod runs no git add or commit', { options: { ...GM } }, async ($, on) => {
    const w = await owedAttempt($, on, CARD, notIgnored)
    const attempt = records(w, 'T-4').at(-1)?.attempt
    const from = w.runs.length
    expect(await run($, 'accept T-4 ok')).toBe(`accepted T-4 by hand (attempt ${attempt}): ok; its owed row is retired; card ${CARD_REL} now reads accepted\ncommit: git -C ${ROOT} add -- ${CARD_REL} && git -C ${ROOT} commit -m 'cards: T-4 accepted' -- ${CARD_REL}`)
    expect(w.files.get(CARD_PATH)).toBe(CARD.replace('status: queued', 'status: accepted'))
    const ran = w.runs.slice(from).map(r => r.argv)
    expect(ran.filter(a => a[0] === 'git' && (a.includes('add') || a.includes('commit')))).toEqual([])
    expect(ran.filter(checkIgnore)).toEqual([['git', '-C', ROOT, 'check-ignore', '-q', '--', CARD_REL]])
  })

  test('(9) a card that reads merged is left alone: the row is written and the answer is the one line of today', async ($, on) => {
    const merged = CARD.replace('T-4', 'T-1').replace('status: queued', 'status: merged')
    const path = `${ROOT}/agents/tasks/T-1-the-thing.md`
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]), [path]: merged }, dirs: { [`${ROOT}/agents/tasks`]: ['T-1-the-thing.md'] }, run: argv => (checkIgnore(argv) ? { exitCode: 1, stdout: '' } : notLanded(argv)) })
    await $.session.start(sessionStart)
    expect(await run($, 'accept T-1 ok')).toBe('accepted T-1 by hand (attempt 1, from the ledger): ok')
    expect(acceptRows(w)).toHaveLength(1)
    expect(w.files.get(path)).toBe(merged)
  })

  test('(10) accept --owed leaves the card file alone', { options: { ...GM } }, async ($, on) => {
    const w = await owedAttempt($, on, CARD, notIgnored)
    expect(await run($, 'accept --owed')).toBe('/delegation accept --owed: retired 1 owed row (T-4)')
    expect(w.files.get(CARD_PATH)).toBe(CARD)
  })

  test('(11) the ledger path: setaside writes status set-aside into the claimed card and prints the commit line', async ($, on) => {
    const card = CARD.replace('T-4', 'T-1').replace('status: queued', 'status: claimed')
    const path = `${ROOT}/agents/tasks/T-1-the-thing.md`
    const w = world(on, { files: { [LEDGER]: ledgerText([judged('T-1')]), [path]: card }, dirs: { [`${ROOT}/agents/tasks`]: ['T-1-the-thing.md'] }, run: argv => (checkIgnore(argv) ? { exitCode: 1, stdout: '' } : notLanded(argv)) })
    await $.session.start(sessionStart)
    const rel = 'agents/tasks/T-1-the-thing.md'
    expect(await run($, 'setaside T-1 not wanted')).toBe(`set aside T-1 (attempt 1, from the ledger): not wanted; card ${rel} now reads set-aside\ncommit: git -C ${ROOT} add -- ${rel} && git -C ${ROOT} commit -m 'cards: T-1 set-aside' -- ${rel}`)
    expect(w.files.get(path)).toBe(card.replace('status: claimed', 'status: set-aside'))
    expect(acceptRows(w)).toHaveLength(1)
  })
})

// MOD-575: accept releases the blocked cards that wait on the id; setaside leaves them blocked and names them.
describe('MOD-575: accept releases, setaside names the cards it leaves blocked', () => {
  const BRIEF = `${ROOT}/.delegation/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const WT = `${ROOT}-T-4`
  const BRANCH = 'agent/frontend/T-4'
  const HEAD = 'abcdef1' + '2'.repeat(33)
  const GM = { gateMap: '{"prettier":"npx prettier --check {files}"}' }
  const PROMPT = `Your brief is the file ${BRIEF}. Read it whole, then follow it exactly.`
  const T4 = '---\nid: T-4\ntitle: The thing\ndomain: frontend\ntier: standard\nstatus: queued\nscope: [a/**]\nforbid: [b/**]\nred_test: none\ngate: prettier\nbudget: 3-attempts\n---\n## Why\nA card for the set-aside tests.\n'
  const T5 = '---\nid: T-5\ntitle: Waits\ndomain: frontend\ntier: standard\nstatus: blocked\nblocked_by: [T-4]\nscope: [c/**]\nforbid: [b/**]\nred_test: none\ngate: prettier\nbudget: 3-attempts\n---\n## Why\nWaits on T-4.\n'
  const T4_PATH = `${ROOT}/agents/tasks/T-4-the-thing.md`
  const T5_PATH = `${ROOT}/agents/tasks/T-5-waits.md`
  const worker = (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npx') return { exitCode: 1, stdout: 'a/x.ts: not formatted\n' }
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    const last = sub[sub.length - 1] ?? ''
    if (sub[0] === 'check-ignore') return { exitCode: 1, stdout: '' }
    if (sub[0] === 'rev-parse' && sub[1] === '--abbrev-ref') return { exitCode: 0, stdout: `${BRANCH}\n` }
    if (sub[0] === 'rev-parse' && last.endsWith('^{commit}')) return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'rev-parse' && last === 'origin/main') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'rev-parse') return { exitCode: 0, stdout: `${HEAD}\n` }
    if (sub[0] === 'merge-base' && sub[1] === '--is-ancestor') return { exitCode: 1, stdout: '' }
    if (sub[0] === 'merge-base') return { exitCode: 0, stdout: `${MB}\n` }
    if (sub[0] === 'diff') return { exitCode: 0, stdout: sub.includes('--name-status') ? 'M\ta/x.ts\n' : 'a/x.ts\n' }
    if (sub[0] === 'log') return { exitCode: 0, stdout: ['3', '4'].map(c => c.repeat(40)).join('\n') + '\n' }
    if (sub[0] === 'status') return { exitCode: 0, stdout: '' }
    return undefined
  }
  const owedWithWaiting = async ($: any, on: any) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody', [T4_PATH]: T4, [T5_PATH]: T5 }, dirs: { [WT]: [], [`${ROOT}/agents/tasks`]: ['T-4-the-thing.md', 'T-5-waits.md'] }, run: worker, agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: WT }))
    await $.turn.complete(turnInput('agent-4', 'All done, the gate is green.'))
    await $.session.start(sessionStart)
    return w
  }

  test('(12) accept releases the card waiting on the id: its line follows the id line, before the commit line', { options: { ...GM } }, async ($, on) => {
    const w = await owedWithWaiting($, on)
    const lines = (await run($, 'accept T-4 ok')).split('\n')
    expect(lines[0]).toMatch(/^accepted T-4 by hand/)
    expect(lines[1]).toBe('released: T-5 (its last blocker T-4 accepted): dispatch task=T-5')
    expect(lines[2]).toMatch(/^commit: /)
    const t5 = w.files.get(T5_PATH) ?? ''
    expect(t5).toContain('\nstatus: queued\n')
    expect(t5).not.toContain('blocked_by')
  })

  test('(13) setaside names the card it leaves blocked, and changes no card but its own', { options: { ...GM } }, async ($, on) => {
    const w = await owedWithWaiting($, on)
    const lines = (await run($, 'setaside T-4 superseded')).split('\n')
    expect(lines[0]).toMatch(/^set aside T-4 /)
    expect(lines[1]).toBe('still blocked by T-4 (set aside): T-5')
    expect(w.files.get(T5_PATH)).toBe(T5)
  })

  test('(14) accept --owed does not release the card waiting on the id', { options: { ...GM } }, async ($, on) => {
    const w = await owedWithWaiting($, on)
    expect(await run($, 'accept --owed')).toBe('/delegation accept --owed: retired 1 owed row (T-4)')
    expect(w.files.get(T5_PATH)).toBe(T5)
  })
})
