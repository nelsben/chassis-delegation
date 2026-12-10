// MOD-544: the repo file's `early` list: names of behaviours that are shipped but on in that repo only. Pure; imports nothing.

/** The names the mod knows. A behaviour that starts in one repo first is named here. */
export const EARLY_KNOWN: readonly string[] = ['reportAsk', 'gitVerify', 'modResume', 'planRoutine']

/** The names the mod has retired (the behaviour is on everywhere): a repo file that still names one gets no error. */
export const EARLY_RETIRED: readonly string[] = []

/**
 * The repo file's `early` value → the known names it holds. An array of strings or a comma string.
 * A known name is kept; a retired one is dropped silently; any other is dropped with one error.
 * A name is trimmed, an empty one skipped, a repeat kept once. Not a list: one error and undefined.
 */
export function parseEarly(v: unknown, errors: string[], where: string, known: readonly string[] = EARLY_KNOWN, retired: readonly string[] = EARLY_RETIRED): string[] | undefined {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : undefined
  if (!list || !list.every(x => typeof x === 'string')) {
    errors.push(`early${where}: needs a list of names (ignored)`)
    return undefined
  }
  const out: string[] = []
  for (const item of list as string[]) {
    const name = item.trim()
    if (name === '' || retired.includes(name)) continue
    if (known.includes(name)) {
      if (!out.includes(name)) out.push(name)
    } else errors.push(`early${where}: ${JSON.stringify(name)} is not a known name (ignored)`)
  }
  return out
}

/** Whether the config's `early` list holds the name: the effective config and the loaded one both fit. */
export function earlyOn(config: { early?: readonly string[] }, name: string): boolean {
  return config.early?.includes(name) === true
}
