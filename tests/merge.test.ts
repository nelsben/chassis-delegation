// MOD-75: `/delegation merge <ID>` does the local half of the merge pipeline (rebase, the merged
// card, the gates) and prints the remote half as one block the brain runs verbatim; `--finish`
// cleans up after the PR lands. Every git call here is answered by the harness; nothing real runs.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, usage, sleepMs, ROOT, NOW, type RunAnswer } from './harness'
import { isRemoteArgv } from '../hooks/lib/allow'
import { cardDiff, labelIsMerged, markMerged, parseMergeArgs, prBody, readsMerged } from '../hooks/lib/mergecmd'
import { scopedId } from '../hooks/lib/taskkeys'

const ID = 'MOD-1'
const WT = `${ROOT}-${ID}`
const BRANCH = `agent/mod/${ID}`
const CARD_NAME = `${ID}-a-thing.md`
const CARD_PATH = `${ROOT}/docs/cards/${CARD_NAME}`
const WT_CARD = `${WT}/docs/cards/${CARD_NAME}`
const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
const HEAD = 'def5678def5678def5678def5678def5678def56'
const GATES = {
  validate: 'claude plugin validate {worktree}',
  node: 'node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs',
  test: 'claude plugin test {worktree}',
}
const REPO_FILE = JSON.stringify({ gateMap: GATES, domains: ['mod'], cardDir: 'docs/cards' })
const CARD = [
  '---',
  `id: ${ID}`,
  'title: The thing works',
  'domain: mod',
  'tier: standard',
  'status: queued',
  'scope: [hooks/register.ts]',
  'gate: validate, node, test',
  '---',
  '## Why',
  '',
  'Because.',
  '',
  '## Done when',
  '',
  '- The thing works.',
  '- A test holds it.',
  '',
].join('\n')
const RECORD = { task: ID, subtask: 'main', attempt: 1, kind: 'spawn', lineage: 1, tier: 'standard', alias: 'sonnet', verdict: 'consistent', at: NOW - 60_000, sha: 'abc1234', root: ROOT, sessionId: 'sess-1' }
const ledgerRow = (verdict: string, next: string) => JSON.stringify({ task: ID, subtask: 'main', attempt: 1, kind: 'spawn', verdict, sha: 'abc1234', next }) + '\n'
const PORCELAIN = [`worktree ${ROOT}`, 'HEAD 1111111111111111111111111111111111111111', 'branch refs/heads/main', '', `worktree ${WT}`, `HEAD ${HEAD}`, `branch refs/heads/${BRANCH}`, ''].join('\n')

const is = (argv: string[], ...want: string[]) => argv.join(' ') === want.join(' ')
type Answers = (argv: string[]) => RunAnswer | undefined
/** The happy world's answers: the worktree on its branch and clean, main on main with only the card untracked, origin on GitHub. */
const happy = (over: Answers = () => undefined): Answers => argv => {
  const o = over(argv)
  if (o) return o
  if (is(argv, 'git', '-C', ROOT, 'worktree', 'list', '--porcelain')) return { exitCode: 0, stdout: PORCELAIN }
  // MOD-86: a tracked card: git does not ignore the card path
  if (is(argv, 'git', '-C', ROOT, 'check-ignore', '-q', '--', `docs/cards/${CARD_NAME}`)) return { exitCode: 1, stdout: '' }
  if (is(argv, 'git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD')) return { exitCode: 0, stdout: 'main\n' }
  if (is(argv, 'git', '-C', ROOT, 'status', '--porcelain')) return { exitCode: 0, stdout: `?? docs/cards/${CARD_NAME}\n` }
  if (is(argv, 'git', '-C', ROOT, 'remote', 'get-url', 'origin')) return { exitCode: 0, stdout: 'git@github.com:acme/acme-app.git\n' }
  if (is(argv, 'git', '-C', WT, 'rev-parse', 'HEAD')) return { exitCode: 0, stdout: `${HEAD}\n` }
  return undefined
}
const files = (ledger = ledgerRow('consistent', 'accept')) => ({ [`${ROOT}/.git/config`]: '[remote "origin"]\n\turl = git@github.com:acme/acme-app.git\n', [`${ROOT}/.chassis-delegation.json`]: REPO_FILE, [CARD_PATH]: CARD, [LEDGER]: ledger })
const store = { [`delegation.tasks.${ID}`]: [RECORD] }
const dirs = { [`${ROOT}/docs/cards`]: [CARD_NAME] }
const mergeCmd = (args: string) => ({ command: 'delegation', args: `merge ${args}`, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
/** The fenced block after `remote:` in a merge answer, as lines. */
const blockOf = (text: string): string[] => (/```sh\n([\s\S]*?)\n```/.exec(text)?.[1] ?? '').split('\n').filter(Boolean)
/** MOD-542: the steps of prepare's one joined line (push, pr create, pr merge, delete), in order. */
const landParts = (text: string): string[] => (blockOf(text)[0] ?? '').split(' && ')

describe('MOD-75: /delegation merge <id>', () => {
  test('red: after a consistent verdict with a clean worktree, merge rebases, commits the merged card, runs the gates and prints the push block', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    // on main, merge was no subcommand: the answer was the usage line
    expect(out).not.toMatch(/^usage: \/delegation/)
    const ran = w.runs.map(r => r.argv.join(' '))
    expect(ran).toContain(`git -C ${WT} fetch origin`)
    expect(ran).toContain(`git -C ${WT} rebase origin/main`)
    expect(w.runs.find(r => r.argv.includes('commit'))?.argv).toContain(`cards: ${ID} merged`)
    expect(ran).toContain(`claude plugin validate ${WT}`)
    expect(ran).toContain('node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs')
    expect(ran).toContain(`claude plugin test ${WT}`)
    expect(landParts(out)[0]).toBe(`git -C ${WT} push -u origin ${BRANCH}`)
  })

  test('happy path: the exact argv sequence, the merged card, the gate log, pr.md and the printed block', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(w.runs.slice(from).map(r => r.argv)).toEqual([
      ['git', '-C', ROOT, 'worktree', 'list', '--porcelain'],
      ['git', '-C', WT, 'status', '--porcelain'],
      ['git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD'],
      ['git', '-C', ROOT, 'status', '--porcelain'],
      ['git', '-C', ROOT, 'check-ignore', '-q', '--', `docs/cards/${CARD_NAME}`],
      ['git', '-C', ROOT, 'remote', 'get-url', 'origin'],
      ['git', '-C', WT, 'rev-parse', '--verify', '--quiet', 'abc1234^{commit}'],
      ['git', '-C', WT, 'fetch', 'origin'],
      ['git', '-C', WT, 'rebase', 'origin/main'],
      ['git', '-C', WT, 'add', '--', `docs/cards/${CARD_NAME}`],
      ['git', '-C', WT, 'commit', '-q', '-m', `cards: ${ID} merged`, '-m', 'Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>'],
      ['git', '-C', WT, 'rev-parse', 'HEAD'],
      ['git', '-C', WT, 'diff', '--name-only', 'origin/main...HEAD'],
      ['claude', 'plugin', 'validate', WT],
      ['node', '--no-warnings', '--import', './tests/node/register.mjs', 'tests/node/run.mjs'],
      ['claude', 'plugin', 'test', WT],
      // MOD-407: the Testing section goes on the card in a second commit, after the gates
      ['git', '-C', WT, 'add', '--', `docs/cards/${CARD_NAME}`],
      ['git', '-C', WT, 'commit', '-q', '-m', `cards: ${ID} merged`, '-m', 'Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>'],
      ['git', '-C', WT, 'rev-parse', 'HEAD'],
      ['gh', 'repo', 'view', 'acme/acme-app', '--json', 'visibility,defaultBranchRef'],
    ])
    // every write and every gate ran in the worktree
    expect(w.runs.slice(from).filter(r => r.argv[0] !== 'git' && r.argv[0] !== 'gh').every(r => r.cwd === WT)).toBe(true)
    expect(blockOf(out)).toEqual([
      [
        `git -C ${WT} push -u origin ${BRANCH}`,
        `gh pr create --repo acme/acme-app --base main --head ${BRANCH} --title 'The thing works' --body-file ${ROOT}/.delegation/${ID}/pr.md`,
        `gh pr merge --repo acme/acme-app ${BRANCH} --rebase`,
        `git -C ${WT} push origin --delete ${BRANCH}`,
      ].join(' && '),
    ])
    expect(out).toContain(`${ID}: rebased onto origin/main; card committed as merged (docs/cards/${CARD_NAME}); gates green at ${HEAD.slice(0, 10)} (validate, node, test)`)
    // the worktree's card reads merged, the rest as the root card
    const merged = w.files.get(WT_CARD) ?? ''
    expect(readsMerged(merged)).toBe(true)
    // MOD-407: the card gains the Testing section; the rest is the root card
    expect(merged).toContain('## Testing\n\n- Planned: none\n- Red test: none\n- Gate validate: pass\n- Gate node: pass\n- Gate test: pass\n- Test files changed: none\n')
    expect(merged.replace(/\n\n## Testing\n[\s\S]*$/, '\n')).toBe(CARD.replace('status: queued', 'status: merged'))
    expect(w.files.get(`${ROOT}/.delegation/${ID}/testing.md`)).toBe(`## Testing\n\n${merged.split('## Testing\n\n')[1]}`)
    expect(w.files.has(`${ROOT}/.delegation/${ID}/red.txt`)).toBe(false)
    // the gate output and the PR body
    expect(w.files.get(`${ROOT}/.delegation/${ID}/merge-gates.txt`)).toContain('## node: node --no-warnings')
    const pr = w.files.get(`${ROOT}/.delegation/${ID}/pr.md`) ?? ''
    expect(pr).toContain('- [x] The thing works.')
    expect(pr).toContain('- [x] A test holds it.')
    expect(pr).toContain(`${ID} attempt 1: consistent at abc1234 · next=accept`)
    expect(pr).toContain('- validate (`claude plugin validate {worktree}`): pass')
    expect(pr.indexOf('## Gates')).toBeLessThan(pr.indexOf('## Testing\n\n- Planned: none'))
    expect(pr).toContain('- Gate node: pass\n')
    expect(pr.trimEnd().split('\n').at(-1)).toBe('🤖 Generated with [Claude Code](https://claude.com/claude-code)')
    expect(pr).not.toContain(ROOT)
    expect(pr).not.toMatch(/\/(Users|home)\//)
  })

  // MOD-236: the verifier recorded the tree each gate passed on; a rebase that moves only the card leaves that tree as it was
  const VERIFIED = 'a'.repeat(40)
  const treeRow = (gateTree: Record<string, string>) => JSON.stringify({ task: ID, subtask: 'main', attempt: 1, kind: 'spawn', verdict: 'consistent', sha: 'abc1234', next: 'accept', gateTree }) + '\n'
  const ALL = { validate: VERIFIED, node: VERIFIED, test: VERIFIED }
  const treeDiff = (out: string | undefined): Answers => argv => (argv.includes('diff-tree') ? (out === undefined ? { exitCode: 128, stdout: '' } : is(argv, 'git', '-C', WT, 'diff-tree', '-r', '--name-only', VERIFIED, 'HEAD^{tree}') ? { exitCode: 0, stdout: out } : undefined) : undefined)
  const VALIDATE = (): string => `claude plugin validate ${WT}`
  const NODE = 'node --no-warnings --import ./tests/node/register.mjs tests/node/run.mjs'
  const TEST = (): string => `claude plugin test ${WT}`

  test('MOD-542: prepare prints the lead line, a fence with exactly one line, and the then: line directly under the fence', async ($, on) => {
    world(on, { files: files(), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    const lines = out.split('\n')
    const open = lines.indexOf('```sh')
    expect(lines[open - 1]).toBe('remote: run this block as one call (the mod never pushes nor calls gh). If only its last step, the delete of the remote branch, fails, the merge is done: go on to finish.')
    expect(lines[open + 2]).toBe('```')
    expect(lines[open + 3]).toBe(`then: /delegation merge ${ID} --finish`)
    expect(lines).toHaveLength(open + 4)
    expect(blockOf(out)).toHaveLength(1)
    expect(blockOf(out)[0]).not.toContain('\n')
    expect(blockOf(out).some(l => l.includes('--finish'))).toBe(false)
  })

  test('MOD-236: a merge whose rebase changes nothing but the card file runs no gate process', async ($, on) => {
    const w = world(on, { files: files(treeRow(ALL)), dirs, store, run: happy(treeDiff(`docs/cards/${CARD_NAME}\n`)) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    const ran = w.runs.map(r => r.argv.join(' '))
    expect(ran).not.toContain(VALIDATE())
    expect(ran).not.toContain(NODE)
    expect(ran).not.toContain(TEST())
    for (const g of ['validate', 'node', 'test']) {
      const line = `${g}: gate reused (pass at verify on tree ${VERIFIED.slice(0, 10)}, not re-run)`
      expect(out).toContain(line)
      expect(w.files.get(`${ROOT}/.delegation/${ID}/merge-gates.txt`)).toContain(line)
    }
    expect(out).toContain('gates green')
    expect(landParts(out)[0]).toBe(`git -C ${WT} push -u origin ${BRANCH}`)
  })

  test('MOD-236: an empty tree diff (a git-ignored card, no card commit) is no change either', async ($, on) => {
    const w = world(on, { files: files(treeRow(ALL)), dirs, store, run: happy(treeDiff('')) })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    expect(w.runs.map(r => r.argv.join(' '))).not.toContain(TEST())
  })

  test('MOD-236: a merge after the base moved (any other path in the tree diff) runs every gate', async ($, on) => {
    const w = world(on, { files: files(treeRow(ALL)), dirs, store, run: happy(treeDiff(`docs/cards/${CARD_NAME}\nhooks/register.ts\n`)) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    const ran = w.runs.map(r => r.argv.join(' '))
    expect(ran).toContain(VALIDATE())
    expect(ran).toContain(NODE)
    expect(ran).toContain(TEST())
    expect(out).not.toContain('gate reused')
  })

  test('MOD-236: only the gates with a recorded tree are skipped', async ($, on) => {
    const w = world(on, { files: files(treeRow({ validate: VERIFIED })), dirs, store, run: happy(treeDiff('')) })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    const ran = w.runs.map(r => r.argv.join(' '))
    expect(ran).not.toContain(VALIDATE())
    expect(ran).toContain(NODE)
    expect(ran).toContain(TEST())
  })

  test('MOD-236: a tree diff that fails runs every gate', async ($, on) => {
    const w = world(on, { files: files(treeRow(ALL)), dirs, store, run: happy(treeDiff(undefined)) })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    expect(w.runs.map(r => r.argv.join(' '))).toContain(VALIDATE())
  })

  test('the merge tool is registered and answers as the command does (one function, two doors)', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    expect(w.tools).toContain('merge')
    const r = (await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__merge', task: ID } as never)) as { result?: unknown }
    expect(landParts(String(r.result))[0]).toBe(`git -C ${WT} push -u origin ${BRANCH}`)
  })

  test('refusal: the last verdict is not consistent/accept; nothing runs', async ($, on) => {
    const w = world(on, { files: files(ledgerRow('consistent', 'accept') + ledgerRow('refuted', 'resume')), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    const from = w.runs.length
    expect(String((await $.command.run(mergeCmd(ID))).text)).toBe(`${ID}: last verdict is refuted · next=resume; merge needs consistent/accept`)
    expect(w.runs.slice(from)).toHaveLength(0)
  })

  test('refusal: a dirty worktree names the dirty file; nothing is fetched', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: happy(argv => (is(argv, 'git', '-C', WT, 'status', '--porcelain') ? { exitCode: 0, stdout: ' M hooks/register.ts\n' } : undefined)) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).toBe(`${ID}: the worktree ${WT} is not clean: hooks/register.ts; commit or remove it first`)
    expect(w.runs.some(r => r.argv.includes('fetch'))).toBe(false)
  })

  test('refusal: the main checkout has tracked changes (an untracked root card is fine)', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: happy(argv => (is(argv, 'git', '-C', ROOT, 'status', '--porcelain') ? { exitCode: 0, stdout: ` M README.md\n?? docs/cards/${CARD_NAME}\n` } : undefined)) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).toBe(`${ID}: the main checkout ${ROOT} has tracked changes: README.md; commit or stash them first (untracked files are fine)`)
    expect(w.runs.some(r => r.argv.includes('fetch') || r.argv.includes('rebase'))).toBe(false)
  })

  // MOD-312: two branches each appended a bullet to the same file; the rebase stops with a diff3 block whose base section is empty
  const CONFLICTED = (base: string[]) => ['# Changelog', '', '<<<<<<< HEAD', '- upstream bullet', ...base, '=======', '- branch bullet', '>>>>>>> MOD-1', ''].join('\n')
  test('MOD-312: a rebase stop where both sides only added lines keeps both, continues, and says so', async ($, on) => {
    const w = world(on, {
      files: { ...files(), [`${WT}/CHANGELOG.md`]: CONFLICTED(['||||||| base']) },
      dirs,
      store,
      run: happy(argv => {
        if (is(argv, 'git', '-C', WT, 'rebase', 'origin/main')) return { exitCode: 1, stdout: '', stderr: 'CONFLICT (content): Merge conflict in CHANGELOG.md' }
        if (is(argv, 'git', '-C', WT, 'status', '--porcelain') && w.runs.some(r => r.argv.includes('rebase')) && !w.runs.some(r => r.argv.includes('--continue'))) return { exitCode: 0, stdout: 'UU CHANGELOG.md\n' }
        return undefined
      }),
    })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(ID))).text)
    const ran = w.runs.slice(from)
    const cmds = ran.map(r => r.argv.join(' '))
    expect(cmds.indexOf(`git -C ${WT} add -- CHANGELOG.md`)).toBeGreaterThan(cmds.indexOf(`git -C ${WT} rebase origin/main`))
    expect(cmds.indexOf(`git -C ${WT} rebase --continue`)).toBeGreaterThan(cmds.indexOf(`git -C ${WT} add -- CHANGELOG.md`))
    expect(cmds).not.toContain(`git -C ${WT} rebase --abort`)
    const env = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'merge.conflictStyle', GIT_CONFIG_VALUE_0: 'diff3', GIT_EDITOR: 'true' }
    expect(ran.find(r => r.argv.join(' ') === `git -C ${WT} rebase origin/main`)?.env).toEqual(env)
    expect(ran.find(r => r.argv.join(' ') === `git -C ${WT} rebase --continue`)?.env).toEqual(env)
    expect(w.files.get(`${WT}/CHANGELOG.md`)).toBe(['# Changelog', '', '- upstream bullet', '- branch bullet', ''].join('\n'))
    const lines = out.split('\n')
    const at = lines.findIndex(l => l.startsWith(`${ID}: rebased onto origin/main`))
    expect(at).toBeGreaterThan(0)
    expect(lines[at - 1]).toBe('rebase: kept both sides in CHANGELOG.md (both only added lines)')
    const pr = w.files.get(`${ROOT}/.delegation/${ID}/pr.md`) ?? ''
    expect(pr).toContain('## Rebase\n\nrebase: kept both sides in CHANGELOG.md (both only added lines)\n')
    expect(pr.indexOf('## Rebase')).toBeGreaterThan(pr.indexOf('## Gates'))
  })

  test('MOD-312: a line changed on both sides is aborted as before, with the file and the reason after the conflict line', async ($, on) => {
    const w = world(on, {
      files: { ...files(), [`${WT}/CHANGELOG.md`]: CONFLICTED(['||||||| base', '- old bullet']) },
      dirs,
      store,
      run: happy(argv => {
        if (is(argv, 'git', '-C', WT, 'rebase', 'origin/main')) return { exitCode: 1, stdout: '', stderr: 'CONFLICT' }
        if (is(argv, 'git', '-C', WT, 'status', '--porcelain') && w.runs.some(r => r.argv.includes('rebase'))) return { exitCode: 0, stdout: 'UU CHANGELOG.md\n' }
        if (is(argv, 'git', '-C', WT, 'diff', '--name-only', '--diff-filter=U')) return { exitCode: 0, stdout: 'CHANGELOG.md\n' }
        return undefined
      }),
    })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).toBe(`${ID}: rebase onto origin/main conflicts in CHANGELOG.md; resolve by hand; CHANGELOG.md: a line changed on both sides`)
    const cmds = w.runs.map(r => r.argv.join(' '))
    expect(cmds).toContain(`git -C ${WT} rebase --abort`)
    expect(cmds).not.toContain(`git -C ${WT} rebase --continue`)
    expect(w.files.get(`${WT}/CHANGELOG.md`)).toBe(CONFLICTED(['||||||| base', '- old bullet']))
  })

  test('a rebase conflict aborts the rebase and names the files; nothing is committed', async ($, on) => {
    const w = world(on, {
      files: files(),
      dirs,
      store,
      run: happy(argv => {
        if (is(argv, 'git', '-C', WT, 'rebase', 'origin/main')) return { exitCode: 1, stdout: '', stderr: 'CONFLICT (content): Merge conflict in hooks/register.ts' }
        if (is(argv, 'git', '-C', WT, 'diff', '--name-only', '--diff-filter=U')) return { exitCode: 0, stdout: 'hooks/register.ts\nREADME.md\n' }
        return undefined
      }),
    })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).toBe(`${ID}: rebase onto origin/main conflicts in hooks/register.ts, README.md; resolve by hand`)
    expect(w.runs.map(r => r.argv.join(' '))).toContain(`git -C ${WT} rebase --abort`)
    expect(w.runs.some(r => r.argv.includes('commit'))).toBe(false)
    expect(w.files.has(WT_CARD)).toBe(false)
  })

  test('MOD-234: a passing gate keeps only its tail in merge-gates.txt; a failing gate keeps all of it', async ($, on) => {
    const big = Array.from({ length: 3000 }, (_, i) => `row ${i + 1} ${'x'.repeat(30)}`).join('\n')
    const w = world(on, { files: files(), dirs, store, run: happy(argv => (argv[0] === 'node' ? { exitCode: 0, stdout: big, stderr: '' } : undefined)) })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    const log = w.files.get(`${ROOT}/.delegation/${ID}/merge-gates.txt`) ?? ''
    expect(new TextEncoder().encode(log).length).toBeLessThan(8 * 1024)
    expect(log).toContain('## node: node --no-warnings')
    expect(log).toContain('(pass) 2960 lines elided')
    expect(log).toContain('row 3000')
    expect(log).not.toContain('row 100 ')
    expect(log).toContain('exit 0')
  })

  test('MOD-234: a failing gate keeps its full output in merge-gates.txt', async ($, on) => {
    const big = Array.from({ length: 300 }, (_, i) => `row ${i + 1}`).join('\n')
    const w = world(on, { files: files(), dirs, store, run: happy(argv => (argv[0] === 'node' ? { exitCode: 1, stdout: big, stderr: '' } : undefined)) })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    const log = w.files.get(`${ROOT}/.delegation/${ID}/merge-gates.txt`) ?? ''
    expect(log).toContain('row 1\n')
    expect(log).toContain('row 300')
    expect(log.split('## node')[1]).not.toContain('elided')
  })

  test('MOD-234: session start cuts an old merge-gates.txt of a done task to its first line and last 40; others are left alone', async ($, on) => {
    const DEL = `${ROOT}/.delegation`
    const bigLog = (head: string) => [head, ...Array.from({ length: 3000 }, (_, i) => `row ${i + 1} ${'x'.repeat(30)}`), 'exit 0'].join('\n') + '\n'
    const shaped = '## node: x\n(older file) 5 lines elided\nrow 1\n'
    const ledger = ['A-1', 'A-3', 'A-4', 'A-5'].map((t, i) => JSON.stringify({ task: t, kind: i === 0 ? 'accepted' : 'spawn', how: i === 0 ? undefined : 'merged' })).join('\n') + '\n'
    const w = world(on, {
      files: { [`${ROOT}/.chassis-delegation.json`]: REPO_FILE, [LEDGER]: ledger, [`${DEL}/A-1/merge-gates.txt`]: bigLog('## node: a'), [`${DEL}/A-2/merge-gates.txt`]: bigLog('## node: b'), [`${DEL}/A-3/merge-gates.txt`]: '## node: c\nsmall\n', [`${DEL}/A-4/merge-gates.txt`]: shaped + 'y'.repeat(70000) },
      dirs: { [DEL]: ['ledger.jsonl', 'A-1', 'A-2', 'A-3', 'A-4'] },
    })
    await $.session.start(sessionStart)
    await sleepMs(50)
    const cut = w.files.get(`${DEL}/A-1/merge-gates.txt`) ?? ''
    const lines = cut.trimEnd().split('\n')
    expect(lines[0]).toBe('## node: a')
    expect(lines[1]).toBe('(older file) 2961 lines elided')
    expect(lines.length).toBe(42)
    expect(lines.at(-1)).toBe('exit 0')
    expect(w.files.get(`${DEL}/A-2/merge-gates.txt`)).toContain('row 1 ')
    expect(w.files.get(`${DEL}/A-3/merge-gates.txt`)).toBe('## node: c\nsmall\n')
    expect(w.files.get(`${DEL}/A-4/merge-gates.txt`)?.length).toBeGreaterThan(70000)
  })

  test('a failing gate stops the merge: the gate, the sha, the last 20 lines; no block, the later gates do not run', async ($, on) => {
    const noisy = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n')
    const w = world(on, { files: files(), dirs, store, run: happy(argv => (argv[0] === 'node' ? { exitCode: 1, stdout: noisy, stderr: '' } : undefined)) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    const lines = out.split('\n')
    expect(lines[0]).toBe(`${ID}: gate node failed at ${HEAD.slice(0, 10)}; not pushed`)
    expect(lines.slice(1)).toEqual(Array.from({ length: 20 }, (_, i) => `line ${i + 11}`))
    expect(out).not.toContain('```')
    expect(w.runs.some(r => is(r.argv, 'claude', 'plugin', 'test', WT))).toBe(false)
    expect(w.files.get(`${ROOT}/.delegation/${ID}/merge-gates.txt`)).toContain('line 30')
    expect(w.files.has(`${ROOT}/.delegation/${ID}/pr.md`)).toBe(false)
  })

  test('a worktree that already carries the merged card commits nothing again; --review appends a Review section the first time', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(`${ID} --review Accepted as handed back; no fixes.`))
    expect(w.files.get(WT_CARD)).toContain('## Review\n\nAccepted as handed back; no fixes.')
    const commits = () => w.runs.filter(r => r.argv.includes('commit')).length
    // the merged card, then (MOD-407) the Testing section
    expect(commits()).toBe(2)
    expect(w.files.get(WT_CARD)).toMatch(/## Testing\n\n[\s\S]*\n## Review\n/)
    const again = String((await $.command.run(mergeCmd(ID))).text)
    expect(commits()).toBe(2)
    expect(w.files.get(WT_CARD)?.match(/^## Testing$/gm)).toHaveLength(1)
    expect(again).toContain('the worktree already carries the merged card; nothing committed again')
    expect(landParts(again)[0]).toBe(`git -C ${WT} push -u origin ${BRANCH}`)
  })

  // ---- --finish ----------------------------------------------------------------------------
  const TWIN = '9999999999999999999999999999999999999999'
  const TREE = 'aaaa111122223333444455556666777788889999'
  const landed = (card = markMerged(CARD), over: Answers = () => undefined): Answers =>
    happy(argv => {
      const o = over(argv)
      if (o) return o
      if (is(argv, 'git', '-C', WT, 'log', '-1', '--format=%T%x09%s', 'HEAD')) return { exitCode: 0, stdout: `${TREE}\tcards: ${ID} merged\n` }
      if (is(argv, 'git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/main')) return { exitCode: 0, stdout: `${TWIN}\t${TREE}\tcards: ${ID} merged\n1234567123456712345671234567123456712345\tbbbb\tolder\n` }
      if (is(argv, 'git', '-C', ROOT, 'show', `${TWIN}:docs/cards/${CARD_NAME}`)) return { exitCode: 0, stdout: card }
      return undefined
    })

  test('--finish before the PR landed refuses: the branch is not in origin/main yet; nothing is removed', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out).toBe(`${ID}: ${BRANCH} is not in origin/main yet`)
    const ran = w.runs.slice(from).map(r => r.argv.join(' '))
    expect(ran).toContain(`git -C ${ROOT} fetch origin`)
    expect(ran.some(a => / (clean|pull|worktree remove|branch -D) /.test(` ${a} `))).toBe(false)
  })

  // ---- MOD-309 (#415): the worktree is already gone ------------------------------------------
  const GONE = 'c0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ff'
  const goneStore = { [`delegation.tasks.${ID}`]: [{ ...RECORD, sha: GONE }] }
  const gone = (inOrigin: boolean): Answers =>
    happy(argv => {
      if (is(argv, 'git', '-C', ROOT, 'worktree', 'list', '--porcelain')) return { exitCode: 0, stdout: `worktree ${ROOT}\nHEAD 1111111111111111111111111111111111111111\nbranch refs/heads/main\n` }
      if (is(argv, 'git', '-C', ROOT, 'log', '-1', '--format=%T%x09%s', GONE)) return { exitCode: 0, stdout: `${TREE}\tcards: ${ID} merged\n` }
      if (is(argv, 'git', '-C', ROOT, 'merge-base', '--is-ancestor', GONE, 'origin/main')) return { exitCode: inOrigin ? 0 : 1, stdout: '' }
      if (is(argv, 'git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/main')) return { exitCode: 0, stdout: '1234567123456712345671234567123456712345\tbbbb\tolder\n' }
      if (is(argv, 'git', '-C', ROOT, 'show', `${GONE}:docs/cards/${CARD_NAME}`)) return { exitCode: 0, stdout: markMerged(CARD) }
      if (is(argv, 'git', '-C', ROOT, 'rev-parse', '--verify', '--quiet', `refs/heads/${BRANCH}`)) return { exitCode: 1, stdout: '' }
      return undefined
    })

  test('MOD-309: --finish with the worktree gone and the sha an ancestor of origin/main records the merge and removes the root card', async ($, on) => {
    const w = world(on, { files: files(), dirs, store: goneStore, run: gone(true) })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out.split('\n')[0]).toBe(`${ID}: on origin/main at ${GONE.slice(0, 10)} (worktree already gone); card recorded`)
    const ran = w.runs.slice(from).map(r => r.argv.join(' '))
    expect(ran).toContain(`git -C ${ROOT} clean -q -f -- docs/cards/${CARD_NAME}`)
    expect(ran.some(a => / (worktree remove|branch -D) /.test(` ${a} `))).toBe(false)
    // MOD-542: nothing is left to run: no fence and no lead line
    expect(blockOf(out)).toEqual([])
    expect(out).not.toContain('```')
    expect(out).not.toContain('remote:')
    expect(out.split('\n').at(-1)).toBe(`${ID} merged at ${GONE}`)
    const recs = w.store.get(`delegation.tasks.${ID}@${ROOT}`) as Record<string, unknown>[]
    expect(recs[0]).toMatchObject({ retired: 'merged', mergedSha: GONE })
    const rows = (w.files.get(LEDGER) ?? '').trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)
    expect(rows.at(-1)).toMatchObject({ kind: 'merged', task: ID, sha: GONE })
  })

  test('MOD-342: after a brain turn, the merged row written by a finish carries the brain total with the session start', async ($, on) => {
    const FABLE = 'claude-fable-5-1'
    const w = world(on, { files: files(), dirs, store: goneStore, run: gone(true), model: FABLE })
    await $.session.start(sessionStart)
    await $.turn.complete({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer', usage: usage(FABLE, 100_000, 10_000) } as never)
    await $.command.run(mergeCmd(`${ID} --finish`))
    const rec = w.store.get('delegation.brain.0') as { usd: number }
    const rows = (w.files.get(LEDGER) ?? '').trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)
    const merged = rows.find(r => r.kind === 'merged')
    expect(merged?.brain).toEqual({ since: 0, usd: rec.usd, turns: 1, edits: 0, pair: 'fable-5.1/default', window: 200000, compactions: 0, pairs: { 'fable-5.1/default': { usd: rec.usd, turns: 1, steps: 1, ctx: expect.any(Number) } }, calls: { run: 0, read: 0, edit: 0, spawn: 0, mod: 0, vcs: 0, other: 0 } })
  })

  test('MOD-309: --finish with the worktree gone and the sha not in origin/main returns the not-yet line and records nothing', async ($, on) => {
    const w = world(on, { files: files(), dirs, store: goneStore, run: gone(false) })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out).toBe(`${ID}: no worktree on ${BRANCH} and ${GONE} is not in origin/main yet; nothing to merge`)
    const ran = w.runs.slice(from).map(r => r.argv.join(' '))
    expect(ran.some(a => / (clean|pull|worktree remove|branch -D) /.test(` ${a} `))).toBe(false)
    expect((w.files.get(LEDGER) ?? '').includes('"merged"')).toBe(false)
  })

  test('--finish happy path, no version bump: root card removed, pull, worktree and branch removed, record and ledger, no block; /delegation lists it under merged:', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: landed() })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(w.runs.slice(from).map(r => r.argv)).toEqual([
      ['git', '-C', ROOT, 'worktree', 'list', '--porcelain'],
      ['git', '-C', ROOT, 'check-ignore', '-q', '--', `docs/cards/${CARD_NAME}`],
      ['git', '-C', ROOT, 'fetch', 'origin'],
      ['git', '-C', WT, 'rev-parse', 'HEAD'],
      ['git', '-C', ROOT, 'merge-base', '--is-ancestor', HEAD, 'origin/main'],
      ['git', '-C', WT, 'log', '-1', '--format=%T%x09%s', 'HEAD'],
      ['git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/main'],
      ['git', '-C', WT, 'status', '--porcelain', '--ignored', '--untracked-files=all'],
      ['git', '-C', ROOT, 'show', `${TWIN}:docs/cards/${CARD_NAME}`],
      ['git', '-C', ROOT, 'clean', '-q', '-f', '--', `docs/cards/${CARD_NAME}`],
      ['git', '-C', ROOT, 'pull', '--ff-only'],
      ['git', '-C', ROOT, 'worktree', 'unlock', WT],
      ['git', '-C', ROOT, 'worktree', 'remove', WT],
      ['git', '-C', ROOT, 'branch', '-D', BRANCH],
    ])
    // MOD-542: nothing is left to run: no fence and no lead line
    expect(blockOf(out)).toEqual([])
    expect(out).not.toContain('```')
    expect(out).not.toContain('remote:')
    expect(out.split('\n').at(-1)).toBe(`${ID} merged at ${TWIN}`)
    expect(out).not.toContain('release v')
    const recs = w.store.get(`delegation.tasks.${ID}@${ROOT}`) as Record<string, unknown>[]
    expect(recs[0]).toMatchObject({ retired: 'merged', mergedSha: TWIN })
    const rows = (w.files.get(LEDGER) ?? '').trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)
    expect(rows.at(-1)).toMatchObject({ kind: 'merged', task: ID, sha: TWIN })
    const status = String((await $.command.run({ command: 'delegation', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)).text)
    expect(status).toContain(`merged:\n- ${ID} at ${TWIN.slice(0, 10)}`)
  })

  test('--finish with a version bump: the tag, its push and the loaded clone pull ride in the block; the release line ends it', async ($, on) => {
    const extra = { [`${WT}/hooks/lib/version.ts`]: "export const MOD_VERSION = '0.9.9'\n" }
    const w = world(on, {
      files: { ...files(), ...extra },
      dirs,
      store,
      run: landed(undefined, argv => (is(argv, 'git', '-C', WT, 'diff', '--name-only', 'origin/main...HEAD') ? { exitCode: 0, stdout: 'hooks/lib/version.ts\nCHANGELOG.md\n' } : undefined)),
    })
    await $.session.start(sessionStart)
    // the loaded clone: the folder the mod loaded from, a git checkout other than the session root
    const status = String((await $.command.run({ command: 'delegation', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)).text)
    const loaded = /loaded from (\S+)/.exec(status)?.[1] ?? ''
    expect(loaded).not.toBe('')
    w.files.set(`${loaded}/.git`, 'gitdir: x')
    const prep = String((await $.command.run(mergeCmd(ID))).text)
    expect(prep).toContain('releases v0.9.9')
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    // MOD-542: the delete is no line of finish; the release lines stay, in today's order, under today's lead
    expect(out).toContain('remote: run these lines verbatim (the mod never pushes):\n```sh\n')
    expect(blockOf(out)).toEqual(['git tag -a v0.9.9 -m v0.9.9', 'git push origin v0.9.9', `git -C ${loaded} pull --ff-only`])
    expect(out.split('\n').slice(-2)).toEqual([`${ID} merged at ${TWIN}`, 'release v0.9.9: run the block above, then reload the window'])
    const after = String((await $.command.run({ command: 'delegation', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)).text)
    expect(after).toContain(`- ${ID} at ${TWIN.slice(0, 10)} (v0.9.9)`)
  })

  test('--finish when the merged card on origin differs from the root card: the lines are named, the root card is left, nothing is pulled or removed', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: landed(markMerged(CARD.replace('- A test holds it.', '- A test holds it, twice.'))) })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out.split('\n')).toEqual([`${ID}: the merged card on origin/main differs from docs/cards/${CARD_NAME} (status aside); the root card is left and nothing else was done:`, '- - A test holds it.', '+ - A test holds it, twice.'])
    const ran = w.runs.slice(from).map(r => r.argv.join(' '))
    expect(ran.some(a => / (clean|pull|worktree remove|branch -D) /.test(` ${a} `))).toBe(false)
  })

  // ---- MOD-142: finish keeps a worker's evidence ----------------------------------------------
  const STATUS_ARGV = ['git', '-C', WT, 'status', '--porcelain', '--ignored', '--untracked-files=all']
  const withStatus = (stdout: string, exitCode = 0): Answers => landed(markMerged(CARD), argv => (is(argv, ...STATUS_ARGV) ? { exitCode, stdout } : undefined))
  const EVIDENCE = '!! .local/run/log.txt\n!! .local/run/shot.png\n'

  test('MOD-142: --finish with ignored evidence in the worktree stops, names it, and removes nothing', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: withStatus(EVIDENCE) })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out.split('\n')).toEqual([
      `${ID}: the worktree ${WT} holds 2 untracked or ignored files the merge does not carry; copy what you need, then run /delegation merge ${ID} --finish again, or add --discard to delete them:`,
      '.local/run/log.txt',
      '.local/run/shot.png',
    ])
    const ran = w.runs.slice(from).map(r => r.argv.join(' '))
    expect(ran.some(a => / (clean|pull|worktree remove|branch -D) /.test(` ${a} `))).toBe(false)
    expect(w.files.get(LEDGER)).not.toContain('"kind":"merged"')
  })

  for (const unlockExit of [0, 128]) {
    test(`MOD-152 (#246): --finish on a locked worktree unlocks, then removes (unlock exits ${unlockExit})`, async ($, on) => {
      const w = world(on, { files: files(), dirs, store, run: landed(markMerged(CARD), argv => (is(argv, 'git', '-C', ROOT, 'worktree', 'unlock', WT) ? { exitCode: unlockExit, stdout: '', stderr: unlockExit ? 'not locked' : '' } : undefined)) })
      await $.session.start(sessionStart)
      const from = w.runs.length
      const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
      const ran = w.runs.slice(from).map(r => r.argv.join(' '))
      const unlock = ran.indexOf(`git -C ${ROOT} worktree unlock ${WT}`)
      expect(unlock).toBeGreaterThanOrEqual(0)
      expect(ran.indexOf(`git -C ${ROOT} worktree remove ${WT}`)).toBe(unlock + 1)
      expect(out.split('\n').at(-1)).toBe(`${ID} merged at ${TWIN}`)
    })
  }

  test('MOD-142: --finish --discard completes and notes what it discarded', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: withStatus(EVIDENCE) })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish --discard`))).text)
    expect(out).toContain(`note: discarded 2 untracked or ignored files from ${WT}`)
    const ran = w.runs.slice(from).map(r => r.argv.join(' '))
    expect(ran).toContain(`git -C ${ROOT} worktree remove ${WT}`)
    expect(out.split('\n').at(-1)).toBe(`${ID} merged at ${TWIN}`)
  })

  test('MOD-142: --discard with an untracked file: the worktree is not removed, the note says why, no discarded line, no merged row, branch kept', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: landed(markMerged(CARD), argv => (is(argv, ...STATUS_ARGV) ? { exitCode: 0, stdout: '?? notes.txt\n!! .local/log.txt\n' } : is(argv, 'git', '-C', ROOT, 'worktree', 'remove', WT) ? { exitCode: 1, stdout: '', stderr: 'contains untracked files' } : undefined)) })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish --discard`))).text)
    expect(out).toContain(`note: the worktree ${WT} was not removed: it still holds 1 untracked files (git removes ignored files but not untracked ones); delete them, then run /delegation merge ${ID} --finish again`)
    expect(out).not.toContain('discarded')
    expect(w.runs.slice(from).map(r => r.argv.join(' ')).some(a => a.includes('branch -D'))).toBe(false)
    expect(w.files.get(LEDGER)).not.toContain('"kind":"merged"')
  })

  test('MOD-142: only node_modules/ and .delegation/ present: finish completes with no note', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: withStatus('!! node_modules/\n!! .delegation/MOD-1/red-1.txt\n!! pkg/node_modules/x/y.js\n') })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out).not.toContain('discarded')
    expect(out).not.toContain('note:')
    expect(w.runs.slice(from).map(r => r.argv.join(' '))).toContain(`git -C ${ROOT} worktree remove ${WT}`)
  })

  test('MOD-319: finishSkip [bin/] lets finish run without discard when only an ignored bin/app is left', async ($, on) => {
    const repoFile = JSON.stringify({ gateMap: GATES, domains: ['mod'], cardDir: 'docs/cards', finishSkip: ['bin/'] })
    const w = world(on, { files: { ...files(), [`${ROOT}/.chassis-delegation.json`]: repoFile }, dirs, store, run: withStatus('!! bin/app\n') })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out).not.toContain('holds')
    expect(out).not.toContain('discarded')
    expect(w.runs.slice(from).map(r => r.argv.join(' '))).toContain(`git -C ${ROOT} worktree remove ${WT}`)
  })

  test('MOD-319: mergeStyle squash: a commit with the head tree and another sha is the landing, named as a squash', async ($, on) => {
    const SQUASH = '8888888888888888888888888888888888888888'
    const repoFile = JSON.stringify({ gateMap: GATES, domains: ['mod'], cardDir: 'docs/cards', mergeStyle: 'squash' })
    const run = landed(markMerged(CARD), argv => {
      if (is(argv, 'git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/main')) return { exitCode: 0, stdout: `${SQUASH}\t${TREE}\t${ID}: the thing works (#12)\n1234567123456712345671234567123456712345\tbbbb\tolder\n` }
      if (is(argv, 'git', '-C', ROOT, 'show', `${SQUASH}:docs/cards/${CARD_NAME}`)) return { exitCode: 0, stdout: markMerged(CARD) }
      return undefined
    })
    const w = world(on, { files: { ...files(), [`${ROOT}/.chassis-delegation.json`]: repoFile }, dirs, store, run })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out.split('\n')[0]).toContain('(squash of the worktree head)')
    const rows = (w.files.get(LEDGER) ?? '').trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)
    expect(rows.at(-1)).toMatchObject({ kind: 'merged', task: ID, sha: SQUASH })
  })

  test('MOD-142: a status read that fails is a note and finish goes on', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: withStatus('', 128) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out).toContain(`note: could not list untracked or ignored files in ${WT}: exit 128`)
    expect(out.split('\n').at(-1)).toBe(`${ID} merged at ${TWIN}`)
    expect(w.runs.map(r => r.argv.join(' '))).toContain(`git -C ${ROOT} worktree remove ${WT}`)
  })

  test('MOD-142: --discard without --finish is refused', async ($, on) => {
    world(on, { files: files(), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(`${ID} --discard`))).text)
    expect(out).toContain('refused --discard without --finish')
  })

  // ---- MOD-195: finish closes the feature when its last task closes ---------------------------
  describe('MOD-195: the parent close line', () => {
    const ISSUE_CARD = CARD.replace('status: queued', 'status: queued\nissue: 52\nparent: 50')
    const VIEW = ['gh', 'issue', 'view', '50', '--repo', 'acme/acme-app', '--json', 'number,title,state,labels,body,subIssues,parent']
    const VIEW40 = ['gh', 'issue', 'view', '40', '--repo', 'acme/acme-app', '--json', 'number,title,state,labels,body,subIssues,parent']
    const parentView = (first: string, view: Answers = () => undefined) =>
      landed(markMerged(ISSUE_CARD), argv => {
        const o = view(argv)
        if (o) return o
        // MOD-540: the feature has a parent (an epic with one more sub-issue still open), so its close is a real parent close
        if (is(argv, ...VIEW)) return { exitCode: 0, stdout: JSON.stringify({ number: 50, title: 'F', state: 'OPEN', labels: [], body: '', parent: { number: 40 }, subIssues: { nodes: [{ number: 51, title: 'a', state: first }, { number: 52, title: 'b', state: 'OPEN' }], totalCount: 2 } }) }
        if (is(argv, ...VIEW40)) return { exitCode: 0, stdout: JSON.stringify({ number: 40, title: 'E', state: 'OPEN', labels: [], body: '', subIssues: { nodes: [{ number: 50, title: 'F', state: 'OPEN' }, { number: 41, title: 'G', state: 'OPEN' }], totalCount: 2 } }) }
        return undefined
      })
    const finish = async ($: never, on: never, run: Answers) => {
      const w = world(on, { files: { ...files(), [CARD_PATH]: ISSUE_CARD }, dirs, store, run })
      await ($ as any).session.start(sessionStart)
      await ($ as any).command.run(mergeCmd(ID))
      const out = String((await ($ as any).command.run(mergeCmd(`${ID} --finish`))).text)
      return { w, lines: blockOf(out) }
    }

    const CLOSE_TASK = (w: { runs: { argv: string[] }[] }) => w.runs.map(r => r.argv).filter(a => a[0] === 'gh' && a[2] === 'close')

    test('MOD-200: every other task closed: finish runs the task close and the parent close itself, and reports both', async ($, on) => {
      const w = world(on, { files: { ...files(), [CARD_PATH]: ISSUE_CARD }, dirs, store, run: parentView('CLOSED') })
      await $.session.start(sessionStart)
      await $.command.run(mergeCmd(ID))
      const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
      const closes = CLOSE_TASK(w)
      expect(closes[0]).toEqual(['gh', 'issue', 'close', '52', '--repo', 'acme/acme-app', '--comment', closes[0]?.[7] as string])
      expect(closes[0]?.[7]).toMatch(/^(merged in #\d+|merged at 9999999)$/)
      expect(closes[1]).toEqual(['gh', 'issue', 'close', '50', '--repo', 'acme/acme-app', '--comment', 'all 2 tasks done'])
      expect(out).toContain('closed #52')
      expect(out).toContain('closed #50')
      expect(blockOf(out).some(l => l.startsWith('gh issue close'))).toBe(false)
      expect(w.runs.map(r => r.argv)).toContainEqual(VIEW)
    })

    test('MOD-200: a failed close keeps the old line in the block with the reason after it, and reports no closed line for it', async ($, on) => {
      const w = world(on, { files: { ...files(), [CARD_PATH]: ISSUE_CARD }, dirs, store, run: parentView('CLOSED', argv => (argv[0] === 'gh' && argv[2] === 'close' && argv[3] === '52' ? { exitCode: 1, stdout: '', stderr: 'HTTP 403' } : undefined)) })
      await $.session.start(sessionStart)
      await $.command.run(mergeCmd(ID))
      const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
      const lines = blockOf(out)
      // MOD-542: a failed close leaves a block, with today's lead and no delete line
      expect(out).toContain('remote: run these lines verbatim (the mod never pushes):\n```sh\n')
      expect(lines.some(l => l.includes('--delete'))).toBe(false)
      expect(lines[0]).toMatch(/^gh issue close 52 --repo acme\/acme-app --comment '(merged in #\d+|merged at 9999999)' \(close failed: HTTP 403\)$/)
      expect(out).not.toContain('closed #52')
      // the parent is not closed behind a task close that failed: its line stays for the brain
      expect(lines).toContain("gh issue close 50 --repo acme/acme-app --comment 'all 2 tasks done'")
      expect(out).not.toContain('closed #50')
      expect(CLOSE_TASK(w).length).toBe(1)
    })

    test('the view fails: today\'s comment line', async ($, on) => {
      const { w, lines } = await finish($ as never, on as never, parentView('CLOSED', argv => (is(argv, ...VIEW) ? { exitCode: 1, stdout: '' } : undefined)))
      expect(lines.at(-1)).toBe('# parent #50: gh issue view 50 --repo acme/acme-app --json subIssuesSummary; close it by hand when every task is done')
      expect(lines.some(l => l.startsWith('gh issue close 50'))).toBe(false)
      expect(w.runs.some(r => r.argv[0] === 'gh' && r.argv[2] === 'close' && r.argv[3] === '50')).toBe(false)
    })
  })

  test('no argv the command runs, prepare or finish, is a push, gh, curl or sf', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: landed() })
    await $.session.start(sessionStart)
    const from = w.runs.length
    await $.command.run(mergeCmd(`${ID} --review fine`))
    await $.command.run(mergeCmd(`${ID} --finish`))
    // MOD-637: the one visibility read (`gh repo view`) is the mod's own and is no push
    const ran = w.runs.slice(from).map(r => r.argv).filter(a => !(a[0] === 'gh' && a[1] === 'repo' && a[2] === 'view'))
    expect(ran.length).toBeGreaterThan(20)
    expect(ran.filter(a => ['gh', 'curl', 'sf'].includes(a[0] ?? '') || a.includes('push'))).toEqual([])
    expect(ran.filter(a => isRemoteArgv(a))).toEqual([])
  })
})

describe('MOD-86: a git-ignored card folder', () => {
  const REL = `docs/cards/${CARD_NAME}`
  /** The stand-in git of a repo that keeps its cards local: check-ignore says ignored, and add refuses an ignored path. */
  const ignoring = (over: Answers = () => undefined): Answers =>
    happy(argv => {
      const o = over(argv)
      if (o) return o
      if (is(argv, 'git', '-C', ROOT, 'check-ignore', '-q', '--', REL)) return { exitCode: 0, stdout: '' }
      if (argv[3] === 'add') return { exitCode: 1, stdout: '', stderr: 'The following paths are ignored by one of your .gitignore files:\n' + REL }
      return undefined
    })

  test('red: an ignored card is marked merged in the root checkout; no add, no card commit; the first line says it was kept local', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: ignoring() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(`${ID} --review Accepted as handed back.`))).text)
    const ran = w.runs.map(r => r.argv.join(' '))
    expect(ran).toContain(`git -C ${ROOT} check-ignore -q -- ${REL}`)
    expect(ran.some(a => a.includes(' add '))).toBe(false)
    expect(ran.some(a => a.includes(' commit '))).toBe(false)
    const root = w.files.get(CARD_PATH) ?? ''
    expect(readsMerged(root)).toBe(true)
    expect(root).toContain('## Review\n\nAccepted as handed back.')
    expect(w.files.has(WT_CARD)).toBe(false)
    expect(out.split('\n')[0]).toContain(`card kept local (git-ignored): ${CARD_PATH} marked merged; gates green at ${HEAD.slice(0, 10)}`)
    expect(out).not.toContain('card committed as merged')
    expect(ran).toContain(`git -C ${WT} rebase origin/main`)
    expect(ran).toContain(`claude plugin test ${WT}`)
    expect(landParts(out)[0]).toBe(`git -C ${WT} push -u origin ${BRANCH}`)
    expect(w.files.get(`${ROOT}/.delegation/${ID}/pr.md`)).toContain('- [x] The thing works.')
  })

  const TWIN = '9999999999999999999999999999999999999999'
  const TREE = 'aaaa111122223333444455556666777788889999'
  const merged = markMerged(CARD, 'ok')
  const landedIgnored = (over: Answers = () => undefined): Answers =>
    ignoring(argv => {
      const o = over(argv)
      if (o) return o
      if (is(argv, 'git', '-C', WT, 'log', '-1', '--format=%T%x09%s', 'HEAD')) return { exitCode: 0, stdout: `${TREE}\tcards: ${ID} merged\n` }
      if (is(argv, 'git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/main')) return { exitCode: 0, stdout: `${TWIN}\t${TREE}\tcards: ${ID} merged\n` }
      return undefined
    })

  test('--finish with a rebased twin on origin: cleans up, writes the merged row, keeps the root card', async ($, on) => {
    const w = world(on, { files: { ...files(), [CARD_PATH]: merged }, dirs, store, run: landedIgnored() })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    const ran = w.runs.slice(from).map(r => r.argv.join(' '))
    expect(ran.some(a => / (show|clean) /.test(a))).toBe(false)
    expect(ran).toContain(`git -C ${ROOT} pull --ff-only`)
    expect(ran).toContain(`git -C ${ROOT} worktree remove ${WT}`)
    expect(ran).toContain(`git -C ${ROOT} branch -D ${BRANCH}`)
    expect(w.files.get(CARD_PATH)).toBe(merged)
    // MOD-542: nothing is left to run: no fence and no lead line
    expect(blockOf(out)).toEqual([])
    expect(out).not.toContain('```')
    expect(out).not.toContain('remote:')
    expect(out).toContain('root card kept (git-ignored)')
    expect(out.split('\n').at(-1)).toBe(`${ID} merged at ${TWIN}`)
    const rows = (w.files.get(LEDGER) ?? '').trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)
    expect(rows.at(-1)).toMatchObject({ kind: 'merged', task: ID, sha: TWIN })
  })

  test('--finish with neither the head nor a twin on origin refuses, names the head and removes nothing', async ($, on) => {
    const w = world(on, { files: { ...files(), [CARD_PATH]: merged }, dirs, store, run: landedIgnored(argv => (is(argv, 'git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/main') ? { exitCode: 0, stdout: '1234567123456712345671234567123456712345\tbbbb\tolder\n' } : undefined)) })
    await $.session.start(sessionStart)
    const from = w.runs.length
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out).toContain(HEAD.slice(0, 10))
    expect(out).toContain('is not in origin/main yet')
    const ran = w.runs.slice(from).map(r => r.argv.join(' '))
    expect(ran.some(a => / (clean|pull|worktree remove|branch -D) /.test(` ${a} `))).toBe(false)
    expect(w.files.get(CARD_PATH)).toBe(merged)
    expect(w.files.get(LEDGER)).not.toContain('"kind":"merged"')
  })
})

describe('MOD-118 (#186): merge targets the configured base', () => {
  const repoWith = (baseRef: string) => ({ ...files(), [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: GATES, domains: ['mod'], cardDir: 'docs/cards', baseRef }) })
  /** The checkout is on `branch`; `remote` names the origin branches that exist. */
  const onBranch = (branch: string, remote: string[]): Answers => argv => {
    if (is(argv, 'git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD')) return { exitCode: 0, stdout: `${branch}\n` }
    const m = /^refs\/remotes\/origin\/(.+)$/.exec(argv[argv.length - 1] ?? '')
    if (argv.includes('--verify') && m) return { exitCode: remote.includes(m[1] as string) ? 0 : 1, stdout: '' }
    // MOD-382: no local branch of that name unless a test says so
    if (argv.includes('--verify') && /^refs\/heads\//.test(argv[argv.length - 1] ?? '')) return { exitCode: 1, stdout: '' }
    return undefined
  }

  test('red: baseRef names a branch and the checkout is on it: rebase, PR --base and the card all use that branch', async ($, on) => {
    const w = world(on, { files: repoWith('work'), dirs, store, run: happy(onBranch('work', ['main', 'work'])) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).not.toContain('is on work, not main')
    const ran = w.runs.map(r => r.argv.join(' '))
    expect(ran).toContain(`git -C ${WT} rebase origin/work`)
    expect(landParts(out)[1]).toContain('--base work --head')
    expect(out).toContain(`${ID}: rebased onto origin/work;`)
    expect(out).not.toContain('is not a branch')
  })

  test('an origin/-prefixed branch works the same', async ($, on) => {
    const w = world(on, { files: repoWith('origin/work'), dirs, store, run: happy(onBranch('work', ['work'])) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(w.runs.map(r => r.argv.join(' '))).toContain(`git -C ${WT} rebase origin/work`)
    expect(landParts(out)[1]).toContain('--base work --head')
  })

  test('the checkout on the default branch is refused, naming the baseRef branch', async ($, on) => {
    const w = world(on, { files: repoWith('origin/work'), dirs, store, run: happy(onBranch('main', ['main', 'work'])) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).toBe(`${ID}: the main checkout ${ROOT} is on main, not work; switch it to work first`)
    expect(w.runs.some(r => r.argv.includes('fetch') || r.argv.includes('rebase'))).toBe(false)
  })

  test('a sha baseRef is not a branch: the default branch as today, and the output says so', async ($, on) => {
    const sha = 'abc1234abc1234abc1234abc1234abc1234abc12'
    const w = world(on, { files: repoWith(sha), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(w.runs.map(r => r.argv.join(' '))).toContain(`git -C ${WT} rebase origin/main`)
    expect(landParts(out)[1]).toContain('--base main --head')
    expect(out).toContain(`${ID}: baseRef ${sha} is not a branch; merging onto main`)
  })

  test('a tag baseRef (no such origin branch) is not a branch either', async ($, on) => {
    const w = world(on, { files: repoWith('origin/v1.2'), dirs, store, run: happy(onBranch('main', ['main'])) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(w.runs.map(r => r.argv.join(' '))).toContain(`git -C ${WT} rebase origin/main`)
    expect(out).toContain('is not a branch; merging onto main')
  })

  // ---- MOD-546: a target branch with no copy on the remote is merged locally -------------------
  describe('MOD-546: a baseRef that is a local branch with no origin copy', () => {
    const LOCAL_HEAD = 'abc\n'
    const TWIN = '9999999999999999999999999999999999999999'
    const TREE = 'aaaa111122223333444455556666777788889999'
    const REL = `docs/cards/${CARD_NAME}`
    const merged = markMerged(CARD)
    /** `work` is a branch the checkout has and origin lacks; the checkout is on it. `landed`: `ff` = the worktree head is in it, `twin` = only a rebased twin of it is, `no` = neither. */
    const localWork = (landed: 'ff' | 'twin' | 'no', over: Answers = () => undefined): Answers => argv => {
      const o = over(argv)
      if (o) return o
      if (argv.includes('--verify') && argv[argv.length - 1] === 'refs/heads/work') return { exitCode: 0, stdout: LOCAL_HEAD }
      if (is(argv, 'git', '-C', WT, 'log', '-1', '--format=%T%x09%s', 'HEAD')) return { exitCode: 0, stdout: `${TREE}\tcards: ${ID} merged\n` }
      if (is(argv, 'git', '-C', ROOT, 'merge-base', '--is-ancestor', HEAD, 'work')) return { exitCode: landed === 'ff' ? 0 : 1, stdout: '' }
      if (is(argv, 'git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'work')) return { exitCode: 0, stdout: landed === 'twin' ? `${TWIN}\t${TREE}\tcards: ${ID} merged\n1234567123456712345671234567123456712345\tbbbb\tolder\n` : '1234567123456712345671234567123456712345\tbbbb\tolder\n' }
      if (is(argv, 'git', '-C', ROOT, 'show', `${TWIN}:${REL}`) || is(argv, 'git', '-C', ROOT, 'show', `${HEAD}:${REL}`)) return { exitCode: 0, stdout: merged }
      return onBranch('work', ['main'])(argv)
    }
    const ranOf = (w: { runs: { argv: string[] }[] }, from = 0) => w.runs.slice(from).map(r => r.argv.join(' '))
    const rowsOf = (w: { files: Map<string, string> }) => (w.files.get(LEDGER) ?? '').trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)

    test('red: a merge onto a target branch with no copy on the remote prints a local block with a fast-forward line and no push line', async ($, on) => {
      const w = world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('no')) })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(mergeCmd(ID))).text)
      expect(blockOf(out)).toEqual([`git -C ${ROOT} merge --ff-only ${BRANCH}`, `/delegation merge ${ID} --finish`])
      expect(blockOf(out).some(l => /push|gh pr/.test(l))).toBe(false)
      expect(out).not.toContain('push it first')
      expect(out).not.toMatch(/gh pr (create|merge)/)
      expect(out).toContain('the target work has no copy on the remote')
      expect(out).toContain(`${ID}: rebased onto work;`)
      expect(w.files.has(`${ROOT}/.delegation/${ID}/pr.md`)).toBe(true)
    })

    test('prepare: no fetch, the worktree is rebased onto the local branch, the card is committed and the gates run; the commands that ran are exactly these', async ($, on) => {
      const w = world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('no')) })
      await $.session.start(sessionStart)
      const from = w.runs.length
      await $.command.run(mergeCmd(ID))
      expect(w.runs.slice(from).map(r => r.argv)).toEqual([
        ['git', '-C', ROOT, 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/work'],
        ['git', '-C', ROOT, 'rev-parse', '--verify', '--quiet', 'refs/heads/work'],
        ['git', '-C', ROOT, 'worktree', 'list', '--porcelain'],
        ['git', '-C', WT, 'status', '--porcelain'],
        ['git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD'],
        ['git', '-C', ROOT, 'status', '--porcelain'],
        ['git', '-C', ROOT, 'check-ignore', '-q', '--', REL],
        ['git', '-C', ROOT, 'remote', 'get-url', 'origin'],
        ['git', '-C', WT, 'rev-parse', '--verify', '--quiet', 'abc1234^{commit}'],
        ['git', '-C', WT, 'rebase', 'work'],
        ['git', '-C', WT, 'add', '--', REL],
        ['git', '-C', WT, 'commit', '-q', '-m', `cards: ${ID} merged`, '-m', 'Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>'],
        ['git', '-C', WT, 'rev-parse', 'HEAD'],
        ['git', '-C', WT, 'diff', '--name-only', 'work...HEAD'],
        ['claude', 'plugin', 'validate', WT],
        ['node', '--no-warnings', '--import', './tests/node/register.mjs', 'tests/node/run.mjs'],
        ['claude', 'plugin', 'test', WT],
        ['git', '-C', WT, 'add', '--', REL],
        ['git', '-C', WT, 'commit', '-q', '-m', `cards: ${ID} merged`, '-m', 'Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>'],
        ['git', '-C', WT, 'rev-parse', 'HEAD'],
        ['git', '-C', ROOT, 'show', `${HEAD}:${REL}`],
        ['git', '-C', ROOT, 'clean', '-q', '-f', '--', REL],
      ])
    })

    test('prepare: the untracked card in the main checkout is removed last and the card clause says so', async ($, on) => {
      world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('no')) })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(mergeCmd(ID))).text)
      expect(out).toContain('; its untracked copy in the main checkout is removed so the fast-forward can land it; gates green')
      expect(out).not.toContain('note: ')
      expect(blockOf(out)).toEqual([`git -C ${ROOT} merge --ff-only ${BRANCH}`, `/delegation merge ${ID} --finish`])
    })

    for (const bad of ['show', 'clean']) {
      test(`prepare: a failed ${bad} of the card prints the block with a note line`, async ($, on) => {
        world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('no', argv => (argv[2] === ROOT && argv[3] === bad ? { exitCode: 1, stdout: '', stderr: 'boom' } : undefined))) })
        await $.session.start(sessionStart)
        const out = String((await $.command.run(mergeCmd(ID))).text)
        expect(out).toContain(`note: ${REL} is still untracked in the main checkout (`)
        expect(out).toContain('); remove it before the merge line')
        expect(out).not.toContain('is removed so the fast-forward')
        expect(blockOf(out)).toEqual([`git -C ${ROOT} merge --ff-only ${BRANCH}`, `/delegation merge ${ID} --finish`])
      })
    }

    test('prepare: a git-ignored card runs neither the read nor the clean', async ($, on) => {
      const w = world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('no', argv => (is(argv, 'git', '-C', ROOT, 'check-ignore', '-q', '--', REL) ? { exitCode: 0, stdout: '' } : undefined))) })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(mergeCmd(ID))).text)
      expect(out).toContain('merge --ff-only')
      expect(ranOf(w).some(a => a.includes(`-C ${ROOT} clean`) || a.includes(`-C ${ROOT} show`))).toBe(false)
    })

    test('prepare: a failing gate removes nothing', async ($, on) => {
      const w = world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('no', argv => (argv[0] === 'node' ? { exitCode: 1, stdout: 'bad', stderr: '' } : undefined))) })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(mergeCmd(ID))).text)
      expect(out).toContain('gate node failed')
      expect(ranOf(w).some(a => a.includes(`-C ${ROOT} clean`))).toBe(false)
    })

    test('finish for a local target: the first line has no root card removed clause', async ($, on) => {
      world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('ff')) })
      await $.session.start(sessionStart)
      await $.command.run(mergeCmd(ID))
      const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
      expect(out.split('\n')[0]).not.toContain('root card removed')
      expect(out.split('\n')[0]).toContain('worktree and branch removed')
    })

    test('MOD-637: a local-target finish on a public repo with an empty list: no publish line, one not printed line', async ($, on) => {
      world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('ff', argv => (argv[0] === 'gh' && argv[1] === 'repo' ? { exitCode: 0, stdout: '{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}' } : undefined))) })
      await $.session.start(sessionStart)
      await $.command.run(mergeCmd(ID))
      const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
      expect(out.split('\n').at(-1)).not.toBe('publish: git push -u origin work')
      expect(out.split('\n').filter(l => l.startsWith('not printed:'))).toHaveLength(1)
      expect(out).not.toContain('publish: git push')
    })

    test('finish for a local target with untracked files in the worktree: the line names the local branch, no origin/ and no pull', async ($, on) => {
      world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('ff', argv => (is(argv, 'git', '-C', WT, 'status', '--porcelain', '--ignored', '--untracked-files=all') ? { exitCode: 0, stdout: '?? notes.txt\n' } : is(argv, 'git', '-C', ROOT, 'worktree', 'remove', WT) ? { exitCode: 1, stdout: '', stderr: 'contains untracked files' } : undefined))) })
      await $.session.start(sessionStart)
      await $.command.run(mergeCmd(ID))
      const out = String((await $.command.run(mergeCmd(`${ID} --finish --discard`))).text)
      expect(out).toContain(`${ID}: on work at ${HEAD.slice(0, 10)}; landed, but the worktree and branch are kept`)
      expect(out).toContain('it still holds 1 untracked files')
      expect(out).not.toContain('origin/')
      expect(out).not.toMatch(/pull/)
    })

    test('prepare: a failed read of origin\'s address and a mergeStyle do not change the local block', async ($, on) => {
      const files2 = { ...repoWith('work'), [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ gateMap: GATES, domains: ['mod'], cardDir: 'docs/cards', baseRef: 'work', mergeStyle: 'squash' }) }
      world(on, { files: files2, dirs, store, run: happy(localWork('no', argv => (is(argv, 'git', '-C', ROOT, 'remote', 'get-url', 'origin') ? { exitCode: 2, stdout: '' } : undefined))) })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(mergeCmd(ID))).text)
      expect(blockOf(out)).toEqual([`git -C ${ROOT} merge --ff-only ${BRANCH}`, `/delegation merge ${ID} --finish`])
    })

    test('prepare: the checkout must be on the target and clean, as for any target', async ($, on) => {
      const w = world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('no', argv => (is(argv, 'git', '-C', ROOT, 'rev-parse', '--abbrev-ref', 'HEAD') ? { exitCode: 0, stdout: 'main\n' } : undefined))) })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(mergeCmd(ID))).text)
      expect(out).toBe(`${ID}: the main checkout ${ROOT} is on main, not work; switch it to work first`)
      expect(w.runs.some(r => r.argv.includes('rebase'))).toBe(false)
    })

    test('finish after the fast-forward: no fetch, no pull; the landing is read on the local branch; the worktree and branch go; the row says local; the answer ends with the publish line', async ($, on) => {
      const w = world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('ff')) })
      await $.session.start(sessionStart)
      await $.command.run(mergeCmd(ID))
      const from = w.runs.length
      const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
      const ran = ranOf(w, from)
      expect(ran.some(a => / (fetch|pull) /.test(` ${a} `))).toBe(false)
      expect(ran).toContain(`git -C ${ROOT} merge-base --is-ancestor ${HEAD} work`)
      expect(ran).toContain(`git -C ${ROOT} worktree remove ${WT}`)
      expect(ran).toContain(`git -C ${ROOT} branch -D ${BRANCH}`)
      expect(ran.some(a => a.includes('origin/work') && !a.includes('refs/remotes'))).toBe(false)
      expect(rowsOf(w).at(-1)).toMatchObject({ kind: 'merged', task: ID, sha: HEAD, local: true })
      expect(out.split('\n').at(-1)).toBe('publish: git push -u origin work')
      expect(out).toContain(`${ID} merged at ${HEAD}`)
      expect(out.split('\n')[0]).toContain(`${ID}: on work at ${HEAD.slice(0, 10)};`)
      expect(out).not.toContain('--delete')
      expect(out).not.toContain('origin/work')
    })

    test('finish when only a rebased twin of the head is on the local branch: the twin is searched in the local branch\'s log', async ($, on) => {
      const w = world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('twin')) })
      await $.session.start(sessionStart)
      await $.command.run(mergeCmd(ID))
      const from = w.runs.length
      const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
      expect(ranOf(w, from)).toContain(`git -C ${ROOT} log --format=%H%x09%T%x09%s -n 200 work`)
      expect(rowsOf(w).at(-1)).toMatchObject({ kind: 'merged', task: ID, sha: TWIN, local: true })
      expect(out.split('\n').at(-1)).toBe('publish: git push -u origin work')
    })

    test('finish before the fast-forward: today\'s not-landed line with the local branch where origin/<name> stood; nothing is removed', async ($, on) => {
      const w = world(on, { files: repoWith('work'), dirs, store, run: happy(localWork('no')) })
      await $.session.start(sessionStart)
      const from = w.runs.length
      const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
      expect(out).toBe(`${ID}: ${BRANCH} is not in work yet`)
      const ran = ranOf(w, from)
      expect(ran.some(a => / (fetch|pull|clean|worktree remove|branch -D) /.test(` ${a} `))).toBe(false)
      expect(w.files.get(LEDGER)).not.toContain('"kind":"merged"')
    })

    test('finish with the worktree already gone follows the same substitutions', async ($, on) => {
      const GONE = 'c0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ff'
      const run = happy(localWork('twin', argv => {
        if (is(argv, 'git', '-C', ROOT, 'worktree', 'list', '--porcelain')) return { exitCode: 0, stdout: `worktree ${ROOT}\nHEAD 1111111111111111111111111111111111111111\nbranch refs/heads/work\n` }
        if (is(argv, 'git', '-C', ROOT, 'log', '-1', '--format=%T%x09%s', GONE)) return { exitCode: 0, stdout: `${TREE}\tcards: ${ID} merged\n` }
        if (is(argv, 'git', '-C', ROOT, 'merge-base', '--is-ancestor', GONE, 'work')) return { exitCode: 1, stdout: '' }
        if (is(argv, 'git', '-C', ROOT, 'rev-parse', '--verify', '--quiet', `refs/heads/${BRANCH}`)) return { exitCode: 1, stdout: '' }
        return undefined
      }))
      const w = world(on, { files: repoWith('work'), dirs, store: { [`delegation.tasks.${ID}`]: [{ ...RECORD, sha: GONE }] }, run })
      await $.session.start(sessionStart)
      const from = w.runs.length
      const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
      expect(out.split('\n')[0]).toBe(`${ID}: on work at ${TWIN.slice(0, 10)} (worktree already gone); card recorded`)
      expect(out.split('\n').at(-1)).toBe('publish: git push -u origin work')
      expect(ranOf(w, from).some(a => / (fetch|pull) /.test(` ${a} `) || (a.includes('origin/work') && !a.includes('refs/remotes')))).toBe(false)
      expect(rowsOf(w).at(-1)).toMatchObject({ kind: 'merged', task: ID, sha: TWIN, local: true })
    })

    test('finish gone, the sha not on the local branch yet: the not-yet line names the local branch', async ($, on) => {
      const GONE = 'c0ffeec0ffeec0ffeec0ffeec0ffeec0ffeec0ff'
      const run = happy(localWork('no', argv => {
        if (is(argv, 'git', '-C', ROOT, 'worktree', 'list', '--porcelain')) return { exitCode: 0, stdout: `worktree ${ROOT}\nHEAD 1111111111111111111111111111111111111111\nbranch refs/heads/work\n` }
        if (is(argv, 'git', '-C', ROOT, 'log', '-1', '--format=%T%x09%s', GONE)) return { exitCode: 0, stdout: `${TREE}\tcards: ${ID} merged\n` }
        if (is(argv, 'git', '-C', ROOT, 'merge-base', '--is-ancestor', GONE, 'work')) return { exitCode: 1, stdout: '' }
        return undefined
      }))
      world(on, { files: repoWith('work'), dirs, store: { [`delegation.tasks.${ID}`]: [{ ...RECORD, sha: GONE }] }, run })
      await $.session.start(sessionStart)
      expect(String((await $.command.run(mergeCmd(`${ID} --finish`))).text)).toBe(`${ID}: no worktree on ${BRANCH} and ${GONE} is not in work yet; nothing to merge`)
    })

    test('a merge onto a target that is on the remote writes the merged row with no local, and no publish line', async ($, on) => {
      const run = happy(argv => {
        if (is(argv, 'git', '-C', WT, 'log', '-1', '--format=%T%x09%s', 'HEAD')) return { exitCode: 0, stdout: `${TREE}\tcards: ${ID} merged\n` }
        if (is(argv, 'git', '-C', ROOT, 'merge-base', '--is-ancestor', HEAD, 'origin/work')) return { exitCode: 1, stdout: '' }
        if (is(argv, 'git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/work')) return { exitCode: 0, stdout: `${TWIN}\t${TREE}\tcards: ${ID} merged\n` }
        if (is(argv, 'git', '-C', ROOT, 'show', `${TWIN}:${REL}`)) return { exitCode: 0, stdout: merged }
        return onBranch('work', ['main', 'work'])(argv)
      })
      const w = world(on, { files: repoWith('work'), dirs, store, run })
      await $.session.start(sessionStart)
      await $.command.run(mergeCmd(ID))
      const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
      const row = rowsOf(w).at(-1) as Record<string, unknown>
      expect(row).toMatchObject({ kind: 'merged', task: ID, sha: TWIN })
      expect('local' in row).toBe(false)
      expect(out).not.toContain('publish:')
      // MOD-542: nothing is left to run: no fence and no lead line
    expect(blockOf(out)).toEqual([])
    expect(out).not.toContain('```')
    expect(out).not.toContain('remote:')
    })

    test('the main assistant\'s own guards let the printed fast-forward line run, and the hook that records a hand-run merge writes its accept row', async ($, on) => {
      const w = world(on, { files: files(), store, dirs, run: onBranch('work', ['main']) })
      on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never)
      await $.session.start(sessionStart)
      const r = await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'Bash', command: `git -C ${ROOT} merge --ff-only ${BRANCH}` } as never)
      expect(r.deny).toBeUndefined()
      expect(rowsOf(w).filter(x => x.kind === 'accept' && x.task === ID)).toHaveLength(1)
    })
  })

  test('unset baseRef: unchanged, no branch probe, no note', async ($, on) => {
    const w = world(on, { files: files(), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(w.runs.some(r => r.argv.includes('--verify') && r.argv.some(a => a.startsWith('refs/')))).toBe(false)
    expect(out).not.toContain('is not a branch')
    expect(landParts(out)[1]).toContain('--base main --head')
  })
})

describe('MOD-75: the merge command\'s pure parts (the allowlist shapes are in tests/allow.test.ts)', () => {
  test('arguments: an id, --finish, --review text or --review-file, and nothing else', () => {
    expect(parseMergeArgs(' MOD-1')).toEqual({ id: 'MOD-1', finish: false })
    expect(parseMergeArgs('MOD-1 --finish')).toEqual({ id: 'MOD-1', finish: true })
    expect(parseMergeArgs('MOD-1 --review all good here')).toEqual({ id: 'MOD-1', finish: false, review: 'all good here' })
    expect(parseMergeArgs('MOD-1 --review-file /tmp/r.md')).toEqual({ id: 'MOD-1', finish: false, reviewFile: '/tmp/r.md' })
    expect('error' in parseMergeArgs('')).toBe(true)
    expect('error' in parseMergeArgs('rm -rf /')).toBe(true)
    expect('error' in parseMergeArgs('MOD-1 --finish --review x')).toBe(true)
    expect('error' in parseMergeArgs('MOD-1 --review-file relative.md')).toBe(true)
    expect(parseMergeArgs('MOD-1 --finish --discard')).toEqual({ id: 'MOD-1', finish: true, discard: true })
    expect(parseMergeArgs('MOD-1 --discard')).toEqual({ error: 'refused --discard without --finish' })
  })
  test('cards compare with the status aside and a Review section allowed as extra', () => {
    expect(cardDiff(markMerged(CARD, 'ok'), CARD)).toEqual([])
    expect(cardDiff(markMerged(CARD), CARD.replace('Because.', 'Because, really.'))).toEqual(['- Because, really.', '+ Because.'])
  })
  test('pr.md carries no absolute path or home folder', () => {
    const body = prBody({ body: `## Done when\n\n- ${WT}/hooks/x.ts and /Users/someone/notes.md hold\n`, verdictLine: 'v', gates: [], folders: [WT, ROOT] })
    expect(body).toContain('- [x] hooks/x.ts and ~/notes.md hold')
    expect(body).not.toContain('/Users/')
  })
  test('pr.md carries Refs #n above the generated line for a card with issue, and never a closing word', () => {
    const base = { body: '## Done when\n\n- It works.\n', verdictLine: 'v', gates: [], folders: [WT, ROOT] }
    const body = prBody({ ...base, issue: 12 })
    expect(body).toContain('Refs #12\n\n')
    expect(body.indexOf('Refs #12')).toBeLessThan(body.indexOf('Generated with'))
    expect(body).not.toMatch(/\b(closes|fixes|resolves)\s+#?\d/i)
    expect(prBody(base)).not.toContain('Refs')
  })
  test('a merged task leaves the running and pending lines', () => {
    const merged = [{ task: 'MOD-1', sha: 'abc', at: 0 }]
    expect(labelIsMerged('MOD-1', merged)).toBe(true)
    expect(labelIsMerged('MOD-1/sub', merged)).toBe(true)
    expect(labelIsMerged('MOD-1 (other-repo)', merged)).toBe(true)
    expect(labelIsMerged('MOD-10', merged)).toBe(false)
  })
})

// MOD-372 (#512): a spike card's gate=findings is the built-in findings check, read from the worktree's findings file
const SPIKE_CARD = CARD.replace('gate: validate, node, test', 'gate: findings\nfindings: findings/spike.md\nverdicts: adopt, defer, reject').replace('## Done when', '## Questions\n\n1. Does X hold? (verdict)\n\n## Done when')
const FINDINGS_OK = '# Findings\n\n## Q1\nX holds, see src/a.ts:12.\nVerdict: adopt\n\n## Decisions this implies\n- adopt X\n'
const FINDINGS_RED = '# Findings\n\n## Decisions this implies\n- adopt X\n'
const spikeFiles = (findings: string) => ({ ...files(), [CARD_PATH]: SPIKE_CARD, [`${WT}/findings/spike.md`]: findings })

describe('MOD-372: the merge of a spike card', () => {
  test('a green findings file: the built-in check is the gate, the merge pushes', async ($, on) => {
    const w = world(on, { files: spikeFiles(FINDINGS_OK), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    const ran = w.runs.map(r => r.argv.join(' '))
    expect(ran).not.toContain(`claude plugin validate ${WT}`)
    expect(out).toContain(`gates green at ${HEAD.slice(0, 10)} (findings)`)
    expect(w.files.get(`${ROOT}/.delegation/${ID}/merge-gates.txt`)).toContain('## findings: built-in')
    expect(landParts(out)[0]).toBe(`git -C ${WT} push -u origin ${BRANCH}`)
  })

  test('a red findings file stops the merge before the push', async ($, on) => {
    const w = world(on, { files: spikeFiles(FINDINGS_RED), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).toContain(`${ID}: gate findings failed at ${HEAD.slice(0, 10)}; not pushed`)
    expect(out).toContain('  - Q1 has no section')
    expect(blockOf(out)).toEqual([])
    expect(w.runs.map(r => r.argv.join(' '))).not.toContain(`claude plugin validate ${WT}`)
  })
})

// MOD-545: a task dispatched into another local clone is prepared and finished there; the records go to the session
describe('MOD-545: the merge tool follows a task into its own repo', () => {
  const OTHER_REPO = '/other-repo'
  const OTHER_WT = `${OTHER_REPO}-${ID}`
  const OTHER_CARD = `${OTHER_REPO}/docs/cards/${CARD_NAME}`
  const KEPT_DIR = `${ROOT}/.delegation/cards/other-repo`
  const KEPT_CARD = `${KEPT_DIR}/${CARD_NAME}`
  const OTHER_PORCELAIN = [`worktree ${OTHER_REPO}`, 'HEAD 2222222222222222222222222222222222222222', 'branch refs/heads/main', '', `worktree ${OTHER_WT}`, `HEAD ${HEAD}`, `branch refs/heads/${BRANCH}`, ''].join('\n')
  const TWIN = '9999999999999999999999999999999999999999'
  const TREE = 'aaaa111122223333444455556666777788889999'
  const OTHER_ORIGIN = 'git@github.com:acme/other-app.git'
  const OTHER_REPO_FILE = JSON.stringify({ gateMap: GATES, domains: ['mod'], cardDir: 'docs/cards' })
  const OTHER_WORK_FILE = JSON.stringify({ gateMap: GATES, domains: ['mod'], cardDir: 'docs/cards', baseRef: 'work' })
  /** The other clone's answers: its worktree on the branch, its origin, and (landed) the merged card on origin. */
  const otherRun = (o: { branch?: string; remote?: string[]; origin?: string; landed?: boolean; card?: string } = {}): Answers => argv => {
    const branch = o.branch ?? 'main'
    const remote = o.remote ?? ['main']
    const origin = o.origin ?? OTHER_ORIGIN
    const ok = (stdout: string) => ({ exitCode: 0, stdout })
    if (is(argv, 'git', '-C', OTHER_REPO, 'worktree', 'list', '--porcelain')) return ok(OTHER_PORCELAIN)
    if (is(argv, 'git', '-C', OTHER_REPO, 'rev-parse', '--abbrev-ref', 'HEAD')) return ok(`${branch}\n`)
    if (is(argv, 'git', '-C', OTHER_REPO, 'status', '--porcelain')) return ok('')
    if (is(argv, 'git', '-C', OTHER_REPO, 'remote', 'get-url', 'origin')) return ok(`${origin}\n`)
    if (is(argv, 'git', '-C', OTHER_WT, 'status', '--porcelain')) return ok('')
    if (is(argv, 'git', '-C', OTHER_WT, 'rev-parse', 'HEAD')) return ok(`${HEAD}\n`)
    // the card is tracked in the other clone (not git-ignored)
    if (is(argv, 'git', '-C', OTHER_REPO, 'check-ignore', '-q', '--', `docs/cards/${CARD_NAME}`)) return { exitCode: 1, stdout: '' }
    const m = /^refs\/remotes\/origin\/(.+)$/.exec(argv[argv.length - 1] ?? '')
    if (argv.includes('--verify') && m) return { exitCode: remote.includes(m[1] as string) ? 0 : 1, stdout: '' }
    if (o.landed) {
      if (is(argv, 'git', '-C', OTHER_WT, 'log', '-1', '--format=%T%x09%s', 'HEAD')) return ok(`${TREE}\tcards: ${ID} merged\n`)
      if (is(argv, 'git', '-C', OTHER_REPO, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/main')) return ok(`${TWIN}\t${TREE}\tcards: ${ID} merged\n`)
      if (is(argv, 'git', '-C', OTHER_REPO, 'show', `${TWIN}:docs/cards/${CARD_NAME}`)) return ok(markMerged(o.card ?? CARD))
    }
    return undefined
  }
  const onlyOther = (w: { runs: { argv: string[] }[] }, from = 0) => w.runs.slice(from).map(r => r.argv).filter(a => a[0] === 'git')
  const withOther = (over: Record<string, string> = {}) => ({ ...files(), [`${OTHER_REPO}/.chassis-delegation.json`]: OTHER_REPO_FILE, [OTHER_CARD]: CARD, ...over })
  const otherDirs = { ...dirs, [`${OTHER_REPO}/docs/cards`]: [CARD_NAME] }

  test('red: a merge for a task whose worktree is in another clone prints the block with that clone\'s worktree path and remote', async ($, on) => {
    const w = world(on, { files: withOther(), dirs: otherDirs, store: { ...store, [`delegation.taskRepo.${scopedId(ID, ROOT)}`]: OTHER_REPO }, run: otherRun() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    const lines = landParts(out)
    expect(out).not.toContain('no worktree')
    expect(lines).toContain(`git -C ${OTHER_WT} push -u origin ${BRANCH}`)
    expect(lines.some(l => l.startsWith('gh pr create --repo acme/other-app '))).toBe(true)
    expect(w.runs.length).toBeGreaterThan(0)
  })

  test('every git command of prepare and of finish names the other clone or its worktree, and none names the session\'s repo', async ($, on) => {
    const w = world(on, { files: withOther(), dirs: otherDirs, store: { ...store, [`delegation.taskRepo.${scopedId(ID, ROOT)}`]: OTHER_REPO }, run: otherRun({ landed: true }) })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    await $.command.run(mergeCmd(`${ID} --finish`))
    const git = onlyOther(w)
    expect(git.length).toBeGreaterThan(5)
    for (const a of git) {
      expect([OTHER_REPO, OTHER_WT]).toContain(a[2])
      expect(a).not.toContain(ROOT)
    }
    expect(git.some(a => a.includes('pull'))).toBe(true)
  })

  test('finish writes the merged row to the session ledger with root set to the other repo, and pulls in the other clone', async ($, on) => {
    const w = world(on, { files: withOther(), dirs: otherDirs, store: { ...store, [`delegation.taskRepo.${scopedId(ID, ROOT)}`]: OTHER_REPO }, run: otherRun({ landed: true }) })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    await $.command.run(mergeCmd(`${ID} --finish`))
    expect(onlyOther(w)).toContainEqual([ 'git', '-C', OTHER_REPO, 'pull', '--ff-only' ])
    const rows = (w.files.get(LEDGER) ?? '').trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)
    expect(rows.at(-1)).toMatchObject({ kind: 'merged', task: ID, sha: TWIN, root: OTHER_REPO })
  })

  test('card case one: the other repo has its own config, so the merged card is committed in its worktree', async ($, on) => {
    const w = world(on, { files: withOther(), dirs: otherDirs, store: { ...store, [`delegation.taskRepo.${scopedId(ID, ROOT)}`]: OTHER_REPO }, run: otherRun() })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    const commits = w.runs.filter(r => r.argv.includes('commit'))
    // the merged card is committed in the other worktree; the Testing section may add a second commit to the same file
    expect(commits.length).toBeGreaterThan(0)
    expect(commits.every(r => r.argv[2] === OTHER_WT)).toBe(true)
    expect(w.files.get(`${OTHER_WT}/docs/cards/${CARD_NAME}`)).toContain('status: merged')
  })

  test('card case two: no config in the other repo, so its card stays in the session folder: marked merged in place, nothing committed, the clause says so', async ($, on) => {
    const kept = { ...files(), [`${OTHER_REPO}/package.json`]: '{"scripts":{"test":"node --test"}}', [KEPT_CARD]: CARD.replace('gate: validate, node, test', 'gate: test') }
    const w = world(on, { files: kept, dirs: { ...dirs, [KEPT_DIR]: [CARD_NAME] }, store: { ...store, [`delegation.taskRepo.${scopedId(ID, ROOT)}`]: OTHER_REPO }, run: otherRun() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).toContain(`card kept in the session's folder: ${KEPT_CARD} marked merged`)
    expect(w.files.get(KEPT_CARD)).toContain('status: merged')
    expect(w.runs.some(r => r.argv.includes('commit'))).toBe(false)
  })

  test('card case two at finish: no git show and no git clean for the kept card', async ($, on) => {
    const kept = { ...files(), [`${OTHER_REPO}/package.json`]: '{"scripts":{"test":"node --test"}}', [KEPT_CARD]: CARD.replace('gate: validate, node, test', 'gate: test') }
    const w = world(on, { files: kept, dirs: { ...dirs, [KEPT_DIR]: [CARD_NAME] }, store: { ...store, [`delegation.taskRepo.${scopedId(ID, ROOT)}`]: OTHER_REPO }, run: otherRun({ landed: true }) })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    const from = w.runs.length
    await $.command.run(mergeCmd(`${ID} --finish`))
    const after = onlyOther(w, from)
    expect(after.some(a => a.includes('show'))).toBe(false)
    expect(after.some(a => a.includes('clean'))).toBe(false)
  })

  test('the other repo\'s config names a target branch: the block\'s --base is that branch', async ($, on) => {
    const w = world(on, { files: { ...withOther(), [`${OTHER_REPO}/.chassis-delegation.json`]: OTHER_WORK_FILE }, dirs: otherDirs, store: { ...store, [`delegation.taskRepo.${scopedId(ID, ROOT)}`]: OTHER_REPO }, run: otherRun({ branch: 'work', remote: ['work'] }) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(landParts(out).find(l => l.startsWith('gh pr create'))).toContain('--base work')
    expect(w.runs.length).toBeGreaterThan(0)
  })

  test('a different remote on the other clone: finish runs no gh command and still records the merge', async ($, on) => {
    const issueCard = CARD.replace('status: queued', 'status: queued\nissue: 52')
    const w = world(on, { files: { ...withOther(), [OTHER_CARD]: issueCard }, dirs: otherDirs, store: { ...store, [`delegation.taskRepo.${scopedId(ID, ROOT)}`]: OTHER_REPO }, run: otherRun({ landed: true, origin: 'git@github.com:acme/someone-else.git', card: issueCard }) })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    const from = w.runs.length
    await $.command.run(mergeCmd(`${ID} --finish`))
    expect(w.runs.slice(from).some(r => r.argv[0] === 'gh' && !(r.argv[1] === 'repo' && r.argv[2] === 'view'))).toBe(false)
    const rows = (w.files.get(LEDGER) ?? '').trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)
    expect(rows.some(r => r.kind === 'merged' && r.task === ID)).toBe(true)
  })

  test('card case one: a blocked card in the other repo waiting on this task and on a merged one is released at finish', async ($, on) => {
    const BLOCKED_NAME = 'MOD-9-waiting.md'
    const BLOCKED_PATH = `${OTHER_REPO}/docs/cards/${BLOCKED_NAME}`
    const blocked = CARD.replace('id: MOD-1', 'id: MOD-9').replace('status: queued', 'status: blocked\nblocked_by: [MOD-1, MOD-2]')
    const doneLedger = `${files()[LEDGER]}`.trimEnd() + '\n' + JSON.stringify({ kind: 'merged', task: 'MOD-2', at: '2026-12-01T00:00:00Z' }) + '\n'
    const w = world(on, { files: withOther({ [BLOCKED_PATH]: blocked, [LEDGER]: doneLedger }), dirs: { ...otherDirs, [`${OTHER_REPO}/docs/cards`]: [CARD_NAME, BLOCKED_NAME] }, store: { ...store, [`delegation.taskRepo.${scopedId(ID, ROOT)}`]: OTHER_REPO }, run: otherRun({ landed: true }) })
    await $.session.start(sessionStart)
    await $.command.run(mergeCmd(ID))
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(out.split('\n').some(l => l.startsWith('released: '))).toBe(true)
    expect(w.files.get(BLOCKED_PATH)).toContain('status: queued')
  })
})

describe('MOD-637: no push lines while the pull request text holds a listed word', () => {
  const PUBLIC = '{"visibility":"PUBLIC","defaultBranchRef":{"name":"main"}}'
  const publicRepo = (over: Answers = () => undefined): Answers => happy(argv => over(argv) ?? (argv[0] === 'gh' && argv[1] === 'repo' ? { exitCode: 0, stdout: PUBLIC } : undefined))
  const ASK = '/delegation config redact <words> (the product, customer, employer and repo names you must never publish)'
  const EMPTY_LINE = `not printed: acme/acme-app is public and your redaction list is empty; nothing is posted there until it is set: ${ASK}`
  const withCard = (card: string) => ({ ...files(), [CARD_PATH]: card })
  const titleCard = CARD.replace('title: The thing works', 'title: Globex export works')
  const bodyCard = CARD.replace('- The thing works.', '- Globex works.')
  const issueCard = CARD.replace('status: queued', 'status: queued\nissue: 52')
  const landedOn = (over: Answers = () => undefined): Answers =>
    publicRepo(argv => {
      const o = over(argv)
      if (o) return o
      const TWIN = '9999999999999999999999999999999999999999'
      const TREE = 'aaaa111122223333444455556666777788889999'
      if (is(argv, 'git', '-C', WT, 'log', '-1', '--format=%T%x09%s', 'HEAD')) return { exitCode: 0, stdout: `${TREE}\tcards: ${ID} merged\n` }
      if (is(argv, 'git', '-C', ROOT, 'log', '--format=%H%x09%T%x09%s', '-n', '200', 'origin/main')) return { exitCode: 0, stdout: `${TWIN}\t${TREE}\tcards: ${ID} merged\n` }
      if (is(argv, 'git', '-C', ROOT, 'show', `${TWIN}:docs/cards/${CARD_NAME}`)) return { exitCode: 0, stdout: markMerged(issueCard) }
      return undefined
    })

  test('public repo, a listed word in the title: no fence, the not printed line names title, pr.md exists', { options: { redact: 'globex' } }, async ($, on) => {
    const w = world(on, { files: withCard(titleCard), dirs, store, run: publicRepo() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).not.toContain('```sh')
    expect(out).toMatch(/^not printed: the pull request text holds a word from your redaction list \(title/m)
    expect(out).toContain(`run /delegation merge ${ID} again`)
    expect(out.toLowerCase()).not.toContain('globex')
    expect(w.files.has(`${ROOT}/.delegation/${ID}/pr.md`)).toBe(true)
  })

  test('public repo, the word only in the card body: the line names pr.md and line numbers, not title', { options: { redact: 'globex' } }, async ($, on) => {
    const w = world(on, { files: withCard(bodyCard), dirs, store, run: publicRepo() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(out).not.toContain('```sh')
    expect(out).toMatch(new RegExp(`^not printed: the pull request text holds a word from your redaction list \\(\\.delegation/${ID}/pr\\.md lines? \\d+(, \\d+)*\\)\\.`, 'm'))
    expect(out).not.toMatch(/\(title/)
    expect(w.files.has(`${ROOT}/.delegation/${ID}/pr.md`)).toBe(true)
  })

  test('private repo with a listed word: the block is printed as today', { options: { redact: 'globex' } }, async ($, on) => {
    world(on, { files: withCard(titleCard), dirs, store, run: happy() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(landParts(out)[0]).toBe(`git -C ${WT} push -u origin ${BRANCH}`)
  })

  test('public repo, a list that holds none of the text: the block is printed as today', { options: { redact: 'globex' } }, async ($, on) => {
    world(on, { files: files(), dirs, store, run: publicRepo() })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(mergeCmd(ID))).text)
    expect(landParts(out)[0]).toBe(`git -C ${WT} push -u origin ${BRANCH}`)
    expect(out).not.toContain('not printed:')
  })

  test('public repo, an empty list: prepare prints the whole refusal and no fence; finish closes no issue and the merged row is written', async ($, on) => {
    const w = world(on, { files: withCard(issueCard), dirs, store, run: landedOn() })
    await $.session.start(sessionStart)
    const prep = String((await $.command.run(mergeCmd(ID))).text)
    expect(prep.split('\n').at(-1)).toBe(EMPTY_LINE)
    expect(prep).not.toContain('```')
    const out = String((await $.command.run(mergeCmd(`${ID} --finish`))).text)
    expect(w.runs.some(r => r.argv[0] === 'gh' && r.argv[1] === 'issue' && r.argv[2] === 'close')).toBe(false)
    expect(out).toContain('issue #52 not closed: acme/acme-app is public and your redaction list is empty')
    expect(out).not.toContain('```')
    const rows = (w.files.get(LEDGER) ?? '').trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)
    expect(rows.some(r => r.kind === 'merged' && r.task === ID)).toBe(true)
  })
})
