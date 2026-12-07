// MOD-577: a read of a GitHub repo's visibility and default branch. Pure: the caller owns the cache and the run; nothing is written to a file.
// Nothing in hooks/register.ts calls it yet; the one allowlist form it runs is in ./allow.ts.

export type RepoView = { visibility: 'public' | 'private' | 'unknown'; defaultBranch?: string }

/** How long a known answer is kept: ten minutes. */
export const REPO_VIEW_TTL_MS = 600_000

type RunAnswer = { exitCode: number; stdout: string }
export type RepoViewCache = Map<string, { at: number; view: RepoView }>

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

/** `gh repo view --json visibility,defaultBranchRef` output: PUBLIC is public, PRIVATE and INTERNAL are private, anything else unknown. */
export function parseRepoView(stdout: string): RepoView {
  let j: unknown
  try { j = JSON.parse(stdout) } catch { return { visibility: 'unknown' } }
  if (j === null || typeof j !== 'object') return { visibility: 'unknown' }
  const o = j as { visibility?: unknown; defaultBranchRef?: unknown }
  const visibility = o.visibility === 'PUBLIC' ? 'public' : o.visibility === 'PRIVATE' || o.visibility === 'INTERNAL' ? 'private' : 'unknown'
  const ref = o.defaultBranchRef
  const name = ref !== null && typeof ref === 'object' ? (ref as { name?: unknown }).name : undefined
  return typeof name === 'string' && name !== '' ? { visibility, defaultBranch: name } : { visibility }
}

/** One read, cached by the caller's map for REPO_VIEW_TTL_MS; an unknown answer is never cached. */
export async function readRepoView(repo: string, at: number, cache: RepoViewCache, run: (argv: string[]) => Promise<RunAnswer>): Promise<RepoView> {
  if (typeof repo !== 'string' || !REPO.test(repo)) return { visibility: 'unknown' }
  const hit = cache.get(repo)
  if (hit && at - hit.at < REPO_VIEW_TTL_MS) return hit.view
  let view: RepoView
  try {
    const r = await run(['gh', 'repo', 'view', repo, '--json', 'visibility,defaultBranchRef'])
    view = r.exitCode === 0 ? parseRepoView(r.stdout) : { visibility: 'unknown' }
  } catch {
    return { visibility: 'unknown' }
  }
  if (view.visibility !== 'unknown') cache.set(repo, { at, view })
  return view
}
