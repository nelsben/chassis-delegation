// MOD-607: hooks/lib/cardrun.ts holds runCardBody and upstreamNames. Each test builds a small stand-in for `$` (only the
// nouns the code calls) and a stand-in deps object.
import { test, expect, describe } from './kit.mjs'

const C = () => import('../../hooks/lib/cardrun.ts')

/** A stand-in `$`: a root and an in-memory folder listing. */
const stand = (lists = {}) => ({
  session: { root: async () => '/repo' },
  fs: {
    list: async f => {
      if (!(f in lists)) throw new Error('ENOENT')
      return lists[f].map(name => ({ name }))
    },
    write: async () => {},
    read: async () => {
      throw new Error('ENOENT')
    },
    exists: async () => false,
  },
  model: { classify: async () => undefined },
})

/** A stand-in deps object: `run` answers from a script, `cfg` is a live getter. */
const deps = (o = {}) => {
  const ran = []
  const d = {
    run: async argv => {
      ran.push(argv)
      return o.run ? o.run(argv) : { ok: true, exitCode: 0, stdout: '', stderr: '' }
    },
    loadRepoConfig: async () => {},
    sessionIdOf: async () => '',
    ledgerAt: async () => ({ text: '', rows: [], size: 0 }),
    indexedCards: async () => [],
    plannedFor: async () => [],
    storeSet: async () => {},
    cardRepo: async () => '/repo',
    seatLine: async () => undefined,
    runDispatch: async () => '',
    classOfFor: async () => () => undefined,
    choiceLines: () => [],
    cfg: () => ({ cardDir: '', briefDir: '', domains: [], gateMap: {}, refusedGates: [], spendByTier: {}, tierMap: {}, classifierSecondOpinion: false, ...(o.cfg ?? {}) }),
    hostPlatform: () => undefined,
  }
  return { d, ran }
}

describe('MOD-607: hooks/lib/cardrun.ts', () => {
  test('upstreamNames lists the cards on origin/main and the remote agent branches', async () => {
    const { upstreamNames } = await C()
    const { d, ran } = deps({
      run: async argv => (argv.includes('ls-tree') ? { ok: true, exitCode: 0, stdout: 'docs/cards/MOD-1-a.md\n', stderr: '' } : { ok: true, exitCode: 0, stdout: 'origin/agent/mod/MOD-2\n', stderr: '' }),
    })
    const out = await upstreamNames(d, '/repo', undefined, false)
    expect(out.length).toBe(2)
    expect(out[1]).toBe('MOD-2.branch')
    expect(ran.length).toBe(2)
  })

  test('upstreamNames with here reads no card folder, and a failed read adds nothing', async () => {
    const { upstreamNames } = await C()
    const { d, ran } = deps({ run: async () => ({ ok: false, why: 'x' }) })
    expect((await upstreamNames(d, '/repo', undefined, true)).length).toBe(0)
    expect(ran.length).toBe(1)
  })

  test('runCardBody refuses a dispatch that is not a boolean, before any read', async () => {
    const { runCardBody } = await C()
    const { d, ran } = deps()
    expect(await runCardBody(stand(), d, { dispatch: 'yes' }, {})).toBe('card: dispatch must be true or false')
    expect(ran.length).toBe(0)
  })

  test('runCardBody reloads the config through deps and refuses a card with no fields', async () => {
    const { runCardBody } = await C()
    let loaded = 0
    const { d } = deps()
    d.loadRepoConfig = async () => {
      loaded++
    }
    const out = await runCardBody(stand({ '/repo/docs/cards': [] }), d, {}, {})
    expect(loaded).toBe(1)
    expect(out.startsWith('card refused: ')).toBe(true)
  })
})
