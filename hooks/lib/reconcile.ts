// MOD-288: tree reconcile, the pure half. Matches the open sub-issues of one parent against the merged cards and returns
// the lists: done elsewhere, partly done (MOD-446), open with every sub-issue closed (MOD-362), closed with open children, no match,
// reopened by hand (MOD-446). No I/O, no gh; register.ts reads and closes.
import { scopeOverlap } from './brief'
import { fencedBlock } from './tree'

export const RECONCILE_USAGE = '/delegation tree reconcile <n>|all [--confirm [--only <n,n,…>]]'

/** A merged card: its id, the PR it landed in, the issue it named, the paths it touched (its scope, else the report's files), and (MOD-446) its title and `partial`. */
export type MergedCard = { id: string; pr?: number; issue?: number; parent?: number; scope: readonly string[]; title?: string; partial?: boolean }
/** One sub-issue as the parent view (and, for an open one, its own view) gives it; `read: false` marks an open one not viewed this run. MOD-446: `reopened` when GitHub's stateReason is REOPENED. */
export type ReconSub = { number: number; title: string; state: string; body?: string; subIssues?: readonly { number: number; state: string }[]; read?: boolean; partial?: boolean /* MOD-362: its sub-issue list was cut short */; reopened?: boolean }
export type Reconciled = {
  done: { number: number; title: string; card: string; pr?: number; cardTitle?: string }[] // MOD-446: cardTitle when the card has one
  childrenDone: { number: number; title: string; total: number }[] // MOD-362
  cardsDone: { number: number; title: string; cards: { id: string; pr?: number }[] }[] // MOD-364: merged cards name it as parent, none open under it
  openCards: { number: number; title: string; cards: string[] }[] // MOD-364: open cards name it as parent
  partlyDone: { number: number; title: string; card: string; pr?: number }[] // MOD-446: a merged card marked partial: true names it; left open
  reopened: { number: number; title: string; why: string }[] // MOD-446: reopened by hand, left open; why is the tail the row would have had
  broad: { card: string; count: number }[] // MOD-446: merged cards named on no row (merged order)
  closedOpen: { number: number; title: string; open: number[] }[]
  noMatch: { number: number; title: string; overlap?: string }[]
  notRead: number[]
  root?: { number: number; title: string; total: number; after: number[]; epic?: true } // MOD-362; MOD-541: an epic root is never a live close
}

/** MOD-362: the comment a close of a parent whose sub-issues are all closed carries (the words a finish writes on an ancestor). */
export const childrenComment = (total: number): string => `all ${total} sub-issues done`

/** MOD-340: a card as the folder read gives it. MOD-446: its title, and `partial` when it did only part of its issue. */
export type CardLite = { id: string; status?: string; issue?: number; parent?: number; scope: readonly string[]; title?: string; partial?: boolean }

/** MOD-446: a card's `partial` field is true when its first word is true, in any case. */
export const partialOf = (v: string | string[] | undefined): boolean => String((Array.isArray(v) ? v[0] : v) ?? '').trim().split(/\s+/)[0]?.toLowerCase() === 'true'

/** MOD-446: GitHub's stateReason is REOPENED: an open issue whose last state change was a reopen. */
export const isReopened = (stateReason: unknown): boolean => typeof stateReason === 'string' && stateReason.toUpperCase() === 'REOPENED'

/** MOD-340: the merged cards reconcile matches against: ledger merged rows newest first, then cards whose status is merged that no row named. */
export function mergedCards(rows: readonly Record<string, unknown>[], cards: readonly CardLite[]): MergedCard[] {
  const byId = new Map(cards.map(c => [c.id, c]))
  const out: MergedCard[] = []
  const seen = new Set<string>()
  const refs = (c: CardLite | undefined) => ({
    ...(c?.issue !== undefined ? { issue: c.issue } : {}),
    ...(c?.parent !== undefined ? { parent: c.parent } : {}),
    ...(c?.title !== undefined ? { title: c.title } : {}),
    ...(c?.partial === true ? { partial: true } : {}),
  })
  for (const row of rows.filter(r => r.kind === 'merged' && typeof r.task === 'string').reverse()) {
    const id = row.task as string
    if (seen.has(id)) continue
    seen.add(id)
    const card = byId.get(id)
    const files = rows.filter(r => r.task === id && Array.isArray(r.files)).flatMap(r => (r.files as unknown[]).filter((f): f is string => typeof f === 'string'))
    const scope = card && card.scope.length > 0 ? card.scope : files
    if (scope.length === 0) continue
    out.push({ id, scope, ...(typeof row.pr === 'number' ? { pr: row.pr } : {}), ...refs(card) })
  }
  for (const card of cards) {
    if (card.status !== 'merged' || seen.has(card.id) || card.scope.length === 0) continue
    seen.add(card.id)
    out.push({ id: card.id, scope: card.scope, ...refs(card) })
  }
  return out
}

/** MOD-446: a no-match row's scope block overlaps a merged card's scope (an empty block overlaps nothing). */
const overlaps = (scope: readonly string[], cardScope: readonly string[]): boolean => scope.length > 0 && scopeOverlap(scope, cardScope) !== undefined

/**
 * `merged` newest first. An open sub-issue with an in-flight card is in no list. MOD-362: `openParents` maps an issue an unmerged card
 * names as its parent to the ids of those cards (work with no issue of its own yet); `root` is the named parent, listed once nothing
 * under it is left open. MOD-364, in order, the first that holds wins: in flight (no list); under an open card (openCards, not viewed);
 * not read; a merged card whose issue it is (done, or partlyDone when that card is partial: true; MOD-446); every sub-issue CLOSED and
 * not partial (childrenDone); a merged card naming it as parent, no sub-issue open and not partial (cardsDone); else no match.
 * MOD-446: an open sub-issue that reopened (`reopened`) and would land in done, partlyDone, childrenDone or cardsDone lands in reopened
 * instead, and so does a reopened root; no close line is ever made for either. A no-match row names the first overlapping merged card
 * that is not broad; a broad card is one whose scope overlaps 3 or more no-match rows and more than half of them.
 */
export function reconcileOf(o: {
  subs: readonly ReconSub[]
  inFlight: ReadonlySet<number>
  merged: readonly MergedCard[]
  openParents?: ReadonlyMap<number, readonly string[]>
  root?: { number: number; title: string; state: string; partial?: boolean; reopened?: boolean; epic?: boolean }
}): Reconciled {
  const out: Reconciled = { done: [], childrenDone: [], cardsDone: [], openCards: [], partlyDone: [], reopened: [], broad: [], closedOpen: [], noMatch: [], notRead: [] }
  const openParents = o.openParents ?? new Map<number, readonly string[]>()
  const noMatchScopes: { row: Reconciled['noMatch'][number]; scope: string[] }[] = []
  for (const s of [...o.subs].sort((a, b) => a.number - b.number)) {
    if (s.state.toUpperCase() === 'CLOSED') {
      const open = (s.subIssues ?? []).filter(c => c.state.toUpperCase() === 'OPEN').map(c => c.number)
      if (open.length > 0) out.closedOpen.push({ number: s.number, title: s.title, open })
      continue
    }
    if (o.inFlight.has(s.number)) continue
    const under = openParents.get(s.number)
    if (under !== undefined) {
      out.openCards.push({ number: s.number, title: s.title, cards: [...under] })
      continue
    }
    if (s.read === false) {
      out.notRead.push(s.number)
      continue
    }
    const named = o.merged.find(m => m.issue === s.number)
    if (named && named.partial === true) { // MOD-446: the card did only part of the issue
      const entry = { number: s.number, title: s.title, card: named.id, ...(named.pr !== undefined ? { pr: named.pr } : {}) }
      if (s.reopened === true) out.reopened.push({ number: s.number, title: s.title, why: `partly done in ${named.id}` })
      else out.partlyDone.push(entry)
      continue
    }
    if (named) {
      const entry = { number: s.number, title: s.title, card: named.id, ...(named.pr !== undefined ? { pr: named.pr } : {}), ...(named.title ? { cardTitle: named.title } : {}) }
      if (s.reopened === true) out.reopened.push({ number: s.number, title: s.title, why: doneComment(named.id, named.pr) })
      else out.done.push(entry)
      continue
    }
    const kids = s.subIssues ?? []
    const allClosed = kids.every(c => c.state.toUpperCase() === 'CLOSED')
    if (kids.length > 0 && allClosed && s.partial !== true) {
      if (s.reopened === true) out.reopened.push({ number: s.number, title: s.title, why: `all ${kids.length} sub-issues closed` })
      else out.childrenDone.push({ number: s.number, title: s.title, total: kids.length }) // MOD-362
      continue
    }
    const cards = o.merged.filter(m => m.parent === s.number)
    if (cards.length > 0 && allClosed && s.partial !== true) {
      if (s.reopened === true) out.reopened.push({ number: s.number, title: s.title, why: `${cards.length === 1 ? '1 merged card' : `${cards.length} merged cards`} under it` })
      else out.cardsDone.push({ number: s.number, title: s.title, cards: cards.map(m => ({ id: m.id, ...(m.pr !== undefined ? { pr: m.pr } : {}) })) })
      continue
    }
    const row: Reconciled['noMatch'][number] = { number: s.number, title: s.title }
    out.noMatch.push(row)
    noMatchScopes.push({ row, scope: fencedBlock(s.body ?? '', 'scope') })
  }
  // MOD-446: broad cards are judged over the whole report's no-match rows; each row then names its first overlapping card that is not broad
  const noMatchTotal = out.noMatch.length
  const broadIds = new Set<string>()
  for (const m of o.merged) {
    const count = noMatchScopes.filter(x => overlaps(x.scope, m.scope)).length
    if (count >= 3 && count * 2 > noMatchTotal) {
      out.broad.push({ card: m.id, count })
      broadIds.add(m.id)
    }
  }
  for (const x of noMatchScopes) {
    const first = o.merged.find(m => !broadIds.has(m.id) && overlaps(x.scope, m.scope))
    if (first !== undefined) x.row.overlap = first.id
  }
  const r = o.root
  if (r && r.partial !== true && r.state.toUpperCase() !== 'CLOSED' && o.subs.length > 0 && !o.inFlight.has(r.number) && !openParents.has(r.number) && out.closedOpen.length === 0) {
    const listed = new Set([...out.done, ...out.childrenDone].map(x => x.number)) // MOD-364: cardsDone and openCards stay open and unlisted, so they block the root
    if (o.subs.every(s => s.state.toUpperCase() === 'CLOSED' || listed.has(s.number))) {
      if (r.reopened === true) out.reopened.push({ number: r.number, title: r.title, why: `all ${o.subs.length} sub-issues closed` }) // MOD-446: listed last
      else out.root = { number: r.number, title: r.title, total: o.subs.length, after: [...listed].sort((a, b) => a - b), ...(r.epic === true ? { epic: true as const } : {}) }
    }
  }
  return out
}

/** The comment a done-elsewhere close carries. */
export const doneComment = (card: string, pr?: number): string => `done in ${card}${pr !== undefined ? ` (#${pr})` : ''}`

/** MOD-364: the comment a close of a sub-issue that merged cards name as parent carries: one card as doneComment, more as their first five ids. */
export const cardsComment = (cards: readonly { id: string; pr?: number }[]): string => {
  if (cards.length === 1) return doneComment(cards[0]!.id, cards[0]!.pr)
  return `done in ${cards.slice(0, 5).map(c => c.id).join(', ')}${cards.length > 5 ? `, +${cards.length - 5} more` : ''}`
}

/** MOD-364: the ids on a row: the first three, then how many more. */
const idsOf = (ids: readonly string[]): string => `${ids.slice(0, 3).join(', ')}${ids.length > 3 ? `, +${ids.length - 3} more` : ''}`

/** MOD-446: a card title on a done row, cut to 80 characters with an ellipsis when longer. */
const titleCut = (t: string): string => (t.length > 80 ? `${t.slice(0, 80)}…` : t)

/** MOD-446: the live close lines of a report: done, childrenDone and the root (the commented cardsDone lines are not live). */
const liveCloses = (r: Reconciled): number => r.done.length + r.childrenDone.length + (r.root && r.root.epic !== true ? 1 : 0)

/** MOD-446: the last line of a dry run: how many confirm calls the live closes take at the cap; none without a live close. */
const confirmLine = (n: number, cap: number): string[] => {
  if (n === 0) return []
  if (n === 1) return ['--confirm runs this close in one call']
  if (n <= cap) return [`--confirm runs these ${n} closes in one call`]
  return [`--confirm runs these ${n} closes in ${Math.ceil(n / cap)} calls of up to ${cap}; run it again after each stop`]
}

/** The rows and the counts line of one report (MOD-364: cardsDone and openCards rows after childrenDone; their counts segments after the rest). MOD-446: partly done after openCards, broad rows after the no-match rows, reopened rows after not read, before the root row. */
function rowsOf(r: Reconciled, epic?: number): string[] {
  const rows = [
    ...r.done.map(d => `#${d.number} ${d.title} — ${doneComment(d.card, d.pr)}${d.cardTitle ? `: "${titleCut(d.cardTitle)}"` : ''}`),
    ...r.childrenDone.map(c => `#${c.number} ${c.title} — open, all ${c.total} sub-issues closed`),
    ...r.cardsDone.map(c => `#${c.number} ${c.title} — ${c.cards.length === 1 ? '1 merged card' : `${c.cards.length} merged cards`} under it, none open (${idsOf(c.cards.map(x => x.id))}): check its done-when, then close it by number`),
    ...r.openCards.map(c => `#${c.number} ${c.title} — ${c.cards.length === 1 ? '1 card under it still open' : `${c.cards.length} cards under it still open`} (${idsOf(c.cards)})`),
    ...r.partlyDone.map(p => `#${p.number} ${p.title} — partly done in ${p.card}${p.pr !== undefined ? ` (#${p.pr})` : ''}: the card says partial: true; left open`),
    ...r.closedOpen.map(c => `#${c.number} ${c.title} — closed, ${c.open.length} children open (${c.open.map(n => `#${n}`).join(', ')})`),
    ...r.noMatch.map(n => `#${n.number} ${n.title} — no match${n.overlap !== undefined ? ` (scope overlaps ${n.overlap})` : ''}`),
    ...r.broad.map(b => `${b.card}'s scope overlaps ${b.count} of the ${r.noMatch.length} no-match rows above; not named on each`),
    ...r.notRead.map(n => `#${n} — not read: ${epic !== undefined ? `run /delegation tree reconcile ${epic}` : 'run again'}`),
    ...r.reopened.map(x => `#${x.number} ${x.title} — reopened by hand, left open (${x.why})`),
    ...(r.root ? [`#${r.root.number} ${r.root.title} — open, all ${r.root.total} sub-issues closed${r.root.after.length > 0 ? ' once the closes above run' : ''}`] : []),
  ]
  const counts = `${r.done.length} done elsewhere · ${r.childrenDone.length + (r.root ? 1 : 0)} open with every sub-issue closed · ${r.closedOpen.length} closed with open children · ${r.noMatch.length} no match`
    + (r.cardsDone.length > 0 ? ` · ${r.cardsDone.length} with merged cards under it` : '')
    + (r.openCards.length > 0 ? ` · ${r.openCards.length} with open cards under it` : '')
    + (r.reopened.length > 0 ? ` · ${r.reopened.length} reopened by hand` : '')
  return [...rows, counts]
}

/** MOD-541: the two comment lines that stand in for an epic root's close: its owner closes it. */
export const epicLines = (root: { number: number; total: number }, repo: string): string[] => [
  `# epic #${root.number}: all ${root.total} children closed; it closes on the owner's yes`,
  `# gh issue close ${root.number} --repo ${repo} --comment '${childrenComment(root.total)}'`,
]

/** The live close lines for open parents and done-elsewhere issues (MOD-362: sub-issues, then the root), then the commented lines for cardsDone (MOD-364). A no-match row has no close line (MOD-446). */
const closeLinesOf = (r: Reconciled, repo: string): string[] => [
  ...r.done.map(d => `gh issue close ${d.number} --repo ${repo} --comment '${doneComment(d.card, d.pr)}'`),
  ...r.childrenDone.map(c => `gh issue close ${c.number} --repo ${repo} --comment '${childrenComment(c.total)}'`),
  ...(r.root ? (r.root.epic === true ? epicLines(r.root, repo) : [`gh issue close ${r.root.number} --repo ${repo} --comment '${childrenComment(r.root.total)}'`]) : []),
  ...r.cardsDone.map(c => `# gh issue close ${c.number} --repo ${repo} --comment '${cardsComment(c.cards)}'`),
]

/** The dry run's text: one row per entry, then the close lines to run by hand, then (MOD-446) the confirm-calls line at the cap. */
export function reconcileText(r: Reconciled, repo: string, cap: number): string {
  const lines = closeLinesOf(r, repo)
  return [...rowsOf(r), ...(lines.length > 0 ? ['', ...lines] : []), ...confirmLine(liveCloses(r), cap)].join('\n')
}

/** MOD-299: the open type:epic issues from `gh issue list --json number,title`, newest first (descending by number). */
export function epicsOf(json: unknown): { number: number; title: string }[] {
  if (!Array.isArray(json)) return []
  return json
    .filter((e): e is { number: number; title?: unknown } => !!e && typeof e === 'object' && Number.isInteger((e as { number?: unknown }).number) && (e as { number: number }).number >= 1)
    .map(e => ({ number: e.number, title: typeof e.title === 'string' ? e.title : '' }))
    .sort((a, b) => b.number - a.number)
}

/** MOD-299: one report for every epic: a heading and the existing lists per epic, then one block of every close line; a child past the per-epic cap names the single-epic command. MOD-446: the confirm-calls line counts the live closes of every epic. */
export function reconcileAllText(parts: readonly { number: number; title: string; result: Reconciled }[], repo: string, cap: number): string {
  const out: string[] = []
  for (const p of parts) {
    out.push(`## #${p.number} ${p.title}`)
    const r = p.result
    out.push(...(r.done.length + r.childrenDone.length + r.cardsDone.length + r.openCards.length + r.partlyDone.length + r.reopened.length + r.closedOpen.length + r.noMatch.length + r.notRead.length === 0 && !r.root ? ['nothing to reconcile'] : rowsOf(r, p.number)))
  }
  // the close block: every done-elsewhere line, then every commented not-planned line
  const closes = parts.flatMap(p => closeLinesOf(p.result, repo))
  closes.sort((a, b) => Number(a.startsWith('#')) - Number(b.startsWith('#')))
  if (closes.length > 0) out.push('', ...closes)
  out.push(...confirmLine(parts.reduce((n, p) => n + liveCloses(p.result), 0), cap))
  return out.join('\n')
}

/** `<n>|all [--confirm [--only <n,n,…>]]` of the command. MOD-364: `only` is the numbers a confirm run closes; it needs confirm. */
export type ReconcileArgs = { issue: number; confirm: boolean; only?: number[] } | { all: true; confirm: boolean; only?: number[] } | { error: string }
export function parseReconcileArgs(text: string): ReconcileArgs {
  const usage = { error: `usage: ${RECONCILE_USAGE}` }
  const words = text.split(/\s+/).filter(x => x !== '')
  let issue = 0
  let all = false
  let confirm = false
  let only: number[] | undefined
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!
    if (w === '--confirm') confirm = true
    else if (w === '--only') {
      // MOD-364: a list of numbers 1 to 999999999, duplicates dropped, the order given kept
      const list = words[i + 1]
      if (only !== undefined || list === undefined || !/^\d+(,\d+)*$/.test(list)) return usage
      const nums = list.split(',').map(Number)
      if (nums.some(n => n < 1 || n > 999999999)) return usage
      only = [...new Set(nums)]
      i++
    } else if (issue === 0 && !all && w === 'all') all = true
    else if (issue === 0 && !all && /^\d+$/.test(w) && Number(w) >= 1 && Number(w) <= 999999999) issue = Number(w)
    else return usage
  }
  if (only !== undefined && !confirm) return usage
  const extra = only !== undefined ? { only } : {}
  return all ? { all: true, confirm, ...extra } : issue === 0 ? usage : { issue, confirm, ...extra }
}

/** The landed file that records `issue: #<n>` and has no `closed:` line yet, or undefined. */
export function landedFor(files: readonly { name: string; text: string }[], n: number): string | undefined {
  const issue = new RegExp(`^issue: #${n} \\S+$`, 'm')
  return files.find(f => issue.test(f.text) && !/^closed: \S+$/m.test(f.text))?.name
}
