// MOD-526: the other-repo target code (MOD-44, MOD-449): reads another local checkout as a card's target. Its
// callers in hooks/register.ts pass the host platform and the session's review settings as they stand at the call.
import type { Host, Target } from './regtypes'
import { homeOf, exists, readText, debug } from './hosthelp'
import { repoPathCheck, NOT_A_CHECKOUT, repoFolderName, sessionCardsFor } from './paths'
import { ROOT_MARKERS, detectGate, type SetupProbe } from './setup'
import { REPO_CONFIG_FILE, parseRepoConfig, mergeConfig, gateMapFor, reviewOptsOf, type GatePlatform, type RepoConfig, type ReviewMode, type ReviewSpawnMode } from './repoconfig'
import { cardDirPath } from './dispatch'
import { gateCommandTemplates } from './gates'

/** `repo` as a checkout of another local repo: its normalised path, or why it is refused. */
export async function resolveRepo($: Host, value: string, root: string): Promise<{ path: string } | { error: string }> {
  const checked = repoPathCheck(value, await homeOf($), root)
  if ('error' in checked) return checked
  return (await exists($, `${checked.path}/.git`)) ? checked : { error: NOT_A_CHECKOUT }
}

/** setup's detectGate on another folder: the test command it already has (package.json scripts.test, pytest, cargo, go), or undefined. */
export async function detectGateIn($: Host, dir: string): Promise<string | undefined> {
  const markers: string[] = []
  for (const m of ROOT_MARKERS) if (await exists($, `${dir}/${m}`)) markers.push(m)
  const packageJson = markers.includes('package.json') ? await readText($, `${dir}/package.json`) : undefined
  let pyTests = false
  try {
    pyTests = (await $.fs.list(`${dir}/tests`)).some(e => /^test_.*\.py$/.test(e.name))
  } catch {
    pyTests = false
  }
  const onPath: string[] = []
  if (markers.includes('pyproject.toml') || pyTests) {
    let path = ''
    try {
      path = (await $.env.get('PATH')) ?? ''
    } catch {
      path = ''
    }
    for (const d of path.split(':').filter(x => x !== '')) {
      if (await exists($, `${d.replace(/\/+$/, '')}/pytest`)) {
        onPath.push('pytest')
        break
      }
    }
  }
  return detectGate({ markers, ...(packageJson !== undefined ? { packageJson } : {}), pyTests, onPath } as unknown as SetupProbe)?.command
}

/** The checkout at `path` (already resolved): its config read fresh, its gate detected when the config names none. */
export async function loadTarget($: Host, path: string, platform: GatePlatform | undefined): Promise<Target> {
  const text = await readText($, `${path}/${REPO_CONFIG_FILE}`)
  const parsed = text === undefined ? { config: {} as RepoConfig, errors: [] as string[] } : parseRepoConfig(text)
  for (const err of parsed.errors) debug($, `${path}/${REPO_CONFIG_FILE}: ${err}`)
  const eff = mergeConfig(parsed.config, {})
  let gateMap = gateMapFor(eff.gateMap, platform) // MOD-445
  let detected = false
  if (Object.keys(gateMap).length === 0) {
    const found = await detectGateIn($, path)
    if (found) {
      gateMap = { test: found }
      detected = true
    }
  }
  return { path, name: repoFolderName(path), hasConfig: text !== undefined, gateMap, refusedGates: eff.refusedGates, detected, domains: eff.domains, cardDir: eff.cardDir, spendByTier: eff.spendByTier, baseRef: eff.baseRef, mergeStyle: eff.mergeStyle, finishSkip: eff.finishSkip, mergeCheckMap: eff.mergeCheckMap, briefExtra: eff.briefExtra, briefLocal: eff.briefLocal, ...(parsed.config.review !== undefined ? { review: parsed.config.review } : {}), ...(parsed.config.reviewSpawn !== undefined ? { reviewSpawn: parsed.config.reviewSpawn } : {}) }
}

/**
 * MOD-449 (#651): the review and reviewSpawn a card for `repo` uses: that repo's own when its config sets them, else the
 * session's. No repo (the session's own, repo=here, repo=none) is the session's; a failed read is the session's, with a debug line.
 */
export async function reviewOptsFor($: Host, session: { review: ReviewMode; reviewSpawn: ReviewSpawnMode }, platform: GatePlatform | undefined, repo?: string): Promise<{ review: ReviewMode; reviewSpawn: ReviewSpawnMode }> {
  if (!repo) return session
  try {
    const path = repo.replace(/\/+$/, '')
    if (path === (await $.session.root()).replace(/\/+$/, '')) return session
    return reviewOptsOf(await loadTarget($, path, platform), session)
  } catch (err) {
    debug($, `review options: could not read ${repo}'s config (${String(err)}); the session's apply`)
    return session
  }
}

/** MOD-449: the dispatch note for a card of another repo whose review settings differ from the session's; undefined when they match. */
export function reviewNote(t: Target, session: { review: ReviewMode; reviewSpawn: ReviewSpawnMode }): string | undefined {
  const used = reviewOptsOf(t, { review: session.review, reviewSpawn: session.reviewSpawn })
  if (used.review === session.review && used.reviewSpawn === session.reviewSpawn) return undefined
  return `note: this card uses ${t.name}'s review settings: review ${used.review}, reviewSpawn ${used.reviewSpawn} (this session's: review ${session.review}, reviewSpawn ${session.reviewSpawn})`
}

/** Where a target's cards are: its own cardDir when it has a config, else the session's .delegation/cards/<its folder name>/. */
export const targetCardsDir = (root: string, t: Target): string => (t.hasConfig ? cardDirPath(t.path, t.cardDir) : sessionCardsFor(root, t.path))

/** The gate a card names in a target's own terms: each id as its command, a one-off command as itself. */
export const gateCommands = (t: Target, ids: readonly string[]): string => ids.map(g => t.gateMap[g] ?? g).join(', ')

/** `repo: <path> (config: its own | none, gate: <cmd>)`: what the dry run prints. */
export const repoLine = (t: Target, ids: readonly string[]): string => `repo: ${t.path} (config: ${t.hasConfig ? 'its own' : 'none'}, gate: ${gateCommands(t, ids) || '(none)'})`

/** The commands a card's one-off gate entries name: those that are not ids in the target's gate map and pass the gate rules. */
export const oneOffGates = (t: Target, ids: readonly string[]): string[][] =>
  ids.filter(g => t.gateMap[g] === undefined && /\s/.test(g)).flatMap(g => {
    const parsed = gateCommandTemplates(g)
    return 'templates' in parsed ? parsed.templates : []
  })
