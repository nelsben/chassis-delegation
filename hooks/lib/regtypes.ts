// MOD-523: the shared types of hooks/register.ts. Types only: no function, no constant and no value export, and every
// import is an `import type`, so this file never loads at run time and never imports the main file.
import type { AdaptiveMode } from './adaptive'
import type { AdvisorRule } from './advisor'
import type { Alias, Effort, EffortSetting, Tier } from './tier'
import type { AttemptRecord, Lane } from './attempts'
import type { BriefHeader, ScopeAmends } from './brief'
import type { CardKind } from './explore'
import type { DebriefWindow } from './debriefcheck'
import type { Effective, MergeStyle, ReviewMode, ReviewSpawnMode, WorkerSpawnMode } from './repoconfig'
import type { EffortNudge } from './nudge'
import type { EngineInterface } from 'claude-code'
import type { Fallback, LedgerRow } from './storeloss'
import type { FrictionEvent, ProposalStatus, parseProposals } from './cleanstop'
import type { GlyphMap } from './glyph'
import type { IssueLinkMode, IssueMatchMode } from './issuematch'
import type { PostMode } from './findings'
import type { RecentVerdict } from './compaction'
import type { Spend } from './cost'
import type { Verbosity } from './quiet'

export type Host = EngineInterface

/**
 * `delegation.debrief.<session>`: the background debrief (2C, 5E). MOD-26: `skippedTo` is the breadcrumb line a
 * boundary-only window ended at when the mod spawned nothing for it; the next window starts there (the mod never
 * writes the `.done` mark, so the record is what moves).
 */
export type DebriefRecord = { lastAt: number; watermark: number; lines: number; sessionId: string; mode?: 'breadcrumbs' | 'events'; builtIn?: boolean; agentId?: string; finishedAt?: number; path?: string; denied?: string; window?: DebriefWindow; prior?: DebriefRecord | null; skippedTo?: number; /** MOD-91 */ lastAttemptAt?: number; failedChecks?: { watermark: number; count: number } }

/** `delegation.friction.<session>`: every friction event's count, and the last 100. */
export type FrictionRecord = { total: number; events: FrictionEvent[] }

/**
 * GH-16: what a repo=here attempt record carries besides the attempt: `here`,
 * the checkout it shares (the session root), and `files`, the files= its
 * hand-back claimed (written before the verify, so a sibling's verify sees them).
 */
export type HereFields = { here?: string; files?: string[]; /** MOD-22: the report's metrics=, recorded and never judged. */ metrics?: Record<string, string> }

/**
 * GH-1: `requestedAlias: 'fable'` when fable was asked for and opus spawned
 * (item 8); `adhoc: true` on the attempt a cardless hand-back recorded under
 * its report's task= (item 2).
 */
export type IssueOneFields = { requestedAlias?: Alias; adhoc?: true }

/** GH-114: what the classifier said of the card at the dry run, on the card's first attempt record. */
export type ClassifierFields = { classifierTier?: Tier }

export type HereRecord = AttemptRecord & HereFields & IssueOneFields & ClassifierFields

/** What the mod keeps per spawned worker under `delegation.spawn.<key>` (key = the spawn's tool_use_id). */
export type SpawnRecord = {
  key: string
  task: string
  subtask: string
  adhoc: boolean
  /** The worker's current attempt (a resume moves it on). */
  attempt: number
  lineage: number
  tier: Tier
  alias: string
  budget: number
  purpose: string
  briefPath?: string
  /** Why a spawn with no brief file has none (GH-6): what its inline header lacks, or why its brief could not be written. */
  noBrief?: string
  /** MOD-211: the report line judged malformed (no sha=) at this attempt; a different one resent is judged on the same attempt, uncharged. */
  malformed?: string
  /** MOD-226: pauses taken in the current attempt (a resume resets it). */
  pauses?: number
  /** MOD-226: fingerprint of the hand-back judged a pause; a different hand-back reopens the same attempt. */
  pausedAs?: string
  /** MOD-292: the attempt's row is a no-report charged by the pause cap; a hand-back with a report reopens it. */
  pauseCharged?: boolean
  /** MOD-482: the attempt number the mod asked once for its report line (written when the ask is delivered). */
  reportAsked?: number
  // MOD-89: no `prompt`: nothing read it back, and at about 1.4 KB a record it was most of the store (#157).
  // A record written before keeps it; the brief path, the key (the tool_use_id) and the description are what is read.
  prompt?: string
  description: string
  subagentType: string
  cwd?: string
  agentId?: string
  /** The model id the alias resolved to at spawn; a resume keeps it. */
  resolvedModel?: string
  /** MOD-279: the parent's permission mode at the spawn (which the worker inherits); `auto` leaves the worker's Bash as typed. */
  permissionMode?: string
  usdAtStart?: number
  /** MOD-366: the advisor rule the brief carries (read from its line; absent for a brief written before the rule) and the card/split source. */
  advisorRule?: AdvisorRule
  advisorRuleSource?: 'card' | 'split'
  /** GH-106: the brief's `spend=` ceiling in dollars (absent: none). */
  spend?: number
  /** MOD-23: the exclusive resources the brief's `resources=` names; the worker holds them while it runs. */
  resources?: string[]
  verdictAttempt?: number
  /** MOD-554: the turn id of the turn end a briefed background worker was judged at; unset by any other route and once the attempt is reopened. */
  verdictTurn?: string
  verdictBlock?: string
  /** MOD-426: the reviewer's spawn block of the stored verdict, kept once (the block and line hold a slot). '' once its reviewer has started; absent: nothing packed. */
  verdictSpawn?: string
  /** MOD-233: the first line of a posted verdict's block, kept once the block, the line and the postedRow value are dropped (24 h after the verdict). */
  verdictSummary?: string
  lastFailed?: boolean
  /** A `/dispatch --replay` run, from `base`. */
  replay?: boolean
  base?: string
  /** ms since the epoch at spawn. */
  at?: number
  /** The one-line row of the last verdict (2B). */
  verdictLine?: string
  /** GH-16: a repo=here worker: the checkout it shares (the session root). */
  here?: string
  /** MOD-44: the other local repo this worker's task is for (its absolute path); absent for a task of the session's own repo. */
  repo?: string
  /**
   * MOD-21: set on a reviewer's record. `attempt` is the attempt it reviews; `worker` is that worker's agent id
   * (the resume goes to it), `sha` the commit under review. A reviewer is on no ladder, holds no slot, and edits nothing.
   */
  review?: { worker?: string; sha?: string; workerTier?: Tier; handback?: 'transcript' | 'report-only'; /** MOD-424: the count of rows a re-check reads, when this review is one. */ recheck?: number }
  /** MOD-94: set (never stored) on a record a hand-back or the verdict tool rebuilt because the store had none. */
  fallback?: Fallback
}

export type Config = {
  /** MOD-287: off, suggest or require: how a card with no issue is matched against the planned tasks. */
  issueMatch: IssueMatchMode
  /** MOD-359: off, hint or require: what a card with no issue gets. */
  issueLink: IssueLinkMode
  applyAmends: boolean
  scopeAmends: ScopeAmends
  /** MOD-192: the GitHub Project land adds issues to, `<owner>/<number>` or ''. */
  project: string
  defaultBudget: number
  briefDir: string
  verbosity: Verbosity
  autoDebrief: boolean
  /** MOD-137 */
  debriefMode: 'notes' | 'transcript'
  debriefIdleMs: number
  debriefMinNewLines: number
  debriefMinEvents: number
  debriefCooldownMs: number
  debriefAgent: string
  /** MOD-6: the person's words the scrub replaces; /config only, never the (public) repo file. */
  redact: string[]
  ledgerFile: boolean
  gitGuard: boolean
  /** GH-112: the band above the prompt. MOD-128: off unless the option is true. */
  dashboardBand: boolean
  /** MOD-78: the glyph per model on every row: a map, or 'off'; `glyphsText` is the option as written. */
  glyphs: GlyphMap | 'off'
  glyphsText: string
  /** GH-114: the card tool's dry run asks the classifier beside the card's tier. */
  classifierSecondOpinion: boolean
  guardBranches: string[]
  // defaults < .chassis-delegation.json < settings (5B)
  gateMap: Record<string, string>
  /** MOD-98: gateMap entries the gate checker refused, id → why. */
  refusedGates: Record<string, string>
  /** MOD-143: gate id → the command merge runs before it rebases. */
  mergeCheckMap: Record<string, string>
  /** MOD-361: the repo's own card status words → queued, merged or parked. */
  statusMap: Record<string, string>
  gateTemplates: string[][]
  agentTypes: Record<string, string>
  tierMap: Record<Tier, Alias>
  briefTemplate: string
  briefExtra: string
  /** MOD-124 (#188): the gitignored rules file copied into every brief. */
  briefLocal: string
  maxWorkers: number
  /** MOD-155 (#246): whole minutes one gate command may run. */
  gateTimeoutMinutes: number
  /** MOD-379 (#513): the most gate commands run at once; 0 = no cap. */
  maxConcurrentGates: number
  /** MOD-131 (#219): the lower ceiling of each capped tier under maxWorkers. */
  maxWorkersByTier: Partial<Record<Tier, number>>
  domains: string[]
  worktreeRoot: string
  /** GH-12: the card folder, relative to the root. */
  cardDir: string
  /** GH-16: the delta's base when a brief names none ('' = origin/main → main → origin/master → master). */
  baseRef: string
  /** GH-16: globs always subtracted from a repo=here delta. */
  ignore: string[]
  /** GH-106: dollars one attempt may spend, per tier; 0 = no ceiling. */
  spendByTier: Record<'economy' | 'standard' | 'frontier', number>
  /** MOD-13: the effort a worker steps at, per tier; 0 or empty leaves the engine's default. */
  effortByTier: Record<'economy' | 'standard' | 'frontier', EffortSetting>
  /** MOD-114: the brain's effort nudge: the cards glob ('' = off) and the up and down words. */
  effortNudge: EffortNudge
  /** GH-113: what an opus or fable brain may do itself. */
  delegateOnly: 'off' | 'warn' | 'deny'
  /** MOD-7: owner/name /delegation debrief post files issues in; '' = posting is off. */
  issueRepo: string
  /** MOD-18: issueRepo is the mod's own repository, from the manifest (the repo file left it unset). */
  issueRepoOwn: boolean
  /** MOD-319: the `gh pr merge` flag the merge block prints. */
  mergeStyle: MergeStyle
  /** MOD-326: pauses per attempt before the next is charged. */
  pauseCap: number
  /** MOD-319: extra paths `merge --finish` never stops on. */
  finishSkip: string[]
  /** MOD-544: names of behaviours on in this repo only. */
  early: string[]
  /** MOD-15: a verdict row is followed by a `$.prompt.submit`, a turn of the brain's own. MOD-64: off unless the option is true. */
  wakeOnVerdict: boolean
  /** MOD-201: the two one-line leads in the band, for the brain; off records and draws neither. */
  landNudge: boolean
  /** MOD-205: on files at once; off shows the issue and files only on confirm: true. */
  landAuto: boolean
  /** MOD-269: a card or reviewer that asks for fable runs on fable instead of opus. */
  allowFable: boolean
  /** MOD-252: on, a loaded machine (isLoaded) allows half the slots (at least 1); off by default. */
  loadThrottle: boolean
  /** MOD-215: the most creates one tree import makes in a run, 1 to 100. */
  treeImportBatch: number
  /** MOD-31: ask | auto | off; /config only, never the (public, shared) repo file. */
  postFindings: PostMode
  /** MOD-15: how long a ready worktree row waits for the brain before the mod starts it itself; 0 = never. */
  readyFallbackMs: number
  /** MOD-99: minutes a waiting worker may wait before the mod says it is stalled; 0 = off. */
  waitStallMs: number
  /** MOD-48: the warn row for a command the brain keeps re-running or polling at a large context. */
  driveWarn: boolean
  /** MOD-48: the context, in tokens, from which that row speaks. */
  driveWarnTokens: number
  /** MOD-53: the brain context, in tokens, from which it is told once to start a fresh session; 0 = off. */
  freshSessionTokens: number
  /** MOD-21: a read-only reviewer after a consistent verdict: off, on, or on-frontier (frontier and premium cards only). */
  review: ReviewMode
  /** MOD-431: who starts the reviewer: the brain (default) or the mod (Claude Code 2.1.332 or later). */
  reviewSpawn: ReviewSpawnMode
  /** MOD-439: who starts a dispatched worker: the brain (default) or the mod (Claude Code 2.1.332 or later). */
  workerSpawn: WorkerSpawnMode
  /** MOD-21: the reviewer's tier; '' = one below the worker's. */
  reviewTier: Tier | ''
  /** MOD-271: the effort a reviewer steps at; '' = the engine's default. */
  reviewEffort: Effort | ''
  /** MOD-275 */
  adaptive: AdaptiveMode
  /** MOD-271: the cap on every effort the mod applies. */
  maxEffort: Effort
  /** MOD-274: the share (0 to 0.5) of eligible first attempts that run one step below the default. */
  explore: number
  /** MOD-276 */
  maxFrontierShare: number
}

/**
 * MOD-28: the mod's own templates (hooks/templates/*), read once and kept with the code that renders them. A pull
 * under a running session moves the folder, never this copy, so old code can never meet a new template. A reload starts it over.
 */
export type LoadedTemplates = { root: string; text: Map<string, string>; failed: Map<string, string> }

export type RunOut = { ok: true; exitCode: number; stdout: string; stderr: string } | { ok: false; why: string; tail?: string[] }

/** What the mod needs of another local repo for the tasks that name it: its config (when it has one), else its detected gate. */
export type Target = {
  path: string
  name: string
  /** It has its own .chassis-delegation.json. */
  hasConfig: boolean
  /** Its gate map: the config's, else `{ test: <detected command> }`; empty when it has neither. */
  gateMap: Record<string, string>
  /** MOD-98: its config's gateMap entries the gate checker refused, id → why. */
  refusedGates: Record<string, string>
  /** The gate map came from detection (no config, or a config with no gateMap). */
  detected: boolean
  domains: string[]
  cardDir: string
  spendByTier: Effective['spendByTier']
  baseRef: string
  /** MOD-95: its own config's briefExtra (empty with no config), never the session's. */
  briefExtra: string
  /** MOD-124: its own config's briefLocal. */
  briefLocal: string
  /** MOD-449: its own config's review, only when the file sets it (else the session's applies). */
  review?: ReviewMode
  /** MOD-449: its own config's reviewSpawn, only when the file sets it. */
  reviewSpawn?: ReviewSpawnMode
  /** MOD-545: its own config's mergeStyle, finishSkip and mergeCheckMap (the defaults when it has no config). */
  mergeStyle: 'rebase' | 'merge' | 'squash'
  finishSkip: string[]
  mergeCheckMap: Record<string, string>
}

export type HostLimit = { kind: string; percentUsed: number; resetsAt?: number }

export type Live = {
  /** Agents the mod's spawn hook recorded that $.agent.list says are running (ad hoc ones included). */
  running: number
  /** Briefed workers running with their verdict still out: what holds a scheduler slot. */
  workers: { label: string; agentId: string; spawn: SpawnRecord }[]
  /** Briefed workers that handed back and whose verdict is not in, and verifies in flight. */
  pending: { task: string; agentId?: string; repo?: string }[]
  queued: number
}

/** MOD-32: a recent row also keeps the sha it was judged at and whether it was a re-judge in place, so the debrief can tell a false refute. */
export type RecentRow = RecentVerdict & { sha?: string; rejudge?: boolean }

/** A worker's own spend this attempt: the sum of its turns' usage; reset when the attempt moves on (a resume). */
export type CostRecord = { attempt: number; spend: Spend; warned?: true; stopped?: true; /** MOD-47: the turns already added (turn id and counts), so one turn delivered twice counts once. */ seen?: string[] }

/** MOD-274: what /dispatch stores about a card for the spawn: its class, and whether it hand-set an effort or a reason. */
export type CardClassRecord = { name: string; kind: CardKind; hasEffort: boolean; hasReason: boolean; fixes?: string[]; linked?: boolean; /** MOD-374 */ spike?: string; /** MOD-366 */ advisorRuleSource?: 'card' | 'split' }

/** MOD-247: the ledger as last read: its (mtimeMs, size) from the folder listing, its text and its parsed rows. The rows are shared: a reader does not change them. */
export type LedgerState = { path: string; mtimeMs: number; size: number; text: string; rows: LedgerRow[] }

/** What a merge prepared: the head the push block names, and the version it releases when version.ts moved. */
export type MergePrep = { head: string; version?: string; at: number }

/** MOD-137: what the notes-mode debrief remembers: when the last prompt row was added or a note ingested, and the findings file that ingest wrote. */
export type NotesRecord = { at: number; path?: string }

export type LatestProposals = { debrief: string; findings: string; proposals: ReturnType<typeof parseProposals>; statuses: ProposalStatus[]; doc: Record<string, unknown> | undefined }

/**
 * MOD-97 (#163): whose records a read or write means. An object names the task and the other local repo it is for
 * (absent, or the session root: the session's own); an id alone, from a door that takes only an id (the verdict
 * tool, accept, merge, the owed rows), is the repo /dispatch remembered for it (MOD-44), else the session's.
 */
export type TaskRef = string | { task: string; repo?: string | undefined }

/** What the look at a worker's worktree needs of the task: who, where it ran, a replay's base, repo=here. */
export type LookFor = { task: string; subtask: string; cwd?: string; replay?: boolean; base?: string; here?: string }

export type Measured = { tokens?: number; model?: string }

/**
 * MOD-64: the verdict tool. The task's latest attempt, from the attempt record and the spawn record (the mod's own
 * records, never a shell): judged and its row posted, still verifying, or none. Waits in 5 second `sleep` processes (MOD-72), not clock sleeps.
 */
export type VerdictNow = { kind: 'none' } | { kind: 'wait' } | { kind: 'judged'; text: string }

/** What the spawn decision reads of an `agent.spawn` input (the hook's own, or one the mod builds). */
export type SpawnEvent = { tool_use_id: string; prompt: string; description: string; subagentType: string; model?: string; permissionMode?: string; cwd?: string; name?: string; /** MOD-15: the mod's own fallback spawn of a ready row: its record says so. */ fallback?: true; /** MOD-439: the mod started a dispatched worker itself: its record says so. */ startedBy?: 'mod' }

/**
 * What a spawn's prompt says of its task, read once: the brief named (or the
 * inline header), the task, its budget and ceiling, the ladder so far, and the
 * folder its worker runs in (MOD-12: the brain's Agent call names none, so a
 * briefed spawn runs where /dispatch prepared it).
 */
export type SpawnPlan = {
  key: string
  /** MOD-551: the tier of the stepped-up attempt this spawn is (a taken offer), undefined for any other spawn. */
  stepUp?: Tier
  t: number
  named?: string
  briefText?: string
  header?: BriefHeader
  adhoc: boolean
  subagentType: string
  task: string
  subtask: string
  /** MOD-97: the other local repo the brief names (an absolute repo=), whose key space the records are from. */
  repo?: string
  label: string
  budget: number
  /** The budget= as written (the brief file's, else the prompt's), for the warning. */
  budgetRaw?: string
  spend?: number
  /** MOD-23: the resources the brief names (the file's header wins over the prompt's). */
  resources: string[]
  lane?: Lane
  /** The task's attempts, less the cardless ones (GH-1 item 2: on the record, never on the ladder). */
  records: AttemptRecord[]
  prior: number
  /** MOD-274: `prior` less the failed exploratory attempts, which do not count against the budget. */
  counted: number
  cwd?: string
  /** MOD-250: the quiet line of a spawn that named a closed task's brief and so runs ad hoc. */
  closedLine?: string
}
