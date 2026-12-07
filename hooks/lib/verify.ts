// files.txt's place, the verdict and the escalation advice, and the lines the
// mod hands back. The verifier itself is ./verify-native.ts (part 5A); the gate
// map's rules are ./gates.ts. GH-104: the look at a worker's worktree before a
// respawn or an auto-resume, and the synthetic report `--verify` judges. Pure:
// no `$` (git runs through an injected `exec`).
import { extractReport } from './brief'
import { attemptOf, escalatesOn, ESCALATING_CLAIMS, GIT_JUDGED } from './attempts'
import { parseClaimLine, type ClaimLine } from './quiet'
import { nextTier, type Tier } from './tier'
import { BASE_REFS, type ExecOut } from './verify-native'

/**
 * `consistent` (MOD-19, renamed; see readRecord in ./attempts.ts) means every machine-checkable claim of the
 * report matches git. It is not a review: the brain still reads the diff.
 */
export type Verdict = 'consistent' | 'unverified' | 'refuted' | 'no-report' | 'refused'
/** MOD-56: the words of a usage-limit stop, matched case-insensitively (plus `429` in an HTTP or API sense, see HTTP_429) in a hand-back that has no [[report]] block. */
export const RATE_LIMIT_MARKERS: readonly string[] = ['hit your weekly limit', 'usage limit', 'rate limit', 'too many requests']

/** A `429` counts only in an HTTP or API sense: a whole word beside http, status, error, api or too many requests (never a sha, a line number or a count). */
const HTTP_429 = /\b(?:http|status|error|api)\b[\s:=#-]{0,3}(?<![\w.])429(?!\w)|(?<![\w.:])429(?!\w)[\s:,-]{0,3}(?:http\b|status\b|error\b|api\b|too many requests)/i

/**
 * MOD-56: a worker stopped by a usage limit. The turn.complete event carries no error text (its `reason` is
 * `error` and nothing more), so the hand-back text is read; and only when it holds no [[report]] block, so a
 * worker writing rate-limit code is never taken for a stopped one. `resetsAt` is the text after `resets`.
 */
export function detectRateLimit(text: string): { resetsAt?: string } | undefined {
  if (extractReport(text) !== undefined || text.includes('[[report')) return undefined
  const lower = text.toLowerCase()
  if (!RATE_LIMIT_MARKERS.some(m => lower.includes(m)) && !HTTP_429.test(text)) return undefined
  const m = /\bresets?\s+(?:at\s+|in\s+)?([^\n.]*?[^\s.])\s*(?:\.(?=\s|$)|\n|$)/i.exec(text)
  return m?.[1] ? { resetsAt: m[1].trim() } : {}
}

/** `no-report (rate limited[, resets <time>])`: the verdict as the row and the quiet line show it. */
export const rateLimitedVerdict = (rl: { resetsAt?: string }): string => `no-report (rate limited${rl.resetsAt ? `, resets ${rl.resetsAt}` : ''})`

/** A verdict as a caller holds it (a stored record is read through readRecord in ./attempts.ts first). */
export type StoredVerdict = Verdict

/** `<scratch>`: the folder holding the `briefs/` folder the brief sits in, else the brief's own folder. */
export function scratchFor(briefPath: string): string {
  const dir = briefPath.slice(0, briefPath.lastIndexOf('/')) || '/'
  return dir.endsWith('/briefs') ? dir.slice(0, -'/briefs'.length) || '/' : dir
}

export const filesPathFor = (scratch: string, task: string): string => `${scratch}/${task}/files.txt`

export const isFailing = (verdict: StoredVerdict, reportGate?: string): boolean =>
  verdict === 'refuted' || verdict === 'no-report' || reportGate === 'fail'

export type AdviceKind = 'accept' | 'review' | 'check' | 'fix-brief' | 'resume' | 'respawn' | 'verify' | 'exhausted' | 'none'
export type Advice = { kind: AdviceKind; next: string; tier?: Tier }

export type AdviseInput = {
  verdict: StoredVerdict
  reportGate?: string
  task: string
  attempts: number
  budget: number
  /** Resumes already made in the failing attempt's spawn lineage. */
  lineageResumes: number
  tier: Tier
  agentId?: string
  briefPath?: string
  adhoc: boolean
  /** GH-1 item 2: an ad hoc spawn (no header, no brief) whose report was checked cardlessly. */
  cardless?: boolean
  /** GH-115: the refuted attempt's first failed claim; read from `lines` when omitted. */
  firstFailed?: string
  /** The verifier's lines: an unverified verdict's resume names its unchecked claims (GH-1 item 5). */
  lines?: readonly string[]
  /**
   * MOD-21: a reviewer is due for a consistent verdict (the review option is on for this tier): the advice is
   * `review` where it would have been `accept`. Nothing else about the advice changes.
   */
  review?: boolean
  /** MOD-96: the sha the attempt reported, named in the by-hand re-verify line. */
  sha?: string
}

/** An unchecked claim's reason is cut to this many characters in `next=`. */
export const PROVE_REASON_CAP = 160

const cutTo = (text: string, max: number): string => (text.length <= max ? text : `${text.slice(0, max - 1)}…`)

/** The verifier's `claim <name>: unchecked — <reason>` lines, as written. */
export const uncheckedClaimLines = (lines: readonly string[]): string[] => lines.filter(l => parseClaimLine(l)?.status === 'unchecked')

/** `gate (<reason>), red (<reason>)`: each unchecked claim's name and reason, the reason cut to 160 characters. */
export function proveList(lines: readonly string[]): string {
  return lines
    .map(parseClaimLine)
    .filter((c): c is ClaimLine => c?.status === 'unchecked')
    .map(c => {
      const t = gateTimedOut(c)
      return t ? `${c.name} (timed out at the verifier's ${t.minutes}-minute limit; the worker need not prove it)` : `${c.name} (${cutTo(c.detail, PROVE_REASON_CAP)})`
    })
    .join(', ')
}

/** MOD-96 (#147): the gate and limit of a claim line saying the verifier stopped a gate at its time limit (the runner's `did not run: … timed out|aborted`). */
export function gateTimedOut(line: string | ClaimLine | undefined): { id: string; minutes: number } | undefined {
  const c = typeof line === 'string' ? parseClaimLine(line) : line
  if (!c || c.name !== 'gate' || c.status !== 'unchecked') return undefined
  const m = /^gate (.+?) did not run: ([\s\S]*)$/.exec(c.detail)
  if (!m || /^refused:/.test(m[2] ?? '') || !/\b(?:timed?[ -]?out|timeout|aborted)\b/i.test(m[2] ?? '')) return undefined
  const ms = /(\d+)\s*ms\b/.exec(m[2] ?? '')
  return { id: m[1] as string, minutes: ms ? Math.max(1, Math.round(Number(ms[1]) / 60000)) : 9 }
}

/** GH-115: a refuted verdict's first failed claim, as the verifier's lines name it. */
export const firstFailedClaim = (lines: readonly string[]): ClaimLine | undefined =>
  lines.map(parseClaimLine).find((c): c is ClaimLine => c?.status === 'failed')

/** The first path of a scope claim's `out-of-scope path: <path>` detail. */
const outOfScopePath = (c: ClaimLine): string | undefined => /out-of-scope path: (\S+)/.exec(c.detail)?.[1]

export const budgetDenyMessage = (label: string, attempts: number, briefPath?: string): string =>
  `budget exhausted for ${label} (${attempts} attempts); raise budget= in ${briefPath ?? "the task's brief"} to continue (the ladder resumes from attempt ${attempts}, the brief is re-read)`

/** MOD-55: whether the verifier's lines hold an `amend needs approval:` line whose block carries forbid-=. */
export const holdsForbidAmend = (lines: readonly string[]): boolean => lines.some(l => l.startsWith('amend needs approval:') && /\sforbid-=/.test(l))

/**
 * Resume-first escalation (SPEC amendment 1 B): the first failing verdict of
 * a spawn lineage resumes the same worker; the next one respawns with the
 * same brief, one tier up after a refuted report or a confirmed gate=fail, at
 * the SAME tier after a no-report (GH-104: a reporting defect, not a
 * capability one); a task at its budget stops. An unverified verdict with
 * unchecked claims, an agent and budget left resumes the worker to prove them
 * (GH-1 item 5); a cardless hand-back is never resumed or respawned. MOD-21: a
 * consistent verdict is advised `review` instead of `accept` when `review` is on.
 */
export function advise(input: AdviseInput): Advice {
  // a cardless hand-back has no brief to resume or respawn against (GH-1 item 2)
  if (input.adhoc && input.cardless) return input.verdict === 'consistent' && input.reportGate !== 'fail' ? { kind: 'accept', next: 'accept' } : { kind: 'check', next: 'check the diff' }
  if (input.adhoc) return { kind: 'none', next: 'none — ad hoc spawn, no brief' }
  if (input.verdict === 'consistent' && input.reportGate !== 'fail') return input.review ? { kind: 'review', next: 'review' } : { kind: 'accept', next: 'accept' }
  if (input.verdict === 'refused') return { kind: 'fix-brief', next: 'fix the brief — the verifier refused it (not charged to the worker)' }
  if (!isFailing(input.verdict, input.reportGate)) {
    // GH-1 item 5: unverified is actionable — resume the worker with the claims it has to prove
    const prove = proveList(input.lines ?? [])
    // MOD-59: a red file with no failure marker is one the worker cannot change by a resume; look at it
    const unchecked = uncheckedClaimLines(input.lines ?? []).map(parseClaimLine)
    const only = unchecked.length === 1 ? unchecked[0] : undefined
    // MOD-96: a gate the verifier stopped at its limit is not the worker's to prove: time it by hand, re-verify the same sha (no attempt spent)
    const timed = only ? gateTimedOut(only) : undefined
    if (timed) return { kind: 'check', next: `gate ${timed.id} hit the verifier's ${timed.minutes}-minute limit: time it by hand in the worktree, then re-run the verifier with \`/dispatch ${input.task} --verify ${input.sha ?? '<sha>'}\` (no attempt spent)` }
    const noMarker = only?.name === 'red' ? /^no failure marker found in red=(\S+) \(\d+ bytes\)/.exec(only.detail) : null
    if (noMarker && input.reportGate === 'pass') {
      const resume = input.agentId && input.attempts < input.budget ? `; else resume agent=${input.agentId} — prove: red` : ''
      return { kind: 'check', next: `check red by hand — no failure marker in ${noMarker[1]}; if it shows the red state, accept${resume}` }
    }
    if (prove !== '' && input.agentId && input.attempts < input.budget) return { kind: 'resume', next: `resume agent=${input.agentId} — prove: ${prove}` }
    return { kind: 'check', next: 'check by hand — unverified is not a pass' }
  }
  // MOD-170: a refute on scope alone, every out-of-scope path of it a scope+= the lead has yet to approve: approve, then verify; nothing is resumed or escalated
  if (input.verdict === 'refuted') {
    const failedAll = (input.lines ?? []).map(parseClaimLine).filter((c): c is ClaimLine => c?.status === 'failed')
    const path = failedAll.length === 1 && failedAll[0]?.name === 'scope' ? outOfScopePath(failedAll[0]) : undefined
    if (path !== undefined && heldScopePaths(input.lines ?? []).includes(path)) {
      return { kind: 'check', next: `approve the amend (append it to ${input.briefPath ?? 'the brief'}), then dispatch verify=${input.sha ?? '<sha>'}; or refuse it; grant it: dispatch task=${input.task} amend="scope+=${path}" then dispatch verify=${input.sha ?? '<sha>'}` }
    }
    // MOD-376 (#516): a refute on files alone with the gate green means the report was wrong, not the tree: a by-hand re-judge at the same sha spends no attempt
    if (failedAll.length === 1 && failedAll[0]?.name === 'files' && input.reportGate === 'pass' && input.sha) {
      const resume = input.agentId && input.attempts < input.budget ? `; else resume agent=${input.agentId} — revert the extras` : ''
      return { kind: 'check', next: `files= is wrong, not the tree: check the paths named above are the worker's, then dispatch task=${input.task} verify=${input.sha} (re-judges this attempt against the delta; no attempt spent)${resume}` }
    }
  }
  if (input.attempts >= input.budget) return { kind: 'exhausted', next: `stop — ${budgetDenyMessage(input.task, input.attempts)}` }
  // GH-115: a scope or files refute says the brief's globs are wrong, not that the worker was out of its depth
  const failed = input.verdict === 'refuted' ? firstFailedClaim(input.lines ?? []) : undefined
  const failedName = input.verdict === 'refuted' ? (input.firstFailed ?? failed?.name) : undefined
  const held = failedName !== undefined && !ESCALATING_CLAIMS.includes(failedName) ? failedName : undefined
  // MOD-55: a gate failure only a forbidden file can fix: the worker asked for forbid-= in an amend; the brain approves it (or refuses), then the fix is made
  if (holdsForbidAmend(input.lines ?? []) && (input.reportGate === 'fail' || failedName === 'gate')) {
    const at = input.briefPath ?? 'the brief'
    if (input.agentId) return { kind: 'resume', next: `approve the amend (append it to ${at}), then resume agent=${input.agentId} to make the fix; or refuse it` }
    const brief = input.briefPath ? `same brief ${input.briefPath}` : 'same prompt'
    return { kind: 'respawn', tier: input.tier, next: `approve the amend (append it to ${at}), then respawn at ${input.tier} — ${brief}, make the spawn block below (it names the model); or refuse it` }
  }
  if (input.lineageResumes === 0 && input.agentId) {
    if (held === 'scope') {
      const path = failed && failed.name === 'scope' ? outOfScopePath(failed) : undefined
      const amend = `[[amend v=1 scope+=${path ?? '<path>'} reason=…]]`
      // MOD-22: a stray file outside the repo is first a file to remove (a card keeps scratch out of its folders)
      const fix = failed?.detail.includes('(outside delta') ? `remove ${path ?? '<path>'}, or amend: ${amend}` : `amend: ${amend}`
      return { kind: 'resume', next: `resume agent=${input.agentId} — ${fix} (the path is outside scope; a scope refute never escalates)` }
    }
    if (held === 'files') return { kind: 'resume', next: `resume agent=${input.agentId} — list the paths named above in files= (or revert the extras)` }
    return { kind: 'resume', next: `resume agent=${input.agentId} — SendMessage it the verifier lines below` }
  }
  const tier = escalatesOn(input.verdict, input.reportGate) && held === undefined ? nextTier(input.tier) : input.tier
  const brief = input.briefPath ? `same brief ${input.briefPath}` : 'same prompt'
  const heldNote = held !== undefined && (held === 'scope' || held === 'files') ? ` (held: a ${held} refute)` : ''
  return { kind: 'respawn', tier, next: `respawn at ${tier} — ${brief}, make the spawn block below (it names the model)${heldNote}` }
}

// ---- GH-104: look before you respawn ---------------------------------------------

/** Finished work in a worker's worktree: its branch head, the branch, and the commits it is ahead of the base. */
export type WorkPresent = { sha: string; branch: string; ahead: number }
export type WorkProbe = ({ present: true } & WorkPresent) | { present: false; why: string; dirty?: true }
export type GitExec = (argv: readonly string[], init?: { cwd?: string; timeoutMs?: number }) => Promise<ExecOut>

const GIT_READ_MS = 15 * 1000
const HEX_SHA = /^[0-9a-f]{7,64}$/i

/** Two spellings of one commit: one a prefix (7 hex at least) of the other. */
export function sameCommit(a: string, b: string): boolean {
  const x = a.trim().toLowerCase()
  const y = b.trim().toLowerCase()
  if (!HEX_SHA.test(x) || !HEX_SHA.test(y)) return false
  return x.length <= y.length ? y.startsWith(x) : x.startsWith(y)
}

/** `work present at <short sha> on <branch>: verify it (next=verify sha=<sha>)`: the line the row and the refusal carry. */
export const workPresentLine = (w: Pick<WorkPresent, 'sha' | 'branch'>): string => `work present at ${w.sha.slice(0, 7)} on ${w.branch}: verify it (next=verify sha=${w.sha})`

/** The advice when work is present: judge it, spawn nothing. */
export const verifyAdvice = (w: Pick<WorkPresent, 'sha'>): Advice => ({ kind: 'verify', next: `verify sha=${w.sha}` })

/** A respawn refused because work is present (the spawn hook's deny). */
export const workPresentDeny = (label: string, task: string, w: Pick<WorkPresent, 'sha' | 'branch'>): string =>
  `chassis-delegation: ${label} not spawned — ${workPresentLine(w)}; /dispatch ${task} --verify ${w.sha} runs the verifier on it (no spawn)`

/** True for that deny (the scheduler's drain posts it as a row). */
export const isWorkPresentDeny = (deny: string): boolean => / not spawned — work present at [0-9a-f]+ on /.test(deny)

/** The delta's base: `preferred` (a replay's base, the brief's base=, the config's baseRef), else the first of BASE_REFS that resolves. */
async function resolveBase(out: (...args: string[]) => Promise<string | undefined>, preferred?: string): Promise<string | undefined> {
  if (preferred && preferred.trim()) return preferred.trim()
  for (const ref of BASE_REFS) if ((await out('rev-parse', '--verify', '--quiet', ref)) !== undefined) return ref
  return undefined
}

const gitIn = (repo: string, exec: GitExec) => async (...args: string[]): Promise<string | undefined> => {
  const r = await exec(['git', '-C', repo, ...args], { cwd: repo, timeoutMs: GIT_READ_MS })
  return r.ok && r.exitCode === 0 ? r.stdout : undefined
}
const firstLineOf = (s: string | undefined): string => (s ?? '').split('\n')[0]?.trim() ?? ''

/**
 * GH-104: before a respawn or an auto-resume, the worker's worktree is read
 * with allowlisted git reads only (rev-parse, status, log). Work is present
 * when HEAD is not a sha the verifier already judged (`judged`), the tree is
 * clean, and HEAD has commits ahead of the base.
 */
export async function probeWork(input: { repo: string; base?: string; judged?: readonly string[] }, exec: GitExec): Promise<WorkProbe> {
  const out = gitIn(input.repo, exec)
  const head = firstLineOf(await out('rev-parse', 'HEAD'))
  if (!HEX_SHA.test(head)) return { present: false, why: `could not read HEAD in ${input.repo}` }
  if ((input.judged ?? []).some(j => sameCommit(j, head))) return { present: false, why: `HEAD ${head.slice(0, 7)} is a sha already judged` }
  const status = await out('status', '--porcelain')
  if (status === undefined) return { present: false, why: `git status failed in ${input.repo}` }
  const dirty = status.split('\n').filter(l => l.trim() !== '').length
  if (dirty > 0) return { present: false, why: `${dirty} uncommitted path${dirty === 1 ? '' : 's'} in the worktree`, dirty: true }
  const base = await resolveBase(out, input.base)
  if (!base) return { present: false, why: 'no base to count commits from' }
  const log = await out('log', '--format=%H', `${base}..HEAD`)
  if (log === undefined) return { present: false, why: `git log ${base}..HEAD failed in ${input.repo}` }
  const ahead = log.split('\n').filter(l => l.trim() !== '').length
  if (ahead === 0) return { present: false, why: `no commits ahead of ${base}` }
  const ref = firstLineOf(await out('rev-parse', '--abbrev-ref', 'HEAD'))
  return { present: true, sha: head, branch: ref && ref !== 'HEAD' ? ref : '(detached HEAD)', ahead }
}

/** MOD-548: the line a no-report row carries when the worker was asked for its report, gave none, and left uncommitted paths. */
export const GIT_DIRTY_NOTE = 'note: uncommitted changes in the worktree; not judged from git'

/**
 * MOD-548: may this no-report hand-back be judged from git (before the work probe)? The repo file's early list names gitVerify
 * (`on`), the hand-back is silent (no report, pause or usage-limit words), the spawn is briefed, not a replay, builds, has a
 * worktree of its own, and was asked for its report on this attempt.
 */
export const gitJudgeable = (on: boolean, silent: boolean, s: { adhoc?: boolean; review?: unknown; briefPath?: string; replay?: boolean; here?: unknown; purpose: string; attempt: number; reportAsked?: number }): boolean =>
  on && silent && !s.adhoc && !s.review && s.briefPath !== undefined && !s.replay && !s.here && s.purpose === 'build' && s.reportAsked === s.attempt

/** MOD-150: the clause a refuted row carries when the branch's work is already on the base. */
export const onBaseClause = (base: string): string => `the work is already on ${base} (cherry-picked or merged); nothing to resume`

/**
 * MOD-150: is every commit of the branch already on the base, by patch? The commits of `sha` with no patch-equal commit on the
 * base are listed (`log --cherry-pick --right-only --no-merges`); none listed, and a commit of the branch's own (one dated since
 * the attempt began, so a no-work hand-back that names an old base tip does not pass), says so. A refused or failing log, or
 * anything unreadable, is undefined: the caller chooses the next step as before.
 */
export async function branchOnBase(input: { repo: string; sha: string; base?: string; sinceMs?: number }, exec: GitExec): Promise<{ base: string } | undefined> {
  if (!HEX_SHA.test(input.sha.trim()) || input.sinceMs === undefined) return undefined
  const out = gitIn(input.repo, exec)
  const base = await resolveBase(out, input.base)
  if (!base) return undefined
  const sha = input.sha.trim()
  const missing = await out('log', '--cherry-pick', '--right-only', '--no-merges', '--format=%H', `${base}...${sha}`)
  if (missing === undefined || missing.split('\n').some(l => l.trim() !== '')) return undefined
  const own = await out('log', '--no-merges', '-n', '1', '--format=%H', `--since=${Math.floor(input.sinceMs / 1000)}`, sha)
  return own !== undefined && own.trim() !== '' ? { base } : undefined
}

/**
 * GH-104, `--verify`: the paths changed between merge-base(base, sha) and the
 * sha, as the verifier takes the delta (the same base chain).
 */
export async function branchDelta(input: { repo: string; sha: string; base?: string }, exec: GitExec): Promise<{ files: string[]; base: string } | { why: string }> {
  const out = gitIn(input.repo, exec)
  if ((await out('rev-parse', '--verify', '--quiet', `${input.sha}^{commit}`)) === undefined) return { why: `sha ${input.sha} does not resolve in ${input.repo}` }
  const base = await resolveBase(out, input.base)
  if (!base) return { why: `no base to take the delta from in ${input.repo}` }
  let mb = firstLineOf(await out('merge-base', base, input.sha))
  if (!mb && (await out('rev-parse', '--verify', '--quiet', base)) !== undefined) mb = base
  if (!mb) return { why: `no merge-base of ${base} and ${input.sha} in ${input.repo}` }
  const diff = await out('diff', '--no-renames', '--name-only', mb, input.sha)
  if (diff === undefined) return { why: `git diff ${mb.slice(0, 9)} ${input.sha} failed in ${input.repo}` }
  return { files: diff.split('\n').map(l => l.trim()).filter(Boolean), base }
}

/** The newest red file among a folder's names (`red-<n>.txt`, the highest n), or undefined. */
export function newestRed(names: readonly string[]): string | undefined {
  let best: { n: number; name: string } | undefined
  for (const name of names) {
    const m = /^red-(\d+)\.txt$/.exec(name)
    if (m && (!best || Number(m[1]) > best.n)) best = { n: Number(m[1]), name }
  }
  return best?.name
}

/**
 * GH-104: the report `--verify` hands the verifier for work no report came
 * with: the branch head, its delta as files=, gate=pass (the verifier re-runs
 * the gate, so a red one refutes), and the newest red file when there is one.
 */
export function syntheticReport(r: { task: string; subtask: string; branch: string; sha: string; files: readonly string[]; red?: string }): string {
  return (
    `[[report v=1 task=${r.task} subtask=${r.subtask} branch=${r.branch} pr=none sha=${r.sha} gate=pass` +
    `${r.red ? ` red=${r.red}` : ''} files=${r.files.length > 0 ? r.files.join(',') : 'none'}]]`
  )
}

/** MOD-236: the words a verdict row carries when a gate was not re-run, by reason (the label stays `gate reused` for the merge skip alone). */
export const GATE_NOT_RERUN = 'gate not re-run'

/**
 * MOD-219/236: the reason the verifier's lines record a gate it did not run, as the words after the label:
 * `gate not re-run (not in gateMap)`, `(tree not at sha)` or `(refused)`; undefined when every gate ran. The `_empty` swap runs a gate and is not one.
 */
export function gateNotRerun(lines: readonly string[]): string | undefined {
  for (const l of lines) {
    const m = /^claim gate: unchecked — (.*)$/.exec(l)
    if (!m || !/not re-run/.test(m[1] as string)) continue
    const why = m[1] as string
    if (/^tree not at sha/.test(why)) return `${GATE_NOT_RERUN} (tree not at sha)`
    if (/not in gateMap/.test(why)) return `${GATE_NOT_RERUN} (not in gateMap)`
    return `${GATE_NOT_RERUN} (refused)`
  }
  return undefined
}

/**
 * The verdict row's first line. `usd` (the attempt's cost, 2 decimals) and the
 * resolved `model` show when known; `next=` stays last because it runs to the
 * end of the line.
 */
/** MOD-300: the verdict row's attempt text; a verify record names the counted attempts (`2 (verify, counted 1/2)`), so the number matches the budget check. */
export const attemptFraction = (v: { attempt: number; budget: number; kind?: string; counted?: number; fromGit?: boolean }): string =>
  v.kind === 'verify' && v.counted !== undefined ? `${v.attempt} (verify, counted ${v.counted}/${v.budget})` : v.fromGit ? `${attemptOf(v.attempt, v.budget)} (${GIT_JUDGED})` : attemptOf(v.attempt, v.budget)

export const verdictLine = (v: { verdict: Verdict; task: string; attempt: number; budget: number; kind?: string; counted?: number; fromGit?: boolean; next: string; usd?: number; usdApprox?: boolean; model?: string; allow?: readonly string[]; gateNotRerun?: string; explore?: string; advisor?: string }): string =>
  `chassis-delegation: verdict=${v.verdict} task=${v.task} attempt=${attemptFraction(v)}` +
  (v.usd !== undefined && Number.isFinite(v.usd) ? ` usd=${v.usdApprox ? '~' : ''}${v.usd.toFixed(2)}` : '') +
  // MOD-365: the advisor segment (advisorPart) follows the dollars; a row with no dollars gets it after the other segments
  (v.advisor && v.usd !== undefined && Number.isFinite(v.usd) ? v.advisor : '') +
  (v.model ? ` model=${v.model}` : '') +
  (v.explore ? ` · ${v.explore}` : '') +
  (v.gateNotRerun ? ` · ${v.gateNotRerun}` : '') +
  (v.advisor && !(v.usd !== undefined && Number.isFinite(v.usd)) ? v.advisor : '') +
  (v.allow && v.allow.length > 0 ? ` · allow=${v.allow.join(',')} · next=${v.next}` : ` next=${v.next}`)

/** One line per amend the mod appended to the brief before verifying. */
export const amendedLine = (a: { ops: readonly string[]; reason: string }): string => `amended: ${a.ops.join(' ')} (reason ${a.reason})`

/** MOD-170: a `scope+=` block held under scopeAmends: the block, the mode, and how to accept it. */
export const amendHeldLine = (a: { block: string }, mode: string, briefPath: string, sha: string): string =>
  `amend needs approval: ${a.block} (scopeAmends ${mode}) — append it to ${briefPath} to accept, then dispatch verify=${sha}`

/** MOD-170: the scope+= paths of the blocks held under scopeAmends on a verdict's lines. */
export function heldScopePaths(lines: readonly string[]): string[] {
  const out: string[] = []
  for (const l of lines) {
    if (!l.startsWith('amend needs approval: ') || !/ \(scopeAmends (?:ask|new-files|within-parent)\) — /.test(l)) continue
    const block = l.slice('amend needs approval: '.length).split(' (scopeAmends ')[0] ?? ''
    for (const m of block.matchAll(/(?:^|\s)scope\+=(\S+)/g)) out.push(...(m[1] ?? '').split(',').filter(Boolean))
  }
  return out
}

/** applyAmends off: the block, verbatim, and how to accept it. */
export const amendPendingLine = (a: { block: string }, briefPath: string): string =>
  `amend not applied (applyAmends off): ${a.block} — append it to ${briefPath} and re-verify to accept it`

/** A block that removes scope or a forbid: never appended on the worker's word. */
export const amendApprovalLine = (a: { block: string }, briefPath: string): string =>
  `amend needs approval: ${a.block} — append it to ${briefPath} and re-verify to accept it`

/** A hand-back block the verifier grammar refuses: never appended. */
export const amendMalformedLine = (m: { block: string; why: string }): string => `amend not applied (malformed: ${m.why}): ${m.block}`

/** The verdict line, then the verifier's lines, 40 lines at most. */
export function contextBlock(line: string, lines: readonly string[], cap = 40): string {
  if (lines.length + 1 <= cap) return [line, ...lines].join('\n')
  const keep = lines.slice(0, cap - 2)
  return [line, ...keep, `… ${lines.length - keep.length} more verifier lines cut`].join('\n')
}

/** True for the resume of an unverified hand-back that failed nothing (GH-1 item 5): it is asked to prove, not to fix. */
export const isProveResume = (verdict: Verdict, reportGate?: string): boolean => verdict === 'unverified' && !isFailing(verdict, reportGate)

/**
 * MOD-549: whether the mod sends the first resume itself where the repo file's `early` names modResume. True for a prove resume,
 * and for a refuted verdict whose first failed claim (the name given, else the first failed one of `lines`) is one of ESCALATING_CLAIMS
 * and whose lines hold no amend lifting a forbid. False for all else: scope, files, branch and pr failures, a no-report, a consistent
 * verdict with a failed gate, a forbid amend awaiting approval, and a refuted verdict that names no failed claim.
 */
export function modResumes(verdict: Verdict, reportGate: string | undefined, firstFailed: string | undefined, lines: readonly string[]): boolean {
  if (isProveResume(verdict, reportGate)) return true
  const name = verdict === 'refuted' ? (firstFailed ?? firstFailedClaim(lines)?.name) : undefined
  return name !== undefined && ESCALATING_CLAIMS.includes(name) && !holdsForbidAmend(lines)
}

/**
 * What a resume sends the worker. A prove resume (GH-1 item 5) carries
 * only the unchecked claim lines and asks the worker to prove them.
 */
export function resumeText(v: { verdict: Verdict; task: string; attempt: number; budget: number; lines: readonly string[]; prove?: boolean }): string {
  if (v.prove) {
    return [
      `chassis-delegation: your hand-back for ${v.task} (attempt ${attemptOf(v.attempt, v.budget)}) came back unverified. These claims could not be checked:`,
      ...uncheckedClaimLines(v.lines),
      'Prove each one in the same worktree (commit what is uncommitted, name the evidence the claim needs), re-run the gate, and end with a fresh [[report v=1 …]] line.',
    ].join('\n')
  }
  return [
    `chassis-delegation: your hand-back for ${v.task} (attempt ${attemptOf(v.attempt, v.budget)}) came back ${v.verdict}. The verifier said:`,
    ...v.lines,
    'Fix what failed in the same worktree, re-run the gate, commit, and end with a fresh [[report v=1 …]] line.',
  ].join('\n')
}
