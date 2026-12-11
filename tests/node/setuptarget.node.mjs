// MOD-582: the target line of /delegation setup, the pure half: the target branch against the remote's default branch.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/setup.ts')
const line = async (target, def) => (await lib()).targetLine(target, def)
const WORKER = "target: the remote's default branch is "

describe('MOD-582: targetLine', () => {
  test('target and default the same: no line', async () => {
    expect(await line('main', 'main')).toBe(undefined)
  })
  test('a target that differs from the default: the differs line', async () => {
    expect(await line('release', 'main')).toBe("target: release is not the remote's default branch (main); fine if this repo lands on a long-lived branch on purpose")
  })
  test("a default that looks like a worker's branch: that line alone", async () => {
    expect(await line('main', 'agent/mod/MOD-12')).toBe(`${WORKER}agent/mod/MOD-12, which looks like a worker's branch; set it back in the repo's settings on GitHub`)
    expect(await line('main', 'worktree-agent-ab12')).toBe(`${WORKER}worktree-agent-ab12, which looks like a worker's branch; set it back in the repo's settings on GitHub`)
  })
  test('a default that could not be read: the could-not-be-read line', async () => {
    expect(await line('main', undefined)).toBe("target: the remote's default branch could not be read")
  })
  test('a target of HEAD or a sha: no line', async () => {
    expect(await line('HEAD', 'main')).toBe(undefined)
    expect(await line('abc1234', 'main')).toBe(undefined)
  })
})

describe('MOD-586: the rules line of setupChecks', () => {
  const green = { root: '/w/app', home: '/h', inRepo: true, toplevel: '/w/app', branch: 'main', hasCommit: true, hasOriginMain: true, dirty: false, markers: ['package.json'], packageJson: '{"scripts":{"test":"node --test"}}', pyTests: false, onPath: ['git', 'node', 'npm', 'gh'], shadows: [], childRepos: [], autoDebrief: false }
  test('unset, loose and strict each add one last advice line', async () => {
    const { setupChecks } = await lib()
    const last = rules => { const l = setupChecks({ ...green, rules }); return l[l.length - 1] }
    expect(last('unset')).toEqual({ level: 'advice', ok: true, text: 'rules: loose (not set); /delegation setup --strict makes this repo strict' })
    expect(last('loose').text).toBe('rules: loose')
    expect(last('strict').text).toBe('rules: strict')
  })
  test('without the field there is no rules line, and the line stays last after the debrief line', async () => {
    const { setupChecks } = await lib()
    expect(setupChecks(green).some(l => l.text.startsWith('rules:'))).toBe(false)
    const l = setupChecks({ ...green, autoDebrief: true, rules: 'strict' })
    expect(l.map(x => x.text).slice(-2)).toEqual(['background debrief is on: it spends an agent at a quiet stop', 'rules: strict'])
  })
  test('rulesResult words the three outcomes', async () => {
    const { rulesResult } = await lib()
    expect(rulesResult('strict', 'ok')).toBe('rules: strict (written to .chassis-delegation.json)')
    expect(rulesResult('loose', 'ok')).toBe('rules: loose (written to .chassis-delegation.json)')
    expect(rulesResult('strict', 'missing')).toBe('rules: not written; .chassis-delegation.json does not exist yet (fix the required checks, then run this again)')
    expect(rulesResult('strict', 'bad')).toBe('rules: not written; .chassis-delegation.json is not a JSON object; fix it first')
  })
})

describe('MOD-638: the post fault advice line of setupChecks', () => {
  const green = { root: '/w/app', home: '/h', inRepo: true, toplevel: '/w/app', branch: 'main', hasCommit: true, hasOriginMain: true, dirty: false, markers: ['package.json'], packageJson: '{"scripts":{"test":"node --test"}}', pyTests: false, onPath: ['git', 'node', 'npm', 'gh'], shadows: [], childRepos: [], autoDebrief: false, targetView: { target: 'release', remoteDefault: 'main' }, rules: 'strict' }
  const FAULT = 'o/r is public and your redaction list is empty; nothing is posted there until it is set: /delegation config redact <words>'
  test('the line follows the target line, is advice, and the rules line stays last', async () => {
    const { setupChecks } = await lib()
    const l = setupChecks({ ...green, postFault: FAULT })
    const i = l.findIndex(x => x.text.startsWith('target: release'))
    expect(i >= 0).toBe(true)
    expect(l[i + 1]).toEqual({ level: 'advice', ok: true, text: FAULT })
    expect(l[l.length - 1].text).toBe('rules: strict')
  })
  test('without postFault there is no such line', async () => {
    const { setupChecks } = await lib()
    expect(setupChecks(green).some(x => x.text.includes('redaction list'))).toBe(false)
  })
})
