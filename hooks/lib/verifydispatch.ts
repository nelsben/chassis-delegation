// MOD-610: the `/dispatch <ID> --verify <sha>` code: runVerifyDispatch, with mirrorVerifyReview, the helper only it calls.
// The helpers that stay in hooks/register.ts (they read or write that file's own state, or are shared with other code)
// come in as one parameter, `d`, built there bound to the engine interface for each call; `d.cfg()` reads the live config
// (it is reassigned during a session, so it is never copied). Each function takes the engine interface as a parameter and
// passes it on; none stores it and this file holds no module state, so it imports nothing from hooks/register.ts. Commands
// run through `d.run`, so every argv still passes the refusal check in register.ts.
import { storeGet, readText, exists, now } from './hosthelp'
import { K, DEFAULT_BUDGET } from './regconst'
import type { Host, Config, RunOut, SpawnRecord, HereRecord, Target, TaskRef } from './regtypes'
import type { AttemptRecord } from './attempts'
import { attemptsFor, attemptOf, taskLabel, verifyTarget } from './attempts'
import { parseBudget, parseHeader, type BriefHeader } from './brief'
import { agentTypeFor, branchName, briefDirFor, briefFileName, checkDomain, currentBranchArgv, spawnDescription, spawnPrompt, worktreePath, type Card } from './dispatch'
import { deliveryFor, type Rendered } from './quiet'
import { tierOf, type Tier } from './tier'
import { newestRed } from './verify'
import { briefContract, briefWantsRed } from './verify-native'
import { packSpawn } from './verdicttext'

/** The helpers of hooks/register.ts that the verify-dispatch code calls and that must stay there; each is already bound to the engine interface. */
export type VerifyDeps = {
  run: (argv: string[], init?: { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number }) => Promise<RunOut>
  loadRepoConfig: () => Promise<void>
  locateTask: (id: string, repoArg: string | undefined, root: string, replay: boolean) => Promise<{ target?: Target; tasksDir: string; found: { name: string; card: Card }[] | string; staleRepo?: string } | string>
  existingBrief: (root: string, fileName: string) => Promise<string | undefined>
  adoptRepo: (task: string, header: BriefHeader | undefined) => Promise<Target | undefined>
  registerTaskRepo: (task: string, t: Target, gateIds: readonly string[]) => void
  workerRepo: (spawn: Pick<SpawnRecord, 'cwd' | 'task' | 'replay'>, headerRepo: string | undefined, root: string) => Promise<string>
  loadAttempts: (ref: TaskRef) => Promise<AttemptRecord[]>
  saveAttempts: (ref: TaskRef, records: readonly AttemptRecord[]) => Promise<void>
  agentList: () => Promise<{ id: string; status: string; description: string }[]>
  gitReportFor: (o: { repo: string; task: string; subtask: string; branch: string; sha: string; base: string | undefined; briefText: string; red?: string | undefined }) => Promise<{ report: string; base: string } | { why: string }>
  ownerFields: (repo?: string) => Promise<{ sessionId?: string; root?: string }>
  finalize: (spawn: SpawnRecord, text: string) => Promise<Rendered>
  storedSpawnByAgent: (agentId: string | undefined) => Promise<SpawnRecord | undefined>
  /** Forget the cached spawn record of an agent (the cache lives in hooks/register.ts). */
  dropSpawnCache: (agentId: string) => void
  attemptKey: (s: SpawnRecord) => Promise<string>
  storeSet: (key: string, value: unknown) => Promise<void>
  /** The live config, read at the moment of the call. */
  cfg: () => Config
}

/**
 * MOD-435: a verify's verdict row that holds the reviewer's spawn block (reviewSpawn mod) is kept on the worker's own record too, and is the
 * worker's posted row for that attempt: the verdict tool reads the worker's record, not the verify's, and would otherwise answer with the
 * attempt's earlier row and never start the reviewer.
 */
async function mirrorVerifyReview($: Host, d: VerifyDeps, verify: SpawnRecord, rendered: Rendered): Promise<void> {
  const mine = await storeGet<SpawnRecord>($, K.spawn(verify.key))
  const held = mine?.verdictSpawn
  if (!mine || typeof held !== 'string' || held === '' || !verify.agentId) return
  const worker = await d.storedSpawnByAgent(verify.agentId)
  const patch = { ...(mine.verdictBlock !== undefined ? { verdictBlock: mine.verdictBlock } : {}), ...(mine.verdictLine !== undefined ? { verdictLine: mine.verdictLine } : {}), verdictSpawn: held }
  const row = packSpawn(deliveryFor(d.cfg().verbosity, rendered).row ?? rendered.line, held)
  if (worker && worker.key !== verify.key && worker.attempt === verify.attempt && worker.task === verify.task && worker.subtask === verify.subtask) {
    const { verdictTurn: _vt, ...rest } = worker
    await d.storeSet(K.spawn(worker.key), { ...rest, verdictAttempt: worker.attempt, ...patch })
    d.dropSpawnCache(verify.agentId)
    await d.storeSet(K.postedRow(await d.attemptKey(worker)), row)
    return
  }
  // MOD-621: the worker's record is missing or on another attempt, and this is a re-judge: the verify's own record, under the plain key, takes the same
  const plain = `verify-${verify.task}-${verify.subtask}-${verify.attempt}`
  if (verify.key === plain) return
  const own = await storeGet<SpawnRecord>($, K.spawn(plain))
  if (!own || own.attempt !== verify.attempt || own.task !== verify.task || own.subtask !== verify.subtask) return
  const { verdictTurn: _ot, ...kept } = own
  await d.storeSet(K.spawn(plain), { ...kept, verdictAttempt: own.attempt, ...patch })
  await d.storeSet(K.postedRow(await d.attemptKey(own)), row)
}

/**
 * GH-104: `/dispatch <ID> --verify <sha>` (the tool's `verify`): no spawn. The
 * native verifier runs on the task's own tree (its worktree, or the root for
 * repo=here) at the sha, against the task's existing brief, with a synthetic
 * report naming the delta (merge-base(base, sha)..sha), gate=pass and the
 * newest red file when the brief asks for one. The verdict lands on the
 * work-present attempt when that is the last one, else on a new `verify`
 * attempt, and the advice follows as for any hand-back.
 */
export async function runVerifyDispatch($: Host, d: VerifyDeps, id: string, sha: string): Promise<string> {
  await d.loadRepoConfig()
  const head = `/dispatch ${id} --verify ${sha}`
  const root = await $.session.root()
  // MOD-44: a task for another local repo: its card, its domains, its worktree
  const located = await d.locateTask(id, undefined, root, false)
  if (typeof located === 'string') return located
  const { tasksDir, found } = located
  if (typeof found === 'string') return found
  if (found.length !== 1) {
    return found.length === 0
      ? `${head}: no card under ${tasksDir} (looked for ${id}-*.md with id: ${id})`
      : `${head}: ${found.length} cards claim ${id} (${found.map(f => f.name).join(', ')}); fix the board first`
  }
  const { card } = found[0] as { name: string; card: Card }
  const refusal = checkDomain(card, located.target ? located.target.domains : d.cfg().domains)
  if (refusal) return `${head}: ${refusal}`
  const briefPath = await d.existingBrief(root, briefFileName(id))
  if (!briefPath) return `${head}: no brief for ${id} under ${briefDirFor(root, d.cfg().briefDir)} (dispatch it first; --verify judges a dispatched task's work)`
  const briefText = (await readText($, briefPath)) ?? ''
  const header = parseHeader(briefText)
  if (header?.repo === 'none') return `${head}: the brief ${briefPath} says repo=none; there is no branch to verify`
  const here = header?.repo === 'here'
  const subtask = header?.subtask ?? 'main'
  const label = taskLabel(id, subtask)
  const other = located.target ?? (await d.adoptRepo(id, header))
  if (other) d.registerTaskRepo(id, other, (header?.gate ?? '').split(',').map(g => g.trim()).filter(Boolean))
  const repo = here ? root : other ? await d.workerRepo({ task: id }, other.path, root) : header?.repo || worktreePath(root, id, false, d.cfg().worktreeRoot)
  if (!here && !(await exists($, repo))) return `${head}: no worktree at ${repo}`
  let branch = branchName(card.domain, id)
  if (here) {
    const current = await d.run(currentBranchArgv(root), { cwd: root, timeoutMs: 10000 })
    branch = current.ok && current.exitCode === 0 && current.stdout.trim() ? current.stdout.trim() : branch
  }
  // MOD-97: that repo's attempts
  const ref: TaskRef = { task: id, repo: other?.path }
  const all = await d.loadAttempts(ref)
  const ladder = all.filter(r => (r as HereRecord).adhoc !== true)
  const last = attemptsFor(ladder, subtask).at(-1)
  // a worker still running owns the tree; a pending attempt whose agent is gone is not waited on
  const running = last?.verdict === 'pending' && last.agentId !== undefined && (await d.agentList()).some(a => a.id === last.agentId && a.status === 'running')
  if (running) return `${head}: attempt ${last?.attempt} of ${label} is still running (agent ${last?.agentId}); --verify judges finished work`

  // the synthetic report: the delta the verifier will take, and the newest red file when the brief asks for one
  const contract = briefContract(briefText)
  const base = (contract.ok ? contract.base : undefined) || (other ? other.baseRef : d.cfg().baseRef) || undefined
  // MOD-1: --verify at the last attempt's own sha re-judges that attempt instead of opening another
  const target = verifyTarget(ladder, subtask, sha)
  let red: string | undefined
  let redNote: string | undefined
  if (target.rejudge && last?.red) {
    red = last.red
    // a re-judge looks again: a newer red file in the folder is the evidence it reads
    if (contract.ok && briefWantsRed(contract.redTest)) {
      try {
        const entries = await $.fs.list(`${repo}/.delegation/${id}`)
        const name = newestRed(entries.map(e => e.name))
        const recorded = /(?:^|\/)red-(\d+)\.txt$/.exec(last.red)
        let newer = false
        if (name && recorded) newer = Number(/^red-(\d+)\.txt$/.exec(name)?.[1]) > Number(recorded[1])
        else if (name) {
          const mtime = (n: string) => entries.find(e => e.name === n)?.mtimeMs
          const at = (await $.fs.stat(`${repo}/${last.red}`)).mtimeMs
          const theirs = mtime(name)
          newer = typeof at === 'number' && typeof theirs === 'number' && theirs > at
        }
        if (name && newer && `.delegation/${id}/${name}` !== last.red) {
          red = `.delegation/${id}/${name}`
          redNote = `red: ${red} (newer than the attempt's ${last.red})`
        }
      } catch {
        // an unreadable folder or file keeps the recorded red
      }
    }
  }
  const made = await d.gitReportFor({ repo, task: id, subtask, branch, sha, base, briefText, red })
  if ('why' in made) return `${head}: ${made.why}`
  const report = made.report

  // the attempt it judges: the work-present one when it is last, else a new verify attempt
  const t = await now($)
  const briefTier: Tier = tierOf(header?.tier) ?? 'standard'
  const attempt = target.attempt
  if (!target.rejudge && last?.verdict !== 'work-present') {
    const rec: HereRecord = {
      ...(await d.ownerFields(other?.path)),
      task: id,
      subtask,
      attempt,
      kind: 'verify',
      lineage: last?.lineage ?? attempt,
      tier: last?.tier ?? briefTier,
      alias: last?.alias ?? d.cfg().tierMap[briefTier],
      verdict: 'pending',
      sha,
      at: t,
      ...(last?.agentId ? { agentId: last.agentId } : {}),
      briefPath,
      purpose: header?.purpose ?? 'build',
      ...(here ? { here: root } : {}),
    }
    await d.saveAttempts(ref, [...all, rec])
  }
  const rec = attemptsFor(await d.loadAttempts(ref), subtask).find(r => r.attempt === attempt && (r as HereRecord).adhoc !== true)
  const spawn: SpawnRecord = {
    key: `verify-${id}-${subtask}-${attempt}${target.rejudge ? `-rejudge-${t}` : ''}`,
    task: id,
    subtask,
    adhoc: false,
    attempt,
    lineage: rec?.lineage ?? attempt,
    tier: rec?.tier ?? briefTier,
    alias: rec?.alias ?? d.cfg().tierMap[briefTier],
    budget: parseBudget(header?.budget, DEFAULT_BUDGET),
    purpose: header?.purpose ?? 'build',
    briefPath,
    prompt: spawnPrompt(briefPath),
    description: spawnDescription(id, card.title),
    subagentType: agentTypeFor(card.domain, d.cfg().agentTypes, (await storeGet<string[]>($, K.agentTypes)) ?? []),
    cwd: repo,
    ...(rec?.agentId ? { agentId: rec.agentId } : {}),
    at: t,
    ...(here ? { here: root } : {}),
    ...(other ? { repo: other.path } : {}),
  }
  const rendered = await d.finalize(spawn, report)
  await mirrorVerifyReview($, d, spawn, rendered)
  const rejudged = target.rejudge ? [`re-judging attempt ${attemptOf(attempt, spawn.budget)} at ${sha}`] : []
  return [...rejudged, ...(redNote ? [redNote] : []), `${head}: no spawn — the verifier ran on ${here ? `the shared checkout ${root}` : `worktree ${repo}`} at ${sha.slice(0, 7)} (base ${made.base})`, `synthetic report: ${report}`, rendered.full].join('\n')
}
