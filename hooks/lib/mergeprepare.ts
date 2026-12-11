// MOD-648: the merge prepare of `/delegation merge`: mergePrepare, with commitMergedCard, reusableGates, mergeTesting and redFileIn, which only it
// calls. The helpers that stay in hooks/register.ts (they read or write that file's own state, or are shared with other code) come in as
// one parameter, `d`, built there bound to the engine interface for each call; `d.cfg()` reads the live config (it is reassigned during a
// session, so it is never copied). The two module variables the code sets in that file go through `d.setMergeCtx` and `d.setMergeCheckArgvs`
// and the merge context is read through `d.mergeCtx`; this file assigns none. It takes the engine interface as a parameter and passes it
// on; it stores none and holds no module state, so it imports nothing from hooks/register.ts. Commands run through `d.run`, so every argv
// still passes the refusal check in register.ts.
import type { AllowConfig, MergeCtx } from './allow'
import { checkArgv } from './allow'
import { attemptsFor, type AttemptRecord } from './attempts'
import { isAbsPath, parseAmends } from './brief'
import { parseCard } from './dispatch'
import { gateForDelta, isEngineGate, resolveGateRuns, type GateResolution } from './gates'
import { passedGateLines } from './gaterun'
import { debug, homeDir, now, okOut, readText } from './hosthelp'
import { isAbsolute } from './norepo'
import type { PostVisibility } from './postrule'
import { postRefusal } from './postrule'
import { K } from './regconst'
import type { Config, Host, MergePrep, RunOut, TaskRef } from './regtypes'
import { fillMergeCheck, mergeCheckRefusal, mergeChecksFor } from './repoconfig'
import { FINDINGS_GATE, findingsCheck, spikeQuestions } from './spike'
import {
  REMOTE_LEAD,
  VERSION_FILE,
  amendMergeLine,
  amendSummary,
  cardKeptLocalClause,
  cardKeptSessionClause,
  coAuthorTrailer,
  commitArgv,
  conflictLine,
  dirtyWorktreeLine,
  finishCommandLine,
  isTestFile,
  issueRef,
  landLine as landedLine,
  lastLines,
  localLead,
  localLines,
  mainBranchLine,
  mainDirtyLine,
  markMerged,
  noWorktreeLine,
  onlyCardMoved,
  ownerRepoOf,
  prBody,
  prWordHold,
  readsMerged,
  remoteBlock,
  scrubPaths,
  statusPaths,
  testingSection,
  testsAdded,
  touchesVersion,
  unionResolve,
  versionOf,
  type GateResult,
  type JudgedCommit,
  type MergeArgs,
  type VerdictRow,
} from './mergecmd'

/** MOD-143: the longest a card's merge check may run. */
const MERGE_CHECK_TIMEOUT_MS = 10 * 60 * 1000
const RED_KEEP_BYTES = 64 * 1024

export type MergeConf = { gateMap: Record<string, string>; mergeCheckMap: Record<string, string>; mergeStyle: 'rebase' | 'merge' | 'squash'; finishSkip: string[] }

/** The helpers of hooks/register.ts that the merge prepare calls and that must stay there; each is already bound to the engine interface. */
export type MergePrepareDeps = {
  run: (argv: string[], init?: { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number }) => Promise<RunOut>
  mergeWorktree: (root: string, id: string) => Promise<{ path: string; branch: string } | undefined>
  cardNameIn: (dir: string, id: string) => Promise<string | undefined>
  isIgnored: (dir: string, rel: string) => Promise<boolean>
  loadAttempts: (ref: TaskRef) => Promise<AttemptRecord[]>
  storeSet: (key: string, value: unknown) => Promise<void>
  cardRepo: () => Promise<string>
  takeEngineTurn: (label: string) => Promise<{ line?: string; gaveUp?: true; release: () => Promise<void> }>
  spawnGate: (argv: string[], init: { cwd?: string }) => Promise<RunOut>
  existingBrief: (root: string, fileName: string) => Promise<string | undefined>
  originOwnerAt: (dir: string) => Promise<string | undefined>
  repoVisibility: (cwd: string, ownerRepo: string | undefined) => Promise<PostVisibility>
  allowCfg: () => AllowConfig
  whyOf: (r: RunOut) => string
  /** The task `/delegation merge` is working on (a module variable of hooks/register.ts), read at the moment of the call. */
  mergeCtx: () => MergeCtx | undefined
  setMergeCtx: (ctx: MergeCtx | undefined) => void
  setMergeCheckArgvs: (argvs: string[][]) => void
  /** The live config, read at the moment of the call. */
  cfg: () => Config
}

/**
 * MOD-236: the gate ids whose recorded pass at the verifier (the verdict row's gateTree) stands for this merge: the recorded tree
 * differs from the worktree's head tree in nothing but the card's path (`git diff-tree -r --name-only`). Fails open: any
 * git failure reuses nothing.
 */
async function reusableGates($: Host, d: MergePrepareDeps, wt: string, gateTree: Record<string, string> | undefined, cardRel: string | undefined): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (!gateTree) return out
  const same = new Map<string, boolean>()
  for (const [gid, tree] of Object.entries(gateTree)) {
    let ok = same.get(tree)
    if (ok === undefined) {
      const r = await d.run(['git', '-C', wt, 'diff-tree', '-r', '--name-only', tree, 'HEAD^{tree}'], { cwd: wt, timeoutMs: 15000 })
      ok = r.ok && r.exitCode === 0 && onlyCardMoved(r.stdout, cardRel)
      same.set(tree, ok)
    }
    if (ok) out.set(gid, tree)
  }
  return out
}

// MOD-372: a card field as text (a YAML list joins with ", ") and as a list (a YAML list, or a comma string; entries trimmed, empties dropped)
const fieldText = (v: unknown): string => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : '')
const fieldList = (v: unknown): string[] => (Array.isArray(v) ? v : fieldText(v).split(',')).map(s => String(s).trim()).filter(s => s !== '')

/** The merged card added and committed in the worktree; undefined on success, else the refusal line. */
async function commitMergedCard($: Host, d: MergePrepareDeps, wt: string, id: string, cardRel: string): Promise<string | undefined> {
  const added = await d.run(['git', '-C', wt, 'add', '--', cardRel], { cwd: wt, timeoutMs: 15000 })
  if (!added.ok || added.exitCode !== 0) return `${id}: git add ${cardRel} failed in the worktree: ${d.whyOf(added)}`
  let modelId: string | undefined
  try {
    modelId = await $.session.model()
  } catch {
    modelId = undefined
  }
  const made = await d.run(commitArgv(wt, id, coAuthorTrailer(modelId)), { cwd: wt, timeoutMs: 30000 })
  if (!made.ok || made.exitCode !== 0) return `${id}: the merged-card commit failed in the worktree: ${d.whyOf(made)}`
  return undefined
}

/** MOD-407: a red file's path as the worktree holds it: a relative path without `..`, or an absolute one inside the worktree; else undefined. */
function redFileIn(wt: string, p: string): string | undefined {
  const dir = wt.replace(/\/+$/, '')
  if (p === '' || p.split('/').includes('..')) return undefined
  if (isAbsolute(p)) return p.startsWith(`${dir}/`) ? p : undefined
  return `${dir}/${p}`
}

/**
 * MOD-407: the lines of the merged card's `## Testing` section, from what the merge has in hand: the card's red_test, the
 * attempt records (the red file and its hold, the attempt count), the verdict row (gate notes, fix rounds), the merge's own
 * gate results, the branch's changed test files and the tests its diff adds. Also writes `.delegation/<ID>/testing.md` and
 * `red.txt` (the red file's first 64 KiB) in the root. Fails open: a part that cannot be read is left out, a write that fails
 * is skipped, and the merge goes on.
 */
async function mergeTesting($: Host, d: MergePrepareDeps, o: { id: string; wt: string; baseRef: string; outDir: string; redTest: string; names: string; row: VerdictRow; results: readonly GateResult[]; reused: readonly string[]; folders: readonly string[] }): Promise<string[]> {
  const { id, wt, outDir } = o
  let testFiles: string[] = []
  let added = 0
  try {
    testFiles = o.names.split('\n').map(l => l.trim()).filter(l => l !== '' && isTestFile(l))
    if (testFiles.length > 0) {
      const diff = await d.run(['git', '-C', wt, 'diff', `${o.baseRef}..HEAD`, '--', ...testFiles.slice(0, 100)], { cwd: wt, timeoutMs: 30000 })
      if (diff.ok && diff.exitCode === 0) added = testsAdded(diff.stdout)
    }
  } catch (err) {
    debug($, `${id}: test files not read: ${String(err)}`)
  }
  let red: { path: string; held: boolean } | undefined
  let attempts = 1
  try {
    const records = attemptsFor(await d.loadAttempts({ task: id }), 'main')
    attempts = Math.max(1, ...records.map(r => r.attempt))
    const withRed = records.findLast(r => r.red !== undefined && r.red !== '')
    if (withRed?.red !== undefined) red = { path: withRed.red, held: withRed.redHeld === true }
  } catch (err) {
    debug($, `${id}: attempt records not read for the Testing section: ${String(err)}`)
  }
  const lines = testingSection({
    redTest: o.redTest,
    ...(red ? { red } : {}),
    gates: o.results,
    ...(o.row.gates ? { notes: o.row.gates } : {}),
    reused: o.reused,
    testFiles,
    testsAdded: added,
    ...(o.row.tried !== undefined ? { tried: o.row.tried } : {}),
    ...(o.row.testedLines ? { tested: o.row.testedLines } : {}),
    attempts,
  }).map(l => scrubPaths(l, o.folders))
  try {
    await $.fs.write(`${outDir}/testing.md`, `## Testing\n\n${lines.join('\n')}\n`)
  } catch (err) {
    debug($, `${id}: testing.md not written: ${String(err)}`)
  }
  try {
    const src = red ? redFileIn(wt, red.path) : undefined
    const text = src ? await readText($, src) : undefined
    if (text !== undefined) {
      const bytes = new TextEncoder().encode(text)
      await $.fs.write(`${outDir}/red.txt`, bytes.length > RED_KEEP_BYTES ? new TextDecoder().decode(bytes.slice(0, RED_KEEP_BYTES)) : text)
    }
  } catch (err) {
    debug($, `${id}: red.txt not written: ${String(err)}`)
  }
  return lines
}

export async function mergePrepare($: Host, d: MergePrepareDeps, parsed: MergeArgs, o: { root: string; repo: string; keptDir?: string; conf: MergeConf; id: string; baseRef: string; def: string; cardDir: string; row: VerdictRow; /** MOD-546 */ local?: boolean }): Promise<string> {
  const { root, repo, keptDir, conf, id, baseRef, def, cardDir, row, local } = o
  // PREPARE 2: the worktree exists on its branch, with a clean tree
  const wt = await d.mergeWorktree(repo, id)
  if (!wt) return noWorktreeLine(id)
  const wtStatus = okOut(await d.run(['git', '-C', wt.path, 'status', '--porcelain'], { cwd: wt.path, timeoutMs: 15000 }))
  if (wtStatus === undefined) return `${id}: git status failed in the worktree ${wt.path}`
  const dirty = statusPaths(wtStatus)
  if (dirty.length > 0) return dirtyWorktreeLine(id, wt.path, dirty)
  // PREPARE 3: the main checkout is on the default branch with no tracked changes (untracked files, the root card among them, are fine)
  const onBranch = (okOut(await d.run(['git', '-C', repo, 'rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repo, timeoutMs: 15000 })) ?? '').trim()
  if (onBranch !== def) return mainBranchLine(id, repo, onBranch, def)
  const mainStatus = okOut(await d.run(['git', '-C', repo, 'status', '--porcelain'], { cwd: repo, timeoutMs: 15000 }))
  if (mainStatus === undefined) return `${id}: git status failed in the main checkout ${root}`
  const tracked = statusPaths(mainStatus, true)
  if (tracked.length > 0) return mainDirtyLine(id, repo, tracked)
  // the card: the root card (or the worktree's, when the root one is gone)
  const keptName = keptDir !== undefined ? await d.cardNameIn(keptDir, id) : undefined
  if (keptDir !== undefined && !keptName) return `${id}: no card ${keptDir}/${id}-*.md; nothing to merge`
  const name = keptDir !== undefined ? keptName : (await d.cardNameIn(`${repo}/${cardDir}`, id)) ?? (await d.cardNameIn(`${wt.path}/${cardDir}`, id))
  if (!name) return `${id}: no card ${cardDir}/${id}-*.md in ${root}; nothing to merge`
  const keptPath = keptDir !== undefined ? `${keptDir}/${name}` : undefined
  const cardRel = keptPath === undefined ? `${cardDir}/${name}` : undefined
  d.setMergeCtx({ root: repo, worktree: wt.path, branch: wt.branch, baseRef, ...(cardRel ? { cardRel } : {}), id })
  const ignored = cardRel !== undefined ? await d.isIgnored(repo, cardRel) : false
  const origin = okOut(await d.run(['git', '-C', repo, 'remote', 'get-url', 'origin'], { cwd: repo, timeoutMs: 15000 }))
  const ownerRepo = ownerRepoOf(origin ?? '')
  if (!ownerRepo && !local) return `${id}: origin is not a GitHub remote (${(origin ?? '').trim() || 'no url'}); the PR block needs owner/repo`
  const rootCard = cardRel !== undefined ? await readText($, `${repo}/${cardRel}`) : undefined
  const wtCardPath = `${wt.path}/${cardRel ?? ''}`
  const wtCard = cardRel !== undefined ? await readText($, wtCardPath) : undefined
  const cardText = keptPath !== undefined ? await readText($, keptPath) : (rootCard ?? wtCard)
  if (cardText === undefined) return `${id}: ${keptPath ?? cardRel} could not be read`
  const card = parseCard(cardText)
  if ('error' in card) return `${id}: ${cardRel}: ${card.error}`
  let review: string | undefined = parsed.review
  if (parsed.reviewFile) {
    review = await readText($, parsed.reviewFile)
    if (review === undefined) return `${id}: --review-file ${parsed.reviewFile} could not be read`
  }
  // MOD-143: the card's merge checks, in the worktree at its head, before anything is rebased or committed
  const checks = mergeChecksFor(card.fields.merge_check as string | undefined, card.gate, conf.mergeCheckMap)
  const passed: string[] = []
  if (checks.length > 0) {
    const sha = (okOut(await d.run(['git', '-C', wt.path, 'rev-parse', 'HEAD'], { cwd: wt.path, timeoutMs: 15000 })) ?? '').trim()
    for (const cmd of checks) {
      const why = mergeCheckRefusal(cmd)
      if (why !== undefined) return `${id}: merge check refused: ${cmd}: ${why}; nothing was rebased or committed`
      const argv = fillMergeCheck(cmd, { card: id, sha, worktree: wt.path })
      // the command passed the gate checker above: the allowlist takes exactly this argv, for this run only
      d.setMergeCheckArgvs([argv])
      let r: RunOut
      try {
        r = await d.run(argv, { cwd: wt.path, timeoutMs: MERGE_CHECK_TIMEOUT_MS })
      } finally {
        d.setMergeCheckArgvs([])
      }
      if (!r.ok || r.exitCode !== 0) {
        const tail = r.ok ? lastLines(r.stdout, r.stderr, 15) : [r.why]
        return [`${id}: merge check failed: ${cmd} ${r.ok ? `exited ${r.exitCode}` : 'did not run'}; nothing was rebased or committed`, ...tail].join('\n')
      }
      passed.push(cmd)
    }
  }
  // MOD-536: the full sha the last consistent verdict judged, for the merged card; any other answer leaves the card as it was
  const last = attemptsFor(await d.loadAttempts({ task: id }), 'main').at(-1)
  let judged: JudgedCommit | undefined
  if (last?.verdict === 'consistent' && last.sha) {
    const full = (okOut(await d.run(['git', '-C', wt.path, 'rev-parse', '--verify', '--quiet', `${last.sha}^{commit}`], { cwd: wt.path, timeoutMs: 15000 })) ?? '').trim()
    if (/^[0-9a-f]{40}$/.test(full)) judged = { sha: full, ...(last.patchId ? { patch: last.patchId } : {}) }
  }
  // the rebase onto the base, in the worktree, by argv
  // MOD-546: a target with no copy on the remote is rebased onto as it stands: no fetch
  const fetched = local ? undefined : await d.run(['git', '-C', wt.path, 'fetch', 'origin'], { cwd: wt.path, timeoutMs: 120000 })
  if (fetched && (!fetched.ok || fetched.exitCode !== 0)) return `${id}: git fetch origin failed in the worktree: ${d.whyOf(fetched)}`
  // MOD-312: diff3 style so a conflict block carries its base section; GIT_EDITOR=true so a continue never opens an editor (env, never a -c argument: the allowlist refuses global git options)
  const rebaseEnv = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'merge.conflictStyle', GIT_CONFIG_VALUE_0: 'diff3', GIT_EDITOR: 'true' }
  let rebased = await d.run(['git', '-C', wt.path, 'rebase', baseRef], { cwd: wt.path, env: rebaseEnv, timeoutMs: 120000 })
  if (!rebased.ok) return `${id}: git rebase ${baseRef} did not run: ${rebased.why}`
  const unioned: string[] = []
  const refusedFiles: string[] = []
  // MOD-312: a stop where every UU file only had lines added on both sides keeps both and continues; a second stop repeats the step once, then aborts
  for (let round = 0; round < 2 && rebased.ok && rebased.exitCode !== 0; round++) {
    const porcelain = okOut(await d.run(['git', '-C', wt.path, 'status', '--porcelain'], { cwd: wt.path, timeoutMs: 15000 })) ?? ''
    const uu = porcelain.split('\n').filter(l => l.startsWith('UU ')).map(l => l.slice(3).trim())
    if (uu.length === 0) break
    const fixed: { file: string; text: string }[] = []
    refusedFiles.length = 0
    for (const file of uu) {
      if (file.startsWith('"') || file.startsWith('-') || file.split('/').includes('..')) {
        refusedFiles.push(`${file}: the path cannot be unioned`)
        continue
      }
      const text = await readText($, `${wt.path}/${file}`)
      const res = text === undefined ? { why: 'the file could not be read' } : unionResolve(text)
      if ('why' in res) refusedFiles.push(`${file}: ${res.why}`)
      else fixed.push({ file, text: res.text })
    }
    if (refusedFiles.length > 0) break
    const addedAll = [...unioned]
    const ctx = d.mergeCtx()
    d.setMergeCtx(ctx ? { ...ctx, unioned: [...new Set([...addedAll, ...fixed.map(f => f.file)])] } : ctx)
    let staged = true
    for (const f of fixed) {
      try {
        await $.fs.write(`${wt.path}/${f.file}`, f.text)
      } catch {
        staged = false
        break
      }
      const added = await d.run(['git', '-C', wt.path, 'add', '--', f.file], { cwd: wt.path, timeoutMs: 15000 })
      if (!added.ok || added.exitCode !== 0) {
        staged = false
        break
      }
      if (!unioned.includes(f.file)) unioned.push(f.file)
    }
    if (!staged) break
    rebased = await d.run(['git', '-C', wt.path, 'rebase', '--continue'], { cwd: wt.path, env: rebaseEnv, timeoutMs: 120000 })
  }
  if (!rebased.ok) {
    await d.run(['git', '-C', wt.path, 'rebase', '--abort'], { cwd: wt.path, timeoutMs: 60000 })
    return `${id}: git rebase --continue did not run: ${rebased.why}`
  }
  if (rebased.exitCode !== 0) {
    const unmerged = okOut(await d.run(['git', '-C', wt.path, 'diff', '--name-only', '--diff-filter=U'], { cwd: wt.path, timeoutMs: 15000 })) ?? ''
    await d.run(['git', '-C', wt.path, 'rebase', '--abort'], { cwd: wt.path, timeoutMs: 60000 })
    return conflictLine(id, baseRef, unmerged.split('\n').map(l => l.trim()).filter(Boolean)) + refusedFiles.map(r => `; ${r}`).join('')
  }
  const rebaseLine = unioned.length > 0 ? `rebase: kept both sides in ${unioned.join(', ')} (both only added lines)` : undefined
  // the merged card, committed once; a git-ignored card is marked merged in the root checkout and committed nowhere (MOD-86)
  let committed = false
  if (keptPath !== undefined) {
    // MOD-545: marked in place, not committed
    if (!readsMerged(cardText)) await $.fs.write(keptPath, markMerged(cardText, review, undefined, judged))
  } else if (ignored) {
    if (!(rootCard !== undefined && readsMerged(rootCard))) await $.fs.write(`${repo}/${cardRel}`, markMerged(rootCard ?? (wtCard as string), review, undefined, judged))
  } else if (!(wtCard !== undefined && readsMerged(wtCard))) {
    await $.fs.write(wtCardPath, markMerged(rootCard ?? (wtCard as string), review, undefined, judged))
    const failed = await commitMergedCard($, d, wt.path, id, cardRel ?? '')
    if (failed) return failed
    committed = true
  }
  let head = (okOut(await d.run(['git', '-C', wt.path, 'rev-parse', 'HEAD'], { cwd: wt.path, timeoutMs: 15000 })) ?? '').trim()
  let short = head.slice(0, 10) || '(unknown)'
  // what the branch changes against the base: the {files} list, and whether the version moved
  const names = okOut(await d.run(['git', '-C', wt.path, 'diff', '--name-only', `${baseRef}...HEAD`], { cwd: wt.path, timeoutMs: 15000 })) ?? ''
  const version = touchesVersion(names) ? versionOf(await readText($, `${wt.path}/${VERSION_FILE}`)) : undefined
  await d.storeSet(K.mergePrep(id, await d.cardRepo()), { head, ...(version ? { version } : {}), at: await now($) } satisfies MergePrep)
  // GATES: the card's gates, by the verifier's runner, in the worktree at the new head
  const outDir = `${root}/.delegation/${id}`
  const filesPath = `${outDir}/merge-files.txt`
  try {
    await $.fs.write(filesPath, names.trim() === '' ? '' : `${names.trim()}\n`)
  } catch (err) {
    debug($, `${id}: ${filesPath} not written: ${String(err)}`)
  }
  const allowed = (argv: readonly string[]) => checkArgv(argv, d.allowCfg()).ok
  const log: string[] = []
  const results: GateResult[] = []
  const writeLog = async () => {
    try {
      await $.fs.write(`${outDir}/merge-gates.txt`, `${log.join('\n')}\n`)
    } catch (err) {
      debug($, `${id}: merge-gates.txt not written: ${String(err)}`)
    }
  }
  // MOD-122: a branch that changes no file runs gateMap._empty instead of the card's gates
  const emptyGate = gateForDelta(card.gate.join(','), conf.gateMap, names.trim() === '' ? [] : names.trim().split('\n'))
  if (emptyGate.line) log.push(emptyGate.line)
  // MOD-236: a gate the verifier passed on a tree that differs from this one in the card file alone is not run again
  const reusedLines: string[] = []
  const reusable = await reusableGates($, d, wt.path, row.gateTree, ignored ? undefined : cardRel)
  // MOD-372: the card's findings= names the file a built-in `findings` gate reads; the id is not a gateMap command
  const findingsPath = fieldText(card.fields.findings).trim()
  for (const gid of emptyGate.line && emptyGate.gate ? [emptyGate.gate] : card.gate) {
    const builtin = gid === FINDINGS_GATE && findingsPath !== ''
    const res: GateResolution = builtin ? { runs: [], notRerun: [] } : resolveGateRuns(gid, conf.gateMap, allowed, filesPath, wt.path)
    const skipped = res.notRerun[0]
    if (skipped) {
      log.push(`## ${gid}: not run (${skipped.why})`)
      await writeLog()
      return `${id}: gate ${gid} not run at ${short} (${skipped.why}); not pushed`
    }
    const at = reusable.get(gid)
    if (at !== undefined) {
      const said = `${gid}: gate reused (pass at verify on tree ${at.slice(0, 10)}, not re-run)`
      log.push(said)
      reusedLines.push(said)
      results.push({ id: gid, label: res.runs.map(g => g.label).join(' && ') || gid, ok: true })
      continue
    }
    if (builtin) {
      const bad = (why: string) => {
        log.push(`## ${gid}: not run (${why})`)
        return writeLog().then(() => `${id}: gate findings not run at ${short} (${why}); not pushed`)
      }
      if (isAbsPath(findingsPath) || findingsPath.split('/').includes('..')) return bad('findings= must be a path inside the repo')
      const spike = spikeQuestions(card.body)
      if ('error' in spike) return bad(spike.error)
      let text: string | undefined
      try {
        text = await $.fs.read(`${wt.path}/${findingsPath}`)
      } catch {
        text = undefined
      }
      const r = findingsCheck({ text, path: findingsPath, questions: spike.questions, sources: fieldList(card.fields.sources), verdicts: fieldList(card.fields.verdicts) })
      const problems = r.problems.map(p => `  - ${p}`)
      log.push('## findings: built-in', ...(r.ok ? [r.summary] : problems))
      if (!r.ok) {
        await writeLog()
        return [`${id}: gate findings failed at ${short}; not pushed`, ...problems].join('\n')
      }
      results.push({ id: FINDINGS_GATE, label: 'findings (built-in)', ok: true })
      continue
    }
    for (const g of res.runs) {
      const turn = isEngineGate(g.argv) ? await d.takeEngineTurn(`${id} merge`) : undefined
      let r: RunOut
      try {
        // MOD-229: spawned under the mod's own ceiling, as the verifier's gates are
        r = await d.spawnGate(g.argv, { cwd: wt.path })
      } finally {
        await turn?.release()
      }
      // MOD-234: a pass keeps its tail; a failure and a gate that did not run keep the full text
      log.push(`## ${gid}: ${g.argv.join(' ')}`, ...(r.ok ? (r.exitCode === 0 ? passedGateLines(r.stdout, r.stderr) : [r.stdout, r.stderr, `exit ${r.exitCode}`]) : [`did not run: ${r.why}`]))
      if (!r.ok || r.exitCode !== 0) {
        await writeLog()
        const tail = r.ok ? lastLines(r.stdout, r.stderr, 20) : [r.why]
        return [`${id}: gate ${gid} failed at ${short}; not pushed`, ...tail].join('\n')
      }
    }
    results.push({ id: gid, label: res.runs.map(g => g.label).join(' && ') || gid, ok: true })
  }
  await writeLog()
  // THE REMOTE BLOCK: pr.md, then the lines the brain runs verbatim
  const prFile = `${outDir}/pr.md`
  // MOD-171: the amends the task's brief carried, listed for the lead (the brief is the one dispatch wrote for this task)
  const briefFile = await d.existingBrief(root, `${id}.brief.md`)
  const briefText = briefFile ? await readText($, briefFile) : undefined
  const amends = briefText ? parseAmends(briefText).amends : []
  let home = ''
  try {
    home = await homeDir($)
  } catch {
    home = ''
  }
  const prRepo = await d.originOwnerAt(repo)
  // MOD-407: the Testing section: on the merged card (a second commit with the same subject when the card is tracked, in place when it is git-ignored) and in the PR body; the root keeps the record
  let testing: string[] | undefined
  try {
    testing = await mergeTesting($, d, { id, wt: wt.path, baseRef, outDir, redTest: fieldText(card.fields.red_test).trim(), names, row, results, reused: [...reusable.keys()], folders: [wt.path, repo, root, $.plugin.root, home] })
  } catch (err) {
    debug($, `${id}: Testing section not built: ${String(err)}`)
  }
  if (testing && testing.length > 0) {
    const cardPath = keptPath ?? (ignored ? `${repo}/${cardRel}` : wtCardPath)
    let before: string | undefined
    try {
      before = await readText($, cardPath)
      const next = before === undefined ? undefined : markMerged(before, undefined, testing)
      if (before !== undefined && next !== undefined && next !== before) {
        await $.fs.write(cardPath, next)
        if (!ignored && keptPath === undefined) {
          const failed = await commitMergedCard($, d, wt.path, id, cardRel ?? '')
          if (failed) {
            debug($, `${id}: Testing section not committed: ${failed}`)
            // MOD-499: the card file was rewritten; put the text back so the worktree is not left dirty (the PR body still carries the section)
            await $.fs.write(cardPath, before)
          } else {
            head = (okOut(await d.run(['git', '-C', wt.path, 'rev-parse', 'HEAD'], { cwd: wt.path, timeoutMs: 15000 })) ?? '').trim()
            short = head.slice(0, 10) || '(unknown)'
            await d.storeSet(K.mergePrep(id, await d.cardRepo()), { head, ...(version ? { version } : {}), at: await now($) } satisfies MergePrep)
          }
        }
      }
    } catch (err) {
      debug($, `${id}: Testing section not written on the card: ${String(err)}`)
    }
  }
  const verdictLine = `${id} attempt ${row.attempt ?? '?'}: consistent${row.sha ? ` at ${row.sha}` : ''} · next=accept`
  await $.fs.write(prFile, prBody({ body: card.body, verdictLine, gates: results, folders: [wt.path, repo, root, $.plugin.root, home], amends: amends.map(amendSummary), ...(testing && testing.length > 0 ? { testing } : {}), ...(rebaseLine ? { rebase: rebaseLine } : {}), ...(issueRef(card.fields.issue, prRepo) !== undefined ? { issue: issueRef(card.fields.issue, prRepo) as number } : {}) }))
  const title = card.title || `${id} merged`
  // MOD-546: a fast-forward refuses when the branch brings a file that lies untracked in the checkout; the merged card is such a file, and prepare has just committed its text
  let cardNote: string | undefined
  let cardClause = ''
  if (local && !ignored && keptPath === undefined && cardRel) {
    const shown = await d.run(['git', '-C', repo, 'show', `${head}:${cardRel}`], { cwd: repo, timeoutMs: 15000 })
    const cleaned = shown.ok && shown.exitCode === 0 ? await d.run(['git', '-C', repo, 'clean', '-q', '-f', '--', cardRel], { cwd: repo, timeoutMs: 15000 }) : undefined
    if (cleaned && cleaned.ok && cleaned.exitCode === 0) cardClause = '; its untracked copy in the main checkout is removed so the fast-forward can land it'
    else cardNote = `note: ${cardRel} is still untracked in the main checkout (${d.whyOf(cleaned ?? shown)}); remove it before the merge line`
  }
  let block: string
  if (local) block = remoteBlock(localLead(def, id), localLines({ repo, branch: wt.branch, id }))
  else {
    // MOD-637: on a repo that is not private the pull request text is tested against the redaction list before the push lines print
    const vis = await d.repoVisibility(repo, ownerRepo)
    const hold =
      vis === 'private'
        ? undefined
        : d.cfg().redact.length === 0
          ? postRefusal(ownerRepo as string, vis, 0)
          : prWordHold({ id, title, prText: (await readText($, prFile)) ?? '', list: d.cfg().redact })
    block = hold !== undefined ? `not printed: ${hold}` : remoteBlock(REMOTE_LEAD, [landedLine({ worktree: wt.path, branch: wt.branch, ownerRepo: ownerRepo as string, defaultBranch: def, title, prFile, id, mergeStyle: conf.mergeStyle })], `then: ${finishCommandLine(id)}`)
  }
  return [
    ...amends.map(amendMergeLine),
    ...(rebaseLine ? [rebaseLine] : []),
    `${id}: rebased onto ${baseRef}; ${keptPath !== undefined ? cardKeptSessionClause(keptPath) : ignored ? cardKeptLocalClause(`${repo}/${cardRel}`) : committed ? `card committed as merged (${cardRel})` : 'the worktree already carries the merged card; nothing committed again'}${cardClause}; gates green at ${short}${results.length > 0 ? ` (${results.map(r => r.id).join(', ')})` : ' (the card names no gate)'}${passed.map(c => `; merge check passed (${c})`).join('')}`,
    ...reusedLines,
    `pr body: ${prFile} · gate output: ${outDir}/merge-gates.txt${version ? ` · releases v${version}` : ''}`,
    ...(cardNote ? [cardNote] : []),
    block,
  ].join('\n')
}
