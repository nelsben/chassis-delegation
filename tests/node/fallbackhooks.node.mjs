// MOD-470: the ready fallback starts a worker only where the mod's hooks reach it (Claude Code 2.1.332 or later).
// Pure: no engine, no `$`. Helpers are read off the module namespace so a missing export fails its own test.
import { test, expect, describe } from './kit.mjs'
import * as S from '../../hooks/lib/scheduler.ts'

const UNHOOKED = 'this Claude Code is older than 2.1.332, where a worker the mod starts runs outside its hooks, so the mod does not start it'

describe('MOD-470: fallbackKindOn', () => {
  test("a worktree row on an engine below the floor is 'unhooked'", () => {
    expect(S.fallbackKindOn('worktree', false)).toBe('unhooked')
  })
  test("a worktree row on an engine at the floor stays 'worktree'", () => {
    expect(S.fallbackKindOn('worktree', true)).toBe('worktree')
  })
  test('here, none and unknown come back unchanged either way', () => {
    for (const k of ['here', 'none', 'unknown']) {
      expect(S.fallbackKindOn(k, false)).toBe(k)
      expect(S.fallbackKindOn(k, true)).toBe(k)
    }
  })
})

describe('MOD-470: the ready line and the fallback row', () => {
  test('the wait line for an unhooked row says how long and why the mod does not start it', () => {
    expect(S.readyWaitLine('T-9', 'T-9', 12, 'unhooked').endsWith(`waited 12 min; ${UNHOOKED}`)).toBe(true)
  })
  test("the fallback row ends 'Its hand-back wakes this session.' and never says it runs outside the hooks", () => {
    const row = S.fallbackRow({ label: 'T-9', waited: 10, attempt: 1, budget: 3, agentId: 'agent-3', alias: 'sonnet' })
    expect(row.endsWith('Its hand-back wakes this session.')).toBe(true)
    expect(row.includes("outside the mod's hooks")).toBe(false)
  })
})
