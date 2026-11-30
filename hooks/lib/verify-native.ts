// Part 5A: native verification. Replaces chassis/bin/dispatch-verify.sh with
// read-only git in the worker's OWN worktree, keeping that script's claims,
// their wording and its verdict rule:
//
//   consistent — every claim checked and held: the report matches git (branch,
//                sha, files, scope, gate, red). It is NOT a review: nothing here
//                reads the diff, and the brain still does (MOD-19, renamed; see ./legacy.ts)
//   unverified — a claim could not be checked — NOT a pass
//   refuted    — a claim was contradicted (a fabricated sha, an out-of-scope
//                diff, gate=pass over a red gate)
//   refused    — the brief itself is unusable (no scope= at all, a bad base=);
//                nothing runs, and it is never charged to the worker
//
// The claims, in order: branch, sha, scope, files, gate, red, pr. The gate
// re-runs in the worker's worktree (never a fresh checkout, so no per-verdict
// install) once HEAD is the reported sha and the tree is clean. `red` (GH-20)
// reads the file the report's red= names in that tree, through the
// injected `readRed`. Every command goes through the injected `exec`, which in
// the mod is the allowlisted `run()`.
//
// GH-16, `repo=here`: the worker shared the session's own checkout, so there is
// no worktree and maybe no commit. The branch is the checkout's current one;
// sha=HEAD (or none) takes the delta from `git status` (staged, unstaged,
// untracked; a rename as its new path), a real sha from merge-base(base, sha);
// the brief's ignore= globs and the files other in-flight cards claimed are
// subtracted, each disclosed on an `ignored:` line; and the gate runs on the
// tree as it stands (the clean-tree rule does not apply).
//
// GH-1 item 2, cardless: an ad hoc spawn (no header, no brief file) that
// hands back a report. The git claims are checked without a brief (branch,
// sha, files= against the delta, pr); scope, gate and red have nothing to be
// checked against and are unchecked, so a cardless verdict is refuted or
// unverified, never consistent. No files.txt is written and no gate runs.
//
// MOD-22, research cards: a brief that names absolute scope or forbid entries (and an outdir=)
// has outputs outside the repo. The scope claim then covers two deltas: the git paths against
// the repo entries, and the outside delta, the absolute roots listed at dispatch and again at
// hand-back (norepo.ts outsideCheck) against the absolute entries. The report's artefacts= are
// stat'ed, a gate may name {outdir}, and metrics= are shown, never judged.
// Pure apart from `io`: no `$`.
import { effectiveList, foreignReportFormat, notCheckedLine, parseAmends, parseHeader, type Report } from './brief'
import { checkGateWords, gateForDelta, isEngineGate, resolveGateRuns, splitCommand, type GateResolution, type GateRun } from './gates'
import { findingsCheck, spikeQuestions, splitFindingsGate } from './spike'
import { artefactsCheck, attributeWrites, isAbsolute, isDelegationPath, metricsLine, outsideCheck, outsideRoots, reportArtefacts, reportMetrics, type ArtefactStat, type ClaimResult, type OutsideInput } from './norepo'
import { isGitRef } from './repoconfig'
import { gateIdOf, gateSummaryLine, type GateNote } from './gaterun'
import { listed } from './verdicttext'

export type ExecOut = { ok: true; exitCode: number; stdout: string; stderr: string } | { ok: false; why: string }
export type NativeIo = {
  exec: (argv: readonly string[], init?: { cwd?: string; timeoutMs?: number }) => Promise<ExecOut>
  /**
   * MOD-229 (#323): runs a gate command (and the red test's re-run) as a spawned child under the mod's own
   * ceiling, gateTimeoutMinutes, so no 10-minute host cap applies; `id` is the brief's gate id it runs, for the
   * "gate <id> running <m> min" row. Same shape as exec. Absent, gates go through exec as before.
   */
  gate?: (argv: readonly string[], init: { cwd: string; id: string }) => Promise<ExecOut>
  /** Writes files.txt (the changed paths, one a line) before the gate runs: a gate may read it as {files}. */
  write: (path: string, text: string) => Promise<void>
  /** Reads the red evidence at an absolute path inside the worker's tree (GH-20); absent, a named file is unchecked. */
  readRed?: (path: string) => Promise<RedEvidence>
  /**
   * MOD-20: waits for this session's turn at the engine suite (`claude plugin test`) and holds it
   * until `release`; `line` says how long it waited and for whom. Called for engine gates only.
   */
  turn?: (argv: readonly string[]) => Promise<{ line?: string; release: () => Promise<void> }>
  /** MOD-22: what is at a path the report's artefacts= names (exists, size, folder or not); absent, artefacts are unchecked. */
  stat?: (path: string) => Promise<ArtefactStat>
  /** MOD-230 (#323): the words for a loaded machine (`machine loaded (load x on n cores): …`), or nothing when it is not loaded or cannot be read. Called only after a red or timed-out gate; a throw reads as nothing. */
  load?: () => Promise<string | undefined>
  /** MOD-406: the clock the gate loop times each run with, in ms; absent, Date.now. */
  now?: () => number
}

export type NativeInput = {
  /** The worker's worktree. */
  repo: string
  report: Report
  /** The whole brief file: its header and any amend blocks appended to it. */
  briefText: string
  gateMap: Readonly<Record<string, string>>
  /** The allowlist, for a brief `gate=` written as a bare command. */
  allowed?: (argv: readonly string[]) => boolean
  filesPath: string
  /** A replay's base commit: the delta is taken from it instead of origin/main. */
  base?: string
  /** GH-16: the config's baseRef, the base when the brief names no base= ('' = the BASE_REFS chain). */
  baseRef?: string
  /** GH-16: repo=here, `repo` is the shared checkout (the session root), not a worktree. */
  here?: boolean
  /** GH-16, repo=here: the config's ignore globs, subtracted with the brief's ignore=. */
  ignore?: readonly string[]
  /** GH-16, repo=here: the files= other in-flight cards claimed, subtracted from the delta; MOD-310: and their scope=, for the paths they have not reported yet. */
  others?: readonly { card: string; files: readonly string[]; scope?: readonly string[] }[]
  gateTimeoutMs?: number
  /** The red hashes of this task + subtask's earlier attempts (AttemptRecord.redHash). */
  priorRed?: readonly RedPrior[]
  /** GH-1 item 2: no brief at all; `briefText` is ignored (see verifyCardless). */
  cardless?: boolean
  /** MOD-22: the listings taken at dispatch and a way to list a root now; absent, the outside delta is no part of the scope claim. */
  outside?: OutsideInput
  /** MOD-217: the paths the worker's tool calls wrote (its write log); a repo=here git delta and the outside delta charge scope only for these. Absent or empty: every changed path is the worker's. */
  writes?: readonly string[]
  /** MOD-305: the paths that changed under a watched outside root during a command that never named it; listed apart, never charged. */
  foreign?: readonly string[]
  /** MOD-149: the folder a red gate's full output is saved in (`verify-gate-<attempt>.txt`); absent, nothing is saved. */
  outDir?: string
  /** MOD-149: the attempt number in the saved file's name (1 when absent). */
  attempt?: number
  /** MOD-294: the sha of the newest earlier consistent attempt on this branch (see roundBase); the round's own delta is taken from it. */
  roundBase?: string
}

/** The reason a cardless verify gives for the claims only a brief can check. */
/** MOD-211 (#271): the start of the sha claim's detail when the report line has no sha=. */
export const MALFORMED_REPORT = 'malformed report:'

/** MOD-211: true when a verdict's lines hold the malformed-report refutation (no attempt is charged for it). */
export const isMalformedReport = (lines: readonly string[]): boolean => lines.some(l => l.startsWith(`claim sha: failed — ${MALFORMED_REPORT}`))

/**
 * MOD-211: the detail of a sha claim for a report with no sha=: every contract field the line lacks, and the exact
 * line to resend. `wantsRed` is true when the brief asks for red evidence; a cardless report has no brief to ask.
 */
export function malformedReportDetail(report: Report, o: { here: boolean; cardless: boolean; wantsRed: boolean }): string {
  const blank = (v: string | undefined) => (v ?? '').trim() === ''
  const missing = [
    'sha=',
    ...(!o.here && blank(report.branch) ? ['branch='] : []),
    ...(blank(report.files) ? ['files='] : []),
    ...(blank(report.gate) && !o.cardless ? ['gate='] : []),
    ...(!o.cardless && o.wantsRed && blank(report.red) ? ['red='] : []),
  ]
  const task = (report.task ?? '').trim() || '<task>'
  const shape = `[[report v=1 task=${task} subtask=main branch=<branch> pr=none sha=<short sha> gate=pass|fail${o.cardless || !o.wantsRed ? '' : ' red=<path>'} files=<comma-separated paths>]]`
  return `${MALFORMED_REPORT} missing ${missing.join(', ')} — the report line must carry task=, branch=, sha=, gate=${o.cardless || !o.wantsRed ? '' : ', red='} and files=; resend it as ${shape}`
}

export const NO_BRIEF_REASON = 'no brief: no scope=/gate=/red_test= to check against'


export type NativeVerdict = 'consistent' | 'unverified' | 'refuted' | 'refused'
export type NativeResult = {
  verdict: NativeVerdict
  lines: string[]
  /** The red file read for this attempt: its red= path as written, and its hash, for the attempt record. */
  red?: { path: string; hash?: string; held?: boolean }
  /** MOD-22: the report's metrics=, for the attempt record; never judged. */
  metrics?: Record<string, string>
  /** MOD-236: each gate id whose runs all exited 0, with the worktree tree hash they ran on (the id that ran, the `_empty` swap included). */
  gateTree?: Record<string, string>
  /** MOD-406: one note per gate id that ran: pass or fail, time in ms, its result line, whether it was run again. Never judged. */
  gates?: GateNote[]
}

/** What the mod read at a report's red= path (register.ts, through `$.fs`). */
export type RedEvidence = {
  exists: boolean
  /** The file's size in bytes. */
  bytes?: number
  text?: string
  /** sha-256 of the bytes, hex; absent when it could not be taken. */
  hash?: string
  /** Why a file that exists could not be read. */
  error?: string
}

/** An earlier attempt's red hash, same task and subtask. */
/** `held`: that attempt's own red claim held, so its file is the task's proof of red (MOD-1). */
export type RedPrior = { attempt: number; hash: string; held?: boolean }

export type RedClaimInput = RedEvidence & {
  /** The brief's red_test=, as written. */
  redTest?: string
  /** The report's red=, as written. */
  path?: string
  /** The worker's tree: a relative red= lies under it, an absolute one must (or lie under `scratch`). */
  repo: string
  /** MOD-120 (#199): the brief's scratch=; an absolute red= under it is read like one in the tree. */
  scratch?: string
  priorHashes?: readonly RedPrior[]
  /** MOD-102 (#166): the brief's red_test command run once at the worker's head; read only for a short red file with no marker. */
  green?: RedGreen
}

/** MOD-102: what running the red test at the worker's head came to: it ran (exit code, trimmed output) or it could not. */
export type RedGreen = { ran: true; exitCode: number; output: string } | { ran: false; why: string }

/** MOD-102: a marker-less red file this size or smaller (bytes) is checked against the red test's own run at the head. */
export const RED_GREEN_MAX_BYTES = 2048

/**
 * MOD-102: the command a brief's red_test= names, as argv, or undefined when it names none the verifier may run.
 * Prose after the command (` (new tests fail on main)`) is dropped; the words must pass the gate shape rules and `allowed`.
 */
export function redTestCommand(redTest: string | undefined, allowed: (argv: readonly string[]) => boolean): string[] | undefined {
  if (!briefWantsRed(redTest)) return undefined
  const cmd = (redTest ?? '').replace(/\s+\(.*$/s, '').trim()
  if (cmd === '' || cmd.includes(' && ') || cmd.includes(',')) return undefined
  const words = splitCommand(cmd)
  if (words.length < 2 || !checkGateWords(words).ok || !allowed(words)) return undefined
  return words
}

/** MOD-102: true when redClaim would read a green run: a non-empty, short, marker-less red file. */
export const redWantsGreen = (e: RedEvidence): boolean =>
  e.exists && e.error === undefined && e.text !== undefined && e.text.trim() !== '' && (e.bytes ?? e.text.length) <= RED_GREEN_MAX_BYTES && !e.text.split(/\r?\n/).some(l => RED_MARKER.test(l))

export type RedClaim = { status: 'held' | 'failed' | 'unchecked'; detail: string }

/** Where the branch delta starts, first that resolves: the remote default branch, then the local one. */
export const BASE_REFS = ['origin/main', 'main', 'origin/master', 'master'] as const

/** MOD-465: the two git reads `newestBase` makes; the caller owns the git (and any timeout). */
export type BaseReads = {
  /** The first line of `git merge-base <a> <b>`; '' when there is none or the read failed. */
  mergeBase: (a: string, b: string) => Promise<string>
  /** Whether `git merge-base --is-ancestor <a> <b>` exits 0. */
  isAncestor: (a: string, b: string) => Promise<boolean>
}

/**
 * MOD-272 / MOD-465: the worker rebased onto a newer main, so the recorded merge-base is still the dispatch
 * commit. The newest of it and merge-base(ref, sha) per ref, the one every other candidate is an ancestor of.
 * A recorded base that is not an ancestor of the sha, or no single newest candidate, keeps the recorded one.
 */
export async function newestBase(reads: BaseReads, recorded: string, sha: string, refs: readonly string[]): Promise<string> {
  if (!(await reads.isAncestor(recorded, sha))) return recorded
  const cands = new Set<string>([recorded])
  for (const ref of refs) {
    const c = await reads.mergeBase(ref, sha)
    if (/^[0-9a-f]{40,64}$/i.test(c)) cands.add(c)
  }
  for (const c of cands) {
    let all = true
    for (const o of cands) if (o !== c && !(await reads.isAncestor(o, c))) all = false
    if (all) return c
  }
  return recorded
}

/**
 * MOD-406 / MOD-499: a gate id's note after one more run of it. Passed only while every run exited 0, times add up, the rerun
 * kind is this run's else the earlier note's, and the line is this run's summary when it has one, else the earlier note's.
 */
export function gateNoteNext(prev: GateNote | undefined, run: { id: string; exitCode: number; ms: number; line: string; rerun?: 'own' | 'timeouts' }): GateNote {
  const line = run.line !== '' ? run.line : prev?.line
  const kept = run.rerun ?? prev?.rerun
  return { id: run.id, ok: (prev?.ok ?? true) && run.exitCode === 0, ms: (prev?.ms ?? 0) + run.ms, ...(line ? { line } : {}), ...(kept ? { rerun: kept } : {}) }
}

export const GATE_OUTPUT_LINES = 8
// MOD-229: only the fallback when no io.gate is passed (the pure path, through exec); the engine always passes io.gate
const DEFAULT_GATE_TIMEOUT_MS = 9 * 60 * 1000
const GIT_TIMEOUT_MS = 30 * 1000

const csv = (v: string | undefined): string[] => (v ?? '').split(',').map(s => s.trim()).filter(s => s !== '')

const escapeRe = (s: string) => s.replace(/[.+^${}()|\\]/g, '\\$&')

/**
 * The chassis verifier's matcher (bash `case`): `*` matches anything, `/`
 * included, so `**` is `*`; `?` one character; `[…]` a class; a glob ending in
 * `/` means everything under that folder.
 */
export function globMatches(path: string, glob: string): boolean {
  const g = glob.endsWith('/') ? `${glob}*` : glob
  let re = ''
  for (let i = 0; i < g.length; i += 1) {
    const c = g[i] as string
    if (c === '*') re += '.*'
    else if (c === '?') re += '.'
    else if (c === '[') {
      const close = g.indexOf(']', i + 2)
      if (close < 0) re += '\\['
      else {
        const body = g.slice(i + 1, close).replace(/^!/, '^').replace(/\\/g, '\\\\')
        re += `[${body}]`
        i = close
      }
    } else re += escapeRe(c)
  }
  return new RegExp(`^${re}$`, 's').test(path)
}

export const pathMatchesAny = (path: string, globs: readonly string[]): boolean => globs.some(g => g !== '' && globMatches(path, g))

export type BriefContract =
  | { ok: true; scope: string[]; scopeProse?: true; forbid: string[]; ignore: string[]; /** MOD-196: the brief's parent_scope=, [] when none. */ parentScope: string[]; base?: string; gate?: string; /** MOD-372: the brief's findings= (a path in the repo), absent when empty; sources= and verdicts= as lists, [] when absent. */ findings?: string; sources: string[]; verdicts: string[]; redTest?: string; /** MOD-22: the brief's outdir=. */ outdir?: string; /** MOD-120: the brief's scratch=, the one absolute place a red= may lie outside the tree. */ scratch?: string; lines: string[]; amendBad?: true; amendWhy?: string; amendments: number }
  | { ok: false; line: string }

/** True when a scope= reads as prose: two or more words and no entry shaped like a path or glob. */
function scopeIsProse(raw: string): boolean {
  const words = raw.split(/\s+/).filter(Boolean).length
  const pathlike = raw.split(',').map(e => e.trim()).filter(e => e !== '' && !/\s/.test(e) && /[/.*]/.test(e)).length
  return words >= 2 && pathlike === 0
}

/**
 * The brief's effective contract: scope (or scope_globs=) and forbid (or
 * forbid_globs=) ± its amend blocks in file order, each disclosed; or the
 * refusal line when the brief cannot be used.
 */
export function briefContract(briefText: string): BriefContract {
  const header = parseHeader(briefText)
  if (!header) return { ok: false, line: 'refuse: BRIEF-UNPARSEABLE — no closing ]] found in the brief header; cannot determine scope=/forbid= — refusing rather than silently refuting every path.' }
  const f = header.fields
  if (f.scope === undefined) {
    return { ok: false, line: 'refuse: BRIEF-UNPARSEABLE — the brief header carries no scope= field; cannot determine scope=/forbid= — refusing rather than silently refuting every path.' }
  }
  const globs = csv(f.scope_globs)
  // GH-103: a prose scope degrades the scope claim to unchecked; the rest of the brief still verifies
  const scopeProse = globs.length === 0 && f.scope !== '' && scopeIsProse(f.scope)
  const scope = globs.length > 0 ? globs : scopeProse ? [] : csv(f.scope)
  const forbidGlobs = csv(f.forbid_globs)
  const forbid = forbidGlobs.length > 0 ? forbidGlobs : csv(f.forbid)
  const ignore = csv(f.ignore)
  const parentScope = csv(f.parent_scope)
  const base = (f.base ?? '').trim()
  if (base !== '' && !isGitRef(base)) {
    return { ok: false, line: `refuse: BRIEF-BAD-BASE — base= ("${base.slice(0, 60)}") is not a git ref; name a branch, HEAD or a sha.` }
  }
  const gate = header.gate
  const redTest = f.red_test !== undefined ? { redTest: f.red_test } : {}
  const outdirField = (f.outdir ?? '').trim()
  const outdir = outdirField !== '' ? { outdir: outdirField } : {}
  const scratchField = (f.scratch ?? '').trim()
  const scratch = scratchField !== '' ? { scratch: scratchField } : {}
  const findingsField = (f.findings ?? '').trim()
  const findings = findingsField !== '' ? { findings: findingsField } : {}
  const sources = csv(f.sources)
  const verdicts = csv(f.verdicts)
  const amends = parseAmends(briefText)
  if (amends.malformed !== undefined) {
    return {
      ok: true,
      scope,
      ...(scopeProse ? { scopeProse: true as const } : {}),
      forbid,
      ignore,
      parentScope,
      ...(base ? { base } : {}),
      ...(gate ? { gate } : {}),
      ...redTest,
      ...outdir,
      ...scratch,
      ...findings,
      sources,
      verdicts,
      amendments: 0,
      amendBad: true,
      amendWhy: amends.malformed,
      lines: [`amendment: REFUSED — AMEND-MALFORMED: ${amends.malformed}. No amendment is applied; the brief header stands and the scope claim is left UNCHECKED (a malformed amendment is never a silent pass).`],
    }
  }
  return {
    ok: true,
    scope: csv(effectiveList(scope.join(','), amends.amends, 'scope')),
    ...(scopeProse ? { scopeProse: true as const } : {}),
    forbid: csv(effectiveList(forbid.join(','), amends.amends, 'forbid')),
    ignore: csv(effectiveList(ignore.join(','), amends.amends, 'ignore')),
    parentScope,
    ...(base ? { base } : {}),
    ...(gate ? { gate } : {}),
    ...redTest,
    ...outdir,
    ...scratch,
    ...findings,
    sources,
    verdicts,
    amendments: amends.amends.length,
    lines: amends.amends.map((a, i) => `amendment: #${i + 1} ${a.ops.join(' ')} — reason: ${a.reason}`),
  }
}

/**
 * MOD-27: the delta paths a folder entry in files= stands for, or undefined for a literal path. `dir/` and
 * `dir/**` stand for every path under dir/; `dir/*` for the paths exactly one level under it.
 */
function folderEntry(entry: string): ((path: string) => boolean) | undefined {
  if (entry.endsWith('/**')) {
    const prefix = entry.slice(0, -2)
    return p => p.startsWith(prefix)
  }
  if (entry.endsWith('/*')) {
    const prefix = entry.slice(0, -1)
    return p => p.startsWith(prefix) && !p.slice(prefix.length).includes('/')
  }
  return entry.endsWith('/') ? p => p.startsWith(entry) : undefined
}

/** The files claim: the report's files= against the sha's delta, as sets; a difference names each path.
 *  An entry ending in `/`, `/**` or `/*` stands for the delta paths under that folder (MOD-27: see folderEntry); a folder with none under it is an invented path.
 *  `what` names the delta in the held line (repo=here with sha=HEAD: the dirty-tree delta). */
export function filesClaim(claimed: readonly string[], actual: readonly string[], what = 'the sha delta', renamedFrom: readonly string[] = []): string {
  const have = new Set(actual)
  const want = new Set<string>()
  let expanded = 0
  let collapsed = 0
  for (const c of claimed) {
    // GH-102: the old path of a detected rename is not in the delta; a worker that lists it too is not refuted
    if (renamedFrom.includes(c) && !have.has(c)) { collapsed++; continue }
    const covers = folderEntry(c)
    if (covers === undefined) { want.add(c); continue }
    const under = actual.filter(covers)
    if (under.length === 0) { want.add(c); continue }
    expanded++
    for (const p of under) want.add(p)
  }
  const omits = [...have].filter(p => !want.has(p)).sort()
  const invents = [...want].filter(p => !have.has(p)).sort()
  if (omits.length === 0 && invents.length === 0) {
    const notes = [
      ...(expanded ? [`${expanded} folder ${expanded === 1 ? 'entry' : 'entries'} expanded`] : []),
      ...(collapsed ? [`${collapsed} rename${collapsed === 1 ? '' : 's'} collapsed`] : []),
    ]
    const note = notes.length ? ` (${notes.join(', ')})` : ''
    return `claim files: held — files= matches ${what} exactly${note}`
  }
  const named = [...(omits.length ? [`omits ${omits.join(', ')}`] : []), ...(invents.length ? [`invents ${invents.join(', ')}`] : [])].join('; ')
  return `claim files: failed — files= does not match the actual delta (omits or invents a path): ${named}`
}

/**
 * MOD-294 (#388): the files claim of a later round. With a prior consistent attempt (`round`: its sha and the delta since it)
 * files= is held when it matches that round's own delta or the cumulative branch delta; the held line says which. When it
 * fails, the line names the base it compared against (the round base, else the dispatch base) and every omitted and invented
 * path, in full. With no `round` the line is filesClaim's, unchanged (filesBaseLine names the dispatch base beside it).
 */
export const filesBaseLine = (line: string, base: string | undefined, hasRound: boolean): string | undefined =>
  line.startsWith('claim files: failed') && !hasRound && base ? `claim files: compared against dispatch base ${base}` : undefined

export function filesClaimRound(
  claimed: readonly string[],
  branch: { delta: readonly string[]; renamedFrom?: readonly string[]; what?: string; base?: string },
  round?: { base: string; delta: readonly string[]; renamedFrom?: readonly string[] },
): string {
  const what = branch.what ?? 'the sha delta'
  const cumulative = filesClaim(claimed, branch.delta, what, branch.renamedFrom ?? [])
  if (!round) return cumulative
  const r7 = round.base.slice(0, 7)
  const roundLine = filesClaim(claimed, round.delta, `the round delta since ${r7}`, round.renamedFrom ?? [])
  if (roundLine.startsWith('claim files: held')) return roundLine
  if (cumulative.startsWith('claim files: held')) return cumulative.replace(what, `the branch delta since ${branch.base || 'the dispatch base'}`)
  return `${roundLine}; compared against round base ${r7}`
}

/**
 * GH-102: the paths `git diff --name-status -M` names, each once, in its order. A
 * rename (`R<score>\told\tnew`) is its new path; its old path is returned apart.
 */
export function nameStatusDelta(stdout: string): { paths: string[]; renamedFrom: string[] } {
  const paths: string[] = []
  const renamedFrom: string[] = []
  for (const line of stdout.split('\n')) {
    const cols = line.replace(/\r$/, '').split('\t')
    if (cols.length < 2 || cols[0] === '') continue
    const renamed = /^[RC]/.test(cols[0] as string) && cols.length >= 3
    const path = (renamed ? cols[2] : cols[1]) as string
    if (renamed) renamedFrom.push(cols[1] as string)
    if (path.trim() !== '' && !paths.includes(path)) paths.push(path)
  }
  return { paths, renamedFrom }
}

/** GH-16: `git status` for a repo=here delta: staged, unstaged and every untracked file, NUL-separated. */
export const STATUS_ARGS = ['status', '--porcelain=v1', '--untracked-files=all', '-z'] as const

/**
 * The paths `git status --porcelain=v1 -z` names, in its order, each once. A
 * rename or copy is its new path (with -z the entry is `XY new`, then the old
 * path as an entry of its own, which is skipped).
 */
export function porcelainPaths(stdout: string): string[] {
  const parts = stdout.split('\0')
  const out: string[] = []
  for (let i = 0; i < parts.length; i += 1) {
    const entry = parts[i] as string
    if (entry.length < 4) continue
    const xy = entry.slice(0, 2)
    const path = entry.slice(3)
    if (/[RC]/.test(xy)) i += 1
    if (path !== '' && !out.includes(path)) out.push(path)
  }
  return out
}

export type Subtracted = { kept: string[]; ignored: string[]; byCard: { card: string; paths: string[]; /** MOD-310: a path in the group was claimed by the card's scope, not its files. */ scope?: true }[] }

/** A path a card's files= names: the path itself, or a folder entry (`dir/`) above it. */
const claims = (files: readonly string[], path: string): boolean => files.some(f => f === path || (f.endsWith('/') && path.startsWith(f)))

/**
 * GH-16: a repo=here delta less the ignore globs, then less the files other
 * in-flight cards claimed (a path goes to the first card that names it).
 * MOD-310: then a path in the worker's own scope or its write log is kept;
 * then a path inside a sibling's scope= goes to that sibling (scope-claimed).
 * `own` is the worker's own scope= and write log (repo-relative paths).
 */
export function subtractDelta(
  delta: readonly string[],
  ignore: readonly string[],
  others: readonly { card: string; files: readonly string[]; scope?: readonly string[] }[],
  own: { scope?: readonly string[]; writes?: readonly string[] } = {},
): Subtracted {
  const out: Subtracted = { kept: [], ignored: [], byCard: others.map(o => ({ card: o.card, paths: [] })) }
  for (const path of delta) {
    if (pathMatchesAny(path, ignore)) {
      out.ignored.push(path)
      continue
    }
    const at = others.findIndex(o => claims(o.files, path))
    if (at >= 0) {
      out.byCard[at]?.paths.push(path)
      continue
    }
    const mine = (own.scope !== undefined && pathMatchesAny(path, own.scope)) || (own.writes ?? []).some(w => path === w || path.startsWith(`${w.replace(/\/+$/, '')}/`))
    if (mine) {
      out.kept.push(path)
      continue
    }
    const scoped = others.findIndex(o => o.scope !== undefined && pathMatchesAny(path, o.scope))
    const group = scoped >= 0 ? out.byCard[scoped] : undefined
    if (group) {
      group.paths.push(path)
      group.scope = true
    } else out.kept.push(path)
  }
  return out
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const IGNORED_SHOWN = 5

/** `ignored: <n> paths by ignore= (…), <m> paths belonging to <CARD> (…), …`: every subtraction, the paths named (5 a group at most). */
export function ignoredLine(s: Subtracted): string {
  const named = (paths: readonly string[]) =>
    paths.length === 0 ? '' : ` (${paths.slice(0, IGNORED_SHOWN).join(', ')}${paths.length > IGNORED_SHOWN ? `, +${paths.length - IGNORED_SHOWN} more` : ''})`
  const parts = [
    `${plural(s.ignored.length, 'path')} by ignore=${named(s.ignored)}`,
    ...s.byCard.filter(c => c.paths.length > 0).map(c => `${plural(c.paths.length, 'path')} belonging to ${c.card}${c.scope ? ' (scope)' : ''}${named(c.paths)}`),
  ]
  return `ignored: ${parts.join(', ')}`
}

/** pr= → the PR number; undefined for none; null for anything that names no PR. */
export function prNumber(v: string | undefined): string | undefined | null {
  const s = (v ?? '').trim()
  if (s === '' || /^none$/i.test(s)) return undefined
  if (/^\d+$/.test(s)) return s
  const m = /\/pull\/(\d+)(?:[/?#].*)?$/.exec(s)
  return m ? (m[1] as string) : null
}

const SHA_LIKE = /^[0-9a-fA-F]{4,40}$/
const BRANCH_LIKE = /^[A-Za-z0-9._/-]+$/

/** True when the brief asks for red evidence: a red_test= neither empty nor `none` (`none (docs only)` is none). */
export const briefWantsRed = (redTest: string | undefined): boolean => {
  const s = (redTest ?? '').trim()
  return s !== '' && !/^none(?![\w./-])/i.test(s)
}

/** MOD-313: the red_test says `none (test-only)`: the change is only tests, so there is no red to show, and the delta is guarded instead. */
const TEST_ONLY_RED = /^none \(test-only\)/i
const TEST_PATH = /(^|\/)(test|tests|__tests__|spec)\/|\.(test|spec)\.[^/.]+$|_test\.[^/.]+$|\.node\.mjs$/
const DOC_PATH = /^(CHANGELOG\.md|README\.md)$|^docs\//
/** MOD-313: the red claim for `none (test-only)`: held when every delta path is a test or doc path, failed naming up to 5 others, unchecked when the delta is unknown; undefined for any other red_test. */
export function testOnlyRed(redTest: string | undefined, delta: readonly string[] | undefined, noDelta = 'could not establish the branch delta (sha/base missing)'): { status: 'held' | 'failed' | 'unchecked'; detail: string } | undefined {
  if (!TEST_ONLY_RED.test((redTest ?? '').trim())) return undefined
  if (!delta) return { status: 'unchecked', detail: noDelta }
  const other = delta.filter(p => !TEST_PATH.test(p) && !DOC_PATH.test(p))
  if (other.length > 0) return { status: 'failed', detail: `red_test none (test-only) but the delta changes ${other.slice(0, 5).join(', ')}` }
  return { status: 'held', detail: `red_test none (test-only): the delta is tests and docs only (${delta.length} paths)` }
}

/** red= names nothing: absent, empty or `none`. */
const redUnnamed = (path: string | undefined): boolean => {
  const s = (path ?? '').trim()
  return s === '' || /^none$/i.test(s)
}

/**
 * Where a red= path lands: inside the worker's tree (`abs`), or outside it. A
 * relative path lies under the tree; an absolute one must lie in it; a `..`
 * segment is outside either way. MOD-120 (#199): an absolute path under the
 * brief's absolute scratch= is also accepted (a repo that forbids .delegation/**
 * keeps its red logs there); nothing else outside the tree is.
 */
export function redTarget(path: string, repo: string, scratch?: string): { abs: string } | { outside: true } {
  const p = path.trim()
  const root = repo.replace(/\/+$/, '')
  if (p.split('/').includes('..')) return { outside: true }
  if (p.startsWith('/')) {
    const pad = (scratch ?? '').trim().replace(/\/+$/, '')
    return p.startsWith(`${root}/`) || (pad.startsWith('/') && pad !== '' && p.startsWith(`${pad}/`)) ? { abs: p } : { outside: true }
  }
  return { abs: `${root}/${p.replace(/^(\.\/)+/, '')}` }
}

/**
 * A red file's failure markers, any one suffices, case-insensitive: fail
 * (failed, failing), error (AssertionError), not ok, ✗, exit code 1-9,
 * exit 1, expected (Expected).
 */
export const RED_MARKER = /fail|error|not ok|\u2717|exit code [1-9]|exit 1|expected/i

/** MOD-59: the tail of the no-marker detail; a state check's red file ends with an expected/got line. */
export const RED_NO_MARKER_HINT = '; a state check\'s red file ends with an "expected: …; got: …" line'

/** The first failure line a held red claim quotes is cut to this many characters. */
export const RED_LINE_CAP = 100

/** MOD-27: a line whose outcome reads as failing: a failing word (whole word, any case) or a cross mark. */
const RED_FAILED_WORD = /\b(?:fail|failed|not ok)\b|[\u2717\u2715]/i
/** MOD-27: a line whose outcome reads as passing: a passing word (whole word, any case) or a check mark. */
const RED_PASSED_WORD = /\b(?:pass|passed|ok)\b|[\u2713\u2714]/i

/**
 * MOD-27: the marker line a held red claim quotes. A line that reads as passing (a passing word or mark,
 * and no failing one) is skipped, so a passing test whose name holds `Error` is never quoted as the failure.
 * The first marker line with a failing word is preferred; else the first marker line that does not read
 * as passing; else the first marker line, as before.
 */
function quotedRedLine(markers: readonly string[]): string {
  const passing = (l: string) => RED_PASSED_WORD.test(l) && !RED_FAILED_WORD.test(l)
  return markers.find(l => RED_FAILED_WORD.test(l)) ?? markers.find(l => !passing(l)) ?? (markers[0] as string)
}

/**
 * The red claim (GH-20): the file the report's red= names holds the red
 * test's failing output, in the worker's tree, fresh for this attempt. No
 * claim when the brief has no red test; no red= is unchecked (never refuted).
 */
export function redClaim(i: RedClaimInput): RedClaim | undefined {
  if (!briefWantsRed(i.redTest)) return undefined
  if (redUnnamed(i.path)) return { status: 'unchecked', detail: "no red= evidence named; the brief asks for the red test's failing output" }
  const path = (i.path ?? '').trim()
  if ('outside' in redTarget(path, i.repo, i.scratch)) return { status: 'failed', detail: `red=${path} lies outside the worker's tree ${i.repo}; an absolute red= is accepted only under the brief's scratch=` }
  if (!i.exists) return { status: 'failed', detail: `red=${path} does not exist in the worker's tree` }
  if (i.error !== undefined || i.text === undefined) return { status: 'unchecked', detail: `red=${path} could not be read: ${i.error ?? 'no text came back'}` }
  const bytes = i.bytes ?? i.text.length
  if (bytes === 0 || i.text.trim() === '') return { status: 'failed', detail: `red=${path} is empty` }
  const markers = i.text.split(/\r?\n/).filter(l => RED_MARKER.test(l))
  const noMarker = markers.length === 0
  const noMarkerDetail = `no failure marker found in red=${path} (${bytes} bytes)${RED_NO_MARKER_HINT}`
  // MOD-102: a short marker-less file is settled by the red test's own run at the head: it passes and prints otherwise
  let shortState = false
  if (noMarker) {
    if (bytes > RED_GREEN_MAX_BYTES || i.green === undefined) return { status: 'unchecked', detail: noMarkerDetail }
    const g = i.green
    if (!g.ran) return { status: 'unchecked', detail: `${noMarkerDetail}; the red test at the head did not run: ${g.why}` }
    if (g.exitCode !== 0) return { status: 'unchecked', detail: `${noMarkerDetail}; the red test at the head failed (exit ${g.exitCode})` }
    if (g.output.trim() === i.text.trim()) return { status: 'unchecked', detail: `${noMarkerDetail}; the red test at the head printed the same` }
    shortState = true
  }
  const line = noMarker ? '' : quotedRedLine(markers)
  const priors = i.priorHashes ?? []
  if (i.hash !== undefined) {
    const sames = priors.filter(p => p.hash === i.hash).sort((a, b) => a.attempt - b.attempt)
    // MOD-1: one proof of red per task; a file an earlier attempt passed the check with is held again
    const proof = sames.find(p => p.held === true)
    if (proof) return { status: 'held', detail: `attempt ${proof.attempt}'s proof, reused (one proof per task)` }
    const same = sames[0]
    if (same) return { status: 'failed', detail: `red evidence is attempt ${same.attempt}'s file again (red=${path} is byte-identical to it)` }
  } else if (priors.length > 0) {
    return { status: 'unchecked', detail: `red=${path} could not be hashed, so whether it is this attempt's own is unknown` }
  }
  if (shortState) return { status: 'held', detail: `${path}, ${bytes} bytes, no failure marker; the red test passes at the head and prints otherwise` }
  return { status: 'held', detail: `${path}, ${bytes} bytes, first failure line: ${line.trim().slice(0, RED_LINE_CAP)}` }
}

/** One failing test of a test run's output (`claude plugin test` prints `(fail) <name> [<ms>]`, the detail indented under it). */
export type GateFailure = {
  /** The file header above it (`tests/a.test.ts:`), as printed; absent when none came before. */
  file?: string
  name: string
  /** Its whole detail is the engine's `timed out after N ms`: nothing else went wrong in it. */
  timeout: boolean
}

const FAIL_LINE = /^\(fail\)\s+(.*?)(?:\s+\[[\d.]+\s*m?s\])?\s*$/
const FILE_HEADER = /^(?![\s(])(\S.*):\s*$/
const TIMEOUT_DETAIL = /^\s*(?:[A-Za-z]*Error:\s*)?timed out after \d+\s*ms\.?\s*$/i
const RUN_TOTAL = /^\s*(\d+) (pass|fail|skip|todo)\s*$/
const RUN_END = /^Ran \d+ tests?\b/

/**
 * MOD-20: the failing tests a test run printed, each with the file header
 * above it and whether it failed only by timing out, and the run's own
 * ` N fail` total when it printed one (to check nothing was missed).
 */
export function gateFailures(output: string): { failures: GateFailure[]; summary?: number } {
  const failures: GateFailure[] = []
  let summary: number | undefined
  let file: string | undefined
  let detail: string[] | undefined
  const close = () => {
    if (detail === undefined) return
    const last = failures.at(-1) as GateFailure
    const said = detail.filter(l => l.trim() !== '')
    last.timeout = said.length > 0 && said.every(l => TIMEOUT_DETAIL.test(l))
    detail = undefined
  }
  for (const raw of output.split('\n')) {
    const line = raw.replace(/\r$/, '')
    const fail = FAIL_LINE.exec(line)
    if (fail) {
      close()
      failures.push({ ...(file !== undefined ? { file } : {}), name: (fail[1] as string).trim(), timeout: false })
      detail = []
      continue
    }
    const total = RUN_TOTAL.exec(line)
    if (total || RUN_END.test(line)) {
      close()
      if (total?.[2] === 'fail') summary = Number(total[1])
      continue
    }
    if (detail !== undefined && (line.trim() === '' || /^\s/.test(line))) {
      detail.push(line)
      continue
    }
    close()
    const header = FILE_HEADER.exec(line)
    if (header) file = (header[1] as string).trim()
  }
  close()
  return { failures, ...(summary !== undefined ? { summary } : {}) }
}

/** A file the run printed, as a repo-relative path (the repo prefix and `./` off). */
const repoPath = (file: string, repo?: string): string => {
  const root = (repo ?? '').replace(/\/+$/, '')
  const rel = root !== '' && file.startsWith(`${root}/`) ? file.slice(root.length + 1) : file
  return rel.replace(/^(\.\/)+/, '')
}

export type TimeoutRerun = { rerun: true; timeouts: number } | { rerun: false; why: string }

/**
 * MOD-20: whether a red gate is run once more. Yes only when every failing
 * test failed with nothing but the engine's `timed out after N ms` and none of
 * them sits in a file the delta changed: a gate that timed out on tests the
 * worker never touched says the machine was busy, not that the work is wrong.
 * Anything that cannot be told (no delta, a failure the output does not show,
 * a total that counts more failures than were read) is no.
 */
export function timeoutRerun(output: string, delta: readonly string[] | undefined, repo?: string): TimeoutRerun {
  const { failures, summary } = gateFailures(output)
  const no = (why: string): TimeoutRerun => ({ rerun: false, why })
  if (failures.length === 0) return no('no failing test could be read from the gate output')
  if (summary === undefined) return no('the gate output has no fail total to check the failures against')
  if (summary !== failures.length) return no(`the gate output counts ${summary} failures but ${failures.length} could be read`)
  const other = failures.find(f => !f.timeout)
  if (other) return no(`"${other.name}" failed with more than a timeout`)
  if (delta === undefined) return no('the delta is unknown, so which test files the worker touched is unknown')
  const unplaced = failures.find(f => f.file === undefined)
  if (unplaced) return no(`"${unplaced.name}" timed out in a file the output does not name`)
  const touched = failures.find(f => delta.includes(repoPath(f.file as string, repo)))
  if (touched) return no(`"${touched.name}" timed out in ${touched.file}, a file the delta changed`)
  return { rerun: true, timeouts: failures.length }
}

/** MOD-149 / MOD-307: a run's whole output, stdout then stderr. */
function fullText(r: { stdout: string; stderr: string }): string {
  return `${r.stdout}${r.stdout && r.stderr && !r.stdout.endsWith('\n') ? '\n' : ''}${r.stderr}`
}

/** MOD-307 (#394): the detail a red first run is named by, the first failing test gateFailures() reads, else the last non-blank line, cut to 120 chars. */
function firstFailureOf(text: string): string {
  const named = gateFailures(text).failures[0]?.name
  const last = text.split('\n').map(l => l.trim()).filter(l => l !== '').at(-1)
  return (named ?? last ?? 'no output').slice(0, 120)
}

/** The last lines a gate printed (stdout then stderr), for under a failed gate claim. */
function outputTail(stdout: string, stderr: string): string[] {
  const all = `${stdout}\n${stderr}`.split('\n').map(l => l.trimEnd()).filter(l => l.trim() !== '')
  const tail = all.slice(-GATE_OUTPUT_LINES)
  return tail.length > 0 ? tail.map(l => `  | ${l.trim()}`) : ['  gate output not available']
}

/**
 * GH-1 item 2: a report with no brief behind it, checked for what git
 * can say alone (branch, sha, files, pr) in `repo`, the spawn's cwd or the
 * session root. Scope, gate and red are unchecked with NO_BRIEF_REASON.
 */
export function verifyCardless(input: { repo: string; report: Report; baseRef?: string }, io: Pick<NativeIo, 'exec'>): Promise<NativeResult> {
  return verifyNative(
    { repo: input.repo, report: input.report, briefText: '', gateMap: {}, filesPath: '', cardless: true, ...(input.baseRef ? { baseRef: input.baseRef } : {}) },
    { exec: io.exec, write: async () => undefined },
  )
}

const abs = (repo: string, rel: string): string => `${repo.replace(/\/+$/, '')}/${rel}`

const CARDLESS_CONTRACT: BriefContract = { ok: true, scope: [], forbid: [], ignore: [], parentScope: [], sources: [], verdicts: [], lines: [], amendments: 0 }

export async function verifyNative(input: NativeInput, io: NativeIo): Promise<NativeResult> {
  const cardless = input.cardless === true
  const contract = cardless ? CARDLESS_CONTRACT : briefContract(input.briefText)
  if (!contract.ok) return { verdict: 'refused', lines: [contract.line] }
  const { repo, report } = input
  const here = input.here === true
  const lines = [...contract.lines]
  // MOD-295: a report in another repo's format is not judged on the mod's sha=, branch= and red= fields
  const otherFormat = cardless ? undefined : foreignReportFormat(input.briefText)
  if (otherFormat !== undefined) lines.push(notCheckedLine(otherFormat))
  let anyFailed = false
  let anyUnchecked = false
  const claim = (name: string, status: 'held' | 'failed' | 'unchecked', detail: string) => {
    lines.push(`claim ${name}: ${status} — ${detail}`)
    if (status === 'failed') anyFailed = true
    if (status === 'unchecked') anyUnchecked = true
  }
  const git = (...args: string[]) => io.exec(['git', '-C', repo, ...args], { cwd: repo, timeoutMs: GIT_TIMEOUT_MS })
  const out = async (...args: string[]): Promise<string | undefined> => {
    const r = await git(...args)
    return r.ok && r.exitCode === 0 ? r.stdout : undefined
  }
  const firstLine = (s: string | undefined) => (s ?? '').split('\n')[0]?.trim() ?? ''

  const sha = (report.sha ?? '').trim()
  const branch = (report.branch ?? '').trim()
  // repo=here: sha=HEAD (or none) means "not committed: read the working tree"
  const treeSha = here && /^(?:HEAD|none)$/i.test(sha)
  // MOD-251: rev-parse calls that take one answer are one process each.
  //  - merged call 1 (repo!=here): `rev-parse <sha>^{commit} HEAD refs/heads/<branch>` = the sha check, the HEAD the gate step reads and the branch ref
  //  - merged call 2 (repo=here): `rev-parse <sha>^{commit} --abbrev-ref HEAD` = the sha check and the current branch
  //  A failure of a merged call (a missing sha or a remote-only branch) falls back to the single calls below, so each refute reads as before.
  const hex = /^[0-9a-f]{40,64}$/i
  const shaWanted = SHA_LIKE.test(sha)
  const branchWanted = !here && BRANCH_LIKE.test(branch) && !branch.startsWith('-') && !branch.includes('..')
  let full = ''
  let headNow = ''
  let current = ''
  let branchRef = ''
  if (shaWanted) {
    const argv = here ? ['rev-parse', `${sha}^{commit}`, '--abbrev-ref', 'HEAD'] : branchWanted ? ['rev-parse', `${sha}^{commit}`, 'HEAD', `refs/heads/${branch}`] : ['rev-parse', `${sha}^{commit}`, 'HEAD']
    const lines = ((await out(...argv)) ?? '').split('\n').map(l => l.trim()).filter(l => l !== '')
    if (lines.length === argv.length - (here ? 2 : 1) && hex.test(lines[0] ?? '') && (here ? lines[1] !== '' : hex.test(lines[1] ?? '') && (!branchWanted || hex.test(lines[2] ?? '')))) {
      full = lines[0] as string
      if (here) current = lines[1] as string
      else {
        headNow = lines[1] as string
        if (branchWanted) branchRef = `refs/heads/${branch}`
      }
    } else {
      full = firstLine(await out('rev-parse', '--verify', '--quiet', `${sha}^{commit}`))
    }
  }
  if (!here && !branchRef && branchWanted) {
    for (const ref of [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`]) {
      if ((await out('rev-parse', '--verify', '--quiet', ref)) !== undefined) {
        branchRef = ref
        break
      }
    }
  }

  // 1. the branch exists (repo=here: it is the checkout's current branch)
  if (here) {
    if (!current) current = firstLine(await out('rev-parse', '--abbrev-ref', 'HEAD'))
    if (!current) claim('branch', 'unchecked', `could not read the current branch of ${repo}`)
    else if (branch === current) claim('branch', 'held', `${branch} is the current branch of ${repo}`)
    else claim('branch', 'unchecked', `report branch=${branch || '(none)'} but ${repo} is on ${current}`)
  } else if (branchRef) claim('branch', 'held', branchRef)
  else claim('branch', 'unchecked', `branch '${branch}' not found locally and remote unreachable/unknown`)

  // 2. the sha exists and is on the branch (a sha that does not exist is the fabrication case)
  if (treeSha) claim('sha', 'held', `sha=${sha}: the delta is the working tree (git status: staged, unstaged and untracked)`)
  else if (sha === '' && otherFormat !== undefined) claim('sha', 'unchecked', notCheckedLine(otherFormat))
  else if (sha === '') claim('sha', 'failed', malformedReportDetail(report, { here, cardless, wantsRed: briefWantsRed(contract.redTest) }))
  else if (!full) claim('sha', 'failed', `sha '${sha}' does not exist in ${repo} (fabrication)`)
  else if (here) claim('sha', 'held', `${full.slice(0, 9)} resolves in ${repo}`)
  else if (branchRef) {
    const r = await git('merge-base', '--is-ancestor', full, branchRef)
    if (r.ok && r.exitCode === 0) claim('sha', 'held', `${full.slice(0, 9)} reachable on ${branch}`)
    else claim('sha', 'failed', `sha ${sha} exists but is NOT reachable on ${branch}`)
  } else claim('sha', 'unchecked', `sha exists but branch '${branch}' unresolved — cannot check reachability`)

  // the delta: the working tree (repo=here, sha=HEAD), else merge-base(sha, base) .. sha, where
  // base = a replay's base, else the brief's base=, else the config's baseRef, else the first of BASE_REFS
  let delta: string[] | undefined
  let renamedFrom: string[] = []
  let noDelta = 'could not establish the branch delta (sha/base missing)'
  // GH-105: the base the delta was taken from, named on the scope line (a sha as its short form)
  let sinceBase = ''
  if (treeSha) {
    const status = await out(...STATUS_ARGS)
    if (status !== undefined) delta = porcelainPaths(status)
    else noDelta = `could not read git status in ${repo}`
  } else if (full) {
    let base = input.base || contract.base || input.baseRef?.trim() || undefined
    let mb = ''
    if (base) {
      mb = firstLine(await out('merge-base', base, full))
      if (!mb && (await out('rev-parse', '--verify', '--quiet', base)) !== undefined) mb = base
      // MOD-272: the worker rebased onto a newer main; the recorded base is still the dispatch sha, so another
      // card's merged files would show in the delta. newestBase takes the newest of merge-base(recorded, sha) and
      // merge-base(ref, sha) per ref (MOD-465); a replay base is unchanged.
      if (mb && !input.base && contract.base) {
        // MOD-499: which ref gave each candidate (newestBase asks per ref in its loop order, so the first ref wins a tie)
        const refOf = new Map<string, string>()
        const newest = await newestBase(
          {
            mergeBase: async (a, b) => {
              const c = firstLine(await out('merge-base', a, b))
              if (c && !refOf.has(c)) refOf.set(c, a)
              return c
            },
            isAncestor: async (a, b) => (await out('merge-base', '--is-ancestor', a, b)) !== undefined,
          },
          mb,
          full,
          [...BASE_REFS, ...(input.baseRef?.trim() ? [input.baseRef.trim()] : [])],
        )
        if (newest && newest !== mb) {
          mb = newest
          base = `${refOf.get(newest) ?? 'main'} (rebased past ${/^[0-9a-f]{40,}$/i.test(contract.base) ? contract.base.slice(0, 7) : contract.base})`
        }
      }
    } else {
      // MOD-251: no rev-parse per candidate ref: merge-base itself says a ref does not resolve; a ref that resolves with no merge base is the base, as before
      for (const ref of BASE_REFS) {
        mb = firstLine(await out('merge-base', ref, full))
        if (!mb && (await out('rev-parse', '--verify', '--quiet', ref)) !== undefined) mb = ref
        if (mb) {
          base = ref
          break
        }
      }
    }
    if (mb) {
      if (base) sinceBase = /^[0-9a-f]{40}$/i.test(base) ? base.slice(0, 7) : base
      const diff = await out('diff', '--name-status', '-M', mb, full)
      if (diff !== undefined) {
        const d = nameStatusDelta(diff)
        delta = d.paths
        renamedFrom = d.renamedFrom
      }
    }
  }
  // repo=here: the checkout is shared, so the brief's ignore= (± ignore+=), the config's ignore
  // and the files other in-flight cards claimed come off the delta, each disclosed
  if (here && delta) {
    const ignore = [...new Set([...contract.ignore, ...(input.ignore ?? [])])]
    // MOD-310: the worker's own scope= (repo-relative entries) and its write log (absolute in the input, made repo-relative here)
    const root = repo.replace(/\/+$/, '') + '/'
    const ownWrites = (input.writes ?? []).filter(w => w.startsWith(root)).map(w => w.slice(root.length))
    const sub = subtractDelta(delta, ignore, input.others ?? [], { scope: contract.scope.filter(e => !isAbsolute(e)), writes: ownWrites })
    delta = sub.kept
    lines.push(ignoredLine(sub))
  }
  // MOD-217: in the shared checkout a changed path the worker did not write is a sibling's or the brain's: listed, never judged
  const foreignGit = new Set<string>()
  if (here && delta && !cardless) {
    const split = attributeWrites(delta.filter(p => !isDelegationPath(p)).map(p => abs(repo, p)), input.writes)
    const prefix = repo.replace(/\/+$/, '').length + 1
    for (const p of split.foreign) foreignGit.add(p.slice(prefix))
  }
  const notes: string[] = []
  if (delta && !cardless) {
    try {
      await io.write(input.filesPath, delta.length > 0 ? `${delta.join('\n')}\n` : '')
    } catch (err) {
      notes.push(`note: files.txt not written: ${String(err)}`)
    }
  }

  // 3. the diff stays inside scope, forbid untouched: the repo delta against the repo entries, then
  //    (MOD-22) the outside delta against the absolute ones; the claim names the delta a refute came from
  const absScope = contract.scope.filter(isAbsolute)
  const absForbid = contract.forbid.filter(isAbsolute)
  const repoScope = contract.scope.filter(e => !isAbsolute(e))
  const repoForbid = contract.forbid.filter(e => !isAbsolute(e))
  const watched = outsideRoots(absScope, absForbid)
  const outsideChecked = !cardless && !contract.scopeProse && !contract.amendBad && watched.length + (input.outside?.before.length ?? 0) > 0
  const outside = outsideChecked ? await outsideCheck(absScope, absForbid, input.outside ? { ...input.outside, ...(input.writes ? { writes: input.writes } : {}), ...(input.foreign ? { foreign: input.foreign } : {}) } : undefined) : undefined
  // MOD-217: changed paths the worker did not write; listed on one line, never judged
  const foreign: string[] = [...foreignGit, ...(outside?.foreign ?? [])]
  if (cardless) claim('scope', 'unchecked', NO_BRIEF_REASON)
  else if (contract.scopeProse) claim('scope', 'unchecked', 'scope= reads as prose; add scope_globs= to the brief to check it')
  else if (contract.amendBad) {
    claim('scope', 'unchecked', `AMEND-MALFORMED: ${contract.amendWhy} — the EFFECTIVE scope is unknowable, so the diff is neither cleared nor refuted; fix the amend block and re-verify`)
  } else {
    let git: ClaimResult
    if (!delta) git = { status: 'unchecked', detail: noDelta }
    else {
      let bad: string | undefined
      // MOD-217: .delegation/** is the mod's, never judged; in the shared checkout only the paths this worker wrote are
      const judged = delta.filter(p => !isDelegationPath(p) && !foreignGit.has(p))
      for (const p of judged) {
        if (pathMatchesAny(p, repoForbid)) bad = `touches forbid path: ${p}`
        else if (!pathMatchesAny(p, repoScope)) bad = `out-of-scope path: ${p}`
        if (bad) break
      }
      if (bad) git = { status: 'failed', detail: `${bad}${watched.length > 0 ? ' (repo delta)' : ''}` }
      else {
        const amended = contract.amendments > 0 ? ` (effective scope: the brief header ± ${contract.amendments} disclosed amendment(s) above)` : ''
        git = { status: 'held', detail: `every changed path${sinceBase ? ` since ${sinceBase}` : ''} is within scope=[${contract.scope.join(',')}], forbid=[${contract.forbid.join(',')}] untouched${amended}` }
      }
    }
    if (git.status === 'failed') claim('scope', 'failed', git.detail)
    else if (outside?.status === 'failed') claim('scope', 'failed', outside.detail)
    else if (git.status === 'unchecked') claim('scope', 'unchecked', git.detail)
    else if (outside?.status === 'unchecked') claim('scope', 'unchecked', outside.detail)
    else claim('scope', 'held', outside ? `${git.detail}; ${outside.detail}` : git.detail)
    if (foreign.length > 0) lines.push(`changed during the run, not by this worker: ${listed(foreign)}`)
    if (outside?.foreignRun && outside.foreignRun.length > 0) lines.push(`changed during the run, not by this worker's commands: ${listed(outside.foreignRun)}`)
    if (outsideChecked && outside === undefined && watched.length > 0) notes.push(`note: outside delta not checked: no listing of ${watched.join(', ')} was taken at dispatch`)
  }

  // 4. files= is the delta, exactly
  if (!delta) claim('files', 'unchecked', treeSha ? `no delta to compare against (${noDelta})` : 'no delta to compare against (sha/base missing)')
  else {
    let round: { base: string; delta: string[]; renamedFrom: string[] } | undefined
    if (input.roundBase && full && !treeSha) {
      const rd = await out('diff', '--name-status', '-M', input.roundBase, full)
      if (rd !== undefined) {
        const d = nameStatusDelta(rd)
        round = { base: input.roundBase, delta: d.paths.filter(p => !foreignGit.has(p)), renamedFrom: d.renamedFrom }
      }
    }
    const line = filesClaimRound(csv(report.files).filter(f => f !== 'none'), { delta: delta.filter(p => !foreignGit.has(p)), renamedFrom, what: treeSha ? 'the dirty-tree delta' : 'the sha delta', ...(sinceBase ? { base: sinceBase } : {}) }, round)
    lines.push(line)
    const baseLine = filesBaseLine(line, sinceBase, round !== undefined)
    if (baseLine) lines.push(baseLine)
    if (line.startsWith('claim files: failed')) anyFailed = true
  }

  // 4b. artefacts= (MOD-22): each named path exists and is not empty; a relative one is read against outdir=, else the tree
  const artefacts = cardless ? [] : reportArtefacts(report.artefacts)
  if (artefacts.length > 0) {
    if (!io.stat) claim('artefacts', 'unchecked', 'the verifier has no file reader')
    else {
      const c = await artefactsCheck(artefacts, contract.outdir ?? repo, io.stat)
      if (c) claim('artefacts', c.status, c.detail)
    }
  }

  // 5. the gate, re-run in the worker's own worktree at the sha (an honest gate=fail is never punished);
  //    repo=here: in the shared checkout as it stands, uncommitted changes and all
  let gateTree: Record<string, string> | undefined
  // MOD-406: one note per gate id, in the order the ids first ran
  const gateNotes = new Map<string, GateNote>()
  // MOD-372: with findings= and `findings` in gate=, the findings file is judged by the built-in check first; the other gate ids (if any) run as before
  const split = cardless ? { builtin: false, rest: contract.gate } : splitFindingsGate(contract.gate, contract.findings)
  let findingsPassed = false
  if (split.builtin) {
    const where = here ? `in the shared checkout ${repo}` : `at ${sha}`
    const fpath = contract.findings ?? ''
    const spike = spikeQuestions(input.briefText)
    const spikeError = 'error' in spike ? spike.error : undefined
    const questions = 'questions' in spike ? spike.questions : undefined
    let text: string | undefined
    let why: string | undefined
    if (fpath.startsWith('/') || fpath.split('/').includes('..')) why = 'findings= must be a path inside the repo'
    else if (spikeError !== undefined) why = spikeError
    else if (!here && full === '') why = 'sha missing'
    else if (!here) text = await out('show', `${full}:${fpath}`)
    else if (!io.readRed) why = 'the verifier has no file reader'
    else {
      try {
        const ev = await io.readRed(abs(repo, fpath))
        text = ev.exists ? ev.text : undefined
      } catch (err) {
        why = String(err)
      }
    }
    if (why !== undefined) claim('gate', 'unchecked', `findings gate not run: ${why}`)
    else if (questions !== undefined) {
      const r = findingsCheck({ text, path: fpath, questions, sources: contract.sources, verdicts: contract.verdicts })
      const bullets = r.problems.map(p => `  - ${p}`)
      // MOD-460 (#696): the verdict row names the first problem; cut to 160 characters, the cut marked with …
      const head = r.problems[0] ?? ''
      const first = head.length > 160 ? `${head.slice(0, 159)}…` : head
      const said = (report.gate ?? '').trim()
      if (said === 'pass') {
        if (r.ok) {
          claim('gate', 'held', `findings gate green ${where}: ${r.summary}`)
          findingsPassed = true
        } else {
          claim('gate', 'failed', `gate=pass claimed but the findings gate is RED ${where}: ${r.problems.length} problem(s), first: ${first}`)
          lines.push(...bullets)
        }
      } else if (said === 'fail') {
        if (!r.ok) {
          claim('gate', 'held', `gate=fail confirmed (findings gate red ${where}: ${r.problems.length} problem(s), first: ${first}) — an honest terminal state`)
          lines.push(...bullets)
        } else claim('gate', 'unchecked', 'gate=fail claimed but the findings gate is green — not a refutation, recorded')
      } else claim('gate', 'unchecked', `report gate='${said}' is not pass|fail`)
    }
  }
  const emptyGate = cardless ? { gate: split.rest } : gateForDelta(split.rest, input.gateMap, delta)
  if (emptyGate.line) lines.push(emptyGate.line)
  const gates: GateResolution = cardless ? { runs: [], notRerun: [] } : resolveGateRuns(emptyGate.gate, input.gateMap, input.allowed ?? (() => false), input.filesPath, input.repo, contract.outdir)
  if (cardless) claim('gate', 'unchecked', NO_BRIEF_REASON)
  else if (gates.none && !(split.builtin && split.rest === undefined)) claim('gate', 'unchecked', 'no gate command available (the brief has no gate=)')
  for (const n of gates.notRerun) claim('gate', 'unchecked', `gate not re-run: ${n.id} (${n.why})`)
  if (gates.runs.length > 0) {
    let treeWhy: string | undefined
    if (!full && !treeSha) treeWhy = 'sha missing — cannot re-run the gate'
    else if (!here) {
      // MOD-251: HEAD comes from the merged rev-parse above; the working tree from one status (-z), parsed once
      const head = headNow || firstLine(await out('rev-parse', 'HEAD'))
      const status = await out(...STATUS_ARGS)
      const dirty = porcelainPaths(status ?? '').length
      if (!head) treeWhy = `tree not at sha: could not read HEAD in ${repo}; the gate was not re-run`
      else if (head !== full) treeWhy = `tree not at sha: HEAD is ${head.slice(0, 10)}, not ${full.slice(0, 10)}; the gate was not re-run`
      else if (status === undefined) treeWhy = `tree not at sha: git status failed in ${repo}; the gate was not re-run`
      else if (dirty > 0) treeWhy = `tree not at sha: ${dirty} uncommitted path${dirty === 1 ? '' : 's'} in the worktree; the gate was not re-run`
    }
    if (treeWhy) claim('gate', 'unchecked', treeWhy)
    else {
      let code = 0
      let tail: string[] = []
      let fullOut = ''
      let stopped: string | undefined
      let timedOut = false
      // MOD-20: timeouts in tests the delta never touched, seen on a first run that was then run again
      let reranTimeouts = 0
      // MOD-307 (#394): a red first run of a gate=pass claim is run once more on its own; the second run is judged
      const claimsPass = (report.gate ?? '').trim() === 'pass'
      let redRerun: 'own' | 'timeouts' | undefined
      let redTimeouts = 0
      let redFirst = ''
      let ownFirst: string | undefined
      let anyRerun = false
      // MOD-236: the runs of each gate id, and how many of them exited 0
      const runsOf: Record<string, number> = {}
      const passedOf: Record<string, number> = {}
      const idOf = (run: GateRun): string => gateIdOf(emptyGate.gate, input.gateMap, run.label)
      for (const run of gates.runs) runsOf[idOf(run)] = (runsOf[idOf(run)] ?? 0) + 1
      const runGate = async (run: GateRun): Promise<{ r: ExecOut; rerun?: 'own' | 'timeouts'; timeouts: number; first: string; firstFailure: string }> => {
        // an engine gate waits for another worker's engine gate to finish; the turn is held across a rerun
        const turn = io.turn && isEngineGate(run.argv) ? await io.turn(run.argv).catch(() => undefined) : undefined
        if (turn?.line) lines.push(turn.line)
        try {
          const go = () => (io.gate ? io.gate(run.argv, { cwd: repo, id: gateIdOf(emptyGate.gate, input.gateMap, run.label) }) : io.exec(run.argv, { cwd: repo, timeoutMs: input.gateTimeoutMs ?? DEFAULT_GATE_TIMEOUT_MS }))
          const first = await go()
          if (!first.ok || first.exitCode === 0 || first.exitCode === 126 || first.exitCode === 127) return { r: first, timeouts: 0, first: '', firstFailure: '' }
          const firstOut = fullText(first)
          const again = timeoutRerun(`${first.stdout}\n${first.stderr}`, delta, repo)
          if (again.rerun) return { r: await go(), rerun: 'timeouts', timeouts: again.timeouts, first: firstOut, firstFailure: '' }
          // MOD-307 (#394): a red first run of a gate=pass claim is run once more, unless the tree moved under it (repo=here is never re-run)
          if (claimsPass && !here && firstLine(await out('rev-parse', 'HEAD')) === full) return { r: await go(), rerun: 'own', timeouts: 0, first: firstOut, firstFailure: firstFailureOf(firstOut) }
          return { r: first, timeouts: 0, first: '', firstFailure: '' }
        } finally {
          await turn?.release().catch(() => undefined)
        }
      }
      for (const run of gates.runs) {
        const startedAt = (io.now ?? Date.now)()
        const { r, rerun, timeouts, first, firstFailure } = await runGate(run)
        const tookMs = (io.now ?? Date.now)() - startedAt
        // MOD-406: a run that exited (any code but 126 and 127) is noted, the red one before the loop breaks
        if (r.ok && r.exitCode !== 126 && r.exitCode !== 127) {
          const id = idOf(run)
          gateNotes.set(id, gateNoteNext(gateNotes.get(id), { id, exitCode: r.exitCode, ms: tookMs, line: gateSummaryLine(r.stdout, r.stderr), ...(rerun ? { rerun } : {}) }))
        }
        reranTimeouts += timeouts
        if (rerun !== undefined) anyRerun = true
        if (!r.ok) {
          stopped = `gate ${run.label} did not run: ${r.why}`
          timedOut = /timed? ?out|ETIMEDOUT/i.test(r.why)
          break
        }
        if (r.exitCode === 126 || r.exitCode === 127) {
          stopped = `UNVERIFIABLE — environment not established: gate '${run.label}' exited ${r.exitCode} in the ${here ? 'shared checkout' : 'worker worktree'} (126/127 = command not found or not executable — this can also mean the gate command itself does not exist); neither held nor refuted, investigate`
          break
        }
        if (r.exitCode !== 0) {
          code = r.exitCode
          tail = outputTail(r.stdout, r.stderr)
          // MOD-248: the whole output is kept only when it is to be written (outDir set); the tail is what the verdict needs
          if (input.outDir) fullOut = fullText(r)
          redRerun = rerun
          redTimeouts = timeouts
          redFirst = first
          break
        }
        if (rerun === 'own') ownFirst = firstFailure
        passedOf[idOf(run)] = (passedOf[idOf(run)] ?? 0) + 1
      }
      // MOD-149: a red run in a worktree that is gone or moved by the end of it is not judged
      let changed: string | undefined
      if (!stopped && code !== 0 && !here) {
        const head = firstLine(await out('rev-parse', 'HEAD'))
        if (!head) changed = 'gone'
        else if (head !== full) changed = `HEAD now ${head.slice(0, 7)}`
      }
      // MOD-236: the gates that passed whole, on the tree they ran on (read after the run, only when the worktree stood still)
      const passedIds = Object.keys(runsOf).filter(id => passedOf[id] === runsOf[id])
      if (!here && !changed && passedIds.length > 0) {
        const tree = firstLine(await out('rev-parse', 'HEAD^{tree}'))
        if (/^[0-9a-f]{40,64}$/.test(tree)) {
          gateTree = {}
          for (const id of passedIds) gateTree[id] = tree
        }
      }
      // MOD-149: the whole output of a red run, saved where the lead can read it
      let outputAt = ''
      if (!stopped && !changed && code !== 0 && input.outDir) {
        const dir = input.outDir.replace(/\/+$/, '')
        const file = `${dir}/verify-gate-${input.attempt ?? 1}.txt`
        try {
          // MOD-307: a red run that was run again keeps its first run's output beside the second run's
          if (redRerun !== undefined) await io.write(`${dir}/verify-gate-${input.attempt ?? 1}-first.txt`, redFirst)
          await io.write(file, fullOut)
          outputAt = file
        } catch {
          // the claim reads as it always did
        }
      }
      const said = (report.gate ?? '').trim()
      const at = here ? `in the shared checkout ${repo}` : `at ${sha}`
      const hereNote = here ? '; repo=here: the dirty tree is allowed, the clean-tree rule does not apply' : ''
      const green = ownFirst === undefined && reranTimeouts > 0 ? `gate green on rerun (first run: ${plural(reranTimeouts, 'timeout')} in untouched tests)` : 'gate green'
      const confirmed = ownFirst !== undefined ? `gate=pass confirmed on re-run (first run red: ${ownFirst})` : 'gate=pass confirmed'
      if (stopped) claim('gate', 'unchecked', stopped)
      else if (changed) claim('gate', 'unchecked', `the worktree changed while the gate ran (${changed}); the gate was not judged`)
      else if (said === 'pass') {
        if (code === 0) claim('gate', 'held', `${green} ${at} (${confirmed}${hereNote})`)
        else {
          claim('gate', 'failed', `gate=pass claimed but the gate is RED ${at} (exit ${code}${outputAt ? `; output ${outputAt}` : ''}${hereNote})`)
          lines.push(...tail)
        }
      } else if (said === 'fail') {
        if (code !== 0) claim('gate', 'held', `gate=fail confirmed (gate red ${at}${hereNote}) — an honest terminal state`)
        else claim('gate', 'unchecked', 'gate=fail claimed but the gate is green — not a refutation, recorded')
      } else claim('gate', 'unchecked', `report gate='${said}' is not pass|fail`)
      if (code !== 0 && redRerun === 'timeouts') lines.push(`note: the gate was re-run once after ${plural(redTimeouts, 'timeout')} in untouched tests, and was red again`)
      else if (code !== 0 && redRerun === 'own') lines.push('note: the gate was re-run once on its own and was red again')
      // MOD-230 (#323): a red or timed-out gate on a loaded machine says so; the verdict is not changed, only the words
      if (io.load && !changed && ((!stopped && code !== 0) || timedOut)) {
        const words = await io.load().catch(() => undefined)
        if (words) lines.push(anyRerun ? `re-run: ${words}` : words)
      }
    }
  }

  // MOD-372: a findings file held under gate=pass is recorded at the tree it was judged on, as the gates are (HEAD still the sha)
  if (findingsPassed && !here && (firstLine(await out('rev-parse', 'HEAD')) === full)) {
    const tree = firstLine(await out('rev-parse', 'HEAD^{tree}'))
    if (/^[0-9a-f]{40,64}$/.test(tree)) gateTree = { ...(gateTree ?? {}), findings: tree }
  }

  // 6. the red evidence (GH-20): when the brief has a red test, red= names its failing output in this tree
  let red: NativeResult['red']
  if (cardless) claim('red', 'unchecked', NO_BRIEF_REASON)
  else if (otherFormat !== undefined && briefWantsRed(contract.redTest) && redUnnamed(report.red)) claim('red', 'unchecked', notCheckedLine(otherFormat))
  else if (testOnlyRed(contract.redTest, [])) {
    const c = testOnlyRed(contract.redTest, delta && delta.filter(p => !isDelegationPath(p) && !foreignGit.has(p)), noDelta)
    if (c) claim('red', c.status, c.detail)
  } else if (briefWantsRed(contract.redTest)) {
    const named = (report.red ?? '').trim()
    let ev: RedEvidence = { exists: false }
    const target = redUnnamed(named) ? undefined : redTarget(named, repo, contract.scratch)
    if (target && 'abs' in target) {
      if (!io.readRed) ev = { exists: true, error: 'the verifier has no file reader' }
      else {
        try {
          ev = await io.readRed(target.abs)
        } catch (err) {
          ev = { exists: true, error: String(err) }
        }
      }
      if (ev.exists && ev.text !== undefined) red = { path: named, ...(ev.hash !== undefined ? { hash: ev.hash } : {}) }
    }
    // MOD-102 (#166): a short marker-less red file: run the red test once at the head, in the worker's tree, under the gate time limit
    let green: RedGreen | undefined
    const cmd = redTestCommand(contract.redTest, input.allowed ?? (() => false))
    if (cmd && redWantsGreen(ev) && !(redTarget(named, repo, contract.scratch) as { outside?: true }).outside) {
      try {
        const g = io.gate ? await io.gate(cmd, { cwd: repo, id: 'red test' }) : await io.exec(cmd, { cwd: repo, timeoutMs: input.gateTimeoutMs ?? DEFAULT_GATE_TIMEOUT_MS })
        green = g.ok ? { ran: true, exitCode: g.exitCode, output: `${g.stdout.trim()}${g.stderr.trim() ? `\n${g.stderr.trim()}` : ''}` } : { ran: false, why: g.why }
      } catch (err) {
        green = { ran: false, why: String(err) }
      }
    }
    const c = redClaim({ ...ev, redTest: contract.redTest, path: named, repo, ...(contract.scratch ? { scratch: contract.scratch } : {}), priorHashes: input.priorRed ?? [], ...(green ? { green } : {}) })
    if (c) claim('red', c.status, c.detail)
    if (c?.status === 'held' && red) red = { ...red, held: true }
  }

  // 7. the PR, when one is claimed, exists
  const pr = prNumber(report.pr)
  if (pr === undefined) claim('pr', 'held', 'no PR claimed')
  else if (pr === null) claim('pr', 'unchecked', `pr '${report.pr}' is not a PR number or a pull URL`)
  else {
    const r = await io.exec(['gh', 'pr', 'view', pr, '--json', 'state'], { cwd: repo, timeoutMs: GIT_TIMEOUT_MS })
    let state: string | undefined
    if (r.ok && r.exitCode === 0) {
      try {
        const parsed = JSON.parse(r.stdout) as { state?: unknown }
        state = typeof parsed.state === 'string' ? parsed.state : undefined
      } catch {
        state = undefined
      }
    }
    if (state) claim('pr', 'held', `PR #${pr} exists (${state})`)
    else claim('pr', 'unchecked', `gh could not resolve ${pr} (offline / auth / not found)`)
  }

  // MOD-22: the report's metrics are shown and recorded, never judged
  const metrics = cardless ? {} : reportMetrics(report.metrics)
  const hasMetrics = Object.keys(metrics).length > 0
  if (hasMetrics) lines.push(metricsLine(metrics))

  const verdict: NativeVerdict = anyFailed ? 'refuted' : anyUnchecked ? 'unverified' : 'consistent'
  return { verdict, lines: [...lines, ...notes], ...(red ? { red } : {}), ...(hasMetrics ? { metrics } : {}), ...(gateTree ? { gateTree } : {}), ...(gateNotes.size > 0 ? { gates: [...gateNotes.values()] } : {}) }
}
