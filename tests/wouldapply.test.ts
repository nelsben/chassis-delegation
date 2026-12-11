import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, brainSpawn, ROOT, SCRATCH } from './harness'
import { FIXTURE_CARD, FIXTURE_CARD_NAME } from './fixtures/sample-card'

describe('MOD-491: a first attempt that could explore records the pair the adaptive rule would have applied', () => {
  const TOOL = 'mcp__chassis-delegation__dispatch'
  const STANDARD = FIXTURE_CARD.replace('tier: frontier\ntier_reason: cross-cutting contract change\n', 'tier: standard\n')
  const dirs = { [`${ROOT}/agents/tasks`]: [FIXTURE_CARD_NAME] }
  const offered = { 'delegation.agentTypes': ['general-purpose', 'backend', 'frontend'] }
  const resultText = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
  const LEDGER = `${ROOT}/.delegation/ledger.jsonl`
  const files = (card: string, ledger?: string): Record<string, string> => ({
    [`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`]: card,
    [`${ROOT}/.chassis-delegation.json`]: '{"explore":0}',
    ...(ledger !== undefined ? { [LEDGER]: ledger } : {}),
  })
  const spawnRowOf = (w: { files: Map<string, string> }): Record<string, unknown> | undefined =>
    (w.files.get(LEDGER) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>).find(r => r.event === 'spawn' && r.task === 'BE-101')
  type Dollar = Parameters<NonNullable<Parameters<typeof test>[2]>>[0]
  const run = async ($: Dollar, w: { files: Map<string, string> }) => {
    await $.session.start(sessionStart)
    const text = resultText(await ($ as unknown as { tool: { call: (a: unknown) => Promise<any> } }).tool.call({ tool: TOOL, task: 'BE-101', scope: 'app/**' } as never))
    await brainSpawn($, text, { tool_use_id: 'toolu_WOULD0001' })
    return spawnRowOf(w)
  }
  // 60 default cards on sonnet/medium and 60 exploratory ones on sonnet/low, all passing, the exploratory ones cheaper, in the card's own class
  const seeded = (cls: string): string => {
    const row = (task: string, effort: string, usd: number, over: Record<string, unknown> = {}) =>
      JSON.stringify({ kind: 'spawn', task, attempt: 1, tier: 'standard', alias: 'sonnet', effort, class: cls, verdict: 'consistent', usd, effortSource: 'tier', ...over })
    return [
      ...Array.from({ length: 60 }, (_, i) => row(`D-${i}`, 'medium', i % 2 ? 0.99 : 0.79)),
      ...Array.from({ length: 60 }, (_, i) => row(`E-${i}`, 'low', i % 2 ? 0.55 : 0.45, { effortSource: 'explore', explore: true, exploreFrom: 'sonnet/medium' })),
    ].join('\n') + '\n'
  }

  test('an empty ledger: the spawn-event row of a standard build card says none', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(STANDARD), dirs, store: offered, listAgents: true })
    const row = await run($, w)
    expect(row).toMatchObject({ task: 'BE-101', attempt: 1, wouldApply: 'none' })
    expect(row?.explore).toBeUndefined()
  })

  test('a card with its own effort: no wouldApply on the row', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(STANDARD.replace('status: queued', 'status: queued\neffort: low')), dirs, store: offered, listAgents: true })
    const row = await run($, w)
    expect(row).toMatchObject({ task: 'BE-101', attempt: 1 })
    expect(row).not.toHaveProperty('wouldApply')
  })

  test('adaptive off: no wouldApply on the row', { options: { briefDir: `${SCRATCH}/briefs`, adaptive: 'off' } }, async ($, on) => {
    const w = world(on, { files: files(STANDARD), dirs, store: offered, listAgents: true })
    const row = await run($, w)
    expect(row).toMatchObject({ task: 'BE-101', attempt: 1 })
    expect(row).not.toHaveProperty('wouldApply')
  })

  test('a class with a suggestion from the card\'s own pair: the row carries that pair, and the spawn itself is unchanged', { options: { briefDir: `${SCRATCH}/briefs` } }, async ($, on) => {
    const w = world(on, { files: files(STANDARD, seeded('feature/wide')), dirs, store: offered, listAgents: true })
    const row = await run($, w)
    expect(row).toMatchObject({ task: 'BE-101', class: 'feature/wide', alias: 'sonnet', wouldApply: 'sonnet/low' })
    expect(row?.explore).toBeUndefined()
    expect(w.spawns[0]).toMatchObject({ model: 'sonnet' })
  })
})
