// MOD-608: retireProbe, commitPredates, patchOnTarget and cardOnRef live in hooks/lib/retireprobe.ts and take the engine
// interface and one deps object. Each test builds a stand-in for `$` (only the nouns the code calls) and a stand-in deps object.
import { test, expect, describe } from './kit.mjs'

const R = () => import('../../hooks/lib/retireprobe.ts')
const SHA = 'a'.repeat(40)
const OTHER = 'b'.repeat(40)
const PID = 'c'.repeat(40)
const ok = stdout => ({ ok: true, exitCode: 0, stdout, stderr: '' })
const exit = (code, stdout = '') => ({ ok: true, exitCode: code, stdout, stderr: '' })

const stand = (home = '/repo/', tree = {}) => ({
  session: { root: async () => home },
  fs: {
    list: async d => {
      if (!(d in tree)) throw new Error('ENOENT')
      return Object.keys(tree[d]).map(name => ({ name }))
    },
    read: async p => {
      const i = p.lastIndexOf('/')
      return tree[p.slice(0, i)][p.slice(i + 1)]
    },
  },
})

/** A stand-in deps object: `run` answers from a script by argv text, `landingTarget` returns a fixed ref and folder. */
const deps = (answer, land = { ref: 'origin/main', dir: 'docs/cards' }) => {
  const ran = []
  return {
    ran,
    d: {
      run: async argv => {
        ran.push(argv.join(' '))
        return answer(argv.join(' '))
      },
      landingTarget: async () => land,
    },
  }
}

describe('commitPredates', () => {
  test('true when the commit time is before the spawn', async () => {
    const { commitPredates } = await R()
    const { d } = deps(() => ok('100\n'))
    expect(await commitPredates(stand(), d, '/repo', SHA, 200_000)).toBe(true)
  })
  test('false when the git read fails', async () => {
    const { commitPredates } = await R()
    const { d } = deps(() => exit(128))
    expect(await commitPredates(stand(), d, '/repo', SHA, 200_000)).toBe(false)
  })
})

describe('patchOnTarget', () => {
  test('undefined when the log is empty', async () => {
    const { patchOnTarget } = await R()
    const { d } = deps(() => ok(''))
    expect(await patchOnTarget(stand(), d, '/repo', 'origin/main', PID, 1_000_000)).toBe(undefined)
  })
  test('names the commit whose patch id matches, reading the window with PATCH_ARGS', async () => {
    const { patchOnTarget, PATCH_ARGS } = await R()
    const { d, ran } = deps(argv => (argv.includes(' log ') ? ok('commit x') : ok(`${PID} ${OTHER}\n`)))
    expect(await patchOnTarget(stand(), d, '/repo', 'origin/main', PID, 1_000_000)).toBe(OTHER)
    expect(ran[0].includes(PATCH_ARGS.join(' '))).toBe(true)
  })
})

describe('cardOnRef', () => {
  test('reads the card of the task from origin/main', async () => {
    const { cardOnRef } = await R()
    const { d } = deps(argv => {
      if (argv.includes('ls-tree')) return ok('docs/cards/MOD-1-x.md\n')
      if (argv.includes(' show ')) return ok('# MOD-1\nstatus: open')
      return exit(1)
    })
    const got = await cardOnRef(stand(), d, '/repo', 'origin/main', 'docs/cards', 'MOD-1')
    expect(got?.text).toBe('# MOD-1\nstatus: open')
  })
  test('undefined when another ref does not resolve to a sha', async () => {
    const { cardOnRef } = await R()
    const { d } = deps(() => exit(1))
    expect(await cardOnRef(stand(), d, '/repo', 'feature', 'docs/cards', 'MOD-1')).toBe(undefined)
  })
})

describe('retireProbe', () => {
  test('an ancestor sha is landed', async () => {
    const { retireProbe } = await R()
    const { d } = deps(argv => (argv.includes('merge-base') ? exit(0) : exit(1)))
    const out = await retireProbe(stand(), d, 'MOD-1', SHA, undefined, false, OTHER)
    expect(out.ancestor).toBe(true)
    expect(out.landedSha).toBe(SHA)
    expect(out.root).toBe('/repo')
  })
  test('a cherry-picked sha is picked, with the landed commit named', async () => {
    const { retireProbe } = await R()
    const { d } = deps(argv => {
      if (argv.includes('merge-base')) return exit(1)
      if (argv.includes('--right-only')) return ok(`=${SHA}\n`)
      if (argv.includes('--left-only')) return ok(`=${OTHER}\n`)
      if (argv.includes('--abbrev-ref')) return ok('main\n')
      return exit(1)
    })
    const out = await retireProbe(stand(), d, 'MOD-1', SHA, undefined, false, OTHER)
    expect(out.picked).toBe(true)
    expect(out.landedSha).toBe(OTHER)
  })
  test('card only: reads the card from the target', async () => {
    const { retireProbe } = await R()
    const { d } = deps(argv => {
      if (argv.includes('ls-tree')) return ok('docs/cards/MOD-1-x.md\n')
      if (argv.includes(' show ')) return ok('---\nstatus: merged\n---\n')
      if (argv.includes('--format=%H')) return ok(`${OTHER}\n`)
      return exit(1)
    })
    const out = await retireProbe(stand(), d, 'MOD-1', undefined, undefined, true)
    expect(out.card).toBe('---\nstatus: merged\n---\n')
    expect(out.landedSha).toBe(OTHER)
  })
  test('another repo with no card on either target leaves only the root', async () => {
    const { retireProbe } = await R()
    const { d } = deps(() => exit(1))
    const out = await retireProbe(stand(), d, 'MOD-1', undefined, '/other/', true)
    expect(out).toEqual({ root: '/other' })
  })
})
