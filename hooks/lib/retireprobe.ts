// MOD-608: the landed-work check: retireProbe, with the three helpers only it calls (commitPredates, patchOnTarget, cardOnRef).
// The helpers that stay in hooks/register.ts (they read or write that file's own state) come in as one parameter, `d`, built
// there bound to the engine interface for each call. Each function takes the engine interface as a parameter and passes it
// on; none stores it and this file holds no module state, so it imports nothing from hooks/register.ts. Commands run
// through `d.run`, so every argv still passes the refusal check in register.ts.
import { isSha } from './allow'
import { cardMatches, cardNamesFromLsTree } from './dispatch'
import { landedSha, predatesSpawn } from './verdicttool'
import { cardReadsMerged, matchPatchId, onBranch } from './attempts'
import type { Host, RunOut } from './regtypes'

/** The helpers of hooks/register.ts that the landed-work check calls and that must stay there; each is already bound to the engine interface. */
export type RetireDeps = {
  run: (argv: string[], init?: { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number }) => Promise<RunOut>
  landingTarget: (root: string, other: boolean) => Promise<{ ref: string; dir: string }>
}

/** MOD-534 (#765): how a commit's patch is printed for `git patch-id --stable`, the same for the judged commit and for the window of the target. */
export const PATCH_ARGS = ['-p', '--no-color', '--no-ext-diff', '--no-renames', '--format=commit %H']

/** MOD-324: does the sha's committer time predate the spawn `at` (ms)? A git read that fails says false. */
export async function commitPredates($: Host, d: RetireDeps, root: string, sha: string, at: number): Promise<boolean> {
  const r = await d.run(['git', '-C', root, 'log', '-1', '--format=%ct', sha], { cwd: root, timeoutMs: 10000 })
  if (!r.ok || r.exitCode !== 0) return false
  return predatesSpawn(/^\d+$/.test(r.stdout.trim()) ? Number(r.stdout.trim()) : NaN, at)
}

/** MOD-533: the card of a task on a ref in a repo's card folder, undefined when not found. Any ref but `origin/main` is read through its sha (the allowlist names only origin/main and a sha). */
export async function cardOnRef($: Host, d: RetireDeps, root: string, ref: string, dir: string, task: string): Promise<{ text: string; landedSha?: string } | undefined> {
  let at = ref
  if (ref !== 'origin/main') {
    const r = await d.run(['git', '-C', root, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: root, timeoutMs: 10000 })
    const sha = r.ok && r.exitCode === 0 ? r.stdout.trim() : ''
    if (!isSha(sha)) return undefined
    at = sha
  }
  const listed = await d.run(['git', '-C', root, 'ls-tree', '--name-only', at, `${dir}/`], { cwd: root, timeoutMs: 10000 })
  if (!listed.ok || listed.exitCode !== 0) return undefined
  const name = cardMatches(cardNamesFromLsTree(listed.stdout), task)[0]
  if (name === undefined) return undefined
  const shown = await d.run(['git', '-C', root, 'show', `${at}:${dir}/${name}`], { cwd: root, timeoutMs: 10000 })
  if (!shown.ok || shown.exitCode !== 0) return undefined
  // MOD-535: a card that reads merged names the commit that last touched it on that ref
  const l = cardReadsMerged(shown.stdout) ? await d.run(['git', '-C', root, 'log', '-1', '--format=%H', at, '--', `${dir}/${name}`], { cwd: root, timeoutMs: 10000 }) : undefined
  const landed = l?.ok && l.exitCode === 0 ? l.stdout.trim() : ''
  return { text: shown.stdout, ...(isSha(landed) ? { landedSha: landed } : {}) }
}

/** MOD-534: the commit on `ref` in `root`, from an hour before `at` to thirty days after, whose patch id equals `patchId`; undefined when none or when a command gave no answer. */
export async function patchOnTarget($: Host, d: RetireDeps, root: string, ref: string, patchId: string, at: number): Promise<string | undefined> {
  const secs = Math.floor(at / 1000)
  const log = await d.run(['git', '-C', root, 'log', '--no-merges', '-n', '300', `--since=@${secs - 3600}`, `--until=@${secs + 30 * 86400}`, ...PATCH_ARGS, ref, '--'], { cwd: root, timeoutMs: 20000 })
  if (!log.ok || log.exitCode !== 0 || log.stdout.trim() === '') return undefined
  const ids = await d.run(['git', '-C', root, 'patch-id', '--stable'], { cwd: root, stdin: log.stdout, timeoutMs: 20000 })
  return ids.ok && ids.exitCode === 0 ? matchPatchId(patchId, ids.stdout.split('\n')) : undefined
}

/**
 * What read-only git calls say of a task's last attempt: is its sha on the configured target (`baseRef`, else origin/main; MOD-533), is its patch already on the session's
 * current branch (MOD-101, #158: work lands on a long-lived branch by cherry-pick, so its sha never reaches the target),
 * does its card read merged or landed (on the target, else in the working tree). A task for another local repo is looked for in that repo,
 * against that repo's own target, by all three routes (MOD-533). undefined: could not say.
 */
export async function retireProbe($: Host, d: RetireDeps, task: string, sha: string | undefined, repo?: string, cardOnly = false, baseSha?: string, at?: number, patchId?: string, verdictAt?: number): Promise<{ ancestor?: boolean; picked?: boolean; card?: string; landedSha?: string; root: string; on?: string }> {
  const sessionHome = await $.session.root()
  const other = repo !== undefined && repo.replace(/\/+$/, '') !== sessionHome.replace(/\/+$/, '')
  const root = other ? (repo as string).replace(/\/+$/, '') : sessionHome
  const land = await d.landingTarget(root, other)
  const out: { ancestor?: boolean; picked?: boolean; card?: string; landedSha?: string; root: string; on?: string } = { root: root.replace(/\/+$/, '') }
  if (!cardOnly && sha !== undefined && isSha(sha)) {
    // MOD-324: no base recorded (an attempt spawned before 0.9.51): a commit older than the spawn is not this attempt's work
    let older = false
    if (baseSha === undefined && at !== undefined) older = await commitPredates($, d, root, sha, at)
    // MOD-316: the dispatch base is an ancestor of the target trivially: it is no landing, so the ancestry read is skipped for it
    if (!older && landedSha(sha, baseSha)) {
      const r = await d.run(['git', '-C', root, 'merge-base', '--is-ancestor', sha, land.ref], { cwd: root, timeoutMs: 10000 })
      if (r.ok && r.exitCode === 0) return { ...out, ancestor: true, landedSha: sha }
      if (r.ok && r.exitCode === 1) out.ancestor = false
    }
    // MOD-101: git cherry's answer, spelled as a log the allowlist knows: `=` marks a commit of the sha's side with a patch-equal commit on the range's left, `>` one without.
    // Landed means at least one `=` and no `>`; an empty list proves nothing (and, for a consistent verdict only, as the ancestry check is)
    // the left side is HEAD for the session's own repo (whatever the branch), and a task for another local repo's target in that repo (MOD-533)
    const range = `${other ? land.ref : 'HEAD'}...${sha}`
    const cherry = (side: string) => d.run(['git', '-C', root, 'log', '--cherry-mark', side, '--no-merges', '--format=%m%H', range], { cwd: root, timeoutMs: 10000 })
    const c = older ? undefined : await cherry('--right-only')
    if (c?.ok && c.exitCode === 0) {
      const marks = c.stdout.split('\n').map(l => l.trim()[0]).filter(Boolean)
      if (marks.includes('=') && !marks.includes('>')) {
        // MOD-535: the landing found, the same log from the other side names the commit on the target
        const left = await cherry('--left-only')
        const hit = left.ok && left.exitCode === 0 ? left.stdout.split('\n').map(l => l.trim()).find(l => l.startsWith('=')) : undefined
        // MOD-552: the session repo's checked-out branch, named when it is not the target's
        const br = other ? undefined : await d.run(['git', '-C', root, 'rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root, timeoutMs: 10000 })
        const on = br?.ok && br.exitCode === 0 ? onBranch(br.stdout, land.ref) : undefined
        return { ...out, picked: true, ...(hit && isSha(hit.slice(1)) ? { landedSha: hit.slice(1) } : {}), ...(on ? { on } : {}) }
      }
      if (marks.length > 0) out.picked = false
    }
    // MOD-534: the judged commit pruned, its recorded patch id looked for among the target's commits near the verdict (a window that gives no answer is no "not landed")
    if (patchId !== undefined && !older && landedSha(sha, baseSha)) {
      const there = await d.run(['git', '-C', root, 'rev-parse', '--verify', '--quiet', `${sha}^{commit}`], { cwd: root, timeoutMs: 10000 })
      if (there.ok && there.exitCode === 1) {
        const hit = await patchOnTarget($, d, root, land.ref, patchId, verdictAt ?? at ?? Date.now())
        if (hit !== undefined) return { ...out, picked: true, landedSha: hit }
      }
    }
  }
  if (other) {
    // the card: that repo's target and card folder first, else the session repo's target and card folder
    const mine = await d.landingTarget(sessionHome, false)
    const there = await cardOnRef($, d, root, land.ref, land.dir, task)
    const found = there ?? (await cardOnRef($, d, sessionHome, mine.ref, mine.dir, task))
    return found === undefined ? out : { ...out, ...(there ? {} : { root: sessionHome.replace(/\/+$/, '') }), card: found.text, ...(found.landedSha ? { landedSha: found.landedSha } : {}) }
  }
  const dir = land.dir
  const onTarget = await cardOnRef($, d, root, land.ref, dir, task)
  if (onTarget !== undefined) Object.assign(out, { card: onTarget.text, ...(onTarget.landedSha ? { landedSha: onTarget.landedSha } : {}) })
  if (out.card !== undefined && cardReadsMerged(out.card)) return out
  // MOD-101: the working tree's card, for a branch that carries the card commit itself
  try {
    const tree = `${root}/${dir}`
    const wname = cardMatches((await $.fs.list(tree)).map(e => e.name), task).sort()[0]
    if (wname !== undefined) {
      const text = await $.fs.read(`${tree}/${wname}`)
      if (cardReadsMerged(text)) out.card = text
      else if (out.card === undefined) out.card = text
    }
  } catch {
    // no working-tree card: the target's answer stands
  }
  return out
}
