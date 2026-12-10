// MOD-619 (#948): the session focus record. Pure helpers.
import { test, expect, describe } from './kit.mjs'

const F = () => import('../../hooks/lib/focus.ts')

describe('MOD-619: focus helpers', () => {
  test('setFocus records this session\'s epic and drops an entry older than 24 hours', async () => {
    const { setFocus, FOCUS_KEEP_MS } = await F()
    const all = { old: { issue: 1, title: 'a', at: 0 }, edge: { issue: 2, title: 'b', at: 1 } }
    const at = FOCUS_KEEP_MS + 1
    const out = setFocus(all, 'me', 12, 'Epic', at)
    expect(out.me).toEqual({ issue: 12, title: 'Epic', at })
    expect(out.edge).toEqual({ issue: 2, title: 'b', at: 1 })
    expect(out.old).toBeUndefined()
  })
  test('an entry one millisecond older than the keep window is not kept', async () => {
    const { setFocus, FOCUS_KEEP_MS } = await F()
    const out = setFocus({ x: { issue: 2, title: 'b', at: 0 } }, 'me', 12, 'E', FOCUS_KEEP_MS + 1)
    expect(out.x).toBeUndefined()
  })
  test('setFocus replaces this session\'s entry; clearFocus removes it and drops old ones', async () => {
    const { setFocus, clearFocus, FOCUS_KEEP_MS } = await F()
    const a = setFocus({ me: { issue: 1, title: 'x', at: 5 } }, 'me', 2, 'y', 10)
    expect(a).toEqual({ me: { issue: 2, title: 'y', at: 10 } })
    const b = clearFocus({ me: { issue: 1, title: 'x', at: 5 }, o: { issue: 3, title: 'z', at: 0 }, k: { issue: 4, title: 'w', at: 6 } }, 'me', FOCUS_KEEP_MS + 1)
    expect(b).toEqual({ k: { issue: 4, title: 'w', at: 6 } })
  })
  test('touchFocus moves this session\'s at, and gives undefined with no entry or an old one', async () => {
    const { touchFocus, FOCUS_KEEP_MS } = await F()
    expect(touchFocus({}, 'me', 5)).toBeUndefined()
    expect(touchFocus({ me: { issue: 1, title: 'x', at: 0 } }, 'me', FOCUS_KEEP_MS + 1)).toBeUndefined()
    const got = touchFocus({ me: { issue: 1, title: 'x', at: 0 }, o: { issue: 2, title: 'y', at: 1 } }, 'me', FOCUS_KEEP_MS)
    expect(got).toEqual({ me: { issue: 1, title: 'x', at: FOCUS_KEEP_MS }, o: { issue: 2, title: 'y', at: 1 } })
  })
  test('ownFocus and otherFocuses hide old entries; two sessions on one issue give one, newest', async () => {
    const { ownFocus, otherFocuses, FOCUS_KEEP_MS } = await F()
    const t = FOCUS_KEEP_MS + 10
    const all = {
      me: { issue: 9, title: 'm', at: t },
      a: { issue: 20, title: 'a', at: t - 5 },
      b: { issue: 20, title: 'b', at: t - 1 },
      c: { issue: 15, title: 'c', at: t - 100 },
      old: { issue: 1, title: 'o', at: 0 },
    }
    expect(ownFocus(all, 'me', t)).toEqual({ issue: 9, title: 'm', at: t })
    expect(ownFocus(all, 'old', t)).toBeUndefined()
    expect(otherFocuses(all, 'me', t)).toEqual([{ issue: 15, title: 'c', at: t - 100 }, { issue: 20, title: 'b', at: t - 1 }])
  })
  test('an entry exactly FOCUS_KEEP_MS old is kept', async () => {
    const { ownFocus, FOCUS_KEEP_MS } = await F()
    expect(ownFocus({ me: { issue: 1, title: 'x', at: 0 } }, 'me', FOCUS_KEEP_MS)).toBeDefined()
    expect(ownFocus({ me: { issue: 1, title: 'x', at: 0 } }, 'me', FOCUS_KEEP_MS + 1)).toBeUndefined()
  })
  test('parseFocuses gives {} for bad text and keeps only well-formed entries', async () => {
    const { parseFocuses } = await F()
    expect(parseFocuses('nope')).toEqual({})
    expect(parseFocuses('[1]')).toEqual({})
    expect(parseFocuses('null')).toEqual({})
    const text = JSON.stringify({ ok: { issue: 3, title: 't', at: 1 }, a: { issue: 0, title: 't', at: 1 }, b: { issue: 1.5, title: 't', at: 1 }, c: { issue: 2, title: 5, at: 1 }, d: { issue: 2, title: 't', at: 'x' }, e: null })
    expect(parseFocuses(text)).toEqual({ ok: { issue: 3, title: 't', at: 1 } })
  })
  test('focusTitle cleans control characters and white space, and cuts at 120', async () => {
    const { focusTitle } = await F()
    expect(focusTitle(5)).toBe('')
    expect(focusTitle('  a\nb\t\tc \u0007d ')).toBe('a b c d')
    expect(focusTitle('x'.repeat(130))).toBe('x'.repeat(120))
  })
})
