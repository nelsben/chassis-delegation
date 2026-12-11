// MOD-650: the verify run of a hand-back: runVerify and its helpers (the no-repo path, the amend protocol, the base-path read, the patch id,
// the worktree lock, the live-process and machine-load notes, the red and artefact reads), with PATCH_MAX and GATE_TAIL_LINES, which only they
// read. The helpers that stay in hooks/register.ts (they read or write that file's own state, or are shared with other code) come in as one
// parameter, `d`, built there bound to the engine interface for each call; `d.cfg()` reads the live config (it is reassigned during a session,
// so it is never copied). The gate-tail map stays in that file: it is written only through `d.addGateTail` and `d.dropGateTail`. This file
// takes the engine interface as a parameter and passes it on; it stores none, assigns none of that file's module variables and holds no
// module state, so it imports nothing from hooks/register.ts. Commands run through `d.run`, so every argv still passes the refusal check there.
import type { AllowConfig } from './allow'
import { checkArgv, isSha, LOCK_REASON } from './allow'
import { parsePatchIdLine, priorRedHashes, roundBase, taskLabel, type AttemptRecord, type Lane } from './attempts'
import {
  amendNeedsApproval,
  amendScopePaths,
  appendAmends,
  briefHash,
  effectiveList,
  extractAmendBlocks,
  grantedPaths,
  parseAmends,
  parseHeader,
  parseReport,
  parentScopeOf,
  scopeAmendHeld,
  amendInsideForbidLine,
  amendScopeInsideForbid,
  type Amend,
  type BriefHeader,
} from './brief'
import { cardDirPath } from './dispatch'
import { debug, exists, isEnoent, now, okOut, readText, sha256Hex, storeGet } from './hosthelp'
import { isEngineGate, resolveGateRuns } from './gates'
import { gateIdOf, type GateNote } from './gaterun'
import { liveInWorktree, liveProcessLine } from './liveproc'
import { isLoaded, loadedWords, NPROC_ARGV, parseProcLoad, parseSysctlLoad, PROC_LOADAVG, SYSCTL_LOAD_ARGV, type LoadReading } from './load'
import {
  artefactsCheck,
  globList,
  globRoot,
  isAbsolute,
  isNotWorkTree,
  noRepoVerdict,
  outsideCheck,
  outsideRoots,
  reportArtefacts,
  reportFiles,
  reportMetrics,
  scopeCheck,
  workTreeArgv,
  type ArtefactStat,
} from './norepo'
import { outsideFor, type OutsideDeps } from './outside'
import { PATCH_ARGS } from './retireprobe'
import { ignoreWithCards, isGitRef } from './repoconfig'
import { K } from './regconst'
import type { Config, Host, RunOut, SpawnRecord, Target, TaskRef } from './regtypes'
import { listed } from './verdicttext'
import {
  amendApprovalLine,
  amendedLine,
  amendHeldLine,
  amendMalformedLine,
  amendPendingLine,
  filesPathFor,
  scratchFor,
  type Verdict,
} from './verify'
import { BASE_REFS, briefContract, newestBase, verifyNative, type RedEvidence } from './verify-native'

export const PATCH_MAX = 2_000_000
export const GATE_TAIL_LINES = 8

export type VerifyResult = { verdict: Verdict; lines: string[]; patchId?: string; live?: string; noRepo?: boolean; red?: string; redHash?: string; redHeld?: true; metrics?: Record<string, string>; gateTree?: Record<string, string>; gates?: GateNote[] }

/** The helpers of hooks/register.ts that the verify run calls and that must stay there; each is already bound to the engine interface. */
export type VerifyRunDeps = {
  run: (argv: string[], init?: { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number }) => Promise<RunOut>
  allowCfg: () => AllowConfig
  adoptRepo: (task: string, header: BriefHeader | undefined) => Promise<Target | undefined>
  appendLedger: (row: Record<string, unknown>) => Promise<unknown>
  bothLines: (agentId: string | undefined) => Promise<string[]>
  gateTimeoutMs: () => number
  inFlightHere: (root: string, except: string) => Promise<{ label: string; scope: string[]; files: string[] }[]>
  laneOf: (s: { replay?: boolean; base?: string }) => Lane | undefined
  loadAttempts: (ref: TaskRef) => Promise<AttemptRecord[]>
  loadRepoConfig: () => Promise<void>
  outsideDeps: () => OutsideDeps
  sessionIdOf: () => Promise<string>
  spawnGate: (argv: string[], init?: { cwd?: string; progress?: { key: string; id: string } }) => Promise<RunOut>
  takeEngineTurn: (label: string, progressKey?: string) => Promise<{ line?: string; gaveUp?: true; release: () => Promise<void> }>
  unlockWorktree: (repo: string, worktree: string) => Promise<void>
  workerRepo: (spawn: Pick<SpawnRecord, 'cwd' | 'task' | 'replay'>, headerRepo: string | undefined, root: string) => Promise<string>
  /** The one `gateTails.delete(key)`. */
  dropGateTail: (key: string) => void
  /** Exactly `setBounded(gateTails, key, [...(gateTails.get(key) ?? []), ...lines], MAP_CAPS.gateTails)`. */
  addGateTail: (key: string, lines: string[]) => void
  /** The live config, read at the time of the call (loadRepoConfig reassigns it). */
  cfg: () => Config
}
/** The red evidence at `path` (GH-20), read through `$.fs` as bytes: its size, its text, its sha-256. */
export async function readRed($: Host, path: string): Promise<RedEvidence> {
  let base64: string
  try {
    base64 = (await $.fs.read(path, { as: 'bytes' })).base64
  } catch (err) {
    return (await exists($, path)) ? { exists: true, error: String(err) } : { exists: false }
  }
  const bin = atob(base64)
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0))
  const hash = await sha256Hex(bytes)
  return { exists: true, bytes: bytes.length, text: new TextDecoder().decode(bytes), ...(hash !== undefined ? { hash } : {}) }
}

/** What is at an artefact path: missing, or its size (a folder: its entry count). */
export async function statArtefact($: Host, path: string): Promise<ArtefactStat> {
  try {
    const st = await $.fs.stat(path)
    if (st.kind === 'dir') return { exists: true, size: (await $.fs.list(path)).length, isDir: true }
    return { exists: true, size: st.size }
  } catch (err) {
    return isEnoent(err) ? { exists: false } : { exists: false, error: String(err).slice(0, 160) }
  }
}

/** MOD-152: lock the worker's worktree for the verify; true only when this call's lock took. A failure is debug, never a stop. */
export async function lockWorktree($: Host, d: VerifyRunDeps, repo: string, worktree: string): Promise<boolean> {
  const r = await d.run(['git', '-C', repo, 'worktree', 'lock', '--reason', LOCK_REASON, worktree], { cwd: repo, timeoutMs: 15000 })
  if (r.ok && r.exitCode === 0) return true
  debug($, `worktree lock ${worktree} not taken: ${r.ok ? `exit ${r.exitCode} ${r.stderr.trim()}` : r.why}`)
  return false
}

/**
 * MOD-230 (#323): the machine's 1-minute load and core count. macOS runs `sysctl -n vm.loadavg hw.ncpu`; Linux (where
 * that fails) reads /proc/loadavg and runs `nproc` (both argvs are exact entries of the allowlist). Fails open: any error, refusal or
 * unparsable text is nothing.
 */
export async function readMachineLoad($: Host, d: VerifyRunDeps): Promise<LoadReading | undefined> {
  try {
    const r = await d.run([...SYSCTL_LOAD_ARGV], { timeoutMs: 5000 })
    if (r.ok && r.exitCode === 0) {
      const mac = parseSysctlLoad(r.stdout)
      if (mac) return mac
    }
    // not macOS (or sysctl cannot say): Linux
    let proc: string
    try {
      proc = await $.fs.read(PROC_LOADAVG)
    } catch {
      return undefined
    }
    const n = await d.run([...NPROC_ARGV], { timeoutMs: 5000 })
    return n.ok && n.exitCode === 0 ? parseProcLoad(proc, n.stdout) : undefined
  } catch {
    return undefined
  }
}

/** MOD-230: the loaded-machine words when the machine is loaded now, else nothing. */
export async function loadedWordsNow($: Host, d: VerifyRunDeps, id: string): Promise<string | undefined> {
  const reading = await readMachineLoad($, d)
  return isLoaded(reading) ? loadedWords(reading, id) : undefined
}

/** MOD-317: the live processes that name the worktree at hand-back, as the verdict's note; a failed or refused read is one debug line and no note. */
export async function liveNote($: Host, d: VerifyRunDeps, root: string, worktree: string): Promise<string | undefined> {
  try {
    const out = okOut(await d.run(['ps', '-axo', 'pid=,command='], { cwd: root, timeoutMs: 10000 }))
    if (out === undefined) {
      debug($, `live processes: no ps read for ${worktree}`)
      return undefined
    }
    return liveProcessLine(liveInWorktree(out, worktree))
  } catch (err) {
    debug($, `live processes: ps read failed for ${worktree}: ${String(err)}`)
    return undefined
  }
}

/** MOD-534: the stable patch id of one commit, or undefined (one debug line) when the patch or `git patch-id --stable` gives no answer: it never changes a verdict. */
export async function patchIdOf($: Host, d: VerifyRunDeps, repo: string, sha: string): Promise<string | undefined> {
  try {
    const patch = await d.run(['git', '-C', repo, 'log', '-1', '--no-merges', ...PATCH_ARGS, sha, '--'], { cwd: repo, timeoutMs: 10000 })
    if (!patch.ok || patch.exitCode !== 0 || patch.stdout.trim() === '' || patch.stdout.length > PATCH_MAX) return void debug($, `patch id of ${sha}: no patch read (${patch.ok ? `exit ${patch.exitCode}, ${patch.stdout.length} chars` : patch.why})`)
    const id = await d.run(['git', '-C', repo, 'patch-id', '--stable'], { cwd: repo, stdin: patch.stdout, timeoutMs: 10000 })
    const got = id.ok && id.exitCode === 0 ? parsePatchIdLine(id.stdout.split('\n')[0] ?? '') : undefined
    return got?.patchId ?? void debug($, `patch id of ${sha}: patch-id gave no id (${id.ok ? `exit ${id.exitCode}` : id.why})`)
  } catch (err) {
    debug($, `patch id of ${sha}: ${String(err)}`)
    return undefined
  }
}

/**
 * MOD-170: for each path, whether it exists at the brief's base ('exists'), not ('new'), or git could not
 * say ('error'; a hold). Read-only git in the worker's tree: `rev-parse --verify --quiet <base>:<path>`,
 * the base being merge-base(base, the reported sha) so a moving base does not count a later file.
 */
export async function pathsAtBase($: Host, d: VerifyRunDeps, spawn: SpawnRecord, briefText: string, sha: string | undefined, paths: readonly string[]): Promise<Map<string, 'new' | 'exists' | 'error'>> {
  const out = new Map<string, 'new' | 'exists' | 'error'>()
  const fail = () => {
    for (const p of paths) out.set(p, 'error')
    return out
  }
  if (paths.length === 0) return out
  try {
    const header = parseHeader(briefText)
    if (header?.repo === 'none') return fail()
    const root = await $.session.root()
    const other = await d.adoptRepo(spawn.task, header)
    const repo = header?.repo === 'here' ? root : await d.workerRepo(spawn, header?.repo, root)
    const git = async (...args: string[]) => {
      const r = await d.run(['git', '-C', repo, ...args], { cwd: root, timeoutMs: 15000 })
      return r.ok ? r : undefined
    }
    const briefBase = (header?.fields.base ?? '').trim()
    let base = (spawn.replay && spawn.base ? spawn.base : '') || (briefBase && isGitRef(briefBase) ? briefBase : '') || (other ? other.baseRef : d.cfg().baseRef) || ''
    if (!base) {
      for (const ref of BASE_REFS) {
        const r = await git('rev-parse', '--verify', '--quiet', ref)
        if (r && r.exitCode === 0) {
          base = ref
          break
        }
      }
    }
    if (!base) return fail()
    let at = base
    if (sha) {
      const mb = await git('merge-base', base, sha)
      const first = mb && mb.exitCode === 0 ? (mb.stdout.split('\n')[0] ?? '').trim() : ''
      if (first) at = first
      // MOD-465: the worker may have rebased past another card's merge, so a file that card added is not new. Only
      // the brief's own base= moves this way: a replay base is fixed on purpose, baseRef and BASE_REFS move with main.
      const fromBrief = !(spawn.replay && spawn.base) && !!briefBase && isGitRef(briefBase)
      if (first && fromBrief) {
        const otherRef = (other ? other.baseRef : d.cfg().baseRef) ?? ''
        const refs = [...BASE_REFS, ...(otherRef.trim() ? [otherRef.trim()] : [])]
        at = await newestBase(
          {
            mergeBase: async (a, b) => {
              const r = await git('merge-base', a, b)
              return r && r.exitCode === 0 ? (r.stdout.split('\n')[0] ?? '').trim() : ''
            },
            isAncestor: async (a, b) => (await git('merge-base', '--is-ancestor', a, b))?.exitCode === 0,
          },
          at,
          sha,
          refs,
        )
      }
    }
    for (const p of paths) {
      const r = await git('rev-parse', '--verify', '--quiet', `${at}:${p}`)
      out.set(p, !r ? 'error' : r.exitCode === 0 ? 'exists' : r.exitCode === 1 ? 'new' : 'error')
    }
    return out
  } catch {
    return fail()
  }
}

/**
 * The amend protocol: a worker's `[[amend v=1 …]]` blocks are appended to its
 * brief (append-only, in order, a block already there skipped) before the
 * verifier reads it, which then applies and discloses them. Only blocks of
 * `scope+=` / `forbid+=` go in on the worker's word; one carrying `scope-=` or
 * `forbid-=` is listed for approval and verify runs without it. Returns the
 * row's lines: `amended: …` per block appended, `amend needs approval: …` per
 * block held back, or with applyAmends off every new block and how to accept
 * it. The brief header is never rewritten.
 */
export async function applyHandbackAmends($: Host, d: VerifyRunDeps, briefPath: string, briefText: string, text: string, spawn: SpawnRecord, sha: string | undefined): Promise<string[]> {
  const found = extractAmendBlocks(text)
  const lines = found.malformed.map(amendMalformedLine)
  if (found.amends.length === 0) return lines
  // `fresh`: the blocks the brief does not hold yet, in hand-back order.
  const hdr0 = parseHeader(briefText)
  const grantedScope = effectiveList(hdr0?.fields.scope ?? hdr0?.fields.scope_globs ?? '', parseAmends(briefText).amends, 'scope').split(',').filter(Boolean)
  // MOD-293: a block asking only for paths the brain already granted (they are in the header's scope) needs nothing
  const alreadyGranted = found.amends.flatMap(a => {
    const paths = appendAmends(briefText, [a.block]).added.length > 0 ? grantedPaths(a, grantedScope) : undefined
    return paths ? [{ a, paths }] : []
  })
  lines.push(...alreadyGranted.flatMap(g => g.paths.map(p => `amend granted: ${p} already in scope`)))
  const fresh = found.amends.filter(a => appendAmends(briefText, [a.block]).added.length > 0 && !alreadyGranted.some(g => g.a === a))
  if (fresh.length === 0) return lines
  if (!d.cfg().applyAmends) return [...lines, ...fresh.map(a => amendPendingLine(a, briefPath))]
  // the effective forbid: the brief as it stands, so a forbid-= it already holds lifts the guard
  const hdr = parseHeader(briefText)
  const forbidNow = effectiveList(hdr?.fields.forbid ?? hdr?.fields.forbid_globs ?? '', parseAmends(briefText).amends, 'forbid')
  // a block's own forbid-= counts: it is held for that anyway, with its own line
  const forbidOf = (a: Amend) => effectiveList(forbidNow, [a], 'forbid').split(',').filter(Boolean)
  const needs = (a: Amend) => amendNeedsApproval(a, forbidOf(a))
  const held = fresh.filter(needs)
  // MOD-170: scopeAmends decides the rest; a block held by it is listed with how to accept it, and not appended
  const rest = fresh.filter(a => !needs(a))
  const mode = d.cfg().scopeAmends
  const scopeNow = effectiveList(hdr?.fields.scope ?? hdr?.fields.scope_globs ?? '', parseAmends(briefText).amends, 'scope').split(',').filter(Boolean)
  const baseState = mode === 'new-files' ? await pathsAtBase($, d, spawn, briefText, sha, [...new Set(rest.flatMap(amendScopePaths))]) : new Map<string, 'new' | 'exists' | 'error'>()
  const byMode = rest.filter(a => scopeAmendHeld(a, mode, scopeNow, baseState, parentScopeOf(briefText)))
  const apply = rest.filter(a => !byMode.includes(a))
  const heldLines = [
    ...held.flatMap(a => {
      const inside = amendScopeInsideForbid(a, forbidOf(a))
      const removes = a.ops.some(op => /^(scope|forbid)-=/.test(op))
      return [...(removes || inside.length === 0 ? [amendApprovalLine(a, briefPath)] : []), ...inside.map(amendInsideForbidLine)]
    }),
    ...byMode.map(a => amendHeldLine(a, mode, briefPath, sha ?? '<sha>')),
  ]
  if (apply.length === 0) return [...lines, ...heldLines]
  const appended = appendAmends(briefText, apply.map(a => a.block)).text
  try {
    await $.fs.write(briefPath, appended)
  } catch (err) {
    return [...lines, `note: amend not appended to ${briefPath}: ${String(err)}; checked against the brief as it was`, ...heldLines]
  }
  // MOD-308 (#395): the brief version this attempt is judged against, written right after the append
  await d.appendLedger({ kind: 'amend', task: spawn.task, subtask: spawn.subtask, attempt: spawn.attempt, briefHash: briefHash(appended), tokens: apply.flatMap(a => a.ops).join(' '), source: 'worker', at: await now($), sessionId: await d.sessionIdOf() })
  return [...lines, ...apply.map(amendedLine), ...heldLines]
}

/**
 * Part 3A: a brief with `repo=none` (or a repo that is not a git work tree).
 * No branch, sha or diff to read: every `files=` path must exist under the
 * first scope root and lie in scope; the gate (map id, or a bare allowlisted
 * command such as `claude plugin validate <folder>`) must exit 0.
 */
export async function verifyNoRepo($: Host, d: VerifyRunDeps, briefText: string, report: ReturnType<typeof parseReport>, filesPath: string, amendLines: string[], root: string, task?: string, repo?: string, writes?: readonly string[], foreignLog?: readonly string[]): Promise<VerifyResult> {
  const contract = briefContract(briefText)
  if (!contract.ok) return { verdict: 'refused', lines: [...amendLines, contract.line], noRepo: true }
  // GH-103: a prose scope= gives no root to check files under; the work stands, unverified
  if (contract.scopeProse) return { verdict: 'unverified', lines: [...amendLines, ...contract.lines, 'claim scope: unchecked — scope= reads as prose; add scope_globs= to the brief to check it'], noRepo: true }
  const first = contract.scope[0]
  const scopeRoot = first ? (first.startsWith('/') ? globRoot(first) : `${root}/${globRoot(first)}`.replace(/\/+$/, '')) : root
  const sc = scopeCheck({ files: reportFiles(report.files), root: scopeRoot, scope: globList(contract.scope.join(',')), forbid: globList(contract.forbid.join(',')) })
  const present: string[] = []
  const missingFiles: string[] = []
  for (const p of sc.inScope) (await exists($, p)) ? present.push(p) : missingFiles.push(p)
  // MOD-22: the outside delta (the same claim a repo=here brief gets), the artefacts and the metrics
  const absScope = contract.scope.filter(isAbsolute)
  const absForbid = contract.forbid.filter(isAbsolute)
  const watched = outsideRoots(absScope, absForbid)
  const baseline = await outsideFor($, d.outsideDeps(), task, repo, watched)
  // MOD-185: the mod's .delegation/ and the cards folder in the session checkout are written during a run, never by the worker
  const outside = await outsideCheck(absScope, absForbid, baseline && (writes || foreignLog) ? { ...baseline, ...(writes ? { writes } : {}), ...(foreignLog ? { foreign: foreignLog } : {}) } : baseline, [`${root.replace(/\/+$/, '')}/.delegation`, cardDirPath(root, d.cfg().cardDir)])
  const artefacts = await artefactsCheck(reportArtefacts(report.artefacts), contract.outdir ?? scopeRoot, path => statArtefact($, path))
  const metrics = reportMetrics(report.metrics)
  // MOD-163: a card with no worktree has one sensible {worktree}: the checkout the worker ran in (the task's other repo per MOD-44)
  const gateRoot = repo ?? root
  const gates = resolveGateRuns(contract.gate, d.cfg().gateMap, argv => checkArgv(argv, d.allowCfg()).ok, filesPath, gateRoot, contract.outdir)
  const outcomes: { label: string; exitCode?: number; error?: string }[] = []
  const waits: string[] = []
  for (const g of gates.runs) {
    // MOD-20: an engine gate takes its turn here too
    const label = taskLabel(report.task ?? 'no-repo', report.subtask ?? 'main')
    const turn = isEngineGate(g.argv) ? await d.takeEngineTurn(label, label) : undefined
    if (turn?.line) waits.push(turn.line)
    let r: RunOut
    try {
      r = await d.spawnGate(g.argv, { cwd: gateRoot, progress: { key: label, id: gateIdOf(contract.gate, d.cfg().gateMap, g.label) } })
    } finally {
      await turn?.release()
    }
    outcomes.push(r.ok ? { label: g.label, exitCode: r.exitCode } : { label: g.label, error: r.why })
    if (r.ok && r.exitCode !== 0) break
  }
  const v = noRepoVerdict({
    root: scopeRoot,
    files: present,
    missing: missingFiles,
    outOfScope: sc.outOfScope,
    forbidden: sc.forbidden,
    gates: outcomes,
    notRerun: gates.notRerun.map(n => (n.why.includes('{outdir}') ? `${n.id} (${n.why})` : n.id)),
    noGate: gates.none === true,
    ...(outside ? { outside } : {}),
    ...(artefacts ? { artefacts } : {}),
    metrics,
  })
  const ranIds = (contract.gate ?? '').split(',').map(g => g.trim()).filter(g => g && !gates.notRerun.some(n => n.id === g))
  const ranNote = gates.runs.length > 0 && ranIds.length > 0 ? [`gate ${ranIds.join(', ')} ran in the checkout (repo=none)`] : []
  // MOD-217: changed paths the worker did not write are listed, never judged
  const foreignLine = [
    ...(outside?.foreign && outside.foreign.length > 0 ? [`changed during the run, not by this worker: ${listed(outside.foreign)}`] : []),
    ...(outside?.foreignRun && outside.foreignRun.length > 0 ? [`changed during the run, not by this worker's commands: ${listed(outside.foreignRun)}`] : []),
  ]
  const note = watched.length > 0 && baseline === undefined ? [`note: outside delta not checked: no listing of ${watched.join(', ')} was taken at dispatch`] : []
  return { verdict: v.verdict, lines: [...amendLines, ...contract.lines, ...waits, ...v.lines, ...foreignLine, ...ranNote, ...note], noRepo: true, ...(Object.keys(metrics).length > 0 ? { metrics } : {}) }
}

export async function runVerify($: Host, d: VerifyRunDeps, spawn: SpawnRecord, block: string, text: string): Promise<VerifyResult> {
  await d.loadRepoConfig()
  const root = await $.session.root()
  const briefPath = spawn.briefPath as string
  let briefText = ''
  try {
    briefText = await $.fs.read(briefPath)
  } catch {
    return { verdict: 'unverified', lines: [`note: the brief ${briefPath} could not be read; verify skipped`] }
  }
  const amendLines = await applyHandbackAmends($, d, briefPath, briefText, text, spawn, parseReport(block).sha)
  // the verifier reads the brief as it now stands: header + amend blocks
  briefText = (await readText($, briefPath)) ?? briefText
  const header = parseHeader(briefText)
  // MOD-44: a task for another local repo is judged in that repo's worktree, against its origin/main, with its gate map
  const other = await d.adoptRepo(spawn.task, header)
  const gateMap = other && Object.keys(other.gateMap).length > 0 ? other.gateMap : d.cfg().gateMap
  const baseRef = other ? other.baseRef : d.cfg().baseRef
  const report = parseReport(block)
  const filesPath = filesPathFor(scratchFor(briefPath), spawn.task)
  const allowed = (argv: readonly string[]) => checkArgv(argv, d.allowCfg()).ok
  // MOD-217: the paths this worker wrote, so scope is charged only for them
  const writes = spawn.agentId ? await storeGet<string[]>($, K.writes(spawn.agentId)) : undefined
  // MOD-305: the paths that changed under a watched root during a command that never named it
  const foreignLog = spawn.agentId ? await storeGet<string[]>($, K.foreign(spawn.agentId)) : undefined
  // MOD-261: paths changed while this worker and a sibling both ran a command are listed, charged to neither
  amendLines.push(...(await d.bothLines(spawn.agentId)))
  if (header?.repo === 'none') return verifyNoRepo($, d, briefText, report, filesPath, amendLines, root, spawn.task, other?.path, writes, foreignLog)
  // GH-16: repo=here verifies the session's own checkout, shared with the brain and other workers
  const here = header?.repo === 'here'
  const repo = here ? root : await d.workerRepo(spawn, header?.repo, root)
  const probed = await d.run(workTreeArgv(repo), { cwd: root, timeoutMs: 15000 })
  if (!probed.ok || isNotWorkTree(probed)) return verifyNoRepo($, d, briefText, report, filesPath, amendLines, root, spawn.task, other?.path, writes, foreignLog)
  // MOD-317: a live process that names the worker's worktree at hand-back is noted, not judged (not for repo=here, an ad hoc or a review spawn)
  const liveAtHandback = here || spawn.adhoc || spawn.review ? undefined : await liveNote($, d, root, repo)
  // GH-20: a red file must differ from every earlier attempt's of this task + subtask
  const prior = await d.loadAttempts(spawn)
  const priorRed = priorRedHashes(prior, spawn.subtask, spawn.attempt, d.laneOf(spawn))
  const round = roundBase(prior, spawn.subtask, spawn.attempt, d.laneOf(spawn))
  const others = here ? (await d.inFlightHere(root, taskLabel(spawn.task, spawn.subtask))).map(c => ({ card: c.label, files: c.files, scope: c.scope })) : []
  const outside = await outsideFor($, d.outsideDeps(), spawn.task, other?.path)
  // MOD-152 (#246): a worktree is locked while the verifier judges it, so a plain `worktree remove --force` refuses it
  const taskRepo = (other?.path ?? root).replace(/\/+$/, '')
  const lockPath = repo.replace(/\/+$/, '')
  const locked = !here && lockPath !== taskRepo ? await lockWorktree($, d, taskRepo, lockPath) : false
  let r: Awaited<ReturnType<typeof verifyNative>>
  d.dropGateTail(taskLabel(spawn.task, spawn.subtask))
  try {
    r = await verifyNative(
      {
        repo,
        report,
        briefText,
        gateMap,
        allowed,
        filesPath,
        gateTimeoutMs: d.gateTimeoutMs(),
        outDir: `${root}/.delegation/${spawn.task}`,
        attempt: spawn.attempt,
        priorRed,
        ...(round ? { roundBase: round } : {}),
        ...(spawn.replay && spawn.base ? { base: spawn.base } : {}),
        ...(baseRef ? { baseRef } : {}),
        ...(here ? { here: true, ignore: ignoreWithCards(d.cfg().ignore, d.cfg().cardDir), others } : {}),
        ...(outside ? { outside } : {}),
        ...(writes ? { writes } : {}),
        ...(foreignLog ? { foreign: foreignLog } : {}),
      },
      {
        exec: (argv, init) => d.run([...argv], init),
        // MOD-229: gates (and the red test's re-run) are spawned under the mod's own ceiling
        gate: async (argv, init) => {
          const r = await d.spawnGate([...argv], { cwd: init.cwd, progress: { key: taskLabel(spawn.task, spawn.subtask), id: init.id } })
          if (r.ok) {
            const key = taskLabel(spawn.task, spawn.subtask)
            const tail = `${r.stdout}\n${r.stderr}`.split('\n').map(l => l.trimEnd()).filter(l => l.trim() !== '').slice(-GATE_TAIL_LINES)
            d.addGateTail(key, [`  [${init.id}] exit ${r.exitCode}`, ...tail.map(l => `  | ${l.trim()}`)])
          } else if (r.tail) {
            // MOD-377 (#513): a gate stopped at the ceiling keeps its last lines, as a passing one does
            const key = taskLabel(spawn.task, spawn.subtask)
            const tail = r.tail.slice(-GATE_TAIL_LINES)
            d.addGateTail(key, [`  [${init.id}] stopped at the ceiling`, ...tail.map(l => `  | ${l}`)])
          }
          return r
        },
        write: (path, t) => $.fs.write(path, t),
        readRed: path => readRed($, path),
        turn: () => d.takeEngineTurn(taskLabel(spawn.task, spawn.subtask), taskLabel(spawn.task, spawn.subtask)),
        stat: path => statArtefact($, path),
        load: () => loadedWordsNow($, d, spawn.task),
      },
    )
  } finally {
    if (locked) await d.unlockWorktree(taskRepo, lockPath)
  }
  // MOD-534: a consistent verdict on a sha that names a commit records its patch id; nothing here changes the verdict
  const sha = (report.sha ?? '').trim()
  const patchId = r.verdict === 'consistent' && isSha(sha) ? await patchIdOf($, d, repo, sha) : undefined
  return { verdict: r.verdict, lines: [...amendLines, ...r.lines, ...(liveAtHandback ? [liveAtHandback] : [])], ...(patchId ? { patchId } : {}), ...(liveAtHandback ? { live: liveAtHandback } : {}), ...(r.metrics ? { metrics: r.metrics } : {}), ...(r.gateTree ? { gateTree: r.gateTree } : {}), ...(r.gates && r.gates.length > 0 ? { gates: r.gates } : {}), ...(r.red ? { red: r.red.path, ...(r.red.hash !== undefined ? { redHash: r.red.hash } : {}), ...(r.red.held ? { redHeld: true as const } : {}) } : {}) }
}