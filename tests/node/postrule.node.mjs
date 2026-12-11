// MOD-636: postRefusal, the rule that nothing is filed on a public repo while the redaction list is empty.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/postrule.ts')
const ASK = '/delegation config redact <words> (the product, customer, employer and repo names you must never publish)'

describe('MOD-636: postRefusal', () => {
  test('public with no words is refused with the whole line', async () => {
    const { postRefusal, REDACT_ASK } = await lib()
    expect(REDACT_ASK).toBe(ASK)
    expect(postRefusal('o/r', 'public', 0)).toBe(`o/r is public and your redaction list is empty; nothing is posted there until it is set: ${ASK}`)
  })
  test('unknown with no words is refused with the whole line', async () => {
    const { postRefusal } = await lib()
    expect(postRefusal('o/r', 'unknown', 0)).toBe(`o/r's visibility could not be read, so it is treated as public, and your redaction list is empty; nothing is posted there until it is set: ${ASK}`)
  })
  test('private with no words is not refused', async () => {
    const { postRefusal } = await lib()
    expect(postRefusal('o/r', 'private', 0)).toBeUndefined()
  })
  test('one word or more is never refused', async () => {
    const { postRefusal } = await lib()
    for (const v of ['public', 'private', 'unknown']) expect(postRefusal('o/r', v, 1)).toBeUndefined()
  })
})
