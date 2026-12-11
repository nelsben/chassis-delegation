// MOD-649: the merge finish of `/delegation merge --finish`: mergeFinish, mergeFinishGone and finishRecord, with MERGED_CAP, which only
// they read. The helpers that stay in hooks/register.ts (they read or write that file's own state, or are shared with other code) come in
// as one parameter, `d`, built there bound to the engine interface for each call; `d.cfg()` reads the live config (it is reassigned during
// a session, so it is never copied). The three module variables the code sets in that file go through `d.setMergeCtx`, `d.setLandRepo`
// and `d.setParentLine`; this file assigns none. It takes the engine interface as a parameter and passes it on; it stores none and holds
// no module state, so it imports nothing from hooks/register.ts. Commands run through `d.run`, so every argv still passes the refusal
// check in register.ts.
import type { MergeCtx } from './allow'
import { isSha } from './allow'
import { attemptsFor, patchRecord, type AttemptRecord } from './attempts'
import { issueRef } from './card'
import { cardDirPath, parseCard } from './dispatch'
import { earlyOn } from './early'
import { debug, exists, now, okOut, readText, storeGet } from './hosthelp'
import { nudgeLine, parentNudge } from './landnudge'
import {
  ANCESTOR_LEVELS,
  VERSION_FILE,
  cardDiff,
  closesOf,
  finishLeftovers,
  finishLines,
  finishStopLines,
  issueStepsRun,
  landedRef,
  latestVerdictRow,
  noWorktreeLine,
  notLandedIgnoredLine,
  ownerRepoOf,
  parentNumberOf,
  publishLine,
  remoteBlock,
  siblingsOf,
  squashIn,
  touchesVersion,
  twinIn,
  versionOf,
  type Ancestor,
  type CloseResult,
  type MergedEntry,
} from './mergecmd'
import type { MergeConf } from './mergeprepare'
import type { PostVisibility } from './postrule'
import { postRefusal } from './postrule'
import { partialOf } from './reconcile'
import { K } from './regconst'
import type { Config, Host, MergePrep, RunOut, TaskRef } from './regtypes'
import type { BrainStamp } from './brain'
import type { RecentVerdict } from './compaction'
import type { OutcomeEvent } from './reminders'
import { gitConfigValue } from './redact'
import { isEpicView } from './tree'
import { landedSha } from './verdicttool'

/** MOD-233: merged.<sid> keeps its newest entries, like recent. */
const MERGED_CAP = 50

/** The helpers of hooks/register.ts that the merge finish calls and that must stay there; each is already bound to the engine interface. */
export type MergeFinishDeps = {
  run: (argv: string[], init?: { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number }) => Promise<RunOut>
  appendLedger: (row: Record<string, unknown>) => Promise<unknown>
  brainStampNow: () => Promise<BrainStamp | undefined>
  cardNameIn: (dir: string, id: string) => Promise<string | undefined>
  cardRepo: () => Promise<string>
  clearOwed: (label: string) => Promise<void>
  dropPathLogs: (records: readonly { agentId?: string | undefined }[]) => Promise<void>
  isIgnored: (dir: string, rel: string) => Promise<boolean>
  ledgerAt: (root: string) => Promise<{ text: string }>
  loadAttempts: (ref: TaskRef) => Promise<AttemptRecord[]>
  loadAttemptsRaw: (ref: TaskRef) => Promise<AttemptRecord[]>
  saveAttempts: (ref: TaskRef, records: readonly AttemptRecord[]) => Promise<void>
  mergeWorktree: (root: string, id: string) => Promise<{ path: string; branch: string } | undefined>
  originOwnerAt: (dir: string) => Promise<string | undefined>
  raiseReminder: (name: string, fields?: { task?: string; subtask?: string; attempt?: number; agentId?: string }) => Promise<void>
  settleReminders: (ev: OutcomeEvent) => Promise<void>
  readRecent: (rows: readonly RecentVerdict[]) => RecentVerdict[]
  redraw: () => void
  releaseBlocked: (dir: string, session: string, mergedId: string) => Promise<string[]>
  repoVisibility: (cwd: string, ownerRepo: string | undefined) => Promise<PostVisibility>
  sessionIdOf: () => Promise<string>
  storeSet: (key: string, value: unknown) => Promise<void>
  unlockWorktree: (repo: string, worktree: string) => Promise<void>
  splitLabel: (label: string) => { task: string; subtask: string }
  whyOf: (r: RunOut) => string
  setMergeCtx: (ctx: MergeCtx | undefined) => void
  setLandRepo: (repo: string) => void
  setParentLine: (line: string | undefined) => void
  /** The live config, read at the moment of the call. */
  cfg: () => Config
}

export async function mergeFinish($: Host, d: MergeFinishDeps, o: { root: string; repo: string; keptDir?: string; conf: MergeConf; id: string; def: string; cardDir: string; discard: boolean; /** MOD-546: the target has no copy on the remote */ local?: boolean }): Promise<string> {
  const { root, repo, keptDir, conf, id, def, cardDir, discard, local } = o
  const ref = landedRef(def, local)
  const wt = await d.mergeWorktree(repo, id)
  if (!wt) return mergeFinishGone($, d, { root, repo, keptDir, conf, id, def, cardDir, local })
  const name = keptDir !== undefined ? await d.cardNameIn(keptDir, id) : await d.cardNameIn(`${repo}/${cardDir}`, id)
  const keptPath = keptDir !== undefined && name ? `${keptDir}/${name}` : undefined
  const cardRel = keptDir === undefined && name ? `${cardDir}/${name}` : undefined
  d.setMergeCtx({ root: repo, worktree: wt.path, branch: wt.branch, baseRef: ref, id, ...(cardRel ? { cardRel } : {}) })
  const ignored = cardRel !== undefined && (await d.isIgnored(repo, cardRel))
  // MOD-189: the card's issue and parent, read before the root card goes
  const finishCardText = keptPath !== undefined ? await readText($, keptPath) : cardRel ? ((await readText($, `${repo}/${cardRel}`)) ?? (await readText($, `${wt.path}/${cardRel}`))) : undefined
  const finishCard = finishCardText ? parseCard(finishCardText) : undefined
  const originRepo = await d.originOwnerAt(repo)
  const cardIssue = finishCard && !('error' in finishCard) ? issueRef(finishCard.fields.issue, originRepo) : undefined
  const cardParent = finishCard && !('error' in finishCard) ? issueRef(finishCard.fields.parent, originRepo) : undefined
  const cardPartial = finishCard && !('error' in finishCard) ? partialOf(finishCard.fields.partial) : false
  const fetched = local ? undefined : await d.run(['git', '-C', repo, 'fetch', 'origin'], { cwd: repo, timeoutMs: 120000 })
  if (fetched && (!fetched.ok || fetched.exitCode !== 0)) return `${id}: git fetch origin failed in the main checkout: ${d.whyOf(fetched)}`
  const head = (okOut(await d.run(['git', '-C', wt.path, 'rev-parse', 'HEAD'], { cwd: wt.path, timeoutMs: 15000 })) ?? '').trim()
  if (!isSha(head)) return `${id}: could not read the worktree's head in ${wt.path}`
  // the head itself on origin/<default>, or its rebased twin (same tree, same subject)
  let sha: string | undefined
  let squashed = false
  // MOD-316: a head equal to the dispatch base is an unbuilt worktree, not a landing (unless a merge-prepare saw this very head)
  const finishBase = attemptsFor(await d.loadAttempts({ task: id }), 'main').findLast(r => r.baseSha !== undefined)?.baseSha
  const preparedHead = (await storeGet<MergePrep>($, K.mergePrep(id, await d.cardRepo())))?.head === head
  const anc = await d.run(['git', '-C', repo, 'merge-base', '--is-ancestor', head, ref], { cwd: repo, timeoutMs: 15000 })
  if (anc.ok && anc.exitCode === 0 && (preparedHead || landedSha(head, finishBase))) sha = head
  else {
    const mine = (okOut(await d.run(['git', '-C', wt.path, 'log', '-1', '--format=%T%x09%s', 'HEAD'], { cwd: wt.path, timeoutMs: 15000 })) ?? '').trim()
    const [tree = '', ...subject] = mine.split('\t')
    const theirs = okOut(await d.run(['git', '-C', repo, 'log', '--format=%H%x09%T%x09%s', '-n', '200', ref], { cwd: repo, timeoutMs: 15000 })) ?? ''
    const others = theirs.split('\n').filter(l => l.split('\t')[0] !== head).join('\n')
    if (tree !== '') sha = twinIn(others, tree, subject.join('\t'))
    // MOD-319: with mergeStyle squash, a commit with the head's tree and another sha is the landing
    if (!sha && !local && conf.mergeStyle === 'squash') {
      sha = squashIn(others, head, tree)
      if (sha) squashed = true
    }
  }
  if (!sha) return ignored ? notLandedIgnoredLine(id, wt.branch, head, def, local) : `${id}: ${wt.branch} is not in ${ref} yet`
  const short = sha.slice(0, 10)
  // MOD-142 (#231): untracked and git-ignored files in the worktree are not on origin; list them before anything is cleaned up
  const notes: string[] = []
  let leftovers: string[] = []
  const wtState = await d.run(['git', '-C', wt.path, 'status', '--porcelain', '--ignored', '--untracked-files=all'], { cwd: wt.path, timeoutMs: 30000 })
  if (!wtState.ok || wtState.exitCode !== 0) notes.push(`note: could not list untracked or ignored files in ${wt.path}: ${d.whyOf(wtState)}`)
  else leftovers = finishLeftovers(wtState.stdout, undefined, conf.finishSkip)
  if (leftovers.length > 0 && !discard) return finishStopLines(id, wt.path, leftovers).join('\n')
  // the root card goes only when the merged card on origin says the same (status aside; a Review section may be extra); a git-ignored card is the only copy and stays (MOD-86)
  if (cardRel && !ignored) {
    const merged = okOut(await d.run(['git', '-C', repo, 'show', `${sha}:${cardRel}`], { cwd: repo, timeoutMs: 15000 }))
    if (merged === undefined) return `${id}: ${cardRel} is not in ${ref} at ${short}; the root card is left and nothing else was done`
    const rootCard = (await readText($, `${repo}/${cardRel}`)) ?? ''
    const diff = cardDiff(merged, rootCard)
    if (diff.length > 0) return [`${id}: the merged card on ${ref} differs from ${cardRel} (status aside); the root card is left and nothing else was done:`, ...diff.slice(0, 20), ...(diff.length > 20 ? [`… ${diff.length - 20} more`] : [])].join('\n')
    const cleaned = await d.run(['git', '-C', repo, 'clean', '-q', '-f', '--', cardRel], { cwd: repo, timeoutMs: 15000 })
    if (!cleaned.ok || cleaned.exitCode !== 0) return `${id}: the root card ${cardRel} was not removed: ${d.whyOf(cleaned)}`
  }
  // the version this merge releases: what the prepare saw, else the branch against origin
  const prep = await storeGet<MergePrep>($, K.mergePrep(id, await d.cardRepo()))
  let version = prep && prep.head === head ? prep.version : undefined
  if (!prep || prep.head !== head) {
    const names = okOut(await d.run(['git', '-C', wt.path, 'diff', '--name-only', `${ref}...HEAD`], { cwd: wt.path, timeoutMs: 15000 })) ?? ''
    version = touchesVersion(names) ? versionOf(await readText($, `${wt.path}/${VERSION_FILE}`)) : undefined
  }
  const pulled = local ? undefined : await d.run(['git', '-C', repo, 'pull', '--ff-only'], { cwd: repo, timeoutMs: 120000 })
  if (pulled && (!pulled.ok || pulled.exitCode !== 0)) return `${id}: git pull --ff-only failed in the main checkout: ${d.whyOf(pulled)}; the worktree and branch are left`
  // MOD-152: a lock a crashed or killed verify left must not stop the finish; its failure (not locked) is ignored
  await d.unlockWorktree(repo, wt.path)
  const removed = await d.run(['git', '-C', repo, 'worktree', 'remove', wt.path], { cwd: repo, timeoutMs: 60000 })
  const removedOk = removed.ok && removed.exitCode === 0
  if (!removedOk) {
    // MOD-142: git removes ignored files but not untracked ones; stop here so a second finish completes the job (branch kept, no merged row)
    const untracked = wtState.ok && wtState.exitCode === 0 ? finishLeftovers(wtState.stdout, '??', conf.finishSkip).length : 0
    if (untracked > 0) return [...notes, `${id}: on ${ref} at ${short}; ${local ? 'landed' : 'root card and pull done'}, but the worktree and branch are kept`, `note: the worktree ${wt.path} was not removed: it still holds ${untracked} untracked files (git removes ignored files but not untracked ones); delete them, then run /delegation merge ${id} --finish again`].join('\n')
    notes.push(`note: the worktree ${wt.path} was not removed: ${d.whyOf(removed)}`)
  } else if (leftovers.length > 0) notes.push(`note: discarded ${leftovers.length} untracked or ignored files from ${wt.path}`)
  const dropped = await d.run(['git', '-C', repo, 'branch', '-D', wt.branch], { cwd: repo, timeoutMs: 15000 })
  if (!dropped.ok || dropped.exitCode !== 0) notes.push(`note: the branch ${wt.branch} was not deleted: ${d.whyOf(dropped)}`)
  return finishRecord($, d, {
    cards: keptDir ?? cardDirPath(repo, cardDir),
    root: repo, session: root, id, def, sha, branch: wt.branch, version, notes, cardIssue, cardParent, partial: cardPartial, local,
    header: `${id}: on ${ref} at ${short}${sha === head ? '' : squashed ? ' (squash of the worktree head)' : ' (the rebased twin of the worktree head)'}; ${ignored ? 'root card kept (git-ignored), ' : cardRel && !local ? 'root card removed, ' : ''}${local ? '' : 'main pulled, '}worktree and branch removed`,
  })
}

/**
 * MOD-309 (#415): `merge --finish` when the task's worktree is already gone (a by-hand landing). The candidate is the prepared head,
 * else the last main attempt's sha, else the newest consistent verdict row's sha; it must be in origin/<default> (itself or a rebased
 * twin). The recording steps are the worktree path's, minus the worktree steps.
 */
async function mergeFinishGone($: Host, d: MergeFinishDeps, o: { root: string; repo: string; keptDir?: string; conf: MergeConf; id: string; def: string; cardDir: string; local?: boolean }): Promise<string> {
  const { root, repo, keptDir, conf, id, def, cardDir, local } = o
  const ref = landedRef(def, local)
  const keyRepo = await d.cardRepo()
  const prep = await storeGet<MergePrep>($, K.mergePrep(id, keyRepo))
  const attempts = attemptsFor(await d.loadAttempts({ task: id }), 'main')
  const ledger = d.cfg().ledgerFile ? (await d.ledgerAt(root)).text : ''
  const row = latestVerdictRow(ledger, id)
  const cand = [prep?.head, attempts.at(-1)?.sha, row && row.verdict === 'consistent' ? row.sha : undefined].find((c): c is string => c !== undefined && isSha(c))
  if (!cand) return noWorktreeLine(id)
  const name = keptDir !== undefined ? await d.cardNameIn(keptDir, id) : await d.cardNameIn(`${repo}/${cardDir}`, id)
  const keptPath = keptDir !== undefined && name ? `${keptDir}/${name}` : undefined
  const cardRel = keptDir === undefined && name ? `${cardDir}/${name}` : undefined
  const cardText = keptPath !== undefined ? await readText($, keptPath) : cardRel ? await readText($, `${repo}/${cardRel}`) : undefined
  const card = cardText ? parseCard(cardText) : undefined
  const domain = card && !('error' in card) ? String(card.fields.domain ?? '').trim() : ''
  if (!/^[A-Za-z0-9_-]+$/.test(domain)) return noWorktreeLine(id)
  const branch = `agent/${domain}/${id}`
  // the worktree is the root (no other exists); spelled `<root>/.` because allow.ts treats a root equal to the worktree as the worktree and would refuse the root's pull, clean and branch -D
  d.setMergeCtx({ root: repo, worktree: `${repo}/.`, branch, baseRef: ref, id, ...(cardRel ? { cardRel } : {}) })
  const originRepo = await d.originOwnerAt(repo)
  const cardIssue = card && !('error' in card) ? issueRef(card.fields.issue, originRepo) : undefined
  const cardParent = card && !('error' in card) ? issueRef(card.fields.parent, originRepo) : undefined
  const cardPartial = card && !('error' in card) ? partialOf(card.fields.partial) : false
  const ignored = cardRel !== undefined && (await d.isIgnored(repo, cardRel))
  const fetched = local ? undefined : await d.run(['git', '-C', repo, 'fetch', 'origin'], { cwd: repo, timeoutMs: 120000 })
  if (fetched && (!fetched.ok || fetched.exitCode !== 0)) return `${id}: git fetch origin failed in the main checkout: ${d.whyOf(fetched)}`
  const notYet = `${id}: no worktree on ${branch} and ${cand} is not in ${ref} yet; nothing to merge`
  const mine = (okOut(await d.run(['git', '-C', repo, 'log', '-1', '--format=%T%x09%s', cand], { cwd: repo, timeoutMs: 15000 })) ?? '').trim()
  if (mine === '') return notYet
  // MOD-316: a candidate equal to the dispatch base is an unbuilt attempt, not a landing (unless a merge-prepare saw this very head)
  const base = attempts.findLast(r => r.baseSha !== undefined)?.baseSha
  let sha: string | undefined
  const anc = await d.run(['git', '-C', repo, 'merge-base', '--is-ancestor', cand, ref], { cwd: repo, timeoutMs: 15000 })
  if (anc.ok && anc.exitCode === 0 && (prep?.head === cand || landedSha(cand, base))) sha = cand
  else {
    const [tree = '', ...subject] = mine.split('\t')
    const theirs = okOut(await d.run(['git', '-C', repo, 'log', '--format=%H%x09%T%x09%s', '-n', '200', ref], { cwd: repo, timeoutMs: 15000 })) ?? ''
    if (tree !== '') sha = twinIn(theirs.split('\n').filter(l => l.split('\t')[0] !== cand).join('\n'), tree, subject.join('\t'))
  }
  if (!sha) return notYet
  const short = sha.slice(0, 10)
  const notes: string[] = []
  if (cardRel && !ignored) {
    const merged = okOut(await d.run(['git', '-C', repo, 'show', `${sha}:${cardRel}`], { cwd: repo, timeoutMs: 15000 }))
    if (merged === undefined) return `${id}: ${cardRel} is not in ${ref} at ${short}; the root card is left and nothing else was done`
    const diff = cardDiff(merged, (await readText($, `${repo}/${cardRel}`)) ?? '')
    if (diff.length > 0) return [`${id}: the merged card on ${ref} differs from ${cardRel} (status aside); the root card is left and nothing else was done:`, ...diff.slice(0, 20), ...(diff.length > 20 ? [`… ${diff.length - 20} more`] : [])].join('\n')
    const cleaned = await d.run(['git', '-C', repo, 'clean', '-q', '-f', '--', cardRel], { cwd: repo, timeoutMs: 15000 })
    if (!cleaned.ok || cleaned.exitCode !== 0) return `${id}: the root card ${cardRel} was not removed: ${d.whyOf(cleaned)}`
  }
  const pulled = local ? undefined : await d.run(['git', '-C', repo, 'pull', '--ff-only'], { cwd: repo, timeoutMs: 120000 })
  if (pulled && (!pulled.ok || pulled.exitCode !== 0)) return `${id}: git pull --ff-only failed in the main checkout: ${d.whyOf(pulled)}; the branch is left`
  const here = await d.run(['git', '-C', repo, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], { cwd: repo, timeoutMs: 15000 })
  if (here.ok && here.exitCode === 0) {
    const dropped = await d.run(['git', '-C', repo, 'branch', '-D', branch], { cwd: repo, timeoutMs: 15000 })
    if (!dropped.ok || dropped.exitCode !== 0) notes.push(`note: the branch ${branch} was not deleted: ${d.whyOf(dropped)}`)
  }
  return finishRecord($, d, {
    cards: keptDir ?? cardDirPath(repo, cardDir),
    root: repo, session: root, id, def, sha, branch, version: prep && prep.head === cand ? prep.version : undefined, notes, cardIssue, cardParent, partial: cardPartial, local,
    header: `${id}: on ${ref} at ${short} (worktree already gone); card recorded`,
  })
}

/** MOD-309: the recording half of a finish, shared by the worktree path and the worktree-gone path: the attempt record, the merged row, the owed row, the merged list, the issue closes and the printed block. */
async function finishRecord($: Host, d: MergeFinishDeps, o: { root: string; session: string; cards: string; id: string; def: string; sha: string; branch: string; version: string | undefined; notes: string[]; cardIssue: number | undefined; cardParent: number | undefined; /** MOD-460 (#696) */ partial: boolean; /** MOD-546 */ local?: boolean; header: string }): Promise<string> {
  const { root, session, cards, id, def, sha, branch, version, notes, cardIssue, cardParent, partial, local, header } = o
  // the record, the ledger row, this session's merged list
  const t = await now($)
  const sid = await d.sessionIdOf()
  const recent = sid ? d.readRecent((await storeGet<RecentVerdict[]>($, K.recent(sid))) ?? []) : []
  const prRef = [...recent].reverse().find(r => d.splitLabel(r.task).task === id && r.pr)?.pr
  const pr = prRef ? /(\d+)\s*$/.exec(prRef)?.[1] : undefined
  try {
    // MOD-97: the merge is of the session repo's worktree, so of that repo's attempt
    const records = await d.loadAttempts({ task: id })
    const last = attemptsFor(records, 'main').at(-1)
    if (last) await d.saveAttempts({ task: id }, patchRecord(await d.loadAttemptsRaw({ task: id }), 'main', last.attempt, { retired: 'merged', retireTriedAt: t, retireCheckedAt: t, mergedSha: sha }))
  } catch (err) {
    debug($, `${id}: merge not recorded on the task: ${String(err)}`)
  }
  const stamp = await d.brainStampNow()
  await d.appendLedger({ kind: 'merged', task: id, sha, ...(pr ? { pr: Number(pr) } : {}), at: t, ...(sid ? { sessionId: sid } : {}), ...(stamp ? { brain: stamp } : {}), route: 'tool', root, ...(local ? { local: true } : {}) })
  await d.clearOwed(id)
  try {
    await d.dropPathLogs(await d.loadAttemptsRaw({ task: id }))
  } catch (err) {
    debug($, `${id}: path lists not dropped: ${String(err)}`)
  }
  if (sid) {
    const list = ((await storeGet<MergedEntry[]>($, K.merged(sid))) ?? []).filter(m => m.task !== id)
    await d.storeSet(K.merged(sid), [...list, { task: id, sha, ...(version ? { version } : {}), at: t }].slice(-MERGED_CAP))
  }
  try {
    await $.store.delete(K.mergePrep(id, await d.cardRepo()))
  } catch {
    // it expires with nothing reading it
  }
  // the loaded clone pulls too, when it is a git checkout other than this one
  const loaded = $.plugin.root.replace(/\/+$/, '')
  const loadedClone = version && loaded !== root && (await exists($, `${loaded}/.git`)) ? loaded : undefined
  // MOD-545: issue steps only when both origins name the same repo
  let closeRepo: string | undefined
  // MOD-637: the repo the lines would go to; with no issue it comes from the repo's git config (no command runs)
  let own: string | undefined
  if (cardIssue === undefined) own = ownerRepoOf(gitConfigValue((await readText($, `${root}/.git/config`)) ?? '', 'remote "origin"', 'url') ?? '') || undefined
  if (cardIssue !== undefined) {
    own = ownerRepoOf(okOut(await d.run(['git', '-C', root, 'remote', 'get-url', 'origin'], { cwd: root, timeoutMs: 15000 })) ?? '')
    const sessionRepo = await d.originOwnerAt(session)
    closeRepo = issueStepsRun(session === root, sessionRepo, own) ? own : undefined
  }
  // MOD-637: with an empty redaction list, a repo that is not private gets no close and no printed push line
  const vis = d.cfg().redact.length === 0 ? await d.repoVisibility(root, own) : 'private'
  const heldReason = postRefusal(own ?? 'origin', vis, 0)
  // MOD-195: the parent's sub-issues, read with the MOD-194 shape (MOD-197: the merge allowlist passes that one view once landRepo is the origin's)
  let siblings: { number: number; state: string }[] | undefined
  let parentEpic = false
  // MOD-286: the ancestors above the direct parent as read, and the read that failed
  const above: Ancestor[] = []
  let readFailed: { number: number; why: string } | undefined
  // MOD-200: the close and comment shapes are bound to this repo while the merge runs
  if (cardIssue !== undefined && closeRepo) d.setLandRepo(closeRepo)
  if (cardIssue !== undefined && cardParent !== undefined && closeRepo && !partial) {
    const viewOf = (n: number) => d.run(['gh', 'issue', 'view', String(n), '--repo', closeRepo, '--json', 'number,title,state,labels,body,subIssues,parent'], { cwd: root, timeoutMs: 60000 })
    const v = await viewOf(cardParent)
    // MOD-540: an epic is never closed by finish
    const epicOf = (out: string) => {
      try {
        return isEpicView(JSON.parse(out))
      } catch {
        return false
      }
    }
    if (v.ok && v.exitCode === 0) {
      siblings = siblingsOf(v.stdout)
      parentEpic = epicOf(v.stdout)
    }
    // MOD-286: while every level read so far closes, read the next one up (at most four levels above the task)
    let next = v.ok && v.exitCode === 0 ? parentNumberOf(v.stdout) : undefined
    while (siblings && next !== undefined && above.length < ANCESTOR_LEVELS - 1 && closesOf({ issue: cardIssue, ownerRepo: closeRepo, parent: cardParent, siblings, chain: [{ number: cardParent, siblings, epic: parentEpic }, ...above] }).ancestors.length === above.length + 1) {
      const r = await viewOf(next)
      if (!(r.ok && r.exitCode === 0)) {
        readFailed = { number: next, why: ((r.ok ? r.stderr || r.stdout : r.why).trim().split('\n')[0] ?? '').slice(0, 200) || 'no output' }
        break
      }
      const subs = siblingsOf(r.stdout)
      if (!subs) {
        readFailed = { number: next, why: 'no sub-issues in the view' }
        break
      }
      above.push({ number: next, siblings: subs, epic: epicOf(r.stdout) })
      next = parentNumberOf(r.stdout)
    }
  }
  // MOD-201: a finish that leaves an ancestor with open sub-issues sets the lead (MOD-286: the first one left open); one that closes them all sets none
  if (cardIssue !== undefined && cardParent !== undefined && !earlyOn(d.cfg(), 'planRoutine')) {
    const left = parentNudge(cardParent, cardIssue, siblings, above)
    await d.settleReminders({ on: 'lineSet', name: 'parentNudge' })
    d.setParentLine(left ? nudgeLine('parent', left) : undefined)
    if (left) await d.raiseReminder('parentNudge', { task: id })
    d.redraw()
  }
  // MOD-200: the mod runs the task close itself, then each ancestor close while every sub-issue of it is closed
  const closed: { task?: CloseResult; ancestors: CloseResult[] } = { ancestors: [] }
  const closedLines: string[] = []
  const chain: Ancestor[] = siblings && cardParent !== undefined ? [{ number: cardParent, siblings, epic: parentEpic }, ...above] : []
  const plan = closesOf({ ...(cardIssue !== undefined ? { issue: cardIssue } : {}), ...(closeRepo ? { ownerRepo: closeRepo } : {}), sha, ...(pr ? { pr: Number(pr) } : {}), ...(chain.length > 0 ? { chain } : {}), partial })
  const closeOne = async (c: { issue: number; comment: string }): Promise<CloseResult> => {
    const r = await d.run(['gh', 'issue', 'close', String(c.issue), '--repo', closeRepo as string, '--comment', c.comment], { cwd: root, timeoutMs: 60000 })
    if (r.ok && r.exitCode === 0) {
      closedLines.push(`closed #${c.issue}`)
      return { ok: true }
    }
    return { ok: false, why: (r.ok ? r.stderr || r.stdout : r.why).trim().replace(/\s+/g, ' ').slice(0, 200) || 'no output' }
  }
  if (plan.task && closeRepo && heldReason === undefined) {
    closed.task = await closeOne(plan.task)
    // one failed close stops the walk: the lines above it stay for the brain
    for (const a of plan.ancestors) {
      if (!closed.task.ok || closed.ancestors.some(c => !c.ok)) break
      closed.ancestors.push(await closeOne(a))
    }
  }
  const releaseLines = await d.releaseBlocked(cards, session, id)
  const lines = finishLines({
    branch,
    partial,
    ...(version ? { version } : {}),
    ...(loadedClone ? { loadedClone } : {}),
    ...(cardIssue !== undefined && closeRepo ? { issue: cardIssue, ownerRepo: closeRepo, sha, ...(cardParent !== undefined ? { parent: cardParent } : {}), ...(siblings ? { siblings } : {}), ...(chain.length > 0 ? { chain } : {}), ...(readFailed ? { readFailed } : {}), ...(pr ? { pr: Number(pr) } : {}), closed } : {}),
  })
  return [
    header,
    ...notes,
    ...closedLines,
    ...(heldReason !== undefined && cardIssue !== undefined && closeRepo ? [`issue #${cardIssue} not closed: ${heldReason}`] : []),
    ...releaseLines,
    // MOD-546: a target with no copy on the remote has nothing to delete there; an empty block is left out
    ...(lines.length > 0 ? [heldReason !== undefined ? `not printed: ${heldReason}` : remoteBlock('remote: run these lines verbatim (the mod never pushes):', lines)] : []),
    `${id} merged at ${sha}`,
    ...(version ? [`release v${version}: run the block above, then reload the window`] : []),
    ...(local ? (heldReason !== undefined ? (lines.length > 0 ? [] : [`not printed: ${heldReason}`]) : [publishLine(def)]) : []),
  ].join('\n')
}
