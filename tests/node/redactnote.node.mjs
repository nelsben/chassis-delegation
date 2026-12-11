// MOD-644: setting the redaction list names the words it dropped and warns on short words. Pure.
import { test, expect, describe } from './kit.mjs'

const R = () => import('../../hooks/lib/redact.ts')

describe('MOD-644: redactSetNotes', () => {
  test('nothing dropped and no short word gives no line', async () => {
    const { redactSetNotes } = await R()
    expect(redactSetNotes([], ['acme', 'big corp'])).toEqual([])
    expect(redactSetNotes(['acme'], ['acme', 'other'])).toEqual([])
  })
  test('a dropped word, compared in any case, gives the dropped note with n, m and the earlier order', async () => {
    const { redactSetNotes } = await R()
    expect(redactSetNotes(['Acme', 'beta', 'gamma corp'], ['ACME'])).toEqual([
      'note: this replaced the whole list; 2 of its 3 earlier words left it: beta, gamma corp. Set the list again with them in it to keep them.',
    ])
    expect(redactSetNotes(['acme', 'beta'], [])).toEqual([
      'note: this replaced the whole list; 2 of its 2 earlier words left it: acme, beta. Set the list again with them in it to keep them.',
    ])
    expect(redactSetNotes(['one'], ['two-word'])[0]).toContain('1 of its 1 earlier words left it: one.')
  })
  test('a three-character word gives the short note', async () => {
    const { redactSetNotes } = await R()
    expect(redactSetNotes([], ['acme', 'abc'])).toEqual([
      'note: "abc" has fewer than 4 characters; the post and merge checks find a listed word inside longer words too, in any case, so it may hold ordinary text. A longer form, such as "abc-", holds less.',
    ])
  })
  test('both together give the dropped note first', async () => {
    const { redactSetNotes } = await R()
    const out = redactSetNotes(['acme'], ['abc', 'ab'])
    expect(out.length).toBe(3)
    expect(out[0].startsWith('note: this replaced the whole list; 1 of its 1 earlier words left it: acme.')).toBe(true)
    expect(out[1]).toContain('"abc"')
    expect(out[2]).toContain('"ab"')
  })
})
