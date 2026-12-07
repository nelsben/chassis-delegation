// MOD-569 (#851): a worker's next call ends its wait; a wait that follows says nothing and still counts toward the ceiling.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/waitstate.ts')
const MIN = 60_000

describe('MOD-569: waitStep with a wait already said', () => {
  test('a first sighting speaks the wait text', async () => {
    const { waitStep } = await lib()
    expect(waitStep(undefined, 0, 20, 'T-4').say).toBe('T-4 waiting on its own background job (0 min)')
  })

  test('a first sighting after a said wait holds, says nothing and starts the state', async () => {
    const { waitStep } = await lib()
    const b = waitStep(undefined, 5 * MIN, 20, 'T-4', undefined, true)
    expect(b.say).toBe(undefined)
    expect(b.held).toBe(true)
    expect(b.state).toEqual({ since: 5 * MIN })
  })

  test('that state reaches the ceiling and says the stalled line', async () => {
    const { waitStep } = await lib()
    const b = waitStep(undefined, 5 * MIN, 20, 'T-4', undefined, true)
    expect(waitStep(b.state, 25 * MIN, 20, 'T-4').say).toBe('T-4 stalled 20 min; resume or stop it')
  })

  test('said false speaks as no flag does', async () => {
    const { waitStep } = await lib()
    expect(waitStep(undefined, 0, 20, 'T-4', undefined, false).say).toBe('T-4 waiting on its own background job (0 min)')
  })
})
