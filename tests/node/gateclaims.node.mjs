// MOD-515 (#735): the `claim gate:` lines a ledger verdict row's `gates` give. Pure: no engine.
import { test, expect, describe } from './kit.mjs'

describe('MOD-515: gateClaimsOfRow', () => {
  test('gateClaimsOfRow for one passed gate with a line gives one claim gate held line that ends with the ledger line', async () => {
    const { gateClaimsOfRow } = await import('../../hooks/lib/storeloss.ts')
    expect(gateClaimsOfRow([{ id: 'node', ok: true, ms: 5, line: '10 pass, 0 fail' }])).toEqual(['claim gate: held — node passed (from the ledger: 10 pass, 0 fail)'])
  })

  test('a failed gate gives the failed line', async () => {
    const { gateClaimsOfRow } = await import('../../hooks/lib/storeloss.ts')
    expect(gateClaimsOfRow([{ id: 'test', ok: false, ms: 5, line: '2 fail' }])).toEqual(['claim gate: failed — test failed (from the ledger: 2 fail)'])
  })

  test('no line, an empty line and a line that is not a string each give the bare bracket', async () => {
    const { gateClaimsOfRow } = await import('../../hooks/lib/storeloss.ts')
    expect(gateClaimsOfRow([{ id: 'a', ok: true }, { id: 'b', ok: true, line: '' }, { id: 'c', ok: false, line: 7 }, { id: 'd', ok: true, line: '\nsecond' }])).toEqual([
      'claim gate: held — a passed (from the ledger)',
      'claim gate: held — b passed (from the ledger)',
      'claim gate: failed — c failed (from the ledger)',
      'claim gate: held — d passed (from the ledger)',
    ])
  })

  test('a line of two lines gives its first, trimmed', async () => {
    const { gateClaimsOfRow } = await import('../../hooks/lib/storeloss.ts')
    expect(gateClaimsOfRow([{ id: 'node', ok: true, line: '  10 pass  \n  more output' }])).toEqual(['claim gate: held — node passed (from the ledger: 10 pass)'])
  })

  test('a value that is not an array gives none', async () => {
    const { gateClaimsOfRow } = await import('../../hooks/lib/storeloss.ts')
    for (const v of [undefined, null, 'node', 7, { id: 'node', ok: true }]) expect(gateClaimsOfRow(v)).toEqual([])
  })

  test('an item with no id, an empty id or a non-boolean ok is left out; the rest keep their order', async () => {
    const { gateClaimsOfRow } = await import('../../hooks/lib/storeloss.ts')
    const out = gateClaimsOfRow([{ id: 'a', ok: true }, { ok: true }, { id: '', ok: true }, { id: 'b', ok: 'yes' }, null, 'x', { id: 'c', ok: false }])
    expect(out).toEqual(['claim gate: held — a passed (from the ledger)', 'claim gate: failed — c failed (from the ledger)'])
  })
})
