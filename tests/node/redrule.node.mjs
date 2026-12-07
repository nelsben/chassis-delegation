// A resume or respawn that reuses the held red file is not sent back: the brief says what the verifier does, and the review says a reused red file is not a fault. Node only: it reads the two template files' text.
import { test, expect, describe } from './kit.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root = fileURLToPath(new URL('../../', import.meta.url))
const read = rel => readFileSync(resolve(root, rel), 'utf8')

const OLD_BRIEF = 'writes a NEW file with the next number'
const NEW_BRIEF = 'A resume or respawn that leaves the red test as it was reports the earlier red file again (one proof of red per task); write a new file with the next number only when the red test changed or the earlier file was refused (a byte-identical copy of a refused file is refuted).'
const NEW_REVIEW = 'A hand-back that reports an earlier attempt\'s red file is not a fault: the mod judged the red evidence, and one proof of red holds for the task.'

describe('MOD-538: the red-file rule at a resume', () => {
  test('the brief no longer says a resume writes a NEW file, and says what the verifier does', () => {
    const brief = read('hooks/templates/brief.md')
    expect(brief.includes(OLD_BRIEF)).toBe(false)
    expect(brief.includes(NEW_BRIEF)).toBe(true)
  })

  test('the review says a hand-back reporting an earlier red file is not a fault', () => {
    const review = read('hooks/templates/review.md')
    expect(review.includes(NEW_REVIEW)).toBe(true)
  })
})
