// MOD-623 (#956): with planRoutine the state section carries the routine's two posture lines.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, composeInput, mainTurn, ROOT } from './harness'
import { PLAN_FIRST_POSTURE, ROUTINE_POSTURE } from '../hooks/lib/brain'
import { brainAdvisorLine } from '../hooks/lib/advisor'

const ME = 'mine-session-0001'
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const gitCfg = `[remote "origin"]\n\turl = https://github.com/acme/acme-app.git\n`
const iss = (number: number, type: string, parent?: number, state = 'OPEN') => ({ number, title: `Item ${number}`, state, labels: [{ name: `type:${type}` }], ...(parent !== undefined ? { parent: { number: parent } } : {}) })
const LIST = JSON.stringify([iss(12, 'epic'), iss(14, 'story', 12)])
const ENTRIES = JSON.stringify({ number: 12, state: 'OPEN', comments: [] })
const view12 = JSON.stringify({ number: 12, title: 'Export rework', state: 'OPEN', labels: [{ name: 'type:epic' }], body: '', subIssues: [] })
const sect = async ($: any) => (await $.prompt.compose(composeInput(['Agent']))).sections.at(-1)?.text ?? ''
const world1 = (on: any, early: string[], rules?: string) =>
  world(on, {
    sessionId: ME,
    files: { [REPO_FILE]: JSON.stringify({ gateMap: { node: 'node t.mjs' }, domains: ['mod'], early, ...(rules ? { rules } : {}) }), [`${ROOT}/.git/config`]: gitCfg },
    run: async (argv: string[]) => {
      if (argv[0] !== 'gh') return undefined
      if (argv[2] === 'list') return { exitCode: 0, stdout: LIST }
      if (argv[2] === 'view' && argv.includes('number,state,comments')) return { exitCode: 0, stdout: ENTRIES }
      return { exitCode: 0, stdout: view12 }
    },
  })
// the family a default test world runs as (claude-sonnet-5-5)
const ADVISOR = brainAdvisorLine('sonnet')

describe('MOD-623: the routine lines', () => {
  test('with planRoutine the section holds both lines, the first directly after the advisor line', async ($, on) => {
    world1(on, ['planRoutine'])
    await $.session.start(sessionStart)
    const lines = (await sect($)).split('\n')
    const i = lines.indexOf(ADVISOR)
    expect(i).toBeGreaterThanOrEqual(0)
    expect(lines[i + 1]).toBe(ROUTINE_POSTURE[0])
    expect(lines[i + 2]).toBe(ROUTINE_POSTURE[1])
  })

  test('with a focus both lines come before the focus line; with no focus they are still there', async ($, on) => {
    world1(on, ['planRoutine'])
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn())
    const none = await sect($)
    expect(none).toContain(ROUTINE_POSTURE[0])
    expect(none).toContain(ROUTINE_POSTURE[1])
    await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: 'mcp__chassis-delegation__tree', issue: 12, focus: true } as never)
    await $.turn.complete(mainTurn())
    const lines = (await sect($)).split('\n')
    const f = lines.findIndex((l: string) => l.startsWith('- focus: #12'))
    expect(f).toBeGreaterThan(0)
    expect(lines.indexOf(ROUTINE_POSTURE[0])).toBeGreaterThanOrEqual(0)
    expect(lines.indexOf(ROUTINE_POSTURE[0])).toBeLessThan(f)
    expect(lines.indexOf(ROUTINE_POSTURE[1])).toBeLessThan(f)
  })

  test('without planRoutine the section holds neither line', async ($, on) => {
    world1(on, [])
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn())
    const t = await sect($)
    expect(t).not.toContain(ROUTINE_POSTURE[0])
    expect(t).not.toContain(ROUTINE_POSTURE[1])
  })

  test('MOD-628: in a strict repo the plan-first line follows the two routine lines; in a loose repo it is absent', async ($, on) => {
    world1(on, ['planRoutine'], 'strict')
    await $.session.start(sessionStart)
    const lines = (await sect($)).split('\n')
    expect(lines[lines.indexOf(ROUTINE_POSTURE[1]!) + 1]).toBe(PLAN_FIRST_POSTURE)
  })

  test('MOD-628: a loose repo has no plan-first line', async ($, on) => {
    world1(on, ['planRoutine'])
    await $.session.start(sessionStart)
    expect(await sect($)).not.toContain(PLAN_FIRST_POSTURE)
  })
})
