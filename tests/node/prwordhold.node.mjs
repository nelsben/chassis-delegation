// MOD-637: prWordHold, the pull request text tested against the redaction list before merge prints push lines.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/mergecmd.ts')
const pre = 'the pull request text holds a word from your redaction list ('
const post = '). Change the card\'s text or the file, then run /delegation merge T-1 again'

describe('MOD-637: prWordHold', () => {
  test('the title only', async () => {
    const { prWordHold } = await lib()
    expect(prWordHold({ id: 'T-1', title: 'Fix Globex export', prText: 'clean\ntext', list: ['globex'] })).toBe(`${pre}title${post}`)
  })
  test('lines of the file', async () => {
    const { prWordHold } = await lib()
    const prText = ['a', 'b', 'c', 'about globex', 'e', 'f', 'g', 'h', 'GLOBEX again'].join('\n')
    expect(prWordHold({ id: 'T-1', title: 'Fix export', prText, list: ['globex'] })).toBe(`${pre}.delegation/T-1/pr.md lines 4, 9${post}`)
  })
  test('one line', async () => {
    const { prWordHold } = await lib()
    expect(prWordHold({ id: 'T-1', title: 'Fix', prText: 'a\nglobex\nc', list: ['globex'] })).toBe(`${pre}.delegation/T-1/pr.md line 2${post}`)
  })
  test('both', async () => {
    const { prWordHold } = await lib()
    expect(prWordHold({ id: 'T-1', title: 'Fix Globex export', prText: 'a\nglobex\nc', list: ['globex'] })).toBe(`${pre}title; .delegation/T-1/pr.md line 2${post}`)
  })
  test('inside a longer word counts', async () => {
    const { prWordHold } = await lib()
    expect(prWordHold({ id: 'T-1', title: 'Fix', prText: 'globexcorp', list: ['globex'] })).toBe(`${pre}.delegation/T-1/pr.md line 1${post}`)
  })
  test('nothing found', async () => {
    const { prWordHold } = await lib()
    expect(prWordHold({ id: 'T-1', title: 'Fix', prText: 'a\nb', list: ['globex'] })).toBeUndefined()
  })
  test('the word is never in the text', async () => {
    const { prWordHold } = await lib()
    const t = prWordHold({ id: 'T-1', title: 'Globex', prText: 'GLOBEX\nglobex', list: ['globex'] })
    expect(t.toLowerCase().includes('globex')).toBe(false)
  })
})
