// Attempt records: what the mod keeps per task in `$.store` under
// `delegation.tasks.<task-id>` (an array, appended per attempt). The eval's
// data source. Pure: no `$`.
/**
 * The verdict word retired at MOD-19 (0.8.0). The one line that spells it is marked
 * for tests/node/consistent.node.mjs, which skips exactly that line. A record or row
 * written before the rename still holds it: it is read as `consistent` (once per
 * occurrence, logged by the caller) and never written. The ledger keeps it as written.
 */
export const RETIRED_VERDICT = 'verified' // legacy word: read-only normaliser
export const isRetiredVerdict = (v: unknown): boolean => v === RETIRED_VERDICT
/** A stored verdict word as the mod reads it now. */
export const readVerdict = <V extends string>(v: V): V | 'consistent' => (isRetiredVerdict(v) ? 'consistent' : v)
/** An attempt record as the mod reads it now. */
export const readRecord = (r: AttemptRecord): AttemptRecord => (isRetiredVerdict(r.verdict) ? { ...r, verdict: 'consistent' } : r)
/** A recent-verdict row's line as the mod reads it now: the retired word in either old shape becomes `consistent`. */
export const readLine = (line: string): string =>
  line
    .replace(new RegExp(`^(chassis-delegation: \\S+ attempt \\d+/\\d+ )${RETIRED_VERDICT}\\b`), '$1consistent')
    .replace(new RegExp(`^(chassis-delegation: verdict=)${RETIRED_VERDICT}\\b`), '$1consistent')
import { nextTier, type Tier, type TierSource } from './tier'

/**
 * `work-present` (GH-104): a respawn or an auto-resume found finished work in
 * the worker's worktree (commits ahead of the base, a clean tree) and did not
 * spawn; `/dispatch <id> --verify <sha>` judges it, and the record takes that
 * verdict.
 */
/**
 * `over-spend` (GH-106): the worker's own cost reached twice its brief's
 * `spend=` before it handed back; work may be present in its worktree. Not a
 * failing verdict: it never escalates the tier.
 */
/**
 * `consistent` (MOD-19, renamed; see readRecord): every machine-checkable claim
 * of the report matched git. A record written before the rename is read as consistent (see readRecord).
 */
export type AttemptVerdict = 'pending' | 'consistent' | 'unverified' | 'refuted' | 'no-report' | 'refused' | 'work-present' | 'over-spend' | 'reviewed'
/**
 * `verify` (GH-104): no worker ran; the attempt is the work found in the worktree, judged by `--verify`.
 * `review` (MOD-21): a read-only reviewer read a consistent hand-back against the diff. It carries the number of
 * the attempt it reviewed, is judged `reviewed`, and is not on the ladder: it is never counted against `budget=`
 * (see `attemptsFor`), never numbered among the worker's attempts, and never patched by `patchRecord`.
 */
export type AttemptKind = 'spawn' | 'resume' | 'verify' | 'review'

/** MOD-21: what a reviewer's `[[review]]` block counted. */
/** `misreported` (MOD-415) is present only when the reviewer's block carried it above 0. */
export type ReviewResult = { confirmed: number; refuted: number; unverifiable: number; misreported?: number }

export type AttemptRecord = {
  task: string
  subtask: string
  /** 1-based, counted per task + subtask across spawns and resumes. */
  attempt: number
  kind: AttemptKind
  /** The attempt number of the spawn this attempt descends from (a resume keeps its spawn's). */
  lineage: number
  tier: Tier
  alias: string
  /** MOD-15: `fallback` when the mod started a ready worktree row itself after the brain left it unclaimed (readyFallbackMinutes). */
  source?: TierSource | 'fallback'
  /** MOD-439: `mod` when the mod started a dispatched worktree worker itself (workerSpawn mod); absent for the brain's Agent call. */
  startedBy?: 'mod'
  resolvedModel?: string
  verdict: AttemptVerdict
  /** GH-115: a refuted attempt's first failed claim (branch, sha, scope, files, gate, red, pr). */
  firstFailed?: string
  /** MOD-56: the worker stopped on a usage limit (its hand-back had no report and named one). */
  stop?: 'rate_limited'
  /** MOD-56: the reset time the hand-back named, as written. */
  resetsAt?: string
  /** The report's own `gate=` claim. */
  reportGate?: string
  /** MOD-548: the verdict was reached by the mod from the branch, the worker having given no report line. */
  judgedFrom?: 'git'
  /** MOD-549: on a resume attempt, `mod` when the delivered message came from this plugin; absent when the main assistant sent it. */
  by?: 'mod'
  /** MOD-551: a stepped-up attempt (`dispatch --step-up`): true on its record; the budget does not count it. */
  stepUp?: true
  /** MOD-551: the step-up offer the stop row made on the judged attempt (`step-up`), and once taken (`taken`). */
  offer?: 'step-up' | 'taken'
  /** MOD-551: the tier the offer named. */
  offerTier?: Tier
  /** MOD-338: how many decisions the worker listed as left open by the card; 0 when it wrote 'choice: none'; absent when it stated nothing. */
  choices?: number
  /**
   * GH-104: the sha the attempt's report named (as written), or a
   * `work-present` / `verify` attempt's branch head. A judged one is not new
   * work: a respawn past it is not stopped by the look at the worktree.
   */
  sha?: string
  /** MOD-534: the stable patch id (40 hex) of the judged commit, recorded at a `consistent` verdict whose sha names a commit; absent when it could not be worked out. */
  patchId?: string
  /** MOD-21: a `review` attempt's counts; absent when its hand-back carried no (well-formed) review block. */
  review?: ReviewResult
  /** MOD-424: a `review` attempt's refuted rows (the first 12, cut), kept so the review after it can re-check them. */
  refutedLines?: string[]
  /** MOD-424: the sha a `review` attempt read, kept apart from `sha` (its worker's report): the re-check reads the change since it. */
  reviewedSha?: string
  /** The red evidence the report named (`red=`, as written) and read in the worker's tree (GH-20). */
  red?: string
  /** sha-256 of that file's bytes: a later attempt naming the same bytes is refuted on red. */
  redHash?: string
  /** MOD-1: that attempt's red claim held, so its file is the task's one proof of red. */
  redHeld?: true
  /** The worker's own cost from its turn usage (GH-106); else the session's cost growth between spawn (or resume) and verdict, marked by `usdApprox`. */
  usd?: number
  /** True when `usd` is the session delta, not the worker's own cost. */
  usdApprox?: true
  /** MOD-365: the advisor calls the worker made this attempt, read from its transcript; absent when there were none. */
  advisor?: { calls: number; usd: number | null; in: number; out: number; models: string[] }
  /** MOD-366: the advisor rule the attempt's brief carried, and where it came from (left out when the tier decided). */
  advisorRule?: 'none' | 'once'
  advisorRuleSource?: 'card' | 'split'
  /** MOD-366: what the worker's `advisor:` hand-back line said, and the part after it; self-report, counted and never judged. */
  advisorSaid?: 'changed' | 'no-change' | 'other'
  advisorWhat?: string
  /** MOD-369: how many `tried:` rounds the worker listed on a hand-back; self-report, counted and never judged. */
  tried?: number
  /** MOD-366: advisor calls above what the brief's rule allowed. */
  advisorOver?: number
  tokens?: number
  /** MOD-13: the effort the worker's steps were rewritten to (low … max); absent when the engine's default ran. */
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  /** MOD-270: what decided the effort: the card's own `effort:` or the tier's entry. */
  effortSource?: 'card' | 'tier' | 'explore'
  /** MOD-270: the card's `tier_reason:` and `effort_reason:` (one line each), when it has them. */
  tierReason?: string
  effortReason?: string
  /** MOD-274: the card's class (`feature/large`), written on every attempt of a card that has one. */
  class?: string
  /** MOD-274: this attempt ran one step off the default to learn what the class needs; `exploreFrom` is the pair it moved from (`sonnet/medium`). */
  explore?: true
  exploreFrom?: string
  /** MOD-491: the pair the adaptive rule named for this card at spawn (`sonnet/low`), or `none`; recorded only, never applied. */
  wouldApply?: string
  /** MOD-279: the parent's permission mode at the spawn (`auto`, `default`, ...), which the worker inherits. */
  permissionMode?: string
  /** MOD-279: the attempt could not run because the host refused its Bash calls; the text is the verdict row's `blocked by environment: ...`. It is not charged and does not escalate. */
  blocked?: string
  /** ms since the epoch at spawn (or resume). */
  at: number
  /** MOD-37: the id of the session whose brain made the spawn; absent on a record written before it. */
  sessionId?: string
  /** MOD-37: that session's root, so an old record can still be placed. */
  root?: string
  verdictAt?: number
  agentId?: string
  toolUseId?: string
  briefPath?: string
  /** MOD-308 (#395): the first 12 hex characters of the sha-256 of the brief's text, read at the spawn (and again at the verdict, on the verdict row). */
  briefHash?: string
  purpose?: string
  /** A `/dispatch --replay` run of an already-merged card, from `base`. */
  replay?: true
  base?: string
  /** MOD-316: the full sha of origin/<default> the worktree was cut from at dispatch; a head equal to it is an unbuilt worktree, never landed work. */
  baseSha?: string
  /** MOD-316: the sha the `merged` retire marker was set on (the merge finish, or the verdict tool's merged check). */
  mergedSha?: string
  /** MOD-4: why this task's owed row is gone: its work reached the default branch (`merged`), or the brain closed it by hand (`accepted`). */
  retired?: 'merged' | 'accepted' | 'set-aside'
  /** MOD-554: the judged worker handed back again at its judged commit: `report` with a report line, `none` without (nothing was judged again). */
  late?: 'report' | 'none'
  lateAt?: number
  /** MOD-4: `/delegation accept <id> [note]` — accepted by hand, with the note. */
  accepted?: { note?: string; at: number }
  /** MOD-4: when the retire check last ran (answered or not): it runs at most once per 15 minutes. */
  retireTriedAt?: number
  /** MOD-4: when a retire check last got an answer (not merged yet): the owed row has been looked at. */
  retireCheckedAt?: number
}

/** Which attempts count together: real runs, or the replays from one base commit. */
export type Lane = { replay?: boolean; base?: string }

const inLane = (r: AttemptRecord, lane?: Lane): boolean =>
  Boolean(r.replay) === Boolean(lane?.replay) && (!r.replay || (r.base ?? '') === (lane?.base ?? ''))

const FAILING: readonly AttemptVerdict[] = ['refuted', 'no-report']

/** The worker's attempts of a subtask, oldest first: the ladder. A reviewer's attempt (MOD-21) is not on it. */
export const attemptsFor = (records: readonly AttemptRecord[], subtask: string, lane?: Lane): AttemptRecord[] =>
  records.filter(r => r.kind !== 'review' && r.subtask === subtask && inLane(r, lane)).sort((a, b) => a.attempt - b.attempt)

/**
 * MOD-274: the attempts that count against a subtask's budget. An exploratory attempt that failed (refuted, no-report or a
 * confirmed gate=fail) is left out, as a reviewer's is; MOD-300: so is a verify record (the brain judging a head that is already there, a rejudge too: it runs no worker); MOD-279: so is an attempt blocked by the environment (the host refused its Bash); it still numbers the ladder (`attemptsFor`, `nextAttempt`).
 */
export const budgetCount = (records: readonly AttemptRecord[], subtask: string, lane?: Lane): number =>
  attemptsFor(records, subtask, lane).filter(countsOnBudget).length

/** MOD-551: a stepped-up attempt (`stepUp`) is not counted: the budget stays where it was. */
const countsOnBudget = (r: AttemptRecord): boolean => !(r.explore && recordFailed(r)) && r.blocked === undefined && r.kind !== 'verify' && r.stepUp === undefined

/** MOD-551: whether one of the task's attempts is a stepped-up one (its record carries stepUp). */
export const steppedUp = (records: readonly AttemptRecord[], subtask: string, lane?: Lane): boolean => attemptsFor(records, subtask, lane).some(r => r.stepUp === true)

/** MOD-551: the last attempt the budget counts: the one a stop row judged. */
export const lastCounted = (records: readonly AttemptRecord[], subtask: string, lane?: Lane): AttemptRecord | undefined => attemptsFor(records, subtask, lane).filter(countsOnBudget).at(-1)

/** MOD-551: why `dispatch --step-up` is refused on a task (undefined: accepted). `used`: a stepped-up attempt exists; `no-offer`: the last counted attempt carries no offer. */
export function stepUpRefusal(records: readonly AttemptRecord[], subtask: string, lane?: Lane): 'used' | 'no-offer' | undefined {
  if (steppedUp(records, subtask, lane)) return 'used'
  const offer = lastCounted(records, subtask, lane)?.offer
  return offer === 'step-up' || offer === 'taken' ? undefined : 'no-offer'
}

/** MOD-551: the tier of a taken offer whose stepped-up attempt has not been recorded yet: the spawn being planned is that attempt. */
export function stepUpPlanned(records: readonly AttemptRecord[], subtask: string, lane?: Lane): Tier | undefined {
  const last = lastCounted(records, subtask, lane)
  return last?.offer === 'taken' && last.offerTier !== undefined && !steppedUp(records, subtask, lane) ? last.offerTier : undefined
}

/** MOD-551: the offer line a stop row carries (both forms of the row, the way the note lines ride). */
export const stepUpLine = (tier: Tier, task: string): string => `offer: one more attempt at ${tier}, once for this task and not counted against the budget: dispatch task=${task} stepUp=true (or /dispatch ${task} --step-up)`

/**
 * MOD-551: the tier one step up that a task's stop row offers, or undefined. Offered only when every counted attempt
 * is a failure that climbs the ladder (refuted on a gate, red or sha claim, or a confirmed gate=fail), no record of the
 * task is already a step-up, and the last counted tier has a tier above it.
 */
export function stepUpOffer(records: readonly AttemptRecord[], subtask: string, lane?: Lane): Tier | undefined {
  const counted = attemptsFor(records, subtask, lane).filter(countsOnBudget)
  const last = counted.at(-1)
  if (last === undefined) return undefined
  if (attemptsFor(records, subtask, lane).some(r => r.stepUp === true)) return undefined
  if (!counted.every(r => escalatesOn(r.verdict, r.reportGate) && heldClaim(r) === undefined)) return undefined
  const next = nextTier(last.tier)
  return next === last.tier ? undefined : next
}

/**
 * MOD-464 (#700): an attempt's text in a row. The attempt number is its place on the ladder, which also counts verify
 * runs, blocked runs and failed exploring runs; the budget does not. Within the budget it is `2/2`; past it, `4 (budget 2)`,
 * so a ladder number above the budget does not read as a broken budget.
 */
/** MOD-548: the words a verdict judged from git carries (the row's attempt part and the one-line form's clause). */
export const GIT_JUDGED = 'judged from git, no report'

export const attemptOf = (attempt: number, budget: number): string => (attempt > budget ? `${attempt} (budget ${budget})` : `${attempt}/${budget}`)

/** MOD-21: the reviewer attempts of a subtask (any attempt reviewed), oldest first. */
export const reviewsFor = (records: readonly AttemptRecord[], subtask: string, lane?: Lane): AttemptRecord[] =>
  records.filter(r => r.kind === 'review' && r.subtask === subtask && inLane(r, lane))

/** MOD-51: the highest attempt of a subtask's lane numbered above `attempt`, whatever its verdict; undefined when none. */
export const supersededBy = (records: readonly AttemptRecord[], subtask: string, attempt: number, lane?: Lane): number | undefined => {
  const later = attemptsFor(records, subtask, lane).filter(r => r.attempt > attempt)
  return later.length === 0 ? undefined : Math.max(...later.map(r => r.attempt))
}

/**
 * MOD-301: of two spawn records that may stand for one worker (the one a hand-back's tool_use_id names, the one the agent
 * pointer names), the one with the higher attempt: after a resume that is the resumed one. Equal attempts keep `a`.
 */
export const newerSpawn = <T extends { attempt: number }>(a: T | undefined, b: T | undefined): T | undefined => (a === undefined ? b : b !== undefined && b.attempt > a.attempt ? b : a)

export const nextAttempt = (records: readonly AttemptRecord[], subtask: string, lane?: Lane): number =>
  attemptsFor(records, subtask, lane).reduce((n, r) => Math.max(n, r.attempt), 0) + 1

export const lineageResumes = (records: readonly AttemptRecord[], subtask: string, lineage: number, lane?: Lane): number =>
  attemptsFor(records, subtask, lane).filter(r => r.lineage === lineage && r.kind === 'resume').length

export const recordFailed = (r: AttemptRecord): boolean => FAILING.includes(r.verdict) || r.reportGate === 'fail'

/**
 * GH-104: what earns a respawn the next tier: a refuted report, or a
 * `gate=fail` the verifier confirmed (the verdict held it: consistent). A
 * no-report is a reporting defect, not a capability one, and never escalates.
 */
export const escalatesOn = (verdict: string, reportGate?: string): boolean => verdict === 'refuted' || (verdict === 'consistent' && reportGate === 'fail')

/** GH-115: the claims whose failure says the worker was out of its depth; the rest say the brief's globs or the base were wrong. */
export const ESCALATING_CLAIMS: readonly string[] = ['sha', 'gate', 'red']

/** GH-115: the claim a refuted attempt is held at its tier for (scope, files, branch, pr), else undefined (a record without `firstFailed` escalates). */
export const heldClaim = (r: Pick<AttemptRecord, 'verdict' | 'firstFailed'>): string | undefined =>
  r.verdict === 'refuted' && r.firstFailed !== undefined && !ESCALATING_CLAIMS.includes(r.firstFailed) ? r.firstFailed : undefined

/**
 * The tier a respawn escalates from: the last attempt's, when that attempt was
 * refuted or confirmed gate=fail (GH-104), unless its first failed claim was
 * scope, files, branch or pr (GH-115).
 */
export function escalationSource(records: readonly AttemptRecord[], subtask: string, lane?: Lane): Tier | undefined {
  const last = attemptsFor(records, subtask, lane).at(-1)
  // MOD-274: a failed exploratory attempt ran below the card's own pick; it says nothing about the card's tier
  if (last?.explore) return undefined
  return last && escalatesOn(last.verdict, last.reportGate) && heldClaim(last) === undefined ? last.tier : undefined
}

/**
 * GH-104: the tier a respawn after a no-report is held at: that attempt's
 * own, never one up (and never below it, should the brief's tier be lower).
 * GH-115: a scope, files, branch or pr refute holds it the same way.
 */
export function holdSource(records: readonly AttemptRecord[], subtask: string, lane?: Lane): Tier | undefined {
  const last = attemptsFor(records, subtask, lane).at(-1)
  if (last?.explore) return undefined
  return last && (last.verdict === 'no-report' || heldClaim(last) !== undefined) ? last.tier : undefined
}

/** GH-104: the shas the verifier already judged for this task + subtask (pending and work-present attempts are not judged). */
export const judgedShas = (records: readonly AttemptRecord[], subtask: string, lane?: Lane): string[] =>
  attemptsFor(records, subtask, lane).flatMap(r => (r.sha && r.verdict !== 'pending' && r.verdict !== 'work-present' ? [r.sha] : []))

/** The red hashes of the attempts before `attempt` (same subtask and lane): what a fresh red file must differ from. */
export const priorRedHashes = (records: readonly AttemptRecord[], subtask: string, attempt: number, lane?: Lane): { attempt: number; hash: string; held?: boolean }[] =>
  attemptsFor(records, subtask, lane).flatMap(r => (r.attempt < attempt && r.redHash ? [{ attempt: r.attempt, hash: r.redHash, ...(r.redHeld ? { held: true } : {}) }] : []))

/**
 * MOD-294 (#388): the sha a later round's files= is judged against besides the dispatch base: the newest earlier attempt
 * (same subtask and lane, attempt number below `attempt`) judged consistent or reviewed that names a sha. Undefined when none.
 */
export const roundBase = (records: readonly AttemptRecord[], subtask: string, attempt: number, lane?: Lane): string | undefined => {
  const prior = records.filter(r => r.subtask === subtask && inLane(r, lane) && r.attempt < attempt && r.sha && (r.verdict === 'consistent' || r.verdict === 'reviewed'))
  return prior.sort((a, b) => a.attempt - b.attempt).at(-1)?.sha
}

/** MOD-1: do two spellings of a sha (7-40 hex) name the same commit? One may be a prefix of the other. */
const sameSha = (a: string, b: string): boolean => {
  const x = a.trim().toLowerCase()
  const y = b.trim().toLowerCase()
  return x.length >= 7 && y.length >= 7 && (x.startsWith(y) || y.startsWith(x))
}

/**
 * MOD-41: is a hand-back whose report names `sha` a new attempt? Yes when the last
 * attempt was judged (not pending) at a sha other than this one: the brain resumed
 * the worker after a verdict the mod had not advised a resume for. The same sha is
 * the MOD-1 re-judge and a record that named no sha is left alone.
 */
export function isResumeAfterJudged(records: readonly AttemptRecord[], subtask: string, sha: string, lane?: Lane): boolean {
  const last = attemptsFor(records, subtask, lane).at(-1)
  return last !== undefined && last.verdict !== 'pending' && last.sha !== undefined && !sameSha(last.sha, sha)
}

/**
 * MOD-1: which attempt `/dispatch <id> --verify <sha>` judges. The last attempt
 * when it is a work-present one (GH-104), or when it was already judged at this
 * very sha (`rejudge`: same attempt number, no new record, no budget spent);
 * else the next attempt number.
 */
export function verifyTarget(records: readonly AttemptRecord[], subtask: string, sha: string, lane?: Lane): { attempt: number; rejudge: boolean } {
  const last = attemptsFor(records, subtask, lane).at(-1)
  if (last?.verdict === 'work-present') return { attempt: last.attempt, rejudge: false }
  if (last && last.verdict !== 'pending' && last.sha !== undefined && sameSha(last.sha, sha)) return { attempt: last.attempt, rejudge: true }
  return { attempt: nextAttempt(records, subtask, lane), rejudge: false }
}

/** Replaces the worker's record with the same subtask + attempt by `patch` applied to it (a reviewer's record never matches). */
export function patchRecord(records: readonly AttemptRecord[], subtask: string, attempt: number, patch: Partial<AttemptRecord>, lane?: Lane): AttemptRecord[] {
  return records.map(r => (r.kind !== 'review' && r.subtask === subtask && r.attempt === attempt && inLane(r, lane) ? { ...r, ...patch } : r))
}

/** MOD-21: replaces the reviewer attempt the spawn `toolUseId` made by `patch` applied to it. */
export function patchReview(records: readonly AttemptRecord[], toolUseId: string, patch: Partial<AttemptRecord>): AttemptRecord[] {
  return records.map(r => (r.kind === 'review' && r.toolUseId === toolUseId ? { ...r, ...patch } : r))
}

/** The fields a replay attempt carries. */
export const laneFields = (lane?: Lane): Pick<AttemptRecord, 'replay' | 'base'> =>
  lane?.replay ? { replay: true, ...(lane.base ? { base: lane.base } : {}) } : {}

export const taskLabel = (task: string, subtask: string): string => (subtask === 'main' ? task : `${task}/${subtask}`)

/** MOD-4: a task's retire check runs at most this often. */
export const RETIRE_EVERY_MS = 15 * 60 * 1000

/** MOD-4: is the retire check due for this subtask: its last attempt is not retired and was not tried in the last 15 minutes. */
export function retireDue(records: readonly AttemptRecord[], subtask: string, now: number, lane?: Lane): boolean {
  const last = attemptsFor(records, subtask, lane).at(-1)
  if (!last || last.retired) return false
  return last.retireTriedAt === undefined || now - last.retireTriedAt >= RETIRE_EVERY_MS
}

/** MOD-4: does a card's frontmatter read `status: merged` (MOD-101: or `landed`)? (A line in the body does not.) */
export function cardReadsMerged(text: string): boolean {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  return m !== null && /^status:\s*["']?(?:merged|landed)["']?\s*$/m.test(m[1] as string)
}

/**
 * MOD-4: what one retire check leaves on the last attempt. `ancestor` is what
 * `git merge-base --is-ancestor <sha> origin/main` said (undefined: it could not
 * say), `picked` (MOD-101, #158) whether the sha's patch is already on the session's current branch
 * (cherry-picked: no commit of it is left unmatched), `card` the card's text on origin/main (undefined: not read). Merged on
 * either; with neither answered the row is left as it is (only the try is noted).
 */
export function retirePatch(probe: { ancestor?: boolean; picked?: boolean; card?: string }, now: number): Partial<AttemptRecord> {
  if (probe.ancestor === true || probe.picked === true || (probe.card !== undefined && cardReadsMerged(probe.card))) return { retired: 'merged', retireTriedAt: now, retireCheckedAt: now }
  if (probe.ancestor === undefined && probe.picked === undefined && probe.card === undefined) return { retireTriedAt: now }
  return { retireTriedAt: now, retireCheckedAt: now }
}

/** MOD-534: one output line of `git patch-id --stable`, `<patch id> <commit>` (40 hex each); undefined for anything else. */
export function parsePatchIdLine(line: string): { patchId: string; sha: string } | undefined {
  const m = /^([0-9a-f]{40}) ([0-9a-f]{40})$/.exec(line.trim())
  return m ? { patchId: m[1] as string, sha: m[2] as string } : undefined
}

/** MOD-534: the commit whose line in `git patch-id --stable`'s output (a list of lines, newest commit first) carries this patch id; undefined when none does. */
export function matchPatchId(patchId: string, lines: readonly string[]): string | undefined {
  if (!/^[0-9a-f]{40}$/.test(patchId)) return undefined
  for (const line of lines) {
    const got = parsePatchIdLine(line)
    if (got && got.patchId === patchId) return got.sha
  }
  return undefined
}

/**
 * MOD-35: the key one ledger row is written under. A spawn row (MOD-94, `event: spawn`) is one per
 * spawn; an accept row is one per task
 * attempt; a verdict row is one per (task, attempt, sha, verdict), so a hand-back
 * that arrives twice (as a tool result and as a notification, or from a second
 * copy of the mod) leaves one line. A row with neither a verdict nor a kind of
 * accept has no key and is always written.
 */
export function ledgerRowKey(row: Record<string, unknown>): string | undefined {
  const head = `${String(row.task ?? '')}|${String(row.subtask ?? 'main')}|${String(row.attempt ?? '')}`
  // MOD-94: a spawn row is one per spawn (its tool_use_id, else its agent), and a replay's apart from a real run's
  if (row.event === 'spawn') return `spawn|${head}|${row.replay ? `replay-${String(row.base ?? '')}` : ''}|${String(row.toolUseId ?? row.agentId ?? '')}`
  if (row.kind === 'accept') return `accept|${head}`
  // MOD-308: an amend row is one per (task, subtask, brief version): the attempt it was written in does not part it
  if (row.kind === 'amend') return `amend|${String(row.task ?? '')}|${String(row.subtask ?? 'main')}|${String(row.briefHash ?? '')}`
  // MOD-226: a pause row is one per (attempt, pause number)
  if (row.kind === 'pause') return `pause|${head}|${String(row.pause ?? '')}`
  // MOD-554: a late hand-back is one row per attempt
  if (row.kind === 'late') return `late|${head}`
  if (typeof row.verdict !== 'string') return undefined
  // a reviewer's rows are told apart by the spawn they came from; a worker's by (task, attempt, sha, verdict)
  return `verdict|${head}|${String(row.sha ?? '')}|${row.verdict}${row.kind === 'review' ? `|${String(row.toolUseId ?? '')}` : ''}`
}

/**
 * MOD-554: is this turn end of a judged worker a late hand-back? `last` is the last record of the worker's line of attempts. It must be this
 * attempt's, a spawn or resume with a verdict other than pending, a sha and this worker, and none of retired, blocked and late; the turn
 * must be a new one than the one that was judged (both ids known); and it holds a report line or follows a delivery to the worker later than the verdict.
 * Undefined: not late. `wake`: the delivery was there, so the main assistant is woken.
 */
export function lateHandback(i: { last: AttemptRecord | undefined; attempt: number; agentId: string; verdictTurn?: string; turnId?: string; hasReport: boolean; messagedAt?: number }): { late: 'report' | 'none'; wake: boolean } | undefined {
  const r = i.last
  if (!r || r.attempt !== i.attempt || (r.kind !== 'spawn' && r.kind !== 'resume') || r.verdict === 'pending' || !r.sha || r.agentId !== i.agentId || r.retired || r.blocked || r.late) return undefined
  if (!i.verdictTurn || !i.turnId || i.verdictTurn === i.turnId) return undefined
  const wake = i.messagedAt !== undefined && r.verdictAt !== undefined && i.messagedAt > r.verdictAt
  return i.hasReport || wake ? { late: i.hasReport ? 'report' : 'none', wake } : undefined
}

/** MOD-554: the row a late hand-back shows (`label` is the task label, `rec` the judged record). */
export const lateText = (name: string, label: string, rec: Pick<AttemptRecord, 'task' | 'sha'>, report: boolean): string =>
  `${name}: ${label} handed back again at the judged commit ${rec.sha} with ${report ? 'a' : 'no'} report line: nothing was judged again. To judge it again: dispatch task=${rec.task} verify=${rec.sha} (or /dispatch ${rec.task} --verify ${rec.sha})`

/** MOD-554: the ledger row of a late hand-back, from the judged record (no verdict; keyed `late|<task>|<subtask>|<attempt>`). */
export const lateRow = (rec: AttemptRecord, late: 'report' | 'none', at: number): Record<string, unknown> => ({ kind: 'late', task: rec.task, subtask: rec.subtask, attempt: rec.attempt, sha: rec.sha, late, at, agentId: rec.agentId, ...(rec.judgedFrom ? { judgedFrom: rec.judgedFrom } : {}) })

/** MOD-35: do these parsed ledger rows already hold a row under the same key as `row`? (MOD-247: the caller parses once per file change.) */
export function ledgerHas(rows: readonly Record<string, unknown>[], row: Record<string, unknown>): boolean {
  const key = ledgerRowKey(row)
  return key !== undefined && rows.some(r => ledgerRowKey(r) === key)
}

/** MOD-35: the accept row (`how`: the branch reached the default branch, or the brain accepted it; MOD-557: or set it aside, the caller adds `note`). */
export function acceptRow(rec: Pick<AttemptRecord, 'task' | 'subtask' | 'attempt' | 'sha'>, how: 'merged' | 'accepted' | 'set-aside', at: number, via?: AcceptVia): Record<string, unknown> {
  return { kind: 'accept', task: rec.task, subtask: rec.subtask, attempt: rec.attempt, ...(rec.sha ? { sha: rec.sha } : {}), at, how, ...(via?.route ? { route: via.route } : {}), ...(via?.landedSha ? { landedSha: via.landedSha } : {}), ...(via?.root ? { root: via.root } : {}), ...(via?.by ? { by: via.by } : {}), ...(via?.byAgent ? { byAgent: via.byAgent } : {}), ...(via?.on ? { on: via.on } : {}) }
}

/** MOD-535: how a landing was found (`hand`: the brain ran a merge command), the sha it landed as and the repo it was found in; an accept row carries what is given. MOD-537: `by`/`byAgent`: a helper agent ran the merge command. */
export type AcceptVia = { route?: 'ancestor' | 'patch' | 'card' | 'hand'; landedSha?: string; root?: string; by?: 'agent'; byAgent?: string; on?: string }

/** MOD-535: the route of a landing from what retireProbe answered, read in the order retirePatch reads it: the ancestry, else the patch, else the card. */
export function landVia(p: { ancestor?: boolean; picked?: boolean; landedSha?: string; root?: string; on?: string }): AcceptVia {
  return { route: p.ancestor === true ? 'ancestor' : p.picked === true ? 'patch' : 'card', ...(p.landedSha ? { landedSha: p.landedSha } : {}), ...(p.root ? { root: p.root } : {}), ...(p.on ? { on: p.on } : {}) }
}

/** MOD-552: the checked-out branch's name when it is not the target's (`ref` less a leading `origin/`), from `git rev-parse --abbrev-ref HEAD`'s output; undefined when nothing was printed or it is the target. A checkout with no branch prints `HEAD`. */
export function onBranch(out: string | undefined, ref: string): string | undefined {
  const name = (out ?? '').split('\n')[0]?.trim() ?? ''
  return name !== '' && name !== ref.replace(/^origin\//, '') ? name : undefined
}
