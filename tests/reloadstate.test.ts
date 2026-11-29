import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, sessionStart, ROOT, SCRATCH } from './harness'

// MOD-454: a plugin reload restores the mod's held state at session.start (the `reload` key is seeded the way a reload's own write leaves it).
const KEY = 'chassis-delegation.reload'
const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
const PROMPT = `Your brief is the file ${BRIEF}. Read it whole, then follow it exactly.`
const EMPTY = { wakes: [], wakeSeq: 0, messaged: [], nudgedUp: [], nudgeOpen: false, commented: [], announced: [], waits: [] }
const texts = (w: { submitted: { text: string }[] }) => w.submitted.map(s => s.text)

describe('MOD-454: a reload restores the held state at session.start', () => {
  test('a fresh start writes loads 1', async ($, on) => {
    const w = world(on)
    await $.session.start(sessionStart)
    expect(w.state.get(KEY)).toMatchObject({ loads: 1, wakes: [] })
  })

  test('a start over a seeded snapshot with one held wake and no open turn submits that wake once, and counts the load', async ($, on) => {
    const w = world(on)
    w.state.set(KEY, { ...EMPTY, loads: 1, wakes: [{ text: 'chassis-delegation: T-4 verdict held', ready: '', seq: 1 }], wakeSeq: 1 })
    await $.session.start(sessionStart)
    expect(texts(w).filter(t => t.includes('T-4 verdict held'))).toHaveLength(1)
    expect(w.state.get(KEY)).toMatchObject({ loads: 2 })
  })

  test('a start over a snapshot with a live worker submits the reload line once', { options: { wakeOnVerdict: true } }, async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, listAgents: true, agentId: 'agent-4' })
    await $.agent.spawn(spawnInput({ prompt: PROMPT, cwd: `${ROOT}-T-4` }))
    w.state.set(KEY, { ...EMPTY, loads: 1 })
    await $.session.start(sessionStart)
    const lines = texts(w).filter(t => t.startsWith('chassis-delegation: the mod reloaded while '))
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('T-4')
    expect(lines[0]).toContain('if a verdict does not arrive, call the verdict tool for it')
  })
})
