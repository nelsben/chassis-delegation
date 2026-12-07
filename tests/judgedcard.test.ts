// MOD-536 (#767): the merge tool's prepare step writes `judged` (the full sha the last consistent verdict judged) and `patch`
// (that attempt's patch id, when recorded) into the merged card's frontmatter. Every git call here is answered by the harness.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, ROOT, NOW, type RunAnswer } from './harness'
import { readsMerged } from '../hooks/lib/mergecmd'

const ID = 'MOD-1'
const WT = `${ROOT}-${ID}`
const BRANCH = `agent/mod/${ID}`
const CARD_NAME = `${ID}-a-thing.md`
const REL = `docs/cards/${CARD_NAME}`
const CARD_PATH = `${ROOT}/${REL}`
const WT_CARD = `${WT}/${REL}`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const HEAD = 'def5678def5678def5678def5678def5678def56'
const SHORT = 'abc1234'
const FULL = 'abc1234def5678abc1234def5678abc1234def56'
const PATCH = '2222222222222222222222222222222222222222'
const GATES = {
  validate: 'claude plugin validate {worktree}',
  node: 'node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs',
  test: 'claude plugin test {worktree}',
}
const REPO_FILE = JSON.stringify({ gateMap: GATES, domains: ['mod'], cardDir: 'docs/cards' })
const CARD = ['---', `id: ${ID}`, 'title: The thing works', 'domain: mod', 'tier: standard', 'status: queued', 'scope: [hooks/register.ts]', 'gate: validate, node, test', '---', '## Why', '', 'Because.', '', '## Done when', '', '- The thing works.', ''].join('\n')
const RECORD = { task: ID, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 60_000, sha: SHORT, root: ROOT, sessionId: 'sess-1' }
const ROW = JSON.stringify({ task: ID, subtask: 'main', attempt: 1, kind: 'spawn', verdict: 'consistent', sha: SHORT, next: 'accept' }) + '\n'
const PORCELAIN = [`worktree ${ROOT}`, 'HEAD 1111111111111111111111111111111111111111', 'branch refs/heads/main', '', `worktree ${WT}`, `HEAD ${HEAD}`, `branch refs/heads/${BRANCH}`, ''].join('\n')

const is = (argv: string[], ...want: string[]) => argv.join(' ') === want.join(' ')
type Answers = (argv: string[]) => RunAnswer | undefined
const RESOLVE = ['git', '-C', WT, 'rev-parse', '--verify', '--quiet', `${SHORT}^{commit}`]
/** The happy world's answers, with the judged sha resolved to FULL unless the test answers that command itself. */
const happy = (over: Answers = () => undefined, ignored = false): Answers => argv => {
  const o = over(argv)
  if (o) return o
  if (is(argv, ...RESOLVE)) return { exitCode: 0, stdout: `${FULL}\n` }
  if (is(argv, 'git', '-C', ROOT, 'worktree', 'list', '--porcelain')) return { exitCode: 0, stdout: PORCELAIN }
  if (is(argv, 'git', '-C', ROOT, 'check-ignore', '-q', '--', REL)) return { exitCode: ignored ? 0 : 1, stdout: '' }
  if (ignored && argv[3] === 'add') return { exitCode: 1, stdout: '', stderr: `The following paths are ignored by one of your .gitignore files:\n${REL}` }
  if (is(argv, 'git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD')) return { exitCode: 0, stdout: 'main\n' }
  if (is(argv, 'git', '-C', ROOT, 'status', '--porcelain')) return { exitCode: 0, stdout: `?? ${REL}\n` }
  if (is(argv, 'git', '-C', ROOT, 'remote', 'get-url', 'origin')) return { exitCode: 0, stdout: 'git@github.com:acme/acme-app.git\n' }
  if (is(argv, 'git', '-C', WT, 'rev-parse', 'HEAD')) return { exitCode: 0, stdout: `${HEAD}\n` }
  return undefined
}
const setup = (record: Record<string, unknown> = RECORD) => ({
  files: { [`${ROOT}/.chassis-delegation.json`]: REPO_FILE, [CARD_PATH]: CARD, [LEDGER]: ROW },
  dirs: { [`${ROOT}/docs/cards`]: [CARD_NAME] },
  store: { [`delegation.tasks.${ID}`]: [record] },
})
const mergeCmd = (args: string) => ({ command: 'delegation', args: `merge ${args}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
const frontmatter = (text: string): string[] => {
  const lines = text.split('\n')
  return lines.slice(1, lines.indexOf('---', 1))
}
/** What the card is when no judged commit is named: the root card marked merged. */
const PLAIN = CARD.replace('status: queued', 'status: merged')

describe('MOD-536: a merged card names the commit that was judged', () => {
  test('red: after merge prepare the worktree card has status merged and a judged line with the 40-character sha the verdict judged', async ($, on) => {
    const w = world(on, { ...setup({ ...RECORD, patchId: PATCH }), run: happy() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).toContain(`card committed as merged (${REL})`)
    const merged = w.files.get(WT_CARD) ?? ''
    expect(readsMerged(merged)).toBe(true)
    const fm = frontmatter(merged)
    const at = fm.indexOf('status: merged')
    expect(at).toBeGreaterThan(-1)
    expect(fm[at + 1]).toBe(`judged: ${FULL}`)
    expect(fm[at + 2]).toBe(`patch: ${PATCH}`)
    expect(fm.filter(l => l.startsWith('judged:'))).toHaveLength(1)
    // the sha is resolved in the worktree directly before the fetch, and the landed sha is nowhere in the card
    const ran = w.runs.map(r => r.argv.join(' '))
    expect(ran.indexOf(RESOLVE.join(' '))).toBe(ran.indexOf(`git -C ${WT} fetch origin`) - 1)
    expect(merged).not.toContain(HEAD)
    expect(w.runs.find(r => r.argv.join(' ') === RESOLVE.join(' '))?.timeoutMs).toBe(15000)
  })

  test('with no patchId on the attempt record there is a judged line and no patch line', async ($, on) => {
    const w = world(on, { ...setup(), run: happy() })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    const merged = w.files.get(WT_CARD) ?? ''
    expect(frontmatter(merged)).toContain(`judged: ${FULL}`)
    expect(merged).not.toContain('patch:')
  })

  test('(a) a git-ignored card: the root card marked merged in place carries the same two lines', async ($, on) => {
    const w = world(on, { ...setup({ ...RECORD, patchId: PATCH }), run: happy(() => undefined, true) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).toContain('card kept local (git-ignored)')
    const root = w.files.get(CARD_PATH) ?? ''
    expect(readsMerged(root)).toBe(true)
    const fm = frontmatter(root)
    expect(fm[fm.indexOf('status: merged') + 1]).toBe(`judged: ${FULL}`)
    expect(fm[fm.indexOf('status: merged') + 2]).toBe(`patch: ${PATCH}`)
    expect(w.files.has(WT_CARD)).toBe(false)
  })

  describe('(b) a judged sha that does not resolve to a full sha', () => {
    const cases: [string, RunAnswer][] = [
      ['git exits non-zero', { exitCode: 1, stdout: '' }],
      ['git answers nothing', { exitCode: 0, stdout: '' }],
      ['git answers a short sha', { exitCode: 0, stdout: `${SHORT}\n` }],
    ]
    for (const [name, answer] of cases) {
      test(`${name}: the card is marked merged with neither line and the merge goes on`, async ($, on) => {
        const w = world(on, { ...setup({ ...RECORD, patchId: PATCH }), run: happy(argv => (is(argv, ...RESOLVE) ? answer : undefined)) })
        await $.session.start(sessionStart)
        const out = String((await $.command.run(mergeCmd(ID))).text)
        expect(out).toContain(`${ID}: rebased onto origin/main; card committed as merged (${REL}); gates green at ${HEAD.slice(0, 10)} (validate, node, test)`)
        const merged = w.files.get(WT_CARD) ?? ''
        expect(readsMerged(merged)).toBe(true)
        expect(merged).not.toContain('judged:')
        expect(merged).not.toContain('patch:')
        expect(merged.replace(/\n\n## Testing\n[\s\S]*$/, '\n')).toBe(PLAIN)
      })
    }
  })

  test('an attempt that is not consistent resolves nothing and writes neither line', async ($, on) => {
    const w = world(on, { ...setup({ ...RECORD, verdict: 'refuted', patchId: PATCH }), run: happy() })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    const ran = w.runs.map(r => r.argv.join(' '))
    expect(ran).not.toContain(RESOLVE.join(' '))
    const merged = w.files.get(WT_CARD) ?? ''
    expect(merged).not.toContain('judged:')
  })
})
