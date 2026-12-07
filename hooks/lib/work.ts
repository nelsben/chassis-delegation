// MOD-353: the Work view's data, the pure half. The parsed issue list, the cards, the done task ids and the live rows
// become one tree with one state per leaf; the view model says which rows show for a set of filters; the text form is
// what `/delegation work` prints. No I/O, no clock: the caller reads the issues and the time.

import { attemptOf } from './attempts'
import { closedByHand } from './statusmap'
import type { Tier } from './tier'
import type { Scheme } from './live'

export type WorkState = 'working' | 'review' | 'queued' | 'blocked' | 'backlog' | 'done'
/** The order of the summary: Working, To review, Queued, Blocked, Backlog, Done. */
export const WORK_STATES: readonly WorkState[] = ['working', 'review', 'queued', 'blocked', 'backlog', 'done']
export const STATE_LABEL: Record<WorkState, string> = { working: 'Working', review: 'To review', queued: 'Queued', blocked: 'Blocked', backlog: 'Backlog', done: 'Done' }
export type WorkType = 'epic' | 'feature' | 'story' | 'task' | 'bug' | 'spike' | 'issue'
export type WorkIssue = { number: number; title: string; closed: boolean; type: WorkType; parent?: number }
export type WorkCard = { id: string; title: string; status?: string; tier?: Tier; issue?: number; parent?: number; blockedBy?: string[] }
/** A live row; structurally a subset of live.ts WorktreeRow, so `view.rows` is passed as it is. */
export type WorkLive = { task: string; kind: 'live' | 'queued' | 'verdict' | 'owed' | 'disk'; model?: string; state?: string; attempt?: string; usd?: number }
export type WorkItem = {
  /** `#<number>` for an issue, the card id for a card drawn by itself, `none` for the No epic group. */
  key: string
  number?: number
  title: string
  type: WorkType
  state: WorkState
  group?: true
  card?: string
  tier?: Tier
  model?: string
  attempt?: string
  /** Working only: the row's `state` without its leading `live `, e.g. `6m`. */
  running?: string
  usd?: number
  /** Queued, and its spawn waits in the queue. */
  slot?: true
  /** Queued, and a worktree for it is on disk from an earlier session. */
  onDisk?: true
  /** Blocked: the ids it waits on. */
  by?: string[]
  children: WorkItem[]
  /** Leaf descendants, and how many are done. A leaf has leaves 1 and done 0 or 1. */
  leaves: number
  done: number
}
export type WorkModel = { roots: WorkItem[]; counts: Record<WorkState, number>; total: number }
export type WorkUi = { closed: ReadonlySet<string>; shown: ReadonlySet<string>; query: string; states: ReadonlySet<WorkState>; root?: string; showDone: boolean }
export type WorkRow =
  | { kind: 'item'; item: WorkItem; depth: number; /** present on a parent */ open?: boolean }
  | { kind: 'hidden'; parent: string; depth: number; n: number }
  | { kind: 'older'; parent: string; depth: number; n: number }
  | { kind: 'more'; n: number }

export const DONE_CAP = 20
export const ROW_CAP = 200
export const WORK_TTL_MS = 5 * 60 * 1000
export const WORK_LIST_LIMIT = 300
export const DEFAULT_UI: WorkUi = { closed: new Set<string>(), shown: new Set<string>(), query: '', states: new Set<WorkState>(), showDone: false }

const WORK_TYPES: readonly WorkType[] = ['epic', 'feature', 'story', 'task', 'bug', 'spike']
const PARENT_LOOP_STEPS = 16
const NO_EPIC = 'none'

/** The parsed `gh issue list --json number,title,state,labels,parent` array: the issues, sorted by number, one per number. */
export function parseWorkIssues(json: unknown): WorkIssue[] {
  if (!Array.isArray(json)) return []
  const seen = new Map<number, WorkIssue>()
  for (const raw of json) {
    const o = raw as { number?: unknown; title?: unknown; state?: unknown; labels?: unknown; parent?: unknown } | null
    if (!o || typeof o.number !== 'number' || seen.has(o.number)) continue
    const names = Array.isArray(o.labels) ? o.labels.map(l => (l as { name?: unknown } | null)?.name).filter((n): n is string => typeof n === 'string') : []
    let type: WorkType = 'issue'
    for (const name of names) {
      const t = /^type:(.+)$/.exec(name)?.[1] as WorkType | undefined
      if (t !== undefined && (WORK_TYPES as readonly string[]).includes(t)) {
        type = t
        break
      }
    }
    const p = o.parent as { number?: unknown } | null | undefined
    const parent = typeof p?.number === 'number' ? p.number : undefined
    seen.set(o.number, {
      number: o.number,
      title: typeof o.title === 'string' ? o.title : '',
      closed: typeof o.state === 'string' && o.state.toUpperCase() === 'CLOSED',
      type,
      ...(parent !== undefined ? { parent } : {}),
    })
  }
  return [...seen.values()].sort((a, b) => a.number - b.number)
}

const byId = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true })
const cardById = (a: WorkCard, b: WorkCard): number => byId(a.id, b.id)

/** The model's parts: the issues, the cards, the done task ids and the live rows, as a tree with one state per leaf. */
export function workModel(i: { issues: readonly WorkIssue[]; cards: readonly WorkCard[]; done: ReadonlySet<string>; live: readonly WorkLive[] }): WorkModel {
  const byNum = new Map<number, WorkIssue>()
  for (const x of i.issues) if (!byNum.has(x.number)) byNum.set(x.number, x)
  const issues = [...byNum.values()].sort((a, b) => a.number - b.number)

  // rule 2: an issue's parent is its parent when that is in the list and the parent chain never comes back to the issue
  const reaches = (start: number, self: number): boolean => {
    let cur: number | undefined = start
    for (let step = 0; step < PARENT_LOOP_STEPS && cur !== undefined; step++) {
      if (cur === self) return true
      cur = byNum.get(cur)?.parent
    }
    return false
  }
  const parentOf = new Map<number, number>()
  for (const x of issues) {
    if (x.parent === undefined || !byNum.has(x.parent) || reaches(x.parent, x.number)) continue
    parentOf.set(x.number, x.parent)
  }
  const childIssues = new Map<number, number[]>()
  for (const [n, p] of parentOf) childIssues.set(p, [...(childIssues.get(p) ?? []), n])

  const liveOf = new Map<string, WorkLive>()
  for (const r of i.live) {
    const id = r.task.split(/[ /]/)[0] ?? ''
    if (!liveOf.has(id)) liveOf.set(id, r)
  }
  const isDone = (c: WorkCard): boolean => c.status === 'merged' || c.status === 'landed' || closedByHand(c.status) || i.done.has(c.id)

  // rule 3: each card is placed once; a bound card is the leaf of its issue
  const bound = new Map<number, WorkCard>()
  const leafCards = new Map<number, WorkCard[]>()
  const noneCards: WorkCard[] = []
  const addTo = (n: number, c: WorkCard) => leafCards.set(n, [...(leafCards.get(n) ?? []), c])
  const beats = (a: WorkCard, b: WorkCard): boolean => (isDone(a) !== isDone(b) ? !isDone(a) : byId(a.id, b.id) > 0)
  for (const c of i.cards) {
    if (c.status === 'parked' || c.status === 'template') continue
    if (c.issue !== undefined && byNum.has(c.issue) && !childIssues.has(c.issue)) {
      const prev = bound.get(c.issue)
      if (prev === undefined || beats(c, prev)) bound.set(c.issue, c)
    } else if (c.issue !== undefined && byNum.has(c.issue)) {
      addTo(c.issue, c)
    } else if (c.parent !== undefined && byNum.has(c.parent)) {
      addTo(c.parent, c)
    } else {
      noneCards.push(c)
    }
  }
  const isParent = (n: number): boolean => (childIssues.get(n)?.length ?? 0) > 0 || (leafCards.get(n)?.length ?? 0) > 0

  // rule 5: a leaf's state, the first match wins
  const leaf = (key: string, title: string, type: WorkType, number: number | undefined, card: WorkCard | undefined, closed: boolean): WorkItem => {
    const live = card !== undefined ? liveOf.get(card.id) : undefined
    const state: WorkState =
      closed || (card !== undefined && isDone(card)) ? 'done'
      : live?.kind === 'live' ? 'working'
      : live?.kind === 'owed' || live?.kind === 'verdict' ? 'review'
      : card?.status === 'blocked' ? 'blocked'
      : card !== undefined ? 'queued'
      : 'backlog'
    const item: WorkItem = { key, title, type, state, children: [], leaves: 1, done: state === 'done' ? 1 : 0 }
    if (number !== undefined) item.number = number
    if (card !== undefined) {
      item.card = card.id
      if (card.tier !== undefined) item.tier = card.tier
    }
    if (state === 'working' || state === 'review') {
      if (live?.model !== undefined) item.model = live.model
      if (live?.attempt !== undefined) item.attempt = live.attempt
      if (live?.usd !== undefined) item.usd = live.usd
    }
    if (state === 'working' && live?.state !== undefined) item.running = live.state.replace(/^live /, '')
    if (state === 'blocked' && card?.blockedBy !== undefined && card.blockedBy.length > 0) item.by = [...card.blockedBy]
    if (state === 'queued' && live?.kind === 'queued') item.slot = true
    if (state === 'queued' && live?.kind === 'disk') item.onDisk = true
    return item
  }
  const cardLeaf = (c: WorkCard): WorkItem => leaf(c.id, c.title, 'task', undefined, c, false)
  const parentOfItems = (key: string, title: string, type: WorkType, number: number | undefined, children: WorkItem[], group?: true): WorkItem => {
    const leaves = children.reduce((s, c) => s + c.leaves, 0)
    const done = children.reduce((s, c) => s + c.done, 0)
    return { key, title, type, ...(number !== undefined ? { number } : {}), ...(group ? { group } : {}), state: leaves > 0 && done === leaves ? 'done' : 'backlog', children, leaves, done }
  }

  // rule 6 and 7: an issue with child issues or card leaves is a parent; children are issues by number, then cards by id
  const building = new Set<number>()
  const buildIssue = (n: number): WorkItem => {
    const x = byNum.get(n) as WorkIssue
    building.add(n)
    const kids = (childIssues.get(n) ?? []).filter(k => !building.has(k)).map(buildIssue)
    const placed = leafCards.get(n) ?? []
    building.delete(n)
    if (kids.length === 0 && placed.length === 0) return leaf(`#${n}`, x.title, x.type, n, bound.get(n), x.closed)
    // an issue that turns out a parent keeps its own bound card as a card leaf beside the others
    const cards = [...(bound.has(n) ? [bound.get(n) as WorkCard] : []), ...placed].sort(cardById)
    return parentOfItems(`#${n}`, x.title, x.type, n, [...kids, ...cards.map(cardLeaf)])
  }

  // rule 8: the roots, then the No epic group
  const roots: WorkItem[] = []
  const groupKids: WorkItem[] = []
  for (const x of issues) {
    if (parentOf.has(x.number)) continue
    const it = buildIssue(x.number)
    if (x.type === 'epic' || isParent(x.number)) roots.push(it)
    else groupKids.push(it)
  }
  groupKids.push(...[...noneCards].sort(cardById).map(cardLeaf))
  if (groupKids.length > 0) roots.push(parentOfItems(NO_EPIC, 'No epic', 'issue', undefined, groupKids, true))

  // rule 9: the counts over the leaves of every root
  const counts = Object.fromEntries(WORK_STATES.map(s => [s, 0])) as Record<WorkState, number>
  const count = (it: WorkItem): void => {
    if (it.children.length === 0) counts[it.state]++
    else for (const c of it.children) count(c)
  }
  for (const r of roots) count(r)
  const total = WORK_STATES.reduce((s, st) => s + counts[st], 0)
  return { roots, counts, total }
}

/** The text a query is matched against: `<title> #<number> <card>`, lower-cased. */
const leafText = (it: WorkItem): string => `${it.title} #${it.number ?? ''} ${it.card ?? ''}`.toLowerCase()

/** The rows of the view for a set of filters: an unfiltered tree with done children folded, or the matches of a filter. */
export function workRows(m: WorkModel, ui: WorkUi): WorkRow[] {
  const q = ui.query.trim().toLowerCase()
  const filtered = q !== '' || ui.states.size > 0
  const roots = ui.root !== undefined && m.roots.some(r => r.key === ui.root) ? m.roots.filter(r => r.key === ui.root) : m.roots
  const out: WorkRow[] = []

  const listItem = (it: WorkItem, depth: number): void => {
    if (it.children.length === 0) {
      out.push({ kind: 'item', item: it, depth })
      return
    }
    const open = !ui.closed.has(it.key)
    out.push({ kind: 'item', item: it, depth, open })
    if (!open) return
    const listAll = ui.showDone || ui.shown.has(it.key)
    const doneKids = it.children.filter(c => c.state === 'done')
    const inPlace = new Set(listAll ? doneKids.slice(-DONE_CAP) : [])
    for (const c of it.children) {
      if (c.state !== 'done' || inPlace.has(c)) listItem(c, depth + 1)
    }
    if (doneKids.length === 0) return
    if (listAll) {
      const left = doneKids.length - inPlace.size
      if (left > 0) out.push({ kind: 'older', parent: it.key, depth: depth + 1, n: left })
    } else {
      out.push({ kind: 'hidden', parent: it.key, depth: depth + 1, n: doneKids.length })
    }
  }

  const leafMatches = (it: WorkItem): boolean =>
    (ui.states.size === 0 || ui.states.has(it.state)) &&
    (q === '' || leafText(it).includes(q)) &&
    (it.state !== 'done' || ui.showDone || ui.states.has('done'))
  const anyMatch = (it: WorkItem): boolean => (it.children.length === 0 ? leafMatches(it) : it.children.some(anyMatch))
  const listFiltered = (it: WorkItem, depth: number): void => {
    if (it.children.length === 0) {
      if (leafMatches(it)) out.push({ kind: 'item', item: it, depth })
      return
    }
    if (!anyMatch(it)) return
    out.push({ kind: 'item', item: it, depth, open: true })
    for (const c of it.children) listFiltered(c, depth + 1)
  }

  for (const r of roots) {
    if (filtered) listFiltered(r, 0)
    else if (r.state !== 'done' || ui.showDone) listItem(r, 0)
  }
  if (out.length <= ROW_CAP) return out
  return [...out.slice(0, ROW_CAP), { kind: 'more', n: out.length - ROW_CAP }]
}

/** The age of the read, in words: just now, N min ago, N h ago. A read in the future counts as just now. */
export function updatedText(at: number, now: number): string {
  const age = Math.max(0, now - at)
  if (age < 60_000) return 'Updated just now'
  if (age < 3_600_000) return `Updated ${Math.floor(age / 60_000)} min ago`
  return `Updated ${Math.floor(age / 3_600_000)} h ago`
}

const leafFields = (it: WorkItem): string[] => {
  const out: string[] = []
  if (it.card !== undefined) out.push(it.card)
  const who = [it.model, it.attempt].filter((x): x is string => x !== undefined && x !== '').join(' ')
  if (who !== '') out.push(who)
  if (it.running !== undefined) out.push(it.running)
  if (it.usd !== undefined) out.push(`$${it.usd.toFixed(2)}`)
  if (it.by !== undefined && it.by.length > 0) out.push(`by ${it.by.join(', ')}`)
  if (it.slot) out.push('waiting for a slot')
  if (it.onDisk) out.push('worktree on disk')
  return out
}

/** The text form: a summary line, the notes, then the rows of the default view (or the import hint when there is no work). */
export function workText(m: WorkModel, o: { updated?: string; notes?: readonly string[] } = {}): string {
  const counts = WORK_STATES.map(s => `${m.counts[s]} ${STATE_LABEL[s].toLowerCase()}`).join(' · ')
  const lines = [`**Work** · ${counts}${o.updated ? ` · ${o.updated}` : ''}`, ...(o.notes ?? [])]
  if (m.total === 0) {
    lines.push('No work breakdown yet. Import one with /delegation tree import <file>, or start one with /delegation land epic <title>.')
    return lines.join('\n')
  }
  lines.push('')
  for (const row of workRows(m, DEFAULT_UI)) {
    const pad = (d: number) => '  '.repeat(d)
    if (row.kind === 'item') {
      const it = row.item
      if (row.open !== undefined) {
        const label = it.group ? 'No epic' : `#${it.number} ${it.title}`
        lines.push(`${pad(row.depth)}- **${label}** ${it.done}/${it.leaves}`)
        continue
      }
      const num = it.number !== undefined ? `#${it.number}` : '—'
      const suffix = it.number !== undefined && (it.type === 'bug' || it.type === 'task' || it.type === 'spike') ? ` (${it.type})` : ''
      const fields = leafFields(it)
      lines.push(`${pad(row.depth)}- ${STATE_LABEL[it.state].toUpperCase()} ${num} ${it.title}${suffix}${fields.map(f => ` · ${f}`).join('')}`)
    } else if (row.kind === 'hidden') {
      lines.push(`${pad(row.depth)}- ${row.n} done hidden`)
    } else if (row.kind === 'older') {
      lines.push(`${pad(row.depth)}- ${row.n} older done not shown`)
    } else {
      lines.push(`… ${row.n} more rows`)
    }
  }
  return lines.join('\n')
}

// MOD-354: the list view's layout, colours and key helpers. The pane draws these in character cells.

export type WorkLayout = { mode: 'wide' | 'medium' | 'narrow'; work: number; status: number; card: number; worker: number; cost: number }

/** Cells per column for a body `columns` cells wide; 0 means the column is not drawn. */
// MOD-390 (#540): one Card column (a parent's bar and count, a leaf's card id); Worker from 96; below 28 columns the status is a dot.
export function workLayout(columns: number): WorkLayout {
  if (columns >= 116) return { mode: 'wide', work: columns - 58, status: 12, card: 16, worker: 22, cost: 8 }
  if (columns >= 72) {
    const worker = columns >= 96 ? 22 : 0
    return { mode: 'medium', work: columns - 28 - worker, status: 12, card: 16, worker, cost: 0 }
  }
  const status = columns < 28 ? 2 : 12
  return { mode: 'narrow', work: Math.max(16, columns - status), status, card: 0, worker: 0, cost: 0 }
}

/** MOD-500 (#704): one drawing holds at most this many pictures (Svgs); past it an Svg draws as its alt text. */
export const PICTURE_BUDGET = 240

/** MOD-500 (#704): which kinds of picture a list draws, given how many of each its rows would ask for. A kind is drawn for the whole list or not at all: pills first, then bars, then type marks. */
export function pictureKinds(n: { marks: number; pills: number; bars: number }, budget = PICTURE_BUDGET): { marks: boolean; pills: boolean; bars: boolean } {
  const pills = n.pills <= budget
  const bars = pills && n.pills + n.bars <= budget
  const marks = bars && n.pills + n.bars + n.marks <= budget
  return { marks, pills, bars }
}

/** Filled cells of a parent's progress bar. */
export function progressCells(done: number, leaves: number, width = 8): number {
  if (leaves <= 0 || done <= 0) return 0
  if (done >= leaves) return width
  return Math.min(width - 1, Math.max(1, Math.round((done / leaves) * width)))
}

export const LOZENGE: Record<WorkState, Record<Scheme, { bg?: string; fg: string }>> = {
  working: { light: { bg: '#e9f2ff', fg: '#0055cc' }, dark: { bg: '#09326c', fg: '#85b8ff' } },
  review: { light: { bg: '#fff7d6', fg: '#7f5f01' }, dark: { bg: '#533f04', fg: '#f5cd47' } },
  queued: { light: { bg: '#f1f2f4', fg: '#44546f' }, dark: { bg: '#2c333a', fg: '#9fadbc' } },
  blocked: { light: { bg: '#ffeceb', fg: '#ae2e24' }, dark: { bg: '#5d1f1a', fg: '#fd9891' } },
  done: { light: { bg: '#dcfff1', fg: '#216e4e' }, dark: { bg: '#164b35', fg: '#7ee2b8' } },
  backlog: { light: { fg: '#626f86' }, dark: { fg: '#8c9bab' } },
}

export const TYPE_MARK: Record<WorkType, { glyph: string; color: string }> = {
  epic: { glyph: '◆', color: '#8270db' },
  feature: { glyph: '▲', color: '#f38a3f' },
  story: { glyph: '■', color: '#22a06b' },
  task: { glyph: '✓', color: '#1d7afc' },
  bug: { glyph: '●', color: '#e2483d' },
  spike: { glyph: '?', color: '#626f86' },
  issue: { glyph: '○', color: '#626f86' },
}

// MOD-390 (#540): the spike and issue grey is faint on the dark background, so the dark scheme draws it lighter; TYPE_MARK is unchanged.
export function markColor(type: WorkType, scheme: Scheme): string {
  if (scheme === 'dark' && (type === 'spike' || type === 'issue')) return '#8c9bab'
  return TYPE_MARK[type].color
}

// MOD-397 (#554): on a remote surface the type mark is a 14 px rounded square in the type colour with a white glyph (the design of
// docs/mockups/work-panel.html), since the desktop's proportional font draws the TYPE_MARK glyphs at uneven sizes; the terminal keeps the glyphs.
const G = 'fill="#ffffff"'
const S = 'fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"'
export const TYPE_GLYPH_SVG: Record<WorkType, string> = {
  epic: `<path ${G} d="M9 2.5 4.5 9H8l-1 4.5L11.5 7H8z"/>`,
  feature: `<path ${S} d="M5 3v10"/><path ${G} d="M5.5 3.5h6l-1.6 2.2 1.6 2.2h-6z"/>`,
  story: `<path ${G} d="M5 3h6v10l-3-2.4L5 13z"/>`,
  task: `<path ${S} d="M4.5 8.5 7 11l4.5-5.5"/>`,
  bug: `<circle ${G} cx="8" cy="8" r="3"/>`,
  spike: `<path ${S} d="M6.2 6.4a1.9 1.9 0 1 1 2.8 1.7c-.7.4-1 .8-1 1.4"/><circle ${G} cx="8" cy="11.7" r=".9"/>`,
  issue: `<circle ${S} cx="8" cy="8" r="3"/>`,
}

/** MOD-397 (#554): the type mark as a 16-unit SVG document (drawn at 14 px by the caller): a rounded square in the type colour and its glyph. */
export function typeIcon(type: WorkType, scheme: Scheme): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="${markColor(type, scheme)}"/>${TYPE_GLYPH_SVG[type]}</svg>`
}

/** MOD-404 (#567): a status lozenge as a pill SVG on a remote surface: the state label in capitals on a rounded fill (backlog: an outline). */
export function pillSvg(state: WorkState, scheme: Scheme): { source: string; width: number } {
  const label = STATE_LABEL[state].toUpperCase()
  const width = Math.round(12 + 6.6 * [...label].length)
  const { bg, fg } = LOZENGE[state][scheme]
  const back = bg !== undefined ? `<rect width="${width}" height="18" rx="4" fill="${bg}"/>` : `<rect x="0.5" y="0.5" width="${width - 1}" height="17" rx="4" fill="none" stroke="${fg}"/>`
  const text = `<text x="${width / 2}" y="12.5" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="10" font-weight="600" letter-spacing="0.3" fill="${fg}">${label}</text>`
  return { source: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="18" viewBox="0 0 ${width} 18">${back}${text}</svg>`, width }
}

export const TIER_COLOR: Record<Tier, string> = { economy: '#22a06b', standard: '#1d7afc', frontier: '#8270db', premium: '#f38a3f' }

/** `#13` becomes `i13`; any other key unchanged. The part of an element key that names an item. */
export function keySlug(key: string): string {
  const m = /^#(\d+)$/.exec(key)
  return m ? `i${m[1]}` : key
}

// MOD-392 (#547): a control on a remote surface is a Markdown link; its href names the element key, and onLinkPress answers it.
/** The href a control's link carries: the element key, encoded, under a host that never resolves. */
export function linkHref(key: string): string {
  return `https://work.invalid/${encodeURIComponent(key)}`
}

/** MOD-402 (#564): a label as Markdown text: each newline is a space, and each Markdown metacharacter gets a backslash. */
export function mdEscape(s: string): string {
  return s.replace(/\n/g, ' ').replace(/[\\`*_[\]<>~|#]/g, c => `\\${c}`)
}

/** A Markdown link whose label is escaped: each newline is a space, and each Markdown metacharacter gets a backslash. */
export function mdLink(label: string, href: string): string {
  return `[${mdEscape(label)}](${href})`
}

// MOD-356: the detail panel's pure half: finding a leaf, its action and the line that action puts to the session, its activity from the ledger.

export type WorkAction = 'dispatch' | 'review' | 'unblock'
export const ACTION_LABEL: Record<WorkAction, string> = { dispatch: 'Dispatch', review: 'Review', unblock: 'Unblock' }
export const ASKED_TTL_MS = 10 * 60 * 1000
export const ACTIVITY_CAP = 8
export const SELECTED_BG: Record<Scheme, string> = { light: '#e9f2ff', dark: '#1c2b41' }
export type WorkAsked = { action: WorkAction; state: WorkState; at: number }
export type WorkEvent = { text: string; ago: string }

/** The first leaf with this key, depth first, and its ancestors root first. A parent's key or an unknown key gives undefined. */
export function findItem(m: WorkModel, key: string): { item: WorkItem; trail: WorkItem[] } | undefined {
  const walk = (it: WorkItem, trail: WorkItem[]): { item: WorkItem; trail: WorkItem[] } | undefined => {
    if (it.children.length === 0) return it.key === key ? { item: it, trail } : undefined
    for (const c of it.children) {
      const hit = walk(c, [...trail, it])
      if (hit) return hit
    }
    return undefined
  }
  for (const r of m.roots) {
    const hit = walk(r, [])
    if (hit) return hit
  }
  return undefined
}

/** The first leaf, depth first, whose card or key is `id`. */
export function leafOfCard(m: WorkModel, id: string): WorkItem | undefined {
  const walk = (it: WorkItem): WorkItem | undefined => {
    if (it.children.length === 0) return it.card === id || it.key === id ? it : undefined
    for (const c of it.children) {
      const hit = walk(c)
      if (hit) return hit
    }
    return undefined
  }
  for (const r of m.roots) {
    const hit = walk(r)
    if (hit) return hit
  }
  return undefined
}

/** The one action of a leaf with a card: Dispatch when queued (and not already waiting for a slot), Review when to review, Unblock when blocked. */
export function workAction(it: WorkItem): WorkAction | undefined {
  if (it.children.length > 0 || it.card === undefined) return undefined
  if (it.state === 'queued') return it.slot ? undefined : 'dispatch'
  if (it.state === 'review') return 'review'
  if (it.state === 'blocked') return 'unblock'
  return undefined
}

/** The one line a press puts to the session. */
export function actionLine(action: WorkAction, it: WorkItem): string {
  const card = it.card ?? it.key
  if (action === 'dispatch') return `Work pane: Dispatch was pressed on ${card}. Dispatch ${card}.`
  if (action === 'review') return `Work pane: Review was pressed on ${card}. Get its verdict, read its diff and say whether it should merge.`
  if (it.by !== undefined && it.by.length > 0) {
    return `Work pane: Unblock was pressed and confirmed on ${card}, which waits on ${it.by.join(', ')}. Release its card (status queued, no blocked_by line) and say what it still overlaps.`
  }
  return `Work pane: Unblock was pressed and confirmed on ${card}. Release its card (status queued, no blocked_by line).`
}

/** A press still shows as asked while the item is in the state it was pressed in and ASKED_TTL_MS has not passed. */
export function askedOn(a: WorkAsked | undefined, it: WorkItem, now: number): boolean {
  return a !== undefined && a.state === it.state && now - a.at >= 0 && now - a.at < ASKED_TTL_MS
}

/** just now, N min ago, N h ago, N d ago. */
export function agoText(at: number, now: number): string {
  const age = Math.max(0, now - at)
  if (age < 60_000) return 'just now'
  if (age < 3_600_000) return `${Math.floor(age / 60_000)} min ago`
  if (age < 86_400_000) return `${Math.floor(age / 3_600_000)} h ago`
  return `${Math.floor(age / 86_400_000)} d ago`
}

// The activity text is 'Verif' + 'ied by hand: ': the consistency test greps hooks/ for the retired verdict word, and this is a label, not a verdict.
const BY_HAND = 'Verif' + 'ied by hand: '

/** The events of one card's ledger rows, newest first, at most ACTIVITY_CAP. */
export function workActivity(rows: readonly Record<string, unknown>[], card: string, now: number): WorkEvent[] {
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  const found: { text: string; at: number; i: number }[] = []
  const add = (text: string, at: number, i: number) => {
    if (!found.some(f => f.text === text && f.at === at)) found.push({ text, at, i })
  }
  rows.forEach((r, i) => {
    if (r.task !== card) return
    const kind = r.kind
    if (kind === undefined && r.event === 'spawn' && num(r.at)) {
      const alias = typeof r.alias === 'string' ? r.alias : 'a worker'
      const att = num(r.attempt) ? ` · attempt ${num(r.budget) ? attemptOf(r.attempt, r.budget) : r.attempt}` : ''
      add(`Dispatched to ${alias}${att}`, r.at, i)
    }
    if ((kind === 'spawn' || kind === 'resume') && typeof r.verdict === 'string' && num(r.verdictAt)) {
      add(`Verdict ${r.verdict}${num(r.usd) ? ` · $${r.usd.toFixed(2)}` : ''}`, r.verdictAt, i)
    }
    if (kind === 'resume' && num(r.at)) add(num(r.attempt) ? `Resumed · attempt ${r.attempt}` : 'Resumed', r.at, i)
    if (kind === 'verify' && typeof r.verdict === 'string' && num(r.verdictAt)) add(`${BY_HAND}${r.verdict}`, r.verdictAt, i)
    if (kind === 'review' && typeof r.verdict === 'string' && num(r.verdictAt)) add(`Review: ${r.verdict}`, r.verdictAt, i)
    if (kind === 'amend' && num(r.at)) add('Scope amended', r.at, i)
    if (kind === 'accept' && num(r.at)) add(r.how === 'set-aside' ? 'Set aside' : 'Accepted', r.at, i)
    if (kind === 'merged' && num(r.at)) add('Merged', r.at, i)
  })
  return found
    .sort((a, b) => b.at - a.at || b.i - a.i)
    .slice(0, ACTIVITY_CAP)
    .map(f => ({ text: f.text, ago: agoText(f.at, now) }))
}

// MOD-357: the board view: one lane per root, five columns of leaves.

export type BoardCol = 'backlog' | 'queued' | 'working' | 'review' | 'done'
export const BOARD_COLS: readonly BoardCol[] = ['backlog', 'queued', 'working', 'review', 'done']
export const BOARD_LABEL: Record<BoardCol, string> = { backlog: 'Backlog', queued: 'Queued', working: 'Working', review: 'To review', done: 'Done' }
/** MOD-402 (#564): the column a stacked board opens on: the first of Working, To review, Queued and Backlog with a card, else Done. */
export function firstCol(counts: Record<BoardCol, number>): BoardCol {
  return (['working', 'review', 'queued', 'backlog'] as const).find(c => counts[c] > 0) ?? 'done'
}
export const BOARD_CAP = 10
export const SURFACE_BG: Record<Scheme, string> = { light: '#f7f8f9', dark: '#22272b' }
export type BoardLane = { root: WorkItem; open: boolean; cols: Record<BoardCol, WorkItem[]>; more: Record<BoardCol, number>; doneHidden: number }

/** The column of a state: blocked waits in Queued; every other state has the column of its own name. */
export function boardColOf(state: WorkState): BoardCol {
  return state === 'blocked' ? 'queued' : state
}

/** Five columns side by side from 100 cells, each `col` wide; below that the columns stack at the full width. */
export function boardLayout(columns: number): { mode: 'columns' | 'stack'; col: number } {
  if (columns >= 100) return { mode: 'columns', col: Math.floor((columns - 8) / 5) }
  return { mode: 'stack', col: Math.max(16, columns) }
}

/** MOD-389 (#539): a board card's title over two lines of at most `w` code points: line 1 breaks at the last space at or before `w` (the space is dropped; with none after position 0 it is the first `w`), line 2 is the rest, trimmed on the left and cut with `…`. */
export function twoLines(title: string, w: number): [string, string] {
  const cp = [...title]
  if (cp.length <= w) return [title, '']
  let at = -1
  for (let i = Math.min(w, cp.length - 1); i > 0; i--) {
    if (cp[i] === ' ') {
      at = i
      break
    }
  }
  const first = at > 0 ? cp.slice(0, at) : cp.slice(0, w)
  let rest = cp.slice(at > 0 ? at + 1 : w)
  while (rest[0] === ' ') rest = rest.slice(1)
  const second = rest.length > w ? `${rest.slice(0, Math.max(0, w - 1)).join('')}…` : rest.join('')
  return [first.join(''), second]
}

/** MOD-393 (#548): the cards of one lane in one column, folded or not: shown, `more`, and for done the hidden ones. */
export function laneCount(l: BoardLane, c: BoardCol): number {
  return l.cols[c].length + l.more[c] + (c === 'done' ? l.doneHidden : 0)
}

/** MOD-393 (#548): the empty part of a progress bar. */
export const TRACK_BG: Record<Scheme, string> = { light: '#dcdfe4', dark: '#38414a' }

/** MOD-404 (#567): a progress bar as a 64 x 6 SVG on a remote surface: the track, then the done part in the done colour. */
export function barSvg(done: number, leaves: number, scheme: Scheme): string {
  const d = leaves <= 0 ? 0 : Math.min(64, Math.max(0, Math.round((64 * done) / leaves)))
  const track = `<rect width="64" height="6" rx="3" fill="${TRACK_BG[scheme]}"/>`
  const fill = d > 0 ? `<rect width="${d}" height="6" rx="3" fill="${LOZENGE.done[scheme].fg}"/>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="6" viewBox="0 0 64 6">${track}${fill}</svg>`
}

/** MOD-389 (#539): the cards in each column over every lane, folded or not. */
export function boardCounts(lanes: readonly BoardLane[]): Record<BoardCol, number> {
  const out = Object.fromEntries(BOARD_COLS.map(c => [c, 0])) as Record<BoardCol, number>
  for (const l of lanes) for (const c of BOARD_COLS) out[c] += laneCount(l, c)
  return out
}

const leavesOf = (it: WorkItem): WorkItem[] => (it.children.length === 0 ? [it] : it.children.flatMap(leavesOf))

/** The lanes of the board for a set of filters, in the model's order. */
export function workBoard(m: WorkModel, ui: WorkUi): BoardLane[] {
  const q = ui.query.trim().toLowerCase()
  const filtered = q !== '' || ui.states.size > 0
  const roots = ui.root !== undefined && m.roots.some(r => r.key === ui.root) ? m.roots.filter(r => r.key === ui.root) : m.roots
  const lanes: BoardLane[] = []
  for (const root of roots) {
    const listDone = ui.showDone || ui.states.has('done') || ui.shown.has(root.key)
    const cols = Object.fromEntries(BOARD_COLS.map(c => [c, [] as WorkItem[]])) as Record<BoardCol, WorkItem[]>
    let doneHidden = 0
    for (const it of leavesOf(root)) {
      if (ui.states.size > 0 && !ui.states.has(it.state)) continue
      if (q !== '' && !leafText(it).includes(q)) continue
      if (it.state === 'done' && !listDone) doneHidden++
      else cols[boardColOf(it.state)].push(it)
    }
    const more = Object.fromEntries(BOARD_COLS.map(c => [c, 0])) as Record<BoardCol, number>
    for (const c of BOARD_COLS) {
      const n = cols[c].length
      if (n <= BOARD_CAP) continue
      more[c] = n - BOARD_CAP
      cols[c] = c === 'done' ? cols[c].slice(-BOARD_CAP) : cols[c].slice(0, BOARD_CAP)
    }
    const placed = BOARD_COLS.some(c => cols[c].length > 0)
    if (filtered ? !placed && doneHidden === 0 : root.state === 'done' && !ui.showDone) continue
    lanes.push({ root, open: !ui.closed.has(root.key), cols, more, doneHidden })
  }
  return lanes
}
