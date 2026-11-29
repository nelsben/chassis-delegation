// MOD-449 (#651): a card for another repo takes review and reviewSpawn from that repo's own config when it sets them,
// else the session's, each option on its own. Pure: no engine.
import { test, expect, describe } from './kit.mjs'
import { reviewOptsOf } from '../../hooks/lib/repoconfig.ts'

const session = { review: 'on-frontier', reviewSpawn: 'brain' }

describe('reviewOptsOf', () => {
  test('reviewOptsOf takes review and reviewSpawn from the target when set, and the session for each the target leaves unset', () => {
    expect(reviewOptsOf({ review: 'on', reviewSpawn: 'mod' }, session)).toEqual({ review: 'on', reviewSpawn: 'mod' })
    expect(reviewOptsOf({ reviewSpawn: 'mod' }, session)).toEqual({ review: 'on-frontier', reviewSpawn: 'mod' })
    expect(reviewOptsOf({ review: 'off' }, session)).toEqual({ review: 'off', reviewSpawn: 'brain' })
  })
  test('both unset gives the session values', () => {
    expect(reviewOptsOf({}, session)).toEqual(session)
  })
  test('a target value equal to a default still wins over a different session value', () => {
    expect(reviewOptsOf({ reviewSpawn: 'brain' }, { review: 'on', reviewSpawn: 'mod' })).toEqual({ review: 'on', reviewSpawn: 'brain' })
  })
})
