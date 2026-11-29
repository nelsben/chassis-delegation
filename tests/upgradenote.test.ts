// MOD-443: the upgrade note. A set-up repo whose session last ran an older version gets one row at the first prompt,
// with the step for each version since, and its marker then holds the running version.
import { expect, describe } from 'claude-code/testing'
import { test, world, sessionStart, ROOT } from './harness'
import { MOD_VERSION } from '../hooks/lib/version'

const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const MARKER = `${ROOT}/.delegation/seen-version`
const STORE_KEY = `delegation.migrated.${ROOT}`
const DOC = ['# Upgrading', '', '### From 0.9.75 to 0.9.76', '', 'First text.', '', '### From 0.9.76 to 0.9.77', '', 'Second text.', '', '## Later', '', 'Not a step.', ''].join('\n')
const TAIL = 'Tell the person what is owed from this list in one short message, do the steps a brain may do itself, and ask before changing a config or settings file. Steps that say "No action needed" need no mention.'
const NOTE = [
  `chassis-delegation: this repo last ran 0.9.75; the mod is now ${MOD_VERSION}. What to do at each step:`,
  '0.9.75 → 0.9.76: First text.',
  '0.9.76 → 0.9.77: Second text.',
  TAIL,
].join('\n')
const PROMPT = { text: 'carry on', origin: { kind: 'person' } } as never
const notes = (w: { appended: { text: string }[] }) => w.appended.filter(a => a.text.startsWith('chassis-delegation: this repo last ran')).map(a => a.text)

type On = Parameters<typeof world>[0]
/** The world with its file reads served from `files`, and any `docs/upgrading.md` of the plugin answered with DOC. */
function setup(on: On, files: Record<string, string>, store?: Record<string, unknown>) {
  const w = world(on, { files, store, skip: ['fs.read'] })
  on('fs.read', (_$, e) => {
    w.reads.push(e.path)
    if (e.path.endsWith('/docs/upgrading.md')) return { value: DOC } as never
    const text = w.files.get(e.path)
    if (text === undefined) throw new Error(`ENOENT: ${e.path}`)
    return { value: text } as never
  })
  return w
}

describe('MOD-443: the upgrade note at the first prompt after a newer load', () => {
  test('a marker that names an older version: no row at session.start, one note at the first prompt, then the marker holds the running version', async ($, on) => {
    const w = setup(on, { [REPO_FILE]: '{}', [MARKER]: '0.9.75\n' })
    await $.session.start(sessionStart)
    expect(notes(w)).toEqual([])
    await $.prompt.submit(PROMPT)
    expect(notes(w)).toEqual([NOTE])
    expect(w.files.get(MARKER)).toBe(`${MOD_VERSION}\n`)
    await $.prompt.submit(PROMPT)
    expect(notes(w)).toEqual([NOTE])
  })

  test('no marker: the store value for this repo names the old version and gives the same note', async ($, on) => {
    const w = setup(on, { [REPO_FILE]: '{}' }, { [STORE_KEY]: '0.9.75' })
    await $.session.start(sessionStart)
    await $.prompt.submit(PROMPT)
    expect(notes(w)).toEqual([NOTE])
    expect(w.files.get(MARKER)).toBe(`${MOD_VERSION}\n`)
  })

  test('no marker and no store value: no note, and the marker is written at start', async ($, on) => {
    const w = setup(on, { [REPO_FILE]: '{}' })
    await $.session.start(sessionStart)
    await $.prompt.submit(PROMPT)
    expect(notes(w)).toEqual([])
    expect(w.files.get(MARKER)).toBe(`${MOD_VERSION}\n`)
  })

  test('a marker equal to the running version: no note and no write', async ($, on) => {
    const w = setup(on, { [REPO_FILE]: '{}', [MARKER]: MOD_VERSION }) // no newline: a write would add one
    await $.session.start(sessionStart)
    await $.prompt.submit(PROMPT)
    expect(notes(w)).toEqual([])
    expect(w.files.get(MARKER)).toBe(MOD_VERSION)
  })

  test('a repo that is not set up: no note and no marker written', async ($, on) => {
    const w = setup(on, {}, { [STORE_KEY]: '0.9.75' })
    await $.session.start(sessionStart)
    await $.prompt.submit(PROMPT)
    expect(notes(w)).toEqual([])
    expect(w.files.has(MARKER)).toBe(false)
  })

  test('a marker that cannot be read does not stop session.start: the commands are still registered', async ($, on) => {
    const w = world(on, { files: { [REPO_FILE]: '{}' }, skip: ['fs.read'] })
    on('fs.read', (_$, e) => {
      if (e.path === MARKER) throw new Error(`EACCES: ${e.path}`)
      const text = w.files.get(e.path)
      if (text === undefined) throw new Error(`ENOENT: ${e.path}`)
      return { value: text } as never
    })
    await $.session.start(sessionStart)
    expect(w.commands).toContain('delegation')
    expect(w.commands).toContain('dispatch')
  })
})
