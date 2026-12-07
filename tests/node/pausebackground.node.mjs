// MOD-573: a pause in an attempt with a background start on record gets the own-job allowance. Pure.
import { test, expect, describe } from './kit.mjs'

const wait = () => import('../../hooks/lib/waitstate.ts')

describe('MOD-573: pauseCapFor reads the background count', () => {
  test('a background start lifts a plain reason to the own-job allowance', async () => {
    const { pauseCapFor } = await wait()
    expect(pauseCapFor('render 3 of 5', 3, 1)).toBe(12)
  })
  test('no background start leaves the cap as it was', async () => {
    const { pauseCapFor } = await wait()
    expect(pauseCapFor('render 3 of 5', 3, 0)).toBe(3)
    expect(pauseCapFor('render 3 of 5', 3)).toBe(3)
  })
  test('a repo cap above twelve is kept', async () => {
    const { pauseCapFor } = await wait()
    expect(pauseCapFor('render 3 of 5', 20, 2)).toBe(20)
  })
  test('the words of the reason still count with no background start', async () => {
    const { pauseCapFor, ownJobWait } = await wait()
    expect(pauseCapFor('my render', 3, 0)).toBe(12)
    expect(ownJobWait('render 3 of 5')).toBe(false)
  })
})
