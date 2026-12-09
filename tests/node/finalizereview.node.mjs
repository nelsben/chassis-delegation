// MOD-609: finalizeReview and proposeLesson live in hooks/lib/finalizereview.ts and take the engine interface and one deps
// object. Each test builds a stand-in for `$` (only the nouns the code calls) and a stand-in deps object that records calls.
import { test, expect, describe } from './kit.mjs'

const F = () => import('../../hooks/lib/finalizereview.ts')

const stand = (files = {}, store = {}) => {
  const written = {}
  return {
    written,
    $: {
      clock: { now: async () => Date.UTC(2026, 11, 9, 12) },
      session: { root: async () => '/repo' },
      store: { get: async k => store[k], set: async (k, v) => void (store[k] = v) },
      fs: {
        read: async p => {
          if (!(p in files)) throw new Error('ENOENT')
          return files[p]
        },
        write: async (p, t) => void (written[p] = t),
      },
      ui: { log: () => undefined },
    },
  }
}

const spawn = (over = {}) => ({
  key: 'rv1',
  task: 'MOD-1',
  subtask: 'main',
  adhoc: false,
  attempt: 1,
  lineage: 'l',
  tier: 'standard',
  alias: 'sonnet',
  budget: 2,
  purpose: 'review',
  description: 'd',
  subagentType: 'general-purpose',
  at: 1,
  review: { sha: 'a'.repeat(40) },
  ...over,
})

/** A stand-in deps object: every member records its call; the ledger rows and the attempt records are kept for the test. */
const deps = (over = {}) => {
  const ledger = []
  const sets = []
  const recent = []
  let saved
  const d = {
    sessionUsd: async () => undefined,
    workerCost: async () => undefined,
    loadAttempts: async () => [],
    saveAttempts: async (_s, r) => void (saved = r),
    spawnByAgent: async () => undefined,
    raiseAdvisorCue: async () => '',
    owedUnlessRetired: async (_s, o) => o,
    noteRecent: async e => void recent.push(e),
    noteFriction: async () => undefined,
    appendLedger: async r => void ledger.push(r),
    setLastVerdict: async () => undefined,
    sessionIdOf: async () => 'sid',
    storeSet: async (k, v) => void sets.push([k, v]),
    ledgerOf: async () => ({ text: '', rows: [] }),
    laneOf: () => undefined,
    glyphOf: () => '',
    hasVerdictText: s => !!(s.verdictBlock || s.verdictSummary),
    renderedOf: s => ({ full: s.verdictBlock ?? '', line: s.verdictLine ?? '' }),
    cfg: () => ({ lessonProposals: 'off', cardDir: 'docs/cards' }),
    ...over,
  }
  return { d, ledger, sets, recent, saved: () => saved }
}

describe('finalizeReview', () => {
  test('a record that already holds this attempt\'s verdict is returned as rendered, with nothing written', async () => {
    const { finalizeReview } = await F()
    const { $ } = stand()
    const { d, ledger, sets } = deps()
    const s = spawn({ verdictAttempt: 1, verdictBlock: 'full text', verdictLine: 'the line' })
    expect(await finalizeReview($, d, s, '', {})).toEqual({ full: 'full text', line: 'the line' })
    expect(ledger.length).toBe(0)
    expect(sets.length).toBe(0)
  })

  test('a review with no block is recorded as an accept: one ledger row, one recent row, the verdict stored', async () => {
    const { finalizeReview } = await F()
    const { $ } = stand()
    const { d, ledger, sets, recent } = deps()
    const out = await finalizeReview($, d, spawn(), 'no block here', {})
    expect(out.line.length > 0).toBe(true)
    expect(ledger.length).toBe(1)
    expect(ledger[0].kind).toBe('review')
    expect(ledger[0].verdict).toBe('reviewed')
    expect(ledger[0].sessionId).toBe('sid')
    expect(recent.length).toBe(1)
    expect(sets.some(([k, v]) => v.verdictAttempt === 1 && v.lastFailed === false)).toBe(true)
  })

  test('a refuting block quotes the refuted rows in the answer and counts friction', async () => {
    const { finalizeReview } = await F()
    const { $ } = stand()
    let friction = 0
    const { d } = deps({ noteFriction: async () => void friction++ })
    const text = '[[review v=1 task=MOD-1 confirmed=1 refuted=1 unverifiable=0]]\nREFUTED: the claim was false'
    const out = await finalizeReview($, d, spawn(), text, {})
    expect(out.full.includes('MOD-1')).toBe(true)
    expect(friction).toBe(1)
  })
})

describe('proposeLesson', () => {
  const BLOCK = '[[lesson v=1 task=MOD-1 class=scope cites=MOD-1#1,MOD-2#1 confidence=high cue="when a file is out of scope" lesson="Name every touched file in scope."]]'
  const ROWS = [
    { task: 'MOD-1', subtask: 'main', attempt: 1, kind: 'spawn', verdict: 'refuted', firstFailed: 'scope' },
    { task: 'MOD-1', subtask: 'main', attempt: 2, kind: 'resume', verdict: 'consistent' },
    { task: 'MOD-2', subtask: 'main', attempt: 1, kind: 'spawn', verdict: 'refuted', firstFailed: 'scope' },
    { task: 'MOD-2', subtask: 'main', attempt: 2, kind: 'resume', verdict: 'consistent' },
  ]

  test('no lesson block records an absent row and answers nothing', async () => {
    const { proposeLesson } = await F()
    const { $ } = stand()
    const { d, ledger } = deps()
    expect(await proposeLesson($, d, spawn({ attempt: 2 }), 'plain text')).toBe(undefined)
    expect(ledger.length).toBe(1)
    expect(ledger[0].lesson).toBe('absent')
  })

  test('a proposal that checks out is held as a pending line and noted', async () => {
    const { proposeLesson } = await F()
    const { $, written } = stand({ '/repo/briefs/b.md': 'x\nDomain: mod.\n' })
    const { d, ledger } = deps({ ledgerOf: async () => ({ text: '', rows: ROWS }) })
    const note = await proposeLesson($, d, spawn({ attempt: 2, briefPath: '/repo/briefs/b.md' }), BLOCK)
    expect(note?.startsWith('note: lesson proposed: ')).toBe(true)
    expect(Object.keys(written).length).toBe(1)
    expect(ledger.at(-1).lesson).toBe('pending')
  })

  test('a brief with no Domain line is refused', async () => {
    const { proposeLesson } = await F()
    const { $ } = stand({ '/repo/briefs/b.md': 'nothing\n' })
    const { d, ledger } = deps({ ledgerOf: async () => ({ text: '', rows: ROWS }) })
    expect(await proposeLesson($, d, spawn({ attempt: 2, briefPath: '/repo/briefs/b.md' }), BLOCK)).toBe(undefined)
    expect(ledger.at(-1).reason).toBe('no Domain line in the brief')
  })
})
