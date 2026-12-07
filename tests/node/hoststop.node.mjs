// MOD-553: the host's permission-check stop in a worker's transcript, and the wording of the row. Pure.
import { test, expect, describe } from './kit.mjs'

const H = () => import('../../hooks/lib/handback.ts')
const I = () => import('../../hooks/lib/identity.ts')
const STOP = 'Auto mode is unavailable: the permission check gave no verdict ten times in a row.'

const prompt = text => ({ role: 'user', text, toolUses: [] })
/** a tool result as a user row's toolResults entry */
const userResult = (id, text) => ({ role: 'user', text: '', toolUses: [], toolResults: [{ tool_use_id: id, text, isError: false }] })
/** a tool result as the answered entry of an assistant row's toolUses */
const assistantResult = (id, text) => ({ role: 'assistant', text: '', toolUses: [{ tool_use_id: id, tool: 'Bash', input: { command: 'ls' }, text }] })
/** the call that was not run: no answer */
const unanswered = id => ({ role: 'assistant', text: '', toolUses: [{ tool_use_id: id, tool: 'Bash', input: { command: 'ls' } }] })

describe('MOD-553: hostStopOf', () => {
  test('the stop as the last result of the run, in a user row toolResults entry, gives its text', async () => {
    const { hostStopOf } = await H()
    expect(hostStopOf([prompt('go'), unanswered('t1'), userResult('t1', STOP)])).toBe(STOP)
    expect(hostStopOf([prompt('go'), userResult('t0', 'ok'), userResult('t1', STOP)])).toBe(STOP)
  })

  test('the stop as the last result of the run, in an assistant row answered toolUses entry, gives its text', async () => {
    const { hostStopOf } = await H()
    expect(hostStopOf([prompt('go'), assistantResult('t0', 'ok'), assistantResult('t1', STOP)])).toBe(STOP)
  })

  test('leading white space is dropped before the match, and the text is given as it is', async () => {
    const { hostStopOf } = await H()
    expect(hostStopOf([prompt('go'), userResult('t1', `\n  ${STOP}`)])).toBe(`\n  ${STOP}`)
  })

  test('an ordinary last result gives nothing, in either shape', async () => {
    const { hostStopOf } = await H()
    expect(hostStopOf([prompt('go'), userResult('t1', STOP), userResult('t2', 'ok')])).toBeUndefined()
    expect(hostStopOf([prompt('go'), assistantResult('t1', STOP), assistantResult('t2', 'ok')])).toBeUndefined()
    expect(hostStopOf([prompt('go'), assistantResult('t1', STOP), userResult('t1', STOP), assistantResult('t2', 'ok'), userResult('t2', 'ok')])).toBeUndefined()
  })

  test('a text that only mentions the stop later in its words is no stop', async () => {
    const { hostStopOf } = await H()
    expect(hostStopOf([prompt('go'), userResult('t1', `see: ${STOP}`)])).toBeUndefined()
    expect(hostStopOf([prompt('go'), userResult('t1', 'Auto mode is unavailable')])).toBeUndefined()
  })

  test('an empty run, an empty list and rows with no tool result give nothing', async () => {
    const { hostStopOf } = await H()
    expect(hostStopOf([])).toBeUndefined()
    expect(hostStopOf([prompt('go')])).toBeUndefined()
    expect(hostStopOf([prompt('go'), { role: 'assistant', text: STOP, toolUses: [] }])).toBeUndefined()
    expect(hostStopOf([prompt('go'), unanswered('t1')])).toBeUndefined()
  })

  test('a stop before the last prompt row gives nothing', async () => {
    const { hostStopOf } = await H()
    expect(hostStopOf([prompt('go'), userResult('t1', STOP), prompt('go on'), assistantResult('t2', 'ok')])).toBeUndefined()
    expect(hostStopOf([prompt('go'), userResult('t1', STOP), prompt('go on')])).toBeUndefined()
    expect(hostStopOf([prompt('go'), userResult('t1', 'ok'), prompt('go on'), userResult('t2', STOP)])).toBe(STOP)
  })
})

describe('MOD-553: blockedByHostStop', () => {
  test('the wording, word for word', async () => {
    const { blockedByHostStop } = await I()
    expect(blockedByHostStop('Auto mode is unavailable: x')).toBe("blocked by environment: the host's permission check ended the turn (Auto mode is unavailable: x)")
  })

  test('white space is collapsed and the text is cut to its first 80 characters', async () => {
    const { blockedByHostStop } = await I()
    const long = `Auto mode is unavailable:\n\n  ${'word '.repeat(40)}`
    const got = blockedByHostStop(long)
    const inner = got.slice("blocked by environment: the host's permission check ended the turn (".length, -1)
    expect(inner).toHaveLength(80)
    expect(inner.startsWith('Auto mode is unavailable: word word')).toBe(true)
    expect(inner).not.toMatch(/\s\s|\n/)
    expect(got.endsWith(')')).toBe(true)
  })

  test('the constant is the host text word for word', async () => {
    const { HOST_STOP } = await I()
    expect(HOST_STOP).toBe('Auto mode is unavailable:')
  })
})
