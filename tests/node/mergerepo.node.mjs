// MOD-545: the pure parts of the merge tool that follows a task into its repo (which card case, the kept clause, the issue steps). Pure.
import { test, expect, describe } from './kit.mjs'

const M = () => import('../../hooks/lib/mergecmd.ts')

describe('MOD-545: the merge tool follows a task into its repo, pure parts', () => {
  test('cardKeptSessionClause names the session folder path and says it is marked merged', async () => {
    const { cardKeptSessionClause } = await M()
    expect(cardKeptSessionClause('/s/.delegation/cards/other/T-1-x.md')).toBe("card kept in the session's folder: /s/.delegation/cards/other/T-1-x.md marked merged")
  })

  test('cardCase: the session repo is session; another repo with a config is repo; without one is kept', async () => {
    const { cardCase } = await M()
    expect(cardCase({ other: false, hasConfig: true })).toBe('session')
    expect(cardCase({ other: false, hasConfig: false })).toBe('session')
    expect(cardCase({ other: true, hasConfig: true })).toBe('repo')
    expect(cardCase({ other: true, hasConfig: false })).toBe('kept')
  })

  test('issueStepsRun: the session repo always runs them; another clone only with the same owner and name', async () => {
    const { issueStepsRun } = await M()
    expect(issueStepsRun(true, undefined, undefined)).toBe(true)
    expect(issueStepsRun(false, 'acme/app', 'acme/app')).toBe(true)
    expect(issueStepsRun(false, 'acme/app', 'acme/other')).toBe(false)
    expect(issueStepsRun(false, undefined, 'acme/other')).toBe(false)
    expect(issueStepsRun(false, '', '')).toBe(false)
    expect(issueStepsRun(false, undefined, undefined)).toBe(false)
  })
})
