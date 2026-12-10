// MOD-628 (#965): /delegation plan prints where a plan file goes, lists the plan files with their state, and the state section shows each open plan.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, composeInput, mainTurn, ROOT } from './harness'

const PLANS = `${ROOT}/.delegation/plans`
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const acc = { line: 'It runs on a save', check: 'unit' }
const good = JSON.stringify({ version: 2, items: [{ type: 'epic', title: 'E', outcome: 'O', acceptance: [acc], children: [{ type: 'task', title: 'T', paths: ['a.ts'] }] }] })
const failing = JSON.stringify({ version: 2, items: [{ type: 'epic', title: 'E', children: [{ type: 'task', title: 'T', paths: ['a.ts'] }] }] })
const v1 = JSON.stringify({ items: [{ type: 'task', title: 'T', paths: ['a.ts'] }] })
const repo = (extra: object = {}) => JSON.stringify({ gateMap: { unit: 'node t.mjs' }, domains: ['mod'], ...extra })
const cmd = ($: any, args: string) => $.command.run({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)
const sect = async ($: any) => (await $.prompt.compose(composeInput(['Agent']))).sections.at(-1)?.text ?? ''

describe('MOD-628: /delegation plan', () => {
  test('a sentence prints the path and the steps and writes no file', async ($, on) => {
    const w = world(on, { files: { [REPO_FILE]: repo() } })
    await $.session.start(sessionStart)
    const before = [...w.files.keys()].sort()
    const out = await cmd($, 'plan a player can save and resume')
    const text = JSON.stringify(out)
    expect(text).toContain('plan file: .delegation/plans/a-player-can-save-and-resume.json')
    expect(text).toContain('check it: /delegation tree import .delegation/plans/a-player-can-save-and-resume.json --dry-run')
    expect([...w.files.keys()].sort()).toEqual(before)
  })

  test('with no sentence it lists the version 2 files with their state and leaves out a version 1 file', async ($, on) => {
    world(on, { files: { [REPO_FILE]: repo({ rules: 'strict' }), [`${PLANS}/old.json`]: v1, [`${PLANS}/new.json`]: failing }, dirs: { [PLANS]: ['old.json', 'new.json'] } })
    await $.session.start(sessionStart)
    const text = JSON.stringify(await cmd($, 'plan'))
    expect(text).toContain('plans (1):')
    expect(text).toMatch(/new\.json \\u00b7 check fails \(\d+\)|new\.json · check fails \(\d+\)/)
    expect(text).not.toContain('old.json')
  })

  test('a sentence naming an existing file says so', async ($, on) => {
    world(on, { files: { [REPO_FILE]: repo(), [`${PLANS}/save.json`]: good }, dirs: { [PLANS]: ['save.json'] } })
    await $.session.start(sessionStart)
    expect(JSON.stringify(await cmd($, 'plan save'))).toContain('(exists: waits for approval)')
  })
})

describe('MOD-628: the state section', () => {
  test('with planRoutine and a strict repo the failing plan has its line; without planRoutine there is none', async ($, on) => {
    world(on, { sessionId: 'mine-session-0001', files: { [REPO_FILE]: repo({ rules: 'strict', early: ['planRoutine'] }), [`${PLANS}/save.json`]: failing }, dirs: { [PLANS]: ['save.json'] } })
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn())
    expect(await sect($)).toMatch(/^- plan: save\.json · check fails \(\d+\)$/m)
  })

  test('without planRoutine the section holds no plan line', async ($, on) => {
    world(on, { sessionId: 'mine-session-0001', files: { [REPO_FILE]: repo({ rules: 'strict' }), [`${PLANS}/save.json`]: failing }, dirs: { [PLANS]: ['save.json'] } })
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn())
    expect(await sect($)).not.toMatch(/^- plan: /m)
  })

  test('two composes inside a minute read the folder once; after 60 seconds it is read again', async ($, on) => {
    const w = world(on, { sessionId: 'mine-session-0001', files: { [REPO_FILE]: repo({ rules: 'strict', early: ['planRoutine'] }), [`${PLANS}/a.json`]: failing }, dirs: { [PLANS]: ['a.json'] } })
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn())
    expect(await sect($)).toContain('- plan: a.json')
    w.files.set(`${PLANS}/b.json`, failing)
    w.mtimes.set(`${PLANS}/b.json`, 5)
    expect(await sect($)).not.toContain('- plan: b.json')
    await w.clock.advance(60_000)
    expect(await sect($)).toContain('- plan: b.json')
  })
})
