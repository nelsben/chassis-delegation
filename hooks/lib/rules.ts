// MOD-586: a repo is strict or loose. The repo file's `rules` key, read from the repo file only; unset is loose.
// Pure; imports nothing. (`layerOf`'s own `strict` parameter means "this layer is the repo file": a different thing.)

export type Rules = 'strict' | 'loose'
export const RULES_WORDS: readonly Rules[] = ['strict', 'loose']

/** The `rules` value → its word, or undefined when it is not exactly strict or loose. */
export const parseRules = (v: unknown): Rules | undefined => (v === 'strict' || v === 'loose' ? v : undefined)

/** The repo's setting out of a loaded config; unset is loose. */
export const repoRules = (config: { rules?: Rules }): Rules => config.rules ?? 'loose'

/** The setting a repo file's text holds, for setup's report: strict, loose, or unset (no file, not a JSON object, no key or a bad value). */
export function rulesOfText(text: string | undefined): Rules | 'unset' {
  try {
    const o: unknown = JSON.parse(text ?? '')
    return (o !== null && typeof o === 'object' && !Array.isArray(o) ? parseRules((o as { rules?: unknown }).rules) : undefined) ?? 'unset'
  } catch {
    return 'unset'
  }
}

/**
 * The words after `/delegation setup`: `--scaffold`, `--strict` and `--loose` in any order, then the optional path.
 * A flag after the path is part of the path. `both` is true when `--strict` and `--loose` were both given.
 */
export function parseSetupArgs(rest: string): { scaffold: boolean; rules: Rules | undefined; both: boolean; path: string } {
  let s = rest.trim()
  let scaffold = false
  let strict = false
  let loose = false
  for (;;) {
    const m = /^(--scaffold|--strict|--loose)(?:\s+|$)/.exec(s)
    if (!m) break
    if (m[1] === '--scaffold') scaffold = true
    else if (m[1] === '--strict') strict = true
    else loose = true
    s = s.slice(m[0].length)
  }
  return { scaffold, rules: strict ? 'strict' : loose ? 'loose' : undefined, both: strict && loose, path: s.trim() }
}
