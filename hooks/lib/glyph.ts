// MOD-78: the glyph that marks each model on the host's subagent row and on every mod row. Pure: no `$`.
import { aliasOf } from './tier'

export type GlyphMap = Readonly<Record<string, string>>

/** haiku, sonnet, opus and fable; `other` is any alias not in the map. */
export const BUILTIN_GLYPHS: GlyphMap = { haiku: '🟢', sonnet: '🔵', opus: '🟣', fable: '🟠', other: '⚪' }

/** The glyph for an alias or a raw model id: the exact key, else its family (`claude-sonnet-5-5` is sonnet), else `other`. */
export function modelGlyph(alias: string, map: GlyphMap): string {
  const key = alias.trim().toLowerCase()
  const family = aliasOf(key)
  return map[key] ?? (family ? map[family] : undefined) ?? map.other ?? BUILTIN_GLYPHS.other!
}

const firstGrapheme = (s: string): string => {
  try {
    for (const g of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)) return g.segment
  } catch {
    // fall through
  }
  return [...s][0] ?? ''
}

/** `<glyph> <description>` once: a description that already starts with a glyph of the map (or a built-in one) is kept. */
export function withGlyph(description: string, glyph: string, map: GlyphMap): string {
  if (glyph === '') return description
  const known = new Set([...Object.values(BUILTIN_GLYPHS), ...Object.values(map)])
  const first = firstGrapheme(description)
  return first !== '' && known.has(first) ? description : description === '' ? glyph : `${glyph} ${description}`
}
