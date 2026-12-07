// MOD-565 (#842): a brief with no budget= gets the fixed default of 2 attempts; the option that set it is gone.
import { expect } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, sessionStart } from './harness'

const brief = (task: string, over = '') => `[[brief v=1 task=${task} subtask=main purpose=build tier=standard${over}]]\nDo it.`

test('a brief with no budget= gets two attempts', async ($, on) => {
  const w = world(on)
  await $.session.start(sessionStart)
  await $.agent.spawn(spawnInput({ prompt: brief('T-5') }))
  expect(w.notices).toContain('tier=standard → sonnet (brief) · attempt 1/2')
})
