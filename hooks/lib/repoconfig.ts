// Part 5B: the per-repo config file and its precedence. Pure: no `$`.
//
// `<root>/.chassis-delegation.json` (optional) carries what differs per repo.
// The mod reads it at session.start and on each dispatch. Precedence, lowest
// first: the built-in defaults < the repo file < the user's settings
// (`/config`). Maps (gateMap, agentTypes, tierMap, spendByTier, maxWorkersByTier) merge per key across the
// three layers; every other key is replaced whole by the higher layer.
//
// A settings field is "unset" when it holds its manifest default: an empty
// string, 0 for maxWorkers, false for a boolean. So settings can turn such a
// boolean on for every repo, but only the repo file turns a repo's own value off.
import { DEFAULT_SPEND_BY_TIER } from './cost'
import { checkGateEntry, DEFAULT_DOMAINS } from './allow'
import { EMPTY_GATE_KEY } from './gates'
import { SCOPE_AMENDS_MODES, type ScopeAmends } from './brief'
import { DEFAULT_EFFORT_BY_TIER, DEFAULT_REVIEW_EFFORT, isEffort, isTier, type Alias, type Effort, type EffortSetting, type Tier } from './tier'
import { DEFAULT_EXPLORE } from './explore'
import { issueMatchOf, issueLinkOf, type IssueMatchMode, type IssueLinkMode } from './issuematch'
import { ADAPTIVE_MODES, ADAPTIVE_RESERVED, APPLY_NOT_SHIPPED, DEFAULT_ADAPTIVE, type AdaptiveMode } from './adaptive'
import { DEFAULT_EFFORT_NUDGE, effortNudgeOf, nudgeCardsFor, type EffortNudge } from './nudge'
import { statusMapOf } from './statusmap'
import { parseEarly } from './early'

export const REPO_CONFIG_FILE = '.chassis-delegation.json'

/** The domains the chassis board's cards use; a branch keeps a card's domain literally. */
export { DEFAULT_DOMAINS }

/** Card domain → the agent type /dispatch spawns (dispatcher, cross and shared are ops-style work). */
/**
 * None built in: no repo's own subagent types are assumed. /dispatch spawns a
 * domain's card on the type `agentTypes` names, else on a subagent type the
 * session offers under the domain's own name, else on general-purpose.
 */
export const DEFAULT_AGENT_TYPES: Readonly<Record<string, string>> = {}

/** Tier → alias; an alias, never an id, so the engine's release moves the ladder. */
export const DEFAULT_TIER_MAP: Readonly<Record<Tier, Alias>> = { economy: 'haiku', standard: 'sonnet', frontier: 'opus', premium: 'fable' }

/** MOD-229 (#323): the mod's own ceiling on one gate run (a spawned child, so the host's 10-minute run cap does not apply). */
export const DEFAULT_GATE_TIMEOUT_MINUTES = 30
export const MAX_GATE_TIMEOUT_MINUTES = 120
/** MOD-379 (#513): the top of maxConcurrentGates; the default is 0, no cap. */
export const MAX_CONCURRENT_GATES = 16
export const DEFAULT_MAX_WORKERS = 2

/** GH-16: globs always subtracted from a repo=here delta (the brain's own scratch). */
/** GH-12: the folder the task cards live in, relative to the repo root. */
export const DEFAULT_CARD_DIR = 'agents/tasks'

/** A relative folder: no leading `/`, no `..` segment, no whitespace or quote. */
export const isCardDir = (s: string): boolean => /^[^\s"'\\]+$/.test(s) && !s.startsWith('/') && !s.split('/').includes('..')

export const DEFAULT_IGNORE: readonly string[] = ['.delegation/**']

/** GH-111: the ignore set a repo=here delta always subtracts: the configured globs plus the card folder, so a new card is never in the worker's delta. */
export const ignoreWithCards = (ignore: readonly string[], cardDir: string): string[] => {
  const card = `${cardDir.replace(/^\/+|\/+$/g, '') || DEFAULT_CARD_DIR}/**`
  return ignore.includes(card) ? [...ignore] : [...ignore, card]
}

/**
 * A ref git can take as one argv word: no leading `-` (never an option), no
 * `..` (a range, not a ref), no whitespace or shell syntax. `main`,
 * `origin/develop`, `HEAD`, `HEAD~2` and a sha pass.
 */
export const isGitRef = (s: string): boolean => /^(?!-)[A-Za-z0-9._/@^~{}+-]+$/.test(s) && !s.includes('..') && s.length <= 200

/** An ignore glob the brief header can carry: no whitespace, quote or `]]`. */
const IGNORE_GLOB = /^[^\s"]+$/

/** GH-113: what a premium brain may do itself: off, warn (a row), deny. */
export type DelegateOnly = 'off' | 'warn' | 'deny'
const DELEGATE_ONLY: readonly string[] = ['off', 'warn', 'deny']

/** MOD-21: whether a consistent verdict is followed by a read-only reviewer: never, always, or only for frontier and premium cards. */
export type ReviewMode = 'off' | 'on' | 'on-frontier'
export const REVIEW_MODES: readonly ReviewMode[] = ['off', 'on', 'on-frontier']

/** MOD-431: who starts a reviewer: the brain (the spawn block, the default) or the mod (through the verdict tool, on Claude Code 2.1.332 or later). */
export type ReviewSpawnMode = 'brain' | 'mod'
export const REVIEW_SPAWN_MODES: readonly ReviewSpawnMode[] = ['brain', 'mod']

/** MOD-439: who starts a dispatched worker: the brain (the Agent call dispatch prints, the default) or the mod (on Claude Code 2.1.332 or later). */
export type WorkerSpawnMode = 'brain' | 'mod'
export const WORKER_SPAWN_MODES: readonly WorkerSpawnMode[] = ['brain', 'mod']

export type SpendTier = 'economy' | 'standard' | 'frontier'

export type RepoConfig = {
  gateMap?: Record<string, string>
  /** MOD-98: gateMap entries the gate checker refused, id → why; they are not in gateMap. */
  refusedGates?: Record<string, string>
  /** MOD-143: gate id → the command merge runs in the worktree before it rebases, for a card that names that gate. */
  mergeCheckMap?: Record<string, string>
  /** MOD-361: the repo's own card status words, each mapped onto queued, merged or parked. */
  statusMap?: Record<string, string>
  agentTypes?: Record<string, string>
  tierMap?: Partial<Record<Tier, Alias>>
  briefTemplate?: string
  briefExtra?: string
  /** MOD-124 (#188): a gitignored rules file (repo-relative or absolute) copied into every brief under a section the debrief drops. */
  briefLocal?: string
  maxWorkers?: number
  /** MOD-155 (#246), MOD-229 (#323): whole minutes (1 to 120) the verifier and merge let one gate run; unset = 30. */
  gateTimeoutMinutes?: number
  /** MOD-379 (#513): the most gate commands the verifier and merge run at once (0 to 16); 0 or unset = no cap. */
  maxConcurrentGates?: number
  /** MOD-131 (#219): a second, lower ceiling under maxWorkers for the briefed workers of a tier (a whole number of 1 or more); a tier the map lacks takes the total alone. */
  maxWorkersByTier?: Partial<Record<Tier, number>>
  domains?: string[]
  worktreeRoot?: string
  /** GH-12: where the task cards live, relative to the root; default agents/tasks. */
  cardDir?: string
  /** GH-16: the delta's base when the brief names none; empty = origin/main → main → origin/master → master. */
  baseRef?: string
  /** GH-16: globs always subtracted from a repo=here delta. */
  ignore?: string[]
  /** GH-106: dollars one attempt may spend, per tier (economy, standard, frontier); 0 = no ceiling. */
  spendByTier?: Partial<Record<SpendTier, number>>
  /** MOD-13: the effort a worker steps at, per tier. */
  effortByTier?: Partial<Record<SpendTier, EffortSetting>>
  /** MOD-114: the brain's effort nudge: the cards glob ("" = off) and the up and down words. */
  effortNudge?: Partial<EffortNudge>
  /** GH-113: the brain on opus or fable may not edit source (warn: a row; deny: refused); default warn. */
  delegateOnly?: DelegateOnly
  /** MOD-7: owner/name of the repo /delegation debrief post files issues in. MOD-18: unset = the mod's own repository (the manifest's); "" = posting is off. */
  issueRepo?: string
  /** MOD-319: the flag the merge block's `gh pr merge` line carries (rebase | merge | squash); default rebase. */
  mergeStyle?: MergeStyle
  /** MOD-326: pauses per attempt before the next is charged as an attempt (a whole number from 2 to 20); default 3. */
  pauseCap?: number
  /** MOD-319: extra paths `merge --finish` never stops on, matched like FINISH_SKIP. */
  finishSkip?: string[]
  /** MOD-544: names of behaviours that are shipped but on in this repo only (see early.ts). */
  early?: string[]
  /** MOD-21: a read-only reviewer after a consistent verdict (off | on | on-frontier); default on-frontier. */
  review?: ReviewMode
  /** MOD-21: the tier the reviewer runs at; unset = one below the worker's. */
  reviewTier?: Tier
  /** MOD-431: brain (default) or mod: the mod starts the reviewer itself on Claude Code 2.1.332 or later. */
  reviewSpawn?: ReviewSpawnMode
  /** MOD-439: brain (default) or mod: the mod starts a dispatched worktree worker itself on Claude Code 2.1.332 or later. */
  workerSpawn?: WorkerSpawnMode
  /** MOD-271: the effort a reviewer steps at; "" = the engine's default; unset = medium. */
  reviewEffort?: Effort | ''
  /** MOD-274: the share (0 to 0.5) of eligible first attempts that run one step below the default; 0 in the repo file = never; unset = 0.2. */
  explore?: number
  /** MOD-276: warn when the share of frontier and premium among the open cards is above this (0 to 1); 0 in the repo file = off; unset = 0. */
  maxFrontierShare?: number
  /** MOD-275: whether the card tool's choice line suggests the cheapest pair that has passed for the card's class (off | suggest; apply is reserved). */
  adaptive?: AdaptiveMode
  /** MOD-287: whether a card with no issue is matched against the planned tasks: off, suggest or require; unset = suggest. */
  issueMatch?: IssueMatchMode
  /** MOD-359: what a card with no issue gets: off, hint (a note) or require (refused); unset = hint. */
  issueLink?: IssueLinkMode
  /** MOD-170: whether a worker's `scope+=` amend applies on its word (apply | new-files | ask); default apply. */
  scopeAmends?: ScopeAmends
  /** MOD-192: the GitHub Project `/delegation land` adds a new issue to, `<owner>/<number>`; unset = none. */
  project?: string
}

/** MOD-319: the `gh pr merge` flags the merge block can print. */
export const MERGE_STYLES = ['rebase', 'merge', 'squash'] as const
export type MergeStyle = (typeof MERGE_STYLES)[number]

export const REPO_KEYS = ['gateMap', 'mergeCheckMap', 'statusMap', 'agentTypes', 'tierMap', 'briefTemplate', 'briefExtra', 'briefLocal', 'maxWorkers', 'gateTimeoutMinutes', 'maxConcurrentGates', 'maxWorkersByTier', 'domains', 'worktreeRoot', 'cardDir', 'baseRef', 'ignore', 'spendByTier', 'effortByTier', 'effortNudge', 'delegateOnly', 'issueRepo', 'mergeStyle', 'pauseCap', 'finishSkip', 'early', 'review', 'reviewTier', 'reviewSpawn', 'workerSpawn', 'reviewEffort', 'explore', 'maxFrontierShare', 'adaptive', 'scopeAmends', 'project', 'issueMatch', 'issueLink'] as const
/**
 * MOD-519 (#743): repo-file keys the mod no longer reads. The scaffold wrote them into config files everywhere, so the
 * strict parser skips them with no line (as it skips a `_` note key) instead of reporting "unknown key (ignored)".
 */
export const RETIRED_REPO_KEYS = ['evalCommand', 'autoEval', 'evalLiveCommand'] as const

export type RepoKey = (typeof REPO_KEYS)[number]

export type Effective = {
  gateMap: Record<string, string>
  /** MOD-98: gateMap ids a layer wrote that the gate checker refused (and no layer defines validly), id → why. */
  refusedGates: Record<string, string>
  mergeCheckMap: Record<string, string>
  /** MOD-361: the repo's own card status words, each mapped onto queued, merged or parked. */
  statusMap: Record<string, string>
  agentTypes: Record<string, string>
  tierMap: Record<Tier, Alias>
  briefTemplate: string
  briefExtra: string
  briefLocal: string
  maxWorkers: number
  gateTimeoutMinutes: number
  maxConcurrentGates: number
  maxWorkersByTier: Partial<Record<Tier, number>>
  domains: string[]
  worktreeRoot: string
  cardDir: string
  baseRef: string
  ignore: string[]
  spendByTier: Record<SpendTier, number>
  effortByTier: Record<SpendTier, EffortSetting>
  effortNudge: EffortNudge
  delegateOnly: DelegateOnly
  issueRepo: string
  mergeStyle: MergeStyle
  pauseCap: number
  finishSkip: string[]
  /** MOD-544: names of behaviours on in this repo only; empty = none. */
  early: string[]
  review: ReviewMode
  /** '' = one tier below the worker's. */
  reviewTier: Tier | ''
  /** MOD-431: brain (the reviewer's spawn block) or mod (the mod starts it). */
  reviewSpawn: ReviewSpawnMode
  /** MOD-439: brain (the worker's Agent call) or mod (the mod starts the worker). */
  workerSpawn: WorkerSpawnMode
  /** MOD-271: '' = the engine's default. */
  reviewEffort: Effort | ''
  /** MOD-274: 0 to 0.5. */
  explore: number
  /** MOD-276: 0 to 1; 0 = off. */
  maxFrontierShare: number
  /** MOD-275 */
  adaptive: AdaptiveMode
  /** MOD-287: off, suggest or require. */
  issueMatch: IssueMatchMode
  /** MOD-359: off, hint or require. */
  issueLink: IssueLinkMode
  scopeAmends: ScopeAmends
  /** MOD-192: '' = none. */
  project: string
  /** Which layer each key came from (settings: the host's /config rows; yours: the user options file). */
  sources: Record<RepoKey, 'default' | 'repo' | 'yours' | 'settings'>
}

const TIER_NAMES = ['economy', 'standard', 'frontier', 'premium'] as const
const ALIASES = ['haiku', 'sonnet', 'opus', 'fable'] as const
const DOMAIN = /^[a-z][a-z0-9-]*$/
const OWNER_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

type Parsed = { config: RepoConfig; errors: string[] }

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

// ---- MOD-143: merge checks ------------------------------------------------------------------
/** The placeholders merge fills in a merge check, and the sample values the gate checker sees them as. */
const MERGE_CHECK_SAMPLE: Readonly<Record<string, string>> = { '{card}': 'MOD-1', '{sha}': '0000000000000000000000000000000000000000' }

/**
 * MOD-143: why a merge check command is refused, or undefined when it may stand. The rule is the gate map's
 * (checkGateEntry), with `{card}` and `{sha}` read as sample values; a merge check is one command, never a chain.
 */
export function mergeCheckRefusal(cmd: string): string | undefined {
  if (cmd.trim() === '') return 'an empty command'
  if (cmd.includes(' && ')) return 'a merge check is one command; chain nothing with &&'
  let sample = cmd
  for (const [k, v] of Object.entries(MERGE_CHECK_SAMPLE)) sample = sample.split(k).join(v)
  const c = checkGateEntry(sample)
  return c.ok ? undefined : c.reason
}

/** MOD-143: a merge check split into words, then `{card}`, `{sha}` and `{worktree}` replaced inside each word; any other `{x}` stays as written. */
export function fillMergeCheck(cmd: string, v: { card: string; sha: string; worktree: string }): string[] {
  return cmd
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w.split('{card}').join(v.card).split('{sha}').join(v.sha).split('{worktree}').join(v.worktree))
}

/** MOD-143: the merge checks a card runs: its own `merge_check:` when it has one, else every map entry whose id is in its gate list, in gate order. */
export function mergeChecksFor(own: string | undefined, gates: readonly string[], map: Readonly<Record<string, string>>): string[] {
  if (own !== undefined && own.trim() !== '') return [own.trim()]
  const out: string[] = []
  for (const g of gates) {
    const cmd = Object.prototype.hasOwnProperty.call(map, g) ? map[g] : undefined
    if (cmd !== undefined && !out.includes(cmd)) out.push(cmd)
  }
  return out
}

const mergeCheckResult = (cmd: string): { ok: true } | { ok: false; reason: string } => {
  const why = mergeCheckRefusal(cmd)
  return why === undefined ? { ok: true } : { ok: false, reason: why }
}

/** MOD-445 (#641): the platforms a gateMap key `<id>@<platform>` may name; WSL counts as linux. */
export const GATE_PLATFORMS = ['win32', 'darwin', 'linux'] as const
export type GatePlatform = (typeof GATE_PLATFORMS)[number]

/** MOD-445: the engine's `platform` (SessionInfo) as a gateMap platform; unknown, absent or anything else is undefined. */
export function platformOf(info: { platform?: unknown } | undefined): GatePlatform | undefined {
  switch (info?.platform) {
    case 'windows':
      return 'win32'
    case 'macos':
      return 'darwin'
    case 'linux':
    case 'wsl':
      return 'linux'
    default:
      return undefined
  }
}

/**
 * MOD-445: the gateMap as one host reads it. Every key without `@` is kept; a key `<id>@<platform>` of this host sets `<id>`
 * (over a plain `<id>`, whichever comes first); every other `@` key is left out, all of them when the platform is unknown.
 * The merged map only: layers keep merging key by key, so an `@` key of any layer reaches here.
 */
export function gateMapFor(map: Readonly<Record<string, string>>, platform: GatePlatform | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  const own: Record<string, string> = {}
  for (const [k, v] of Object.entries(map)) {
    const at = k.lastIndexOf('@')
    if (at < 0) out[k] = v
    else if (platform !== undefined && k.slice(at + 1) === platform) own[k.slice(0, at)] = v
  }
  return { ...out, ...own }
}

/** A map of strings, `_`-keys (comments) skipped, non-strings named. */
function stringMap(key: string, v: unknown, errors: string[], where: string, refused?: Record<string, string>): Record<string, string> | undefined {
  if (!isObject(v)) {
    errors.push(`${key}${where}: not an object (ignored)`)
    return undefined
  }
  const out: Record<string, string> = {}
  for (const [k, x] of Object.entries(v)) {
    if (k.startsWith('_') && !(key === 'gateMap' && k === EMPTY_GATE_KEY)) continue
    if (typeof x !== 'string') errors.push(`${key}.${k}${where}: not a string (ignored)`)
    else if (key === 'gateMap' && k === EMPTY_GATE_KEY) out[k] = x // MOD-122: a gate id, checked below against the map
    else if (key === 'gateMap' && k.includes('@') && (k.startsWith('@') || !(GATE_PLATFORMS as readonly string[]).includes(k.slice(k.lastIndexOf('@') + 1)))) {
      // MOD-445: `<id>@<platform>` names win32, darwin or linux
      errors.push(`${key}.${k}${where}: unknown platform ${JSON.stringify(k.slice(k.lastIndexOf('@') + 1))} (use win32, darwin or linux; ignored)`)
    } else {
      // GH-11: a gate command the allowlist would refuse at verify time is refused now
      const c = key === 'gateMap' ? checkGateEntry(x) : key === 'mergeCheckMap' ? mergeCheckResult(x) : undefined
      if (c && !c.ok) {
        errors.push(`${key}.${k}${where}: ${c.reason} (ignored)`)
        if (refused) refused[k] = c.reason
      } else out[k] = x
    }
  }
  // MOD-122: _empty names a gate id the same map has (not a command)
  if (key === 'gateMap' && EMPTY_GATE_KEY in out) {
    const id = (out[EMPTY_GATE_KEY] as string).trim()
    if (id !== EMPTY_GATE_KEY && !id.includes('@') && Object.prototype.hasOwnProperty.call(out, id)) out[EMPTY_GATE_KEY] = id // MOD-445: an `@` key is no gate id every host has
    else {
      errors.push(`gateMap.${EMPTY_GATE_KEY}${where}: ${JSON.stringify(id)} names no gate id in the map (ignored)`)
      delete out[EMPTY_GATE_KEY]
    }
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function tierMapOf(v: unknown, errors: string[], where: string): Partial<Record<Tier, Alias>> | undefined {
  const raw = stringMap('tierMap', v, errors, where)
  if (!raw) return undefined
  const out: Partial<Record<Tier, Alias>> = {}
  for (const [k, x] of Object.entries(raw)) {
    if (!(TIER_NAMES as readonly string[]).includes(k)) errors.push(`tierMap.${k}${where}: not a tier (economy, standard, frontier, premium) (ignored)`)
    else if (!(ALIASES as readonly string[]).includes(x)) errors.push(`tierMap.${k}${where}: ${x} is not haiku, sonnet, opus or fable (ignored)`)
    else out[k as Tier] = x as Alias
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function domainsOf(v: unknown, errors: string[], where: string): string[] | undefined {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : undefined
  if (!list) {
    errors.push(`domains${where}: needs a list of words (ignored)`)
    return undefined
  }
  const out: string[] = []
  for (const item of list) {
    const d = typeof item === 'string' ? item.trim() : ''
    if (d === '') continue
    if (DOMAIN.test(d)) {
      if (!out.includes(d)) out.push(d)
    } else errors.push(`domains${where}: ${JSON.stringify(d || item)} is not a lowercase word (ignored)`)
  }
  return out.length > 0 ? out : undefined
}

/** GH-16: `ignore` as a list of globs (an array, or a comma string from /config); a bad entry is named and dropped. */
function ignoreOf(v: unknown, errors: string[], where: string, key = 'ignore'): string[] | undefined {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : undefined
  if (!list) {
    errors.push(`${key}${where}: needs a list of globs (ignored)`)
    return undefined
  }
  const out: string[] = []
  for (const item of list) {
    const g = typeof item === 'string' ? item.trim() : undefined
    if (g === '') continue
    if (g !== undefined && IGNORE_GLOB.test(g) && !g.includes(']]')) {
      if (!out.includes(g)) out.push(g)
    } else errors.push(`${key}${where}: ${JSON.stringify(g ?? item)} is not a glob (no spaces, quotes or ]]) (ignored)`)
  }
  return out
}

/** GH-106: `spendByTier` as tier → dollars (0 or more); a bad entry is named and dropped. */
function spendByTierOf(v: unknown, errors: string[], where: string): Partial<Record<SpendTier, number>> | undefined {
  if (!isObject(v)) {
    errors.push(`spendByTier${where}: not an object (ignored)`)
    return undefined
  }
  const out: Partial<Record<SpendTier, number>> = {}
  for (const [k, x] of Object.entries(v)) {
    if (k.startsWith('_')) continue
    if (!(['economy', 'standard', 'frontier'] as readonly string[]).includes(k)) errors.push(`spendByTier.${k}${where}: not a tier (economy, standard, frontier) (ignored)`)
    else if (typeof x !== 'number' || !Number.isFinite(x) || x < 0) errors.push(`spendByTier.${k}${where}: needs dollars, 0 or more (ignored)`)
    else out[k as SpendTier] = x
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** MOD-131 (#219): `maxWorkersByTier` as tier → a whole number of 1 or more, any of the four tiers; a bad entry is named and dropped. */
function maxWorkersByTierOf(v: unknown, errors: string[], where: string): Partial<Record<Tier, number>> | undefined {
  if (!isObject(v)) {
    errors.push(`maxWorkersByTier${where}: not an object (ignored)`)
    return undefined
  }
  const out: Partial<Record<Tier, number>> = {}
  for (const [k, x] of Object.entries(v)) {
    if (k.startsWith('_')) continue
    if (!isTier(k)) errors.push(`maxWorkersByTier.${k}${where}: not a tier (economy, standard, frontier, premium) (ignored)`)
    else if (typeof x !== 'number' || !Number.isInteger(x) || x < 1) errors.push(`maxWorkersByTier.${k}${where}: needs a whole number of 1 or more (ignored)`)
    else out[k] = x
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** MOD-13: `effortByTier` as tier → low…max, or 0 / "" for the engine's default; a bad entry is named and dropped. */
function effortByTierOf(v: unknown, errors: string[], where: string): Partial<Record<SpendTier, EffortSetting>> | undefined {
  if (!isObject(v)) {
    errors.push(`effortByTier${where}: not an object (ignored)`)
    return undefined
  }
  const out: Partial<Record<SpendTier, EffortSetting>> = {}
  for (const [k, x] of Object.entries(v)) {
    if (k.startsWith('_')) continue
    if (!(['economy', 'standard', 'frontier'] as readonly string[]).includes(k)) errors.push(`effortByTier.${k}${where}: not a tier (economy, standard, frontier) (ignored)`)
    else if (x === 0 || x === '') out[k as SpendTier] = x
    else if (typeof x === 'string' && isEffort(x.trim().toLowerCase())) out[k as SpendTier] = x.trim().toLowerCase() as Effort
    else errors.push(`effortByTier.${k}${where}: needs low, medium, high, xhigh or max (or 0 for the engine's default) (ignored)`)
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** One layer's values from a plain object (the repo file, or settings after JSON strings are parsed). */
function layerOf(obj: Record<string, unknown>, where: string, strict: boolean): Parsed {
  const errors: string[] = []
  const config: RepoConfig = {}
  for (const [key, v] of Object.entries(obj)) {
    if (key.startsWith('_') || (RETIRED_REPO_KEYS as readonly string[]).includes(key)) continue
    switch (key) {
      case 'mergeCheckMap': {
        const m = stringMap(key, v, errors, where)
        if (m) config.mergeCheckMap = m
        break
      }
      case 'statusMap': {
        const m = statusMapOf(v, errors, where)
        if (m !== undefined) config.statusMap = m
        break
      }
      case 'gateMap':
      case 'agentTypes': {
        const refused: Record<string, string> = {}
        const m = stringMap(key, v, errors, where, key === 'gateMap' ? refused : undefined)
        if (m) config[key] = m
        if (Object.keys(refused).length > 0) config.refusedGates = refused
        break
      }
      case 'tierMap': {
        const m = tierMapOf(v, errors, where)
        if (m) config.tierMap = m
        break
      }
      case 'briefTemplate':
      case 'briefExtra':
      case 'briefLocal':
      case 'worktreeRoot':
        if (typeof v !== 'string') errors.push(`${key}${where}: not a string (ignored)`)
        else if (v.trim() !== '') config[key] = key === 'worktreeRoot' ? v.trim().replace(/\/+$/, '') : v
        break
      case 'cardDir':
        if (typeof v !== 'string') errors.push(`cardDir${where}: not a string (ignored)`)
        else if (v.trim() !== '') {
          const d = v.trim().replace(/\/+$/, '')
          if (d !== '' && isCardDir(d)) config.cardDir = d
          else errors.push(`cardDir${where}: ${JSON.stringify(v)} is not a relative folder (no leading /, no ..) (ignored)`)
        }
        break
      case 'maxWorkers':
        if (typeof v === 'number' && Number.isInteger(v) && v >= 1) config.maxWorkers = v
        else if (!(v === 0 && !strict)) errors.push(`maxWorkers${where}: needs a whole number of 1 or more (ignored)`)
        break
      case 'gateTimeoutMinutes':
        if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_GATE_TIMEOUT_MINUTES) config.gateTimeoutMinutes = v
        else if (!(v === 0 && !strict)) errors.push(`gateTimeoutMinutes${where}: needs a whole number of minutes, 1 to ${MAX_GATE_TIMEOUT_MINUTES} (ignored; ${DEFAULT_GATE_TIMEOUT_MINUTES} is used)`)
        break
      case 'maxConcurrentGates':
        if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_CONCURRENT_GATES) config.maxConcurrentGates = v
        else errors.push(`maxConcurrentGates${where}: needs a whole number, 0 to ${MAX_CONCURRENT_GATES} (ignored; no cap is used)`)
        break
      case 'maxWorkersByTier': {
        const m = maxWorkersByTierOf(v, errors, where)
        if (m) config.maxWorkersByTier = m
        break
      }
      case 'spendByTier': {
        const m = spendByTierOf(v, errors, where)
        if (m) config.spendByTier = m
        break
      }
      case 'effortByTier': {
        const m = effortByTierOf(v, errors, where)
        if (m) config.effortByTier = m
        break
      }
      case 'effortNudge': {
        const m = effortNudgeOf(v, errors, where)
        if (m) config.effortNudge = m
        break
      }
      case 'delegateOnly':
        if (typeof v !== 'string' || !DELEGATE_ONLY.includes(v.trim())) errors.push(`delegateOnly${where}: needs off, warn or deny (ignored)`)
        // in /config "off" is the manifest default: unset, so the repo file's value shows through
        else if (strict || v.trim() !== 'off') config.delegateOnly = v.trim() as DelegateOnly
        break
      case 'review':
        if (typeof v !== 'string' || !(REVIEW_MODES as readonly string[]).includes(v.trim())) errors.push(`review${where}: needs off, on or on-frontier (ignored)`)
        // in /config "off" is the manifest default: unset, so the repo file's value shows through
        else if (strict || v.trim() !== 'off') config.review = v.trim() as ReviewMode
        break
      case 'reviewSpawn':
        if (typeof v !== 'string' || !(REVIEW_SPAWN_MODES as readonly string[]).includes(v.trim())) errors.push(`reviewSpawn${where}: needs brain or mod (ignored)`)
        // in /config "brain" is the manifest default: unset, so the repo file's value shows through
        else if (strict || v.trim() !== 'brain') config.reviewSpawn = v.trim() as ReviewSpawnMode
        break
      case 'workerSpawn':
        if (typeof v !== 'string' || !(WORKER_SPAWN_MODES as readonly string[]).includes(v.trim())) errors.push(`workerSpawn${where}: needs brain or mod (ignored)`)
        // in /config "brain" is the manifest default: unset, so the repo file's value shows through
        else if (strict || v.trim() !== 'brain') config.workerSpawn = v.trim() as WorkerSpawnMode
        break
      case 'scopeAmends':
        if (typeof v !== 'string' || !(SCOPE_AMENDS_MODES as readonly string[]).includes(v.trim())) errors.push(`scopeAmends${where}: needs apply, new-files, ask or within-parent (apply is used)`)
        // in /config "apply" is the manifest default: unset, so the repo file's value shows through
        else if (strict || v.trim() !== 'apply') config.scopeAmends = v.trim() as ScopeAmends
        break
      case 'reviewTier':
        if (typeof v !== 'string') errors.push(`reviewTier${where}: not a string (ignored)`)
        else if (v.trim() !== '') {
          if (isTier(v.trim())) config.reviewTier = v.trim() as Tier
          else errors.push(`reviewTier${where}: needs economy, standard, frontier or premium (ignored)`)
        }
        break
      case 'explore':
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 0.5 && (v > 0 || strict)) config.explore = v
        else if (!(v === 0 && !strict)) errors.push(`explore${where}: needs a number from 0 to 0.5 (ignored)`)
        break
      case 'maxFrontierShare':
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 && (v > 0 || strict)) config.maxFrontierShare = v
        else if (!(v === 0 && !strict)) errors.push(`maxFrontierShare${where}: needs a number from 0 to 1 (ignored)`)
        break
      case 'adaptive':
        if (typeof v === 'string' && v.trim().toLowerCase() === ADAPTIVE_RESERVED) errors.push(`adaptive${where}: ${APPLY_NOT_SHIPPED} (suggest is used)`)
        else if (typeof v !== 'string' || !(ADAPTIVE_MODES as readonly string[]).includes(v.trim().toLowerCase())) errors.push(`adaptive${where}: needs off or suggest (suggest is used)`)
        // in /config "suggest" is the manifest default: unset, so the repo file's value shows through
        else if (strict || v.trim().toLowerCase() !== DEFAULT_ADAPTIVE) config.adaptive = v.trim().toLowerCase() as AdaptiveMode
        break
      case 'issueMatch': {
        // MOD-287: suggest is the manifest default, so it is unset and the repo file's value shows through
        const mode = typeof v === 'string' ? issueMatchOf(v) : undefined
        if (mode === undefined) errors.push(`issueMatch${where}: needs off, suggest or require (ignored)`)
        else if (strict || mode !== 'suggest') config.issueMatch = mode
        break
      }
      case 'issueLink': {
        // MOD-359: hint is the manifest default, so it is unset and the repo file's value shows through
        const mode = typeof v === 'string' ? issueLinkOf(v) : undefined
        if (mode === undefined) errors.push(`issueLink${where}: needs off, hint or require (ignored)`)
        else if (strict || mode !== 'hint') config.issueLink = mode
        break
      }
      case 'reviewEffort':
        if (typeof v !== 'string') errors.push(`reviewEffort${where}: not a string (ignored)`)
        else if (v.trim() !== '') {
          if (isEffort(v.trim().toLowerCase())) config.reviewEffort = v.trim().toLowerCase() as Effort
          else errors.push(`reviewEffort${where}: needs low, medium, high, xhigh or max (or empty for the engine's default) (ignored)`)
        } else if (strict) config.reviewEffort = '' // the repo file's own "" is the engine's default; in /config an empty string is "unset"
        break
      case 'project':
        if (typeof v !== 'string') errors.push(`project${where}: not a string (ignored)`)
        else if (v.trim() !== '') {
          if (/^[A-Za-z0-9-]+\/[0-9]{1,9}$/.test(v.trim())) config.project = v.trim()
          else errors.push(`project${where}: ${JSON.stringify(v)} is not owner/number (ignored)`)
        }
        break
      case 'issueRepo':
        if (typeof v !== 'string') errors.push(`issueRepo${where}: not a string (ignored)`)
        else if (v.trim() !== '') {
          if (OWNER_NAME.test(v.trim())) config.issueRepo = v.trim()
          else errors.push(`issueRepo${where}: ${JSON.stringify(v)} is not owner/name (ignored)`)
        } else if (strict) config.issueRepo = '' // MOD-18: the repo file's own "" turns posting off; in /config an empty string is "unset"
        break
      case 'pauseCap':
        if (typeof v === 'number' && Number.isInteger(v) && v >= 2 && v <= 20) config.pauseCap = v
        else errors.push(`pauseCap${where}: needs a whole number from 2 to 20 (ignored)`)
        break
      case 'mergeStyle':
        if (typeof v === 'string' && (MERGE_STYLES as readonly string[]).includes(v.trim())) config.mergeStyle = v.trim() as MergeStyle
        else errors.push(`mergeStyle${where}: needs rebase, merge or squash (ignored)`)
        break
      case 'finishSkip': {
        const list = ignoreOf(v, errors, where, 'finishSkip')
        if (list && (strict || list.length > 0)) config.finishSkip = list
        break
      }
      case 'early': {
        const list = parseEarly(v, errors, where)
        if (list && (strict || list.length > 0)) config.early = list
        break
      }
      case 'domains': {
        const d = domainsOf(v, errors, where)
        if (d) config.domains = d
        break
      }
      case 'baseRef':
        if (typeof v !== 'string') errors.push(`baseRef${where}: not a string (ignored)`)
        else if (v.trim() !== '') {
          if (isGitRef(v.trim())) config.baseRef = v.trim()
          else errors.push(`baseRef${where}: ${JSON.stringify(v)} is not a git ref (ignored)`)
        }
        break
      case 'ignore': {
        // the repo file may say [] (nothing ignored); /config's empty string is "unset"
        const list = ignoreOf(v, errors, where)
        if (list && (strict || list.length > 0)) config.ignore = list
        break
      }
      default:
        if (strict) errors.push(`${key}${where}: unknown key (ignored)`)
    }
  }
  return { config, errors }
}

/** The repo file's text → its layer and the problems found (each value checked on its own). */
export function parseRepoConfig(text: string): Parsed {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (err) {
    return { config: {}, errors: [`the file is not valid JSON: ${String(err).slice(0, 120)}`] }
  }
  if (!isObject(parsed)) return { config: {}, errors: ['the file is not a JSON object'] }
  return layerOf(parsed, '', true)
}

/**
 * The user's settings (`options`) → a layer: the map keys are JSON strings
 * there; an empty string, 0 or false is unset (the manifest default).
 */
export function settingsLayer(options: Readonly<Record<string, unknown>>): Parsed {
  const obj: Record<string, unknown> = {}
  const errors: string[] = []
  for (const key of REPO_KEYS) {
    const v = options[key]
    if (v === undefined || v === '' || v === 0 || v === false) continue
    if ((key === 'gateMap' || key === 'mergeCheckMap' || key === 'statusMap' || key === 'agentTypes' || key === 'tierMap' || key === 'spendByTier' || key === 'maxWorkersByTier' || key === 'effortByTier' || key === 'effortNudge') && typeof v === 'string') {
      try {
        obj[key] = JSON.parse(v)
      } catch {
        errors.push(`${key} (settings): not valid JSON (ignored)`)
      }
    } else obj[key] = v
  }
  const layer = layerOf(obj, ' (settings)', false)
  return { config: layer.config, errors: [...errors, ...layer.errors] }
}

/**
 * defaults < repo < user < settings: maps merge per key, the rest is replaced whole. MOD-73:
 * `user` is the user options file's layer (yours), between the repo file and the host's rows.
 */
export function mergeConfig(repo: RepoConfig, settings: RepoConfig, user: RepoConfig = {}): Effective {
  const sources = Object.fromEntries(REPO_KEYS.map(k => [k, settings[k] !== undefined ? 'settings' : user[k] !== undefined ? 'yours' : repo[k] !== undefined ? 'repo' : 'default'])) as Effective['sources']
  const pick = <K extends RepoKey>(k: K, fallback: NonNullable<RepoConfig[K]>): NonNullable<RepoConfig[K]> =>
    (settings[k] ?? user[k] ?? repo[k] ?? fallback) as NonNullable<RepoConfig[K]>
  const gateMap = { ...repo.gateMap, ...user.gateMap, ...settings.gateMap }
  const refusedGates = Object.fromEntries(Object.entries({ ...repo.refusedGates, ...user.refusedGates, ...settings.refusedGates }).filter(([id]) => !(id in gateMap)))
  const cardDir = pick('cardDir', DEFAULT_CARD_DIR)
  const effortNudge = { ...DEFAULT_EFFORT_NUDGE, ...repo.effortNudge, ...user.effortNudge, ...settings.effortNudge }
  // MOD-121: no layer set `cards` -> the card folder as resolved; an explicit glob wins and "" turns the nudge off
  if (settings.effortNudge?.cards === undefined && user.effortNudge?.cards === undefined && repo.effortNudge?.cards === undefined) effortNudge.cards = nudgeCardsFor(cardDir)
  return {
    gateMap,
    refusedGates,
    mergeCheckMap: { ...repo.mergeCheckMap, ...user.mergeCheckMap, ...settings.mergeCheckMap },
    statusMap: { ...repo.statusMap, ...user.statusMap, ...settings.statusMap },
    agentTypes: { ...DEFAULT_AGENT_TYPES, ...repo.agentTypes, ...user.agentTypes, ...settings.agentTypes },
    tierMap: { ...DEFAULT_TIER_MAP, ...repo.tierMap, ...user.tierMap, ...settings.tierMap },
    briefTemplate: pick('briefTemplate', ''),
    briefExtra: pick('briefExtra', ''),
    briefLocal: pick('briefLocal', ''),
    maxWorkers: pick('maxWorkers', DEFAULT_MAX_WORKERS),
    gateTimeoutMinutes: pick('gateTimeoutMinutes', DEFAULT_GATE_TIMEOUT_MINUTES),
    maxConcurrentGates: pick('maxConcurrentGates', 0),
    maxWorkersByTier: { ...repo.maxWorkersByTier, ...user.maxWorkersByTier, ...settings.maxWorkersByTier },
    domains: [...pick('domains', [...DEFAULT_DOMAINS])],
    worktreeRoot: pick('worktreeRoot', ''),
    cardDir,
    baseRef: pick('baseRef', ''),
    ignore: [...pick('ignore', [...DEFAULT_IGNORE])],
    spendByTier: { ...DEFAULT_SPEND_BY_TIER, ...repo.spendByTier, ...user.spendByTier, ...settings.spendByTier },
    effortByTier: { ...DEFAULT_EFFORT_BY_TIER, ...repo.effortByTier, ...user.effortByTier, ...settings.effortByTier },
    effortNudge,
    delegateOnly: pick('delegateOnly', 'warn'),
    issueRepo: pick('issueRepo', ''),
    mergeStyle: pick('mergeStyle', 'rebase'),
    pauseCap: pick('pauseCap', 3),
    finishSkip: [...pick('finishSkip', [])],
    early: [...pick('early', [])],
    review: pick('review', 'on-frontier'),
    reviewTier: settings.reviewTier ?? user.reviewTier ?? repo.reviewTier ?? '',
    reviewSpawn: pick('reviewSpawn', 'brain'),
    workerSpawn: pick('workerSpawn', 'brain'),
    reviewEffort: pick('reviewEffort', DEFAULT_REVIEW_EFFORT),
    explore: pick('explore', DEFAULT_EXPLORE),
    maxFrontierShare: pick('maxFrontierShare', 0),
    adaptive: pick('adaptive', DEFAULT_ADAPTIVE),
    issueMatch: pick('issueMatch', 'suggest'),
    issueLink: pick('issueLink', 'hint'),
    scopeAmends: pick('scopeAmends', 'apply'),
    project: pick('project', ''),
    sources,
  }
}

// ---- MOD-18: the mod's own tracker ---------------------------------------------------

/** `owner/name` out of a manifest URL field: github.com in any form (https, ssh, git+, `github:`), or a bare owner/name; '' otherwise. */
function githubOwnerName(url: string): string {
  const u = url.trim().replace(/^git\+/, '')
  const short = /^(?:github:)?([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/.exec(u)
  const web = /^(?:[a-z+]+:\/\/(?:[^@/]+@)?|[^@/\s]+@)github\.com[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:[/#?].*)?$/i.exec(u)
  const found = web ? `${web[1]}/${web[2]}` : (short?.[1] ?? '').replace(/\.git$/, '')
  return OWNER_NAME.test(found) ? found : ''
}

/** The mod's own repository, owner/name, out of the manifest's `repository` (a string or {url}) or `homepage`; '' = it names none on github.com. */
export function manifestRepo(manifestText: string | undefined): string {
  let m: unknown
  try {
    m = JSON.parse(manifestText ?? '')
  } catch {
    return ''
  }
  if (!isObject(m)) return ''
  const repository = isObject(m.repository) ? m.repository.url : m.repository
  for (const field of [repository, m.homepage]) {
    if (typeof field !== 'string') continue
    const found = githubOwnerName(field)
    if (found !== '') return found
  }
  return ''
}

/**
 * The repo `/delegation debrief post` files in. A value the repo file or /config set wins, an
 * explicit "" in the repo file turns posting off, and a key left unset takes the mod's own
 * repository (`own: true`), so a finding can be posted from any repo the mod runs in.
 */
export function resolveIssueRepo(eff: Pick<Effective, 'issueRepo' | 'sources'>, manifestText: string | undefined): { repo: string; own: boolean } {
  if (eff.sources.issueRepo !== 'default') return { repo: eff.issueRepo, own: false }
  const repo = manifestRepo(manifestText)
  return { repo, own: repo !== '' }
}

/** MOD-449 (#651): the review options a card for another repo uses: its own repo's value when its config sets one, else the session's, each on its own. */
export function reviewOptsOf(target: { review?: ReviewMode | undefined; reviewSpawn?: ReviewSpawnMode | undefined }, session: { review: ReviewMode; reviewSpawn: ReviewSpawnMode }): { review: ReviewMode; reviewSpawn: ReviewSpawnMode } {
  return { review: target.review ?? session.review, reviewSpawn: target.reviewSpawn ?? session.reviewSpawn }
}
