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
