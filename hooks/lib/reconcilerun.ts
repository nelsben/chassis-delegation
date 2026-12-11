// MOD-642: the code of `/delegation tree reconcile` and the tree tool with reconcile: true: reconcileWith.
// The helpers that stay in hooks/register.ts (they read or write that file's own state, or are shared with other code)
// come in as one parameter, `d`, built there bound to the engine interface for each call; `d.cfg()` reads the live config
// (it is reassigned during a session, so it is never copied). The two module variables the code sets in that file go through
// `d.setLandRoot`; this file assigns none. It takes the engine interface as a parameter and passes it on; it stores none
// and holds no module state, so it imports nothing from hooks/register.ts. Commands run through `d.run`, so every argv still
// passes the refusal check in register.ts.
import { readText, debug, now } from './hosthelp'
import type { Host, Config, RunOut } from './regtypes'
import type { LedgerRow } from './storeloss'
import { gitConfigValue } from './redact'
import { ownerRepoOf } from './mergecmd'
import { labelNames } from './setup'
import { cardDirPath, type Card } from './dispatch'
import { issueRef } from './card'
import { closedByHand } from './statusmap'
import { TREE_BATCH_DEFAULT } from './landtree'
import { hasEpicLabel, isEpicView } from './tree'
import { withClosedLine } from './land'
import { cardsComment, childrenComment, doneComment, epicLines, epicsOf, isReopened, landedFor, partialOf, mergedCards, reconcileAllText, reconcileOf, reconcileText, type ReconcileArgs, type ReconSub, type Reconciled } from './reconcile'

/** The helpers of hooks/register.ts that the reconcile code calls and that must stay there; each is already bound to the engine interface. */
export type ReconcileDeps = {
  run: (argv: string[], init?: { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number }) => Promise<RunOut>
  loadRepoConfig: () => Promise<void>
  postBlocked: (root: string, ownerRepo: string) => Promise<string | undefined>
  pauseOffBudget: (ms: number) => Promise<boolean>
  indexedCards: (dir: string) => Promise<{ name: string; card: Card }[]>
  ledgerAt: (root: string) => Promise<{ text: string; rows: LedgerRow[]; size: number }>
  /** Sets the two module variables of hooks/register.ts the land code reads: the repo (`owner/name`, or empty) and the session root. */
  setLandRoot: (repo: string, root: string) => void
  /** The live config, read at the moment of the call. */
  cfg: () => Config
}

/**
 * MOD-288: `/delegation tree reconcile <n>|all [--confirm]` and the tree tool with reconcile: true. Reads the parent and one view per
 * open sub-issue with no in-flight card (at most 20), matches them against the merged cards and prints four lists
 * (done elsewhere; MOD-362: open with every sub-issue closed, the named parent among them; closed with open children; no match)
 * with the close lines. Without confirm it writes nothing and closes nothing; with confirm it runs the done-elsewhere closes, then
 * the closes of open sub-issues whose sub-issues are all closed, then the named parent's, which is tried only when every close it waits on ran.
 * MOD-299: `all` walks every open type:epic issue with one report. MOD-304: newest first, the read cap counts per epic (a child past it
 * is `not read` and names its epic), views after the first are paced 250 ms, and with no epic the label list says whether setup is owed.
 * MOD-364: six lists (the four above, plus open with cards under it and done with merged cards under it, which name a sub-issue that
 * cards name only as parent). A bare confirm closes done-elsewhere, open-with-every-sub-issue-closed and the named parent, never a
 * cardsDone entry; it prints `left for you` with the `--only` line for those. `only` (--only <n,n,…>) closes just the numbers given,
 * among the proposals of the run, and names each number that is no proposal.
 */
export async function reconcileWith($: Host, d: ReconcileDeps, a: ReconcileArgs): Promise<string> {
  if ('error' in a) return a.error
  await d.loadRepoConfig()
  const root = (await $.session.root()).replace(/\/+$/, '')
  const origin = gitConfigValue((await readText($, `${root}/.git/config`)) ?? '', 'remote "origin"', 'url')
  const ownerRepo = ownerRepoOf(origin ?? '')
  d.setLandRoot(ownerRepo ?? '', root)
  if (!ownerRepo) return `tree reconcile: origin is not a GitHub remote (${(origin ?? '').trim() || 'no url'})`
  if ('confirm' in a && a.confirm) {
    const blocked = await d.postBlocked(root, ownerRepo)
    if (blocked) return `refused: ${blocked}`
  }
  let viewsRun = 0
  const view = async (n: number): Promise<{ json: Record<string, unknown> } | { why: string }> => {
    // pauseOffBudget runs a sleep of whole seconds, so this is one second, not a quarter
    if ('all' in a && viewsRun++ > 0) await d.pauseOffBudget(1000)
    const r = await d.run(['gh', 'issue', 'view', String(n), '--repo', ownerRepo, '--json', 'number,title,state,labels,body,subIssues,stateReason'], { cwd: root, timeoutMs: 60000 })
    if (!r.ok) return { why: `gh did not run: ${r.why.trim().slice(0, 400)}` }
    if (r.exitCode !== 0) return { why: `gh issue view failed: ${(r.stderr || r.stdout).trim().slice(0, 400) || '(nothing on stderr)'}` }
    try {
      return { json: (JSON.parse(r.stdout) ?? {}) as Record<string, unknown> }
    } catch {
      return { why: 'gh printed something that is not JSON' }
    }
  }
  let epics: { number: number; title: string }[] = [{ number: 'issue' in a ? a.issue : 0, title: '' }]
  if ('all' in a) {
    const list = await d.run(['gh', 'issue', 'list', '--repo', ownerRepo, '--state', 'open', '--label', 'type:epic', '--limit', '100', '--json', 'number,title'], { cwd: root, timeoutMs: 60000 })
    if (!list.ok) return `tree reconcile all: gh did not run: ${list.why.trim().slice(0, 400)}`
    if (list.exitCode !== 0) return `tree reconcile all: gh issue list failed: ${(list.stderr || list.stdout).trim().slice(0, 400) || '(nothing on stderr)'}`
    try {
      epics = epicsOf(JSON.parse(list.stdout))
    } catch {
      return 'tree reconcile all: gh printed something that is not JSON'
    }
    if (epics.length === 0) {
      const labelsRun = await d.run(['gh', 'label', 'list', '--repo', ownerRepo, '--json', 'name', '--limit', '100'], { cwd: root, timeoutMs: 60000 })
      const labels = labelsRun.ok && labelsRun.exitCode === 0 ? labelNames(labelsRun.stdout) : undefined
      if (labels && !labels.includes('type:epic')) return `tree reconcile all: no type:epic label on ${ownerRepo}: run /delegation setup to create the tree labels`
    }
    if (epics.length === 0) return `tree reconcile all: no open type:epic issue on ${ownerRepo}; name one: /delegation tree reconcile <n>`
  }
  const cardDir = cardDirPath(root, d.cfg().cardDir)
  const cardsById = new Map<string, { status?: string; issue?: number; parent?: number; scope: string[]; title?: string; partial?: boolean }>()
  try {
    for (const { card: c } of await d.indexedCards(cardDir)) {
      const ref = issueRef(c.fields.issue, ownerRepo)
      const parentRef = issueRef(c.fields.parent, ownerRepo)
      cardsById.set(c.id, { status: c.status, scope: c.scope, title: c.title, ...(partialOf(c.fields.partial) ? { partial: true } : {}), ...(ref !== undefined ? { issue: ref } : {}), ...(parentRef !== undefined ? { parent: parentRef } : {}) })
    }
  } catch {
    // no card folder: no cards
  }
  const rows = (await d.ledgerAt(root)).rows
  const inFlight = new Set<number>()
  const openParents = new Map<number, string[]>() // MOD-362: parent -> the ids of the cards that are neither merged nor parked and name it (MOD-364: a map, not a set)
  for (const [id, c] of cardsById) {
    if (c.status === 'merged' || c.status === 'parked' || closedByHand(c.status)) continue
    if (c.issue !== undefined) inFlight.add(c.issue)
    if (c.parent !== undefined) openParents.set(c.parent, [...(openParents.get(c.parent) ?? []), id])
  }
  for (const ids of openParents.values()) ids.sort((x, y) => x.localeCompare(y))
  // MOD-340: ledger merged rows newest first, then cards whose status is merged that no row named
  const merged = mergedCards(rows, [...cardsById].map(([id, c]) => ({ id, ...c })))
  const subsOf = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v : v && typeof v === 'object' && Array.isArray((v as { nodes?: unknown }).nodes) ? (v as { nodes: unknown[] }).nodes : []).filter((s): s is Record<string, unknown> => !!s && typeof s === 'object' && typeof (s as { number?: unknown }).number === 'number')
  // MOD-362: true when gh returned fewer sub-issue nodes than its totalCount
  const cutShort = (v: unknown): boolean => !!v && typeof v === 'object' && !Array.isArray(v) && typeof (v as { totalCount?: unknown }).totalCount === 'number' && (v as { totalCount: number }).totalCount > subsOf(v).length
  const parts: { number: number; title: string; result: Reconciled }[] = []
  for (const epic of epics) {
    let viewed = 0
    const parent = await view(epic.number)
    if ('why' in parent) return `tree reconcile: ${parent.why}`
    const subs: ReconSub[] = []
    for (const s of subsOf(parent.json.subIssues).sort((x, y) => (x.number as number) - (y.number as number))) {
      const number = s.number as number
      const state = typeof s.state === 'string' ? s.state.toUpperCase() : ''
      const sub: ReconSub = { number, title: typeof s.title === 'string' ? s.title : '', state, subIssues: subsOf(s.subIssues).map(c => ({ number: c.number as number, state: typeof c.state === 'string' ? c.state : '' })) }
      if (state !== 'CLOSED' && !inFlight.has(number) && !openParents.has(number)) { // MOD-364: a sub-issue under an open card is not viewed
        if (viewed >= TREE_BATCH_DEFAULT) sub.read = false
        else {
          viewed++
          const v = await view(number)
          if ('why' in v) return `tree reconcile: #${number}: ${v.why}`
          sub.body = typeof v.json.body === 'string' ? v.json.body : ''
          // MOD-362: gh's view gives a sub-issue node no nested list, so the sub-issue's own view is the source of its sub-issues
          const own = subsOf(v.json.subIssues)
          if (own.length > 0) sub.subIssues = own.map(c => ({ number: c.number as number, state: typeof c.state === 'string' ? c.state : '' }))
          if (cutShort(v.json.subIssues)) sub.partial = true
          if (isReopened(v.json.stateReason)) sub.reopened = true // MOD-446: reopened by hand
        }
      }
      subs.push(sub)
    }
    const rootTitle = typeof parent.json.title === 'string' ? parent.json.title : epic.title
    const rootState = typeof parent.json.state === 'string' ? parent.json.state : ''
    const labelled = hasEpicLabel(parent.json)
    const result = reconcileOf({ subs, inFlight, merged, openParents, root: { number: epic.number, title: rootTitle, state: rootState, partial: cutShort(parent.json.subIssues), reopened: isReopened(parent.json.stateReason), epic: labelled } })
    if (result.root && !labelled && 'issue' in a) {
      // MOD-541: that view has no `parent`: read once more; a failed read counts as an epic
      const again = await d.run(['gh', 'issue', 'view', String(epic.number), '--repo', ownerRepo, '--json', 'number,title,state,labels,body,subIssues,parent'], { cwd: root, timeoutMs: 60000 })
      let isEpic = true
      try {
        const j: unknown = again.ok && again.exitCode === 0 ? JSON.parse(again.stdout) : null
        if (j && typeof j === 'object') isEpic = isEpicView(j)
      } catch {
        // not JSON
      }
      if (isEpic) result.root.epic = true
    }
    parts.push({ number: epic.number, title: epic.title, result })
  }
  const head = 'all' in a ? `reconcile all (${ownerRepo})` : `reconcile #${epics[0]!.number} (${ownerRepo})`
  if (!a.confirm) return 'all' in a ? [head, reconcileAllText(parts, ownerRepo, TREE_BATCH_DEFAULT)].join('\n') : [head, reconcileText(parts[0]!.result, ownerRepo, TREE_BATCH_DEFAULT)].join('\n')
  const lines: string[] = [head]
  let landed: { name: string; text: string }[] = []
  const folder = `${root}/.delegation/landed`
  try {
    for (const e of await $.fs.list(folder)) {
      const text = await readText($, `${folder}/${e.name}`)
      if (text !== undefined) landed.push({ name: e.name, text })
    }
  } catch {
    landed = []
  }
  let ran = 0
  let stopped = false
  // MOD-364: with only, the closes are the numbers given; every proposal of the run is recorded so a number that is none is named
  const only = a.only !== undefined ? new Set(a.only) : undefined
  const proposed = new Set<number>()
  for (const part of parts) {
    for (const n of [...part.result.done.map(d => d.number), ...part.result.childrenDone.map(c => c.number), ...part.result.cardsDone.map(c => c.number), ...(part.result.root ? [part.result.root.number] : [])]) proposed.add(n)
  }
  for (const part of parts) {
    if ('all' in a) lines.push(`## #${part.number} ${part.title}`)
    if ('all' in a && part.result.done.length === 0 && part.result.childrenDone.length === 0 && part.result.cardsDone.length === 0 && !part.result.root && !stopped) lines.push('nothing to reconcile')
    const wanted = (n: number): boolean => only === undefined || only.has(n)
    // MOD-362: the done entries, then the open parents whose sub-issues are all closed; MOD-364: then the cardsDone entries, closed only with only
    const closes = [
      ...part.result.done.map(d => ({ number: d.number, comment: doneComment(d.card, d.pr) })),
      ...part.result.childrenDone.map(c => ({ number: c.number, comment: childrenComment(c.total) })),
      ...(only !== undefined ? part.result.cardsDone.map(c => ({ number: c.number, comment: cardsComment(c.cards) })) : []),
    ].filter(c => wanted(c.number))
    const closedHere = new Set<number>()
    const closeOne = async (c: { number: number; comment: string }): Promise<boolean | 'cap'> => {
      if (ran >= TREE_BATCH_DEFAULT) {
        if (!stopped) lines.push(`stopped at ${TREE_BATCH_DEFAULT} closes; run again to continue`)
        stopped = true
        return 'cap'
      }
      if (ran > 0) await d.pauseOffBudget(1000)
      ran++
      const r = await d.run(['gh', 'issue', 'close', String(c.number), '--repo', ownerRepo, '--comment', c.comment], { cwd: root, timeoutMs: 60000 })
      if (!r.ok || r.exitCode !== 0) {
        lines.push(`close #${c.number} failed: ${(r.ok ? r.stderr || r.stdout : r.why).trim().replace(/\s+/g, ' ').slice(0, 400) || '(nothing on stderr)'}`)
        return false
      }
      lines.push(`closed #${c.number}`)
      closedHere.add(c.number)
      const name = landedFor(landed, c.number)
      if (name !== undefined) {
        try {
          const file = `${folder}/${name}`
          await $.fs.write(file, withClosedLine((await readText($, file)) ?? '', new Date(await now($)).toISOString()))
        } catch (err) {
          debug($, `tree reconcile: closed line not written to ${name}: ${String(err)}`)
        }
      }
      return true
    }
    for (const c of closes) if ((await closeOne(c)) === 'cap') break
    const rt = part.result.root
    if (rt && wanted(rt.number)) {
      if (!rt.after.every(n => closedHere.has(n))) lines.push(`#${rt.number} left open: run again once its sub-issues are closed`)
      else if (rt.epic === true) lines.push(...epicLines(rt, ownerRepo)) // MOD-541: an epic is closed by its owner
      else await closeOne({ number: rt.number, comment: childrenComment(rt.total) })
    }
    // MOD-364: a bare confirm names the cardsDone entries it leaves for the person, with the --only line that closes them
    if (only === undefined && part.result.cardsDone.length > 0) {
      const nums = part.result.cardsDone.map(c => c.number).sort((x, y) => x - y)
      lines.push(`${nums.length} with merged cards under it left for you: /delegation tree reconcile ${part.number} --confirm --only ${nums.join(',')}`)
    }
  }
  if (only !== undefined) for (const n of [...only].sort((x, y) => x - y)) if (!proposed.has(n)) lines.push(`#${n}: not a proposal of this run, nothing closed`)
  return lines.join('\n')
}
