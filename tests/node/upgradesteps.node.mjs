// MOD-443: the upgrading page's steps for the versions a repo's session has not run yet. Pure: no `$`.
import { test, expect, describe } from './kit.mjs'
import * as update from '../../hooks/lib/update.ts'

const DOC = [
  '# Upgrading',
  '',
  'intro',
  '',
  '### From 0.9.77 to 0.9.78',
  '',
  'Third text.',
  '',
  '### From 0.9.76 to 0.9.77',
  '',
  'Second text.',
  '',
  '### From 0.9.75 to 0.9.76',
  '',
  'First text.',
  '',
  '## Other',
  '',
  'not a step',
  '',
].join('\n')

const TAIL = 'Tell the person what is owed from this list in one short message, do the steps a brain may do itself, and ask before changing a config or settings file. Steps that say "No action needed" need no mention.'

describe('MOD-443: the upgrade steps', () => {
  test('upgradeSteps returns the sections newer than the old version and not newer than the new one, oldest first', () => {
    const r = update.upgradeSteps(DOC, '0.9.75', '0.9.77')
    expect(r.steps).toEqual([
      { from: '0.9.75', to: '0.9.76', text: 'First text.' },
      { from: '0.9.76', to: '0.9.77', text: 'Second text.' },
    ])
    expect(r.older).toBe(0)
  })

  test('old equal to new gives no steps', () => {
    expect(update.upgradeSteps(DOC, '0.9.77', '0.9.77').steps).toEqual([])
  })

  test('a heading with no version for Y is skipped', () => {
    const doc = `### From 0.3.0 or earlier\n\nold words\n\n${DOC}`
    const r = update.upgradeSteps(doc, '0.0.1', '0.9.78')
    expect(r.steps.some(s => s.text.includes('old words'))).toBe(false)
    expect(r.steps.length).toBe(3)
  })

  test('a section runs to the next ### or ## line', () => {
    const r = update.upgradeSteps(DOC, '0.9.75', '0.9.78')
    expect(r.steps.map(s => s.text)).toEqual(['First text.', 'Second text.', 'Third text.'])
  })

  test('fourteen matching sections give the newest twelve and older 2', () => {
    const doc = Array.from({ length: 14 }, (_, i) => `### From 0.1.${i} to 0.1.${i + 1}\n\ntext ${i + 1}\n`).join('\n')
    const r = update.upgradeSteps(doc, '0.1.0', '0.1.14')
    expect(update.UPGRADE_STEP_CAP).toBe(12)
    expect(r.steps.length).toBe(12)
    expect(r.steps[0]).toEqual({ from: '0.1.2', to: '0.1.3', text: 'text 3' })
    expect(r.steps[11]).toEqual({ from: '0.1.13', to: '0.1.14', text: 'text 14' })
    expect(r.older).toBe(2)
  })

  test('a 900-character section is cut at 600 characters with an ellipsis', () => {
    const r = update.upgradeSteps(`### From 0.9.0 to 0.9.1\n\n${'x'.repeat(900)}\n`, '0.9.0', '0.9.1')
    expect(r.steps[0].text.length).toBe(600)
    expect(r.steps[0].text.endsWith('…')).toBe(true)
  })

  test('upgradeNote is pinned to its exact text, without the older line', () => {
    const note = update.upgradeNote('0.9.75', '0.9.77', update.upgradeSteps(DOC, '0.9.75', '0.9.77'))
    expect(note).toBe([
      'chassis-delegation: this repo last ran 0.9.75; the mod is now 0.9.77. What to do at each step:',
      '0.9.75 → 0.9.76: First text.',
      '0.9.76 → 0.9.77: Second text.',
      TAIL,
    ].join('\n'))
  })

  test('upgradeNote with older steps names how many are left out', () => {
    const doc = Array.from({ length: 14 }, (_, i) => `### From 0.1.${i} to 0.1.${i + 1}\n\ntext ${i + 1}\n`).join('\n')
    const note = update.upgradeNote('0.1.0', '0.1.14', update.upgradeSteps(doc, '0.1.0', '0.1.14'))
    const lines = String(note).split('\n')
    expect(lines[0]).toBe('chassis-delegation: this repo last ran 0.1.0; the mod is now 0.1.14. What to do at each step:')
    expect(lines[1]).toBe('[… 2 older steps are in docs/upgrading.md]')
    expect(lines[2]).toBe('0.1.2 → 0.1.3: text 3')
    expect(lines[13]).toBe('0.1.13 → 0.1.14: text 14')
    expect(lines[14]).toBe(TAIL)
    expect(lines.length).toBe(15)
  })

  test('upgradeNote is undefined when there are no steps', () => {
    expect(update.upgradeNote('0.9.77', '0.9.77', update.upgradeSteps(DOC, '0.9.77', '0.9.77'))).toBeUndefined()
  })
})
