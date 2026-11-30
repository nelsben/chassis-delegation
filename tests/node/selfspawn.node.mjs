// MOD-447 (#648): a spawn the mod starts itself is known to its own spawn hook by its prompt alone, never by the folder.
import { test, expect, describe } from './kit.mjs'

const S = () => import('../../hooks/lib/scheduler.ts')

describe('MOD-447: selfKey', () => {
  test('one prompt gives one key whatever cwd is given, absent or with a trailing slash', async () => {
    const { selfKey } = await S()
    const prompt = '[[brief v=1 task=T-1 subtask=main]]\nDo it.'
    const key = selfKey(prompt)
    expect(selfKey(prompt, undefined)).toBe(key)
    expect(selfKey(prompt, '/w/repo-T-1')).toBe(key)
    expect(selfKey(prompt, '/w/repo-T-1/')).toBe(key)
    expect(selfKey(prompt, '')).toBe(key)
  })
  test('two different prompts give different keys', async () => {
    const { selfKey } = await S()
    expect(selfKey('one')).not.toBe(selfKey('two'))
  })
  test('the queue key still names the folder (promptKey is unchanged)', async () => {
    const { promptKey } = await S()
    expect(promptKey({ prompt: 'p', cwd: '/a' })).not.toBe(promptKey({ prompt: 'p' }))
  })
})

describe('MOD-460: nearOwnPrompt', () => {
  const briefOf = t => /\[\[brief v=1 task=(\S+)/.exec(t)?.[1]
  test('the same prompt with other whitespace is near', async () => {
    const { nearOwnPrompt } = await S()
    expect(nearOwnPrompt('Do   it.\n\n  now  ', ['Do it. now'], briefOf)).toBe(true)
  })
  test('two prompts naming one brief path are near', async () => {
    const { nearOwnPrompt } = await S()
    const briefPath = t => (t.includes('MOD-9') ? '/w/.delegation/briefs/MOD-9.brief.md' : undefined)
    expect(nearOwnPrompt('Your brief is the file /w/.delegation/briefs/MOD-9.brief.md. Read it.', ['Read the MOD-9 brief /w/.delegation/briefs/MOD-9.brief.md now'], briefPath)).toBe(true)
  })
  test('an unrelated prompt is not near', async () => {
    const { nearOwnPrompt } = await S()
    expect(nearOwnPrompt('Summarise the weather.', ['[[brief v=1 task=T-1 subtask=main]]\nDo it.'], briefOf)).toBe(false)
  })
  test('an empty own list is never near', async () => {
    const { nearOwnPrompt } = await S()
    expect(nearOwnPrompt('[[brief v=1 task=T-1 subtask=main]]', [], briefOf)).toBe(false)
  })
})
