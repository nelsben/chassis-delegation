// MOD-536: a merged card names the commit that was judged: markMerged's fourth parameter writes `judged` and `patch`
// directly after `status:`; cardDiff leaves the two frontmatter lines aside; parseCard reads a card that holds them. Pure.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/mergecmd.ts')
const dispatch = () => import('../../hooks/lib/dispatch.ts')

const SHA = 'abc1234def5678abc1234def5678abc1234def56'
const SHA2 = '1111111111111111111111111111111111111111'
const PATCH = '2222222222222222222222222222222222222222'
const PATCH2 = '3333333333333333333333333333333333333333'

const CARD = ['---', 'id: MOD-9', 'title: The thing works', 'domain: mod', 'tier: standard', 'status: queued', 'scope: [hooks/register.ts]', 'gate: validate, node', '---', '## Why', '', 'Because.', '', '## Done when', '', '- The thing works.', ''].join('\n')
const withLines = (...extra) => CARD.replace('status: queued', ['status: merged', ...extra].join('\n'))

describe('MOD-536: markMerged writes judged and patch', () => {
  test('the two lines sit directly after the status line', async () => {
    const { markMerged } = await lib()
    const out = markMerged(CARD, undefined, undefined, { sha: SHA, patch: PATCH })
    expect(out).toBe(withLines(`judged: ${SHA}`, `patch: ${PATCH}`))
    const lines = out.split('\n')
    const at = lines.indexOf('status: merged')
    expect(lines[at + 1]).toBe(`judged: ${SHA}`)
    expect(lines[at + 2]).toBe(`patch: ${PATCH}`)
  })

  test('with no patch there is no patch line', async () => {
    const { markMerged } = await lib()
    const out = markMerged(CARD, undefined, undefined, { sha: SHA })
    expect(out).toBe(withLines(`judged: ${SHA}`))
    expect(out).not.toContain('patch:')
  })

  test('a card with no status line gets the three lines at the end of the frontmatter', async () => {
    const { markMerged } = await lib()
    const bare = CARD.replace('status: queued\n', '')
    const out = markMerged(bare, undefined, undefined, { sha: SHA, patch: PATCH })
    expect(out).toContain(`status: merged\njudged: ${SHA}\npatch: ${PATCH}\n---\n## Why`)
  })

  test('called again on its own output with other values it replaces the two lines and does not double them', async () => {
    const { markMerged } = await lib()
    const first = markMerged(CARD, undefined, undefined, { sha: SHA, patch: PATCH })
    const second = markMerged(first, undefined, undefined, { sha: SHA2, patch: PATCH2 })
    expect(second).toBe(withLines(`judged: ${SHA2}`, `patch: ${PATCH2}`))
    expect(second.split('\n').filter(l => /^judged\s*:/.test(l))).toHaveLength(1)
    expect(second.split('\n').filter(l => /^patch\s*:/.test(l))).toHaveLength(1)
  })

  test('called again with a sha and no patch drops the old patch line', async () => {
    const { markMerged } = await lib()
    const first = markMerged(CARD, undefined, undefined, { sha: SHA, patch: PATCH })
    const second = markMerged(first, undefined, undefined, { sha: SHA2 })
    expect(second).toBe(withLines(`judged: ${SHA2}`))
  })

  test('without the fourth parameter the result is what it was, and existing lines are left alone', async () => {
    const { markMerged } = await lib()
    expect(markMerged(CARD)).toBe(CARD.replace('status: queued', 'status: merged'))
    expect(markMerged(CARD, 'ok')).toBe(`${CARD.replace('status: queued', 'status: merged').replace(/\s*$/, '')}\n\n## Review\n\nok\n`)
    const held = withLines(`judged: ${SHA}`, `patch: ${PATCH}`)
    expect(markMerged(held)).toBe(held)
    const held2 = CARD.replace('status: queued', `status: queued\njudged: ${SHA}\npatch: ${PATCH}`)
    expect(markMerged(held2)).toBe(held)
  })

  test('a judged or patch line in the body is not touched', async () => {
    const { markMerged } = await lib()
    const body = `${CARD}patch: in the body\njudged: in the body\n`
    const out = markMerged(body, undefined, undefined, { sha: SHA, patch: PATCH })
    expect(out.endsWith('patch: in the body\njudged: in the body\n')).toBe(true)
    expect(out.split('\n').filter(l => l.startsWith('judged:'))).toHaveLength(2)
  })
})

describe('MOD-536: cardDiff leaves judged and patch aside in the frontmatter only', () => {
  test('a card and the same card with the two lines in its frontmatter has no difference', async () => {
    const { cardDiff } = await lib()
    const merged = withLines(`judged: ${SHA}`, `patch: ${PATCH}`)
    expect(cardDiff(merged, CARD)).toEqual([])
    expect(cardDiff(withLines(`judged: ${SHA}`), CARD)).toEqual([])
  })

  test('a patch line in the body still counts as a difference', async () => {
    const { cardDiff } = await lib()
    const merged = withLines(`judged: ${SHA}`, `patch: ${PATCH}`)
    const diff = cardDiff(`${merged}patch: x\n`, CARD)
    expect(diff.length).toBeGreaterThan(0)
    expect(diff.join('\n')).toContain('patch: x')
    const diff2 = cardDiff(withLines(), `${CARD}judged: x\n`)
    expect(diff2.join('\n')).toContain('judged: x')
  })

  test('a changed line outside the two still counts', async () => {
    const { cardDiff } = await lib()
    const merged = withLines(`judged: ${SHA}`, `patch: ${PATCH}`).replace('title: The thing works', 'title: Other')
    expect(cardDiff(merged, CARD).length).toBeGreaterThan(0)
  })
})

describe('MOD-536: parseCard reads a card that holds the two lines', () => {
  test('no error, and every field is the same as for the card without them', async () => {
    const { parseCard } = await dispatch()
    const plain = parseCard(CARD.replace('status: queued', 'status: merged'))
    const held = parseCard(withLines(`judged: ${SHA}`, `patch: ${PATCH}`))
    expect('error' in plain).toBe(false)
    expect('error' in held).toBe(false)
    const { fields: pf, ...plainRest } = plain
    const { fields: hf, ...heldRest } = held
    expect(heldRest).toEqual(plainRest)
    const { judged, patch, ...hfRest } = hf
    expect(hfRest).toEqual(pf)
    expect(judged).toBe(SHA)
    expect(patch).toBe(PATCH)
  })
})
