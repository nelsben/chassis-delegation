// MOD-547: a target branch with no copy on the remote is a fault in the repo's set-up: setup's report and the state section name it while it lasts.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, composeInput, ROOT, type RunAnswer } from './harness'

const GIT_CFG = '[remote "origin"]\n\turl = https://github.com/acme/app.git\n'
const LINE = '- fault: target work has no copy on the remote'
const SETUP_LINE = '· target: work has no copy on the remote; merges finish locally until it is published (git push -u origin work)'
const repoFile = (baseRef?: string) => ({ [`${ROOT}/.chassis-delegation.json`]: JSON.stringify(baseRef === undefined ? {} : { baseRef }) })
/** Which branches the remote and the checkout have; a test moves them. */
const branches = (remote: string[], local: string[]) => ({ remote, local })
const answers = (b: { remote: string[]; local: string[] }) => (argv: string[]): RunAnswer | undefined => {
  const m = /^refs\/(remotes\/origin|heads)\/(.+)$/.exec(argv[argv.length - 1] ?? '')
  if (argv.includes('--verify') && m) return { exitCode: (m[1] === 'heads' ? b.local : b.remote).includes(m[2] as string) ? 0 : 1, stdout: '' }
  return undefined
}
const probesOf = (w: { runs: { argv: string[] }[] }) => w.runs.filter(r => r.argv.some(a => a.startsWith('refs/'))).map(r => r.argv.join(' '))
const stateOf = async ($: { prompt: { compose: (e: never) => Promise<{ sections: readonly { id: string; text: string }[] }> } }) =>
  (await $.prompt.compose(composeInput(['Agent']))).sections.find(s => s.id === 'chassis-delegation:state')?.text ?? ''
const cmd = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never

describe('MOD-547: the state section names a target branch with no copy on the remote', () => {
  test('red: a baseRef branch only the local probe finds puts the fault line in the state section after session start', async ($, on) => {
    world(on, { files: { ...repoFile('work'), [`${ROOT}/.git/config`]: GIT_CFG }, run: answers(branches(['main'], ['work'])) })
    await $.session.start(sessionStart)
    const text = await stateOf($)
    expect(text.split('\n')).toContain(LINE)
  })

  test('the branch on the remote: no fault line', async ($, on) => {
    const w = world(on, { files: { ...repoFile('work'), [`${ROOT}/.git/config`]: GIT_CFG }, run: answers(branches(['main', 'work'], ['work'])) })
    await $.session.start(sessionStart)
    expect(await stateOf($)).not.toContain('fault:')
    expect(probesOf(w)).toEqual([`git -C ${ROOT} rev-parse --verify --quiet refs/remotes/origin/work`])
  })

  test('baseRef unset: no probe command runs and there is no fault', async ($, on) => {
    const w = world(on, { files: { ...repoFile(), [`${ROOT}/.git/config`]: GIT_CFG }, run: answers(branches([], ['work'])) })
    await $.session.start(sessionStart)
    expect(await stateOf($)).not.toContain('fault:')
    expect(probesOf(w)).toEqual([])
  })

  test('a repo with no origin remote: no probe at session start, no fault in the state section or setup report', async ($, on) => {
    const w = world(on, { files: { ...repoFile('work'), [`${ROOT}/.git/config`]: '[core]\n\tbare = false\n' }, run: answers(branches([], ['work'])) })
    await $.session.start(sessionStart)
    expect(probesOf(w)).toEqual([])
    expect(await stateOf($)).not.toContain('fault:')
    const setup = String((await $.command.run(cmd('setup'))).text)
    expect(setup).not.toContain('· target:')
    expect(probesOf(w)).toEqual([])
  })

  test('baseRef HEAD in a repo that has the remote: no probe, no fault', async ($, on) => {
    const w = world(on, { files: { ...repoFile('HEAD'), [`${ROOT}/.git/config`]: GIT_CFG }, run: answers(branches([], ['work'])) })
    await $.session.start(sessionStart)
    expect(probesOf(w)).toEqual([])
    expect(await stateOf($)).not.toContain('fault:')
    expect(String((await $.command.run(cmd('setup'))).text)).not.toContain('· target:')
    expect(probesOf(w)).toEqual([])
  })

  test('the answer is held: a second state section runs no probe', async ($, on) => {
    const w = world(on, { files: { ...repoFile('work'), [`${ROOT}/.git/config`]: GIT_CFG }, run: answers(branches(['main'], ['work'])) })
    await $.session.start(sessionStart)
    const first = await stateOf($)
    const after = probesOf(w).length
    expect(after).toBeGreaterThan(0)
    await w.clock.advance(4000)
    const second = await stateOf($)
    expect(second).toBe(first)
    expect(probesOf(w).length).toBe(after)
  })

  test('a merge call takes the answer again: the remote answers after session start, and the next state section holds no fault', async ($, on) => {
    const b = branches(['main'], ['work'])
    world(on, { files: { ...repoFile('work'), [`${ROOT}/.git/config`]: GIT_CFG }, run: answers(b) })
    await $.session.start(sessionStart)
    expect(await stateOf($)).toContain(LINE)
    b.remote.push('work')
    await $.command.run(cmd('merge MOD-1'))
    expect(await stateOf($)).not.toContain('fault:')
  })

  test('a probe that fails to run leaves the held answer as it was', async ($, on) => {
    const b = branches(['main'], ['work'])
    let down = false
    world(on, { files: { ...repoFile('work'), [`${ROOT}/.git/config`]: GIT_CFG }, run: argv => (down && argv.includes('--verify') ? Promise.reject(new Error('no git')) : answers(b)(argv)) })
    await $.session.start(sessionStart)
    expect(await stateOf($)).toContain(LINE)
    down = true
    await $.command.run(cmd('merge MOD-1'))
    expect(await stateOf($)).toContain(LINE)
  })

  test('/delegation is unchanged: no fault line', async ($, on) => {
    world(on, { files: { ...repoFile('work'), [`${ROOT}/.git/config`]: GIT_CFG }, run: answers(branches(['main'], ['work'])) })
    await $.session.start(sessionStart)
    expect(String((await $.command.run(cmd(''))).text)).not.toContain('fault:')
  })
})

describe('MOD-547: setup reports a target branch with no copy on the remote', () => {
  test('setup prints the target line after the mode line, and takes the answer again at each run', async ($, on) => {
    const b = branches(['main'], ['work'])
    world(on, { files: { ...repoFile('work'), [`${ROOT}/.git/config`]: GIT_CFG }, run: answers(b) })
    await $.session.start(sessionStart)
    const lines = String((await $.command.run(cmd('setup'))).text).split('\n')
    const mode = lines.findIndex(l => l.startsWith('· mode:'))
    expect(mode).toBeGreaterThan(0)
    // the mode line may carry an indented fix line; the target line is the next check
    expect(lines.slice(mode + 1).find(l => !l.startsWith('    '))).toBe(SETUP_LINE)
    b.remote.push('work')
    expect(String((await $.command.run(cmd('setup'))).text)).not.toContain('· target:')
    expect(await stateOf($)).not.toContain('fault:')
  })
})
