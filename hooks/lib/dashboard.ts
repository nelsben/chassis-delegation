// Part 4A/4B and 3D, the drawing's data: the pane's six
// blocks and their sparklines, and the open items.
// The trees themselves are band.tsx and pane.tsx. Pure: no `$`.
import type { BandItem, DashboardBlock } from '../types'
import { SERIES, type Metrics } from './metrics'
import { verifyingTail } from './verdicttool'

export type { BandItem } from '../types'

/** `04:12` (mm:ss), `1:02:05` past the hour. */
export function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`
}

/** Cut to `columns` cells, the last one an ellipsis. */
export function fit(text: string, columns: number): string {
  const cells = [...text]
  if (cells.length <= columns) return text
  return columns <= 1 ? cells.slice(0, Math.max(0, columns)).join('') : `${cells.slice(0, columns - 1).join('')}…`
}

/** MOD-78: a queued row may carry the alias it will run on (the host's type has none). */
type QueuedItem = Extract<BandItem, { kind: 'queued' }> & { alias?: string; /** MOD-131 (#219): the tier whose own cap holds the row while the total has room. */ slotTier?: string }

export type BandLine = { key: string; text: string; clear?: boolean }

const BAND_KINDS: ReadonlySet<string> = new Set(['running', 'decision', 'queued', 'runner'])
/** MOD-520: an item of a kind this version does not know (one the eval runner left, saved by an older version) is passed over. */
const known = (items: readonly BandItem[]): BandItem[] => items.filter(i => BAND_KINDS.has(i.kind))

/** The pane's "Open items": every band item with the exact next action. */
export function openItemLines(items: readonly BandItem[], now: number, verdictTool = false, glyphOf: (alias: string) => string = () => ''): string[] {
  const mark = (alias: string) => { const g = glyphOf(alias); return `${g ? `${g} ` : ''}${alias}` }
  return known(items).map(item => {
    switch (item.kind) {
      case 'running':
        return item.phase === 'verifying'
          ? `${item.task}: verifying ${item.tier}/${mark(item.alias)} ${elapsed(now - item.at)} — ${verifyingTail(item.task, verdictTool)}`
          : `${item.task}: running ${item.tier}/${mark(item.alias)} ${elapsed(now - item.at)} — wait for the hand-back`
      case 'decision':
        return `${item.task}: ${item.next}`
      case 'queued':
        // MOD-24: a row held up by a resource names it and who holds it; a row waiting for a slot reads as it did
        return `${item.task}: queued (position ${item.position})${(item as QueuedItem).alias ? ` · ${mark((item as QueuedItem).alias as string)}` : ''} — ${item.waits ? `waits for ${item.waits.resource} (held by ${item.waits.holder})` : `starts when a ${(item as QueuedItem).slotTier ?? 'worker'} slot frees`}`
      case 'runner':
        return `${item.what}: running ${elapsed(now - item.at)} — nothing to do`
    }
  })
}

// ---- the pane's blocks ------------------------------------------------------------

export type Block = DashboardBlock

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const STEPS_PER_DISPATCH = 10

/**
 * The six blocks: a heading, one line of numbers for this session, and the
 * series over `history` (the last 14 sessions, oldest first, this one last).
 */
export function blocksFor(input: {
  current: Metrics
  history: readonly Metrics[]
  rateLimits?: readonly { kind: string; percentUsed: number }[]
  owedRows?: readonly string[]
  /** MOD-48: the brain's calls by kind and its average context. */
  driveLines?: readonly string[]
}): Block[] {
  const m = input.current
  const series = (key: string) => {
    const s = SERIES.find(x => x.key === key)
    return s ? input.history.map(h => s.value(h)) : []
  }
  const window = input.rateLimits?.find(r => r.kind === 'five_hour') ?? input.rateLimits?.[0]
  const v = m.verdicts
  return [
    {
      key: 'steps',
      heading: 'Steps saved',
      number: `${plural(m.dispatches, 'dispatch', 'dispatches')} · ~${m.dispatches * STEPS_PER_DISPATCH} hand steps saved`,
      detail: [],
      series: series('steps'),
      alt: 'dispatches per session',
    },
    {
      key: 'verdicts',
      heading: 'Verdicts',
      number: `${v.consistent} consistent · ${v.unverified} unverified · ${v.refuted} refuted${v.falseRefuted > 0 ? ` (${v.falseRefuted} false)` : ''}`,
      detail: [],
      series: series('verdicts'),
      alt: 'refuted share per session',
    },
    {
      key: 'tiers',
      heading: 'Tiers',
      number: `haiku ${m.spawns.haiku} · sonnet ${m.spawns.sonnet} · opus ${m.spawns.opus} · resume ${m.escalations.resume} · respawn ${m.escalations.respawn}`,
      detail: [],
      series: series('tiers'),
      alt: 'share of spawns on the cheapest tier that was consistent, per session',
    },
    {
      key: 'owed',
      heading: 'Owed work that ran itself',
      number: plural(m.debriefs, 'debrief'),
      detail: [...(input.owedRows ?? [])],
      series: series('owed'),
      alt: 'debriefs per session',
    },
    {
      key: 'compaction',
      heading: 'Compaction',
      number: `${plural(m.compactions, 'compaction')} served, state block attached`,
      detail: [],
      series: series('compaction'),
      alt: 'compactions per session',
    },
    {
      key: 'spend',
      heading: 'Spend',
      number: `$${m.usd.toFixed(2)} on workers · ${window ? `${window.kind} window ${window.percentUsed}%` : 'window –'}`,
      detail: [...(input.driveLines ?? [])],
      series: series('spend'),
      alt: 'worker dollars per session',
    },
  ]
}

// ---- sparklines ------------------------------------------------------------------

export const SPARK_POINTS = 14
export const SPARK_HEIGHT = 16
/** CSS pixels per column the Svg takes, and the most columns it spans. */
export const PX_PER_COLUMN = 8
export const SPARK_MAX_COLUMNS = 60

const r1 = (n: number) => Math.round(n * 10) / 10

/** The values drawn: nulls dropped, the last 14 kept. */
export const sparkValues = (values: readonly (number | null)[]): number[] =>
  values.filter((v): v is number => v !== null && Number.isFinite(v)).slice(-SPARK_POINTS)

/**
 * The polyline's points over a `width` × `height` box, 1 px inside it: zero at
 * the bottom, the largest value at the top; one value is a flat line across.
 */
export function sparkPoints(values: readonly (number | null)[], width: number, height: number): string {
  const v = sparkValues(values)
  if (v.length === 0) return ''
  const pad = 1
  const max = Math.max(0, ...v)
  const y = (n: number) => r1(max > 0 ? pad + (1 - n / max) * (height - 2 * pad) : height - pad)
  if (v.length === 1) return `${pad},${y(v[0] as number)} ${r1(width - pad)},${y(v[0] as number)}`
  const step = (width - 2 * pad) / (v.length - 1)
  return v.map((n, i) => `${r1(pad + i * step)},${y(n)}`).join(' ')
}

/**
 * The Svg sparkline: one polyline, no fill, 2 px, stroked in the surface's
 * foreground (`currentColor`, and the CSS system colour `CanvasText` where the
 * markup's style is kept), the viewBox sized to the column. Undefined when
 * there is nothing to draw.
 */
export function sparkSvg(values: readonly (number | null)[], columns: number): { source: string; width: number; height: number } | undefined {
  const width = Math.max(1, Math.min(columns, SPARK_MAX_COLUMNS)) * PX_PER_COLUMN
  const height = SPARK_HEIGHT
  const points = sparkPoints(values, width, height)
  if (!points) return undefined
  const source =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    '<style>svg{color-scheme:light dark}polyline{stroke:CanvasText}</style>' +
    `<polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` +
    '</svg>'
  return { source, width, height }
}

const BLOCKS = '▁▂▃▄▅▆▇█'
/** The terminal's default colour (bit 24 alone), foreground and background. */
const DEFAULT_COLOUR = 0x01000000

/** The Raster sparkline: one row of block glyphs, one per session, in the terminal's own colours. */
export function sparkCells(values: readonly (number | null)[]): { cells: string; columns: number; rows: 1; glyphs: string } | undefined {
  const v = sparkValues(values)
  if (v.length === 0) return undefined
  const max = Math.max(0, ...v)
  const glyphs = v.map(n => BLOCKS[max > 0 ? Math.round((n / max) * (BLOCKS.length - 1)) : 0] as string)
  const words = new Uint32Array(v.length * 3)
  glyphs.forEach((g, i) => {
    words[i * 3] = g.codePointAt(0) as number
    words[i * 3 + 1] = DEFAULT_COLOUR
    words[i * 3 + 2] = DEFAULT_COLOUR
  })
  return { cells: base64(littleEndian(words)), columns: v.length, rows: 1, glyphs: glyphs.join('') }
}

/** u32 words as little-endian bytes, whatever the host's order. */
function littleEndian(words: Uint32Array): Uint8Array {
  const bytes = new Uint8Array(words.length * 4)
  words.forEach((w, i) => {
    bytes[i * 4] = w & 0xff
    bytes[i * 4 + 1] = (w >>> 8) & 0xff
    bytes[i * 4 + 2] = (w >>> 16) & 0xff
    bytes[i * 4 + 3] = (w >>> 24) & 0xff
  })
  return bytes
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** Standard padded base64 (the environment's Uint8Array may have no toBase64). */
export function base64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0)
    out += B64[(n >> 18) & 63]
    out += B64[(n >> 12) & 63]
    out += b === undefined ? '=' : B64[(n >> 6) & 63]
    out += c === undefined ? '=' : B64[n & 63]
  }
  return out
}

// ---- 3D: the status tool -----------------------------------------------------------

export const STATUS_VERDICTS = 10
