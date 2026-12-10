// MOD-623 (#956): the planning skill's file and the routine's two posture lines. Pure.
import { test, expect, describe } from './kit.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FILE = fileURLToPath(new URL('../../skills/planning/SKILL.md', import.meta.url))

describe('MOD-623: the planning skill', () => {
  test('the file starts with front matter that names the skill and says when to load it', () => {
    const text = readFileSync(FILE, 'utf8')
    expect(text.startsWith('---')).toBe(true)
    const front = text.split('\n---')[0]
    expect(front.split('\n')).toContain('name: planning')
    const desc = front.split('\n').find(l => l.startsWith('description:'))
    expect(desc).toBeDefined()
    expect(desc.includes('Load it before writing a plan file or an Update entry.')).toBe(true)
  })
  test('the text has exactly the six second-level headings, in order', () => {
    const heads = readFileSync(FILE, 'utf8').split('\n').filter(l => l.startsWith('## ')).map(l => l.slice(3))
    expect(heads).toEqual(['The interview', 'Slicing', 'An acceptance line', 'Order', 'Decisions and questions', 'An update'])
  })
  test('ROUTINE_POSTURE has two entries and the first starts with Project work:', async () => {
    const { ROUTINE_POSTURE } = await import('../../hooks/lib/brain.ts')
    expect(ROUTINE_POSTURE.length).toBe(2)
    expect(ROUTINE_POSTURE[0].startsWith('Project work:')).toBe(true)
  })
})
