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

// MOD-629 (#967): a card with no issue is not made for a plan that is not approved, and /delegation plan drop prints how to set a plan aside.
describe('MOD-629: the plan hold', () => {
  const TOOL = 'mcp__chassis-delegation__card'
  const DISPATCH = 'mcp__chassis-delegation__dispatch'
  const CARD_FOLDER = `${ROOT}/agents/tasks`
  const resultText = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
  const O = { options: { briefDir: '/scratch/briefs' } }
  const saving = (extra: object = {}) => JSON.stringify({ version: 2, items: [{ type: 'epic', title: 'Save and resume', children: [{ type: 'feature', title: 'Save', children: [{ type: 'task', title: 'Write the save format', paths: ['src/save/**'], ...extra }] }] }] })
  const LINE = 'refused: this card\'s scope overlaps "Write the save format" in the plan .delegation/plans/save.json, which is not approved. Ask for approval (/delegation plan approve .delegation/plans/save.json) or drop the plan (/delegation plan drop .delegation/plans/save.json)'
  const given = (scope: string[]) => ({ tool: TOOL, title: 'Write the save file', why: 'Players lose a game.', doneWhen: ['a save file is written'], scope, redTest: 'npm test' })
  const holdWorld = (on: never, rules: 'strict' | undefined, plan = saving(), extraFiles: Record<string, string> = {}) =>
    world(on, {
      files: { [REPO_FILE]: JSON.stringify({ gateMap: { test: 'npm test' }, domains: ['ops'], ...(rules !== undefined ? { rules } : {}) }), [`${PLANS}/save.json`]: plan, ...extraFiles },
      dirs: { [CARD_FOLDER]: ['README.md'], [PLANS]: ['save.json'] },
      store: { 'delegation.agentTypes': ['general-purpose'] },
    })
  const cardFiles = (w: { files: Map<string, string> }) => [...w.files.keys()].filter(f => f.startsWith(CARD_FOLDER) && !f.endsWith('README.md'))

  for (const rules of [undefined, 'strict'] as const) {
    test(`${rules ?? 'loose'} repo: the card tool refuses a card whose scope overlaps the plan item and writes no file`, O, async ($, on) => {
      const w = holdWorld(on as never, rules)
      await $.session.start(sessionStart)
      expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(given(['src/save/format.ts']) as never))).toBe(`card refused: ${LINE}`)
      expect(cardFiles(w)).toEqual([])
    })

    test(`${rules ?? 'loose'} repo: a card elsewhere is written as today`, O, async ($, on) => {
      const w = holdWorld(on as never, rules)
      await $.session.start(sessionStart)
      const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(given(['src/menu/**']) as never))
      expect(out).not.toContain('which is not approved')
      if (rules === undefined) expect(cardFiles(w)).toHaveLength(1)
    })
  }

  test('a card that names an issue is not held', O, async ($, on) => {
    const w = holdWorld(on as never, undefined)
    await $.session.start(sessionStart)
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ ...given(['src/save/format.ts']), issue: 12 } as never))
    expect(out).not.toContain('which is not approved')
    expect(cardFiles(w)).toHaveLength(1)
  })

  test('a version 1 plan file with the same paths never refuses', O, async ($, on) => {
    const w = holdWorld(on as never, undefined, JSON.stringify({ items: [{ type: 'epic', title: 'E', children: [{ type: 'task', title: 'Write the save format', paths: ['src/save/**'] }] }] }))
    await $.session.start(sessionStart)
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(given(['src/save/format.ts']) as never))).not.toContain('which is not approved')
    expect(cardFiles(w)).toHaveLength(1)
  })

  test('dispatch of a card written by hand with that scope and no issue is refused with the line', O, async ($, on) => {
    const board = ['---', 'id: OPS-9', 'title: The ninth', 'domain: ops', 'tier: standard', 'status: queued', 'scope: [src/save/format.ts]', 'forbid: []', 'red_test: none', 'gate: test', 'budget: 2-attempts', '---', '## Why', '', 'A card.', ''].join('\n')
    const file = `${CARD_FOLDER}/OPS-9-the-ninth.md`
    world(on as never, { files: { [REPO_FILE]: JSON.stringify({ gateMap: { test: 'npm test' }, domains: ['ops'] }), [`${PLANS}/save.json`]: saving(), [file]: board }, dirs: { [CARD_FOLDER]: ['README.md', 'OPS-9-the-ninth.md'], [PLANS]: ['save.json'] }, store: { 'delegation.agentTypes': ['general-purpose'] } })
    await $.session.start(sessionStart)
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: DISPATCH, task: 'OPS-9', dryRun: true } as never))).toBe(`/dispatch OPS-9: refused — ${LINE}`)
  })

  test('/delegation plan drop prints the sh block with both quoted paths and leaves the file; after the move the card is written and the plan is not listed', O, async ($, on) => {
    const w = holdWorld(on as never, undefined)
    await $.session.start(sessionStart)
    const out = String((await cmd($, 'plan drop save.json') as { text?: string }).text ?? '')
    expect(out).toBe([`plan drop: run this to set .delegation/plans/save.json aside (nothing is filed or deleted):`, '```sh', `mkdir -p '${PLANS}/dropped' && mv '${PLANS}/save.json' '${PLANS}/dropped/'`, '```'].join('\n'))
    expect(w.files.has(`${PLANS}/save.json`)).toBe(true)
    w.files.set(`${PLANS}/dropped/save.json`, w.files.get(`${PLANS}/save.json`) ?? '')
    w.files.delete(`${PLANS}/save.json`)
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(given(['src/save/format.ts']) as never))).not.toContain('which is not approved')
    expect(cardFiles(w)).toHaveLength(1)
    expect(JSON.stringify(await cmd($, 'plan'))).not.toContain('save.json')
  })

  test('/delegation plan drop: a filed item, a missing file, a file outside the folder and a name taken in dropped/ each print their line', O, async ($, on) => {
    const w = holdWorld(on as never, undefined, saving({ issue: 12 }), { [`${PLANS}/taken.json`]: saving(), [`${PLANS}/dropped/taken.json`]: saving() })
    await $.session.start(sessionStart)
    const say = async (args: string) => String(((await cmd($, args)) as { text?: string }).text ?? '')
    expect(await say('plan drop save.json')).toBe('plan drop: refused: .delegation/plans/save.json has filed items (#12); a plan with a filed item is not dropped')
    expect(await say('plan drop nothing.json')).toBe('plan drop: .delegation/plans/nothing.json does not exist')
    expect(await say('plan drop ../x.json')).toBe('plan drop: ../x.json is not a plan file in .delegation/plans')
    expect(await say('plan drop dropped/taken.json')).toBe('plan drop: dropped/taken.json is not a plan file in .delegation/plans')
    expect(await say('plan drop .delegation/plans/dropped/taken.json')).toBe('plan drop: .delegation/plans/dropped/taken.json is not a plan file in .delegation/plans')
    expect(await say('plan drop taken.json')).toBe('plan drop: refused: .delegation/plans/dropped/taken.json exists; rename the plan file first')
    expect(w.files.has(`${PLANS}/save.json`)).toBe(true)
  })
})

// MOD-630 (#968): /delegation plan approve records the owner's approval in the plan file and the store.
describe('MOD-630: /delegation plan approve', () => {
  const TOOL = 'mcp__chassis-delegation__card'
  const CARD_FOLDER = `${ROOT}/agents/tasks`
  const resultText = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
  const O = { options: { briefDir: '/scratch/briefs' } }
  const A = { line: 'It saves', check: 'test' }
  const plan = (extra: object = {}) => JSON.stringify({ version: 2, items: [{ type: 'epic', key: 'save', title: 'Save and resume', outcome: 'Players resume', acceptance: [A], ...extra, children: [{ type: 'feature', key: 'fmt', title: 'Save', outcome: 'A format', acceptance: [A], paths: ['src/save/**'], children: [{ type: 'task', title: 'Write the save format', paths: ['src/save/**'], checks: ['test'] }] }] }] })
  const FILE = `${PLANS}/save.json`
  const KEY = (k: string) => `delegation.planApproval.${FILE}#${k}`
  const given = (scope: string[]) => ({ tool: TOOL, title: 'Write the save file', why: 'Players lose a game.', doneWhen: ['a save file is written'], scope, redTest: 'npm test' })
  const mk = (on: never, rules: 'strict' | undefined, source = plan()) =>
    world(on, {
      files: { [REPO_FILE]: JSON.stringify({ gateMap: { test: 'npm test' }, domains: ['ops'], ...(rules !== undefined ? { rules } : {}) }), [FILE]: source },
      dirs: { [CARD_FOLDER]: ['README.md'], [PLANS]: ['save.json'] },
      store: { 'delegation.agentTypes': ['general-purpose'] },
    })
  const say = async ($: any, args: string, kind = 'composer') => String(((await $.command.run({ command: 'delegation', args, origin: { kind }, presentation: { isFullscreen: false, columns: 120 } } as never)) as { text?: string }).text ?? '')
  const cardFiles = (w: { files: Map<string, string> }) => [...w.files.keys()].filter(f => f.startsWith(CARD_FOLDER) && !f.endsWith('README.md'))

  test('a composer approves: the file gains approved, the store gains records, the lines print', O, async ($, on) => {
    const w = mk(on as never, undefined)
    await $.session.start(sessionStart)
    const out = await say($, 'plan approve save.json')
    const file = JSON.parse(w.files.get(FILE) ?? '{}')
    const epic = file.items[0]
    expect(epic.approved.on).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(epic.approved.sum).toMatch(/^[0-9a-f]{12}$/)
    expect(epic.children[0].approved.sum).toMatch(/^[0-9a-f]{12}$/)
    expect(w.store.get(KEY('save'))).toEqual({ sum: epic.approved.sum, on: epic.approved.on })
    expect(w.store.get(KEY('fmt'))).toEqual({ sum: epic.children[0].approved.sum, on: epic.children[0].approved.on })
    expect(out.split('\n')).toEqual([`approved: save "Save and resume" · sum ${epic.approved.sum}`, `approved: fmt "Save" · sum ${epic.children[0].approved.sum}`, 'file it: /delegation tree import .delegation/plans/save.json --confirm'])
    expect(await say($, 'plan')).toContain('save.json · approved, not filed')
  })

  test('a bridge origin prints the bridge line and changes nothing', O, async ($, on) => {
    const w = mk(on as never, undefined)
    await $.session.start(sessionStart)
    const before = w.files.get(FILE)
    expect(await say($, 'plan approve save.json', 'bridge')).toBe("approval is the person's: type this command in the session's own window, not over Remote Control")
    expect(await say($, 'plan approve save.json', 'plugin')).toBe("approval is the person's: type the command")
    expect(w.files.get(FILE)).toBe(before)
    expect([...w.store.keys()].filter(k => k.startsWith('delegation.planApproval'))).toEqual([])
  })

  test('a strict repo refuses a plan that fails its check and leaves the file; a loose repo prints the block and approves', O, async ($, on) => {
    const bad = JSON.stringify({ version: 2, items: [{ type: 'epic', key: 'e', title: 'E', children: [{ type: 'feature', key: 'f', title: 'F', paths: ['a/**'], children: [{ type: 'task', title: 'T', paths: ['a/x.ts'] }] }] }] })
    const w = mk(on as never, 'strict', bad)
    await $.session.start(sessionStart)
    const out = await say($, 'plan approve save.json')
    expect(out).toContain('plan check (strict)')
    expect(out.split('\n').at(-1)).toBe('plan approve: refused: .delegation/plans/save.json fails its check; nothing approved')
    expect(w.files.get(FILE)).toBe(bad)
  })

  test('a loose repo with a failing plan prints the block above the approval lines', O, async ($, on) => {
    const bad = JSON.stringify({ version: 2, items: [{ type: 'epic', key: 'e', title: 'E', children: [{ type: 'feature', key: 'f', title: 'F', paths: ['a/**'], children: [{ type: 'task', title: 'T', paths: ['a/x.ts'] }] }] }] })
    const w = mk(on as never, undefined, bad)
    await $.session.start(sessionStart)
    const out = await say($, 'plan approve save.json e')
    expect(out).toContain('plan check (loose)')
    expect(out).toContain('approved: e "E" · sum ')
    expect(JSON.parse(w.files.get(FILE) ?? '{}').items[0].approved.sum).toMatch(/^[0-9a-f]{12}$/)
  })

  test('the refusals of the card, one line each', O, async ($, on) => {
    const w = mk(on as never, undefined, JSON.stringify({ version: 2, items: [{ type: 'epic', title: 'No key', children: [] }] }))
    w.files.set(`${PLANS}/v1.json`, JSON.stringify({ items: [{ type: 'task', title: 'T', paths: ['a'] }] }))
    w.files.set(`${PLANS}/broken.json`, JSON.stringify({ version: 2, items: [{ type: 'epic', title: '' }] }))
    await $.session.start(sessionStart)
    expect(await say($, 'plan approve ../x.json')).toBe('plan approve: ../x.json is not a plan file in .delegation/plans')
    expect(await say($, 'plan approve nothing.json')).toBe('plan approve: .delegation/plans/nothing.json does not exist')
    expect(await say($, 'plan approve v1.json')).toBe('plan approve: .delegation/plans/v1.json is not a version 2 plan file')
    expect((await say($, 'plan approve broken.json')).split('\n')[0]).toBe('plan approve: .delegation/plans/broken.json does not parse:')
    expect(await say($, 'plan approve save.json')).toBe('plan approve: refused: items[0] "No key" has no key; give every epic and feature a key')
    w.files.set(FILE, plan())
    expect(await say($, 'plan approve save.json nope')).toBe('plan approve: "nope" is no epic or feature key in .delegation/plans/save.json')
  })

  test('after approval the held card is no longer held: loose writes it, strict is refused by the issue rule only', O, async ($, on) => {
    const w = mk(on as never, undefined)
    await $.session.start(sessionStart)
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(given(['src/save/format.ts']) as never))).toContain('which is not approved')
    await say($, 'plan approve save.json')
    const out = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(given(['src/save/format.ts']) as never))
    expect(out).not.toContain('which is not approved')
    expect(cardFiles(w)).toHaveLength(1)
  })

  test('strict: after approval the plan line is gone', O, async ($, on) => {
    mk(on as never, 'strict')
    await $.session.start(sessionStart)
    await say($, 'plan approve save.json')
    expect(resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call(given(['src/save/format.ts']) as never))).not.toContain('which is not approved')
  })

  test('an edit to the epic outcome after approval reads changed since approval; a missing record reads not recorded here', O, async ($, on) => {
    const w = mk(on as never, undefined)
    await $.session.start(sessionStart)
    await say($, 'plan approve save.json')
    const file = JSON.parse(w.files.get(FILE) ?? '{}')
    file.items[0].outcome = 'Players resume anywhere'
    w.files.set(FILE, JSON.stringify(file))
    const out = await say($, 'plan')
    expect(out).toContain('save.json · waits for approval')
    expect(out).toContain('  save: changed since approval')
    w.store.delete(KEY('fmt'))
    expect(await say($, 'plan')).toContain('  fmt: approval not recorded here · type /delegation plan approve .delegation/plans/save.json fmt')
  })

  test('plan drop of an approved plan deletes its store keys', O, async ($, on) => {
    const w = mk(on as never, undefined)
    await $.session.start(sessionStart)
    await say($, 'plan approve save.json')
    w.store.set('delegation.planApproval./other/x.json#k', { sum: 'a', on: 'b' })
    expect(await say($, 'plan drop save.json')).toContain('mkdir -p')
    expect([...w.store.keys()].filter(k => k.startsWith('delegation.planApproval'))).toEqual(['delegation.planApproval./other/x.json#k'])
  })
})
