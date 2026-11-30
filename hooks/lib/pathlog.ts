// MOD-462 (#698): the stored per-worker path lists (foreign, both, writes) are folded to folders past a cap instead of being cut. Pure.

/** A path without trailing slashes; '' for the empty string and for '/'. */
function clean(p: string): string {
  return p.replace(/\/+$/, '')
}

const segments = (p: string): string[] => p.split('/').filter(s => s !== '')

/** The first `d` segments of `p`, never fewer than its floor (3 for an absolute path, 1 for a relative one); a shorter entry stays as it is. */
function cut(p: string, d: number): string {
  const abs = p.startsWith('/')
  const segs = segments(p)
  const keep = Math.max(d, abs ? 3 : 1)
  if (segs.length <= keep) return p
  return (abs ? '/' : '') + segs.slice(0, keep).join('/')
}

const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i])

/**
 * A list of `cap` entries or fewer comes back unchanged. Above the cap: every entry under another entry is removed
 * (and duplicates, trailing slashes, the empty string and `/`); then, if still above, every entry is cut to its first
 * `d` segments with duplicates dropped (first-seen order), `d` the largest depth that fits, never below 3 segments for
 * an absolute path or 1 for a relative one; then, if the floor still leaves more than `cap`, the first `cap` are kept.
 */
export function foldPaths(paths: readonly string[], cap: number): string[] {
  if (paths.length <= cap) return [...paths]
  const all = [...new Set(paths.map(clean).filter(p => p !== ''))]
  const have = new Set(all)
  const top = all.filter(p => {
    for (let i = p.lastIndexOf('/'); i > 0; i = p.lastIndexOf('/', i - 1)) if (have.has(p.slice(0, i))) return false
    return true
  })
  if (top.length <= cap) return top
  const deepest = Math.max(...top.map(p => segments(p).length))
  for (let d = deepest - 1; d >= 1; d--) {
    const out = [...new Set(top.map(p => cut(p, d)))]
    if (out.length <= cap) return out
  }
  return [...new Set(top.map(p => cut(p, 1)))].slice(0, cap)
}

/** One row of the "changed while two workers ran" list: who ran, and the path. */
export type PathRow = { who: string; path: string }

/**
 * The `both` list: each `who`'s paths go through foldPaths with `pairCap`, then the first `rowCap` rows are kept. A list
 * in which no `who` is above `pairCap` keeps its rows and their order; otherwise rows are regrouped by `who` in first-seen order.
 */
export function foldRows(rows: readonly PathRow[], pairCap: number, rowCap: number): PathRow[] {
  const by = new Map<string, string[]>()
  for (const r of rows) by.set(r.who, [...(by.get(r.who) ?? []), r.path])
  if ([...by.values()].every(p => p.length <= pairCap)) return rows.slice(0, rowCap).map(r => ({ ...r }))
  const out: PathRow[] = []
  for (const [who, paths] of by) for (const path of foldPaths(paths, pairCap)) out.push({ who, path })
  return out.slice(0, rowCap)
}

/** Whether a rebuilt path list differs from the stored one. */
export function pathsChanged(next: readonly string[], had: readonly string[]): boolean {
  return !sameList(next, had)
}

/** Whether a rebuilt row list differs from the stored one. */
export function rowsChanged(next: readonly PathRow[], had: readonly PathRow[]): boolean {
  return next.length !== had.length || next.some((r, i) => r.who !== had[i]?.who || r.path !== had[i]?.path)
}
