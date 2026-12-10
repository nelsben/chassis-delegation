// MOD-619 (#948): the session focus record: which open epic each session of a repo is on. Pure; imports only a type.
import type { WorkIssue } from './work'

/** One session's focus: the epic's number, its title and the time of the session's last use. */
export type Focus = { issue: number; title: string; at: number }
/** The record: keyed by session id. */
export type Focuses = Record<string, Focus>

/** An entry not used for longer than this is old: it does not exist for any helper. */
export const FOCUS_KEEP_MS = 24 * 60 * 60 * 1000

const fresh = (f: Focus, at: number): boolean => at - f.at <= FOCUS_KEEP_MS

/** The entries that are not old, as a new map. */
const live = (all: Focuses, at: number, except?: string): Focuses => {
  const out: Focuses = {}
  for (const [id, f] of Object.entries(all)) if (id !== except && fresh(f, at)) out[id] = f
  return out
}

/** The file's JSON as a record; `{}` for anything else; an entry with a bad field is dropped. */
export const parseFocuses = (text: string): Focuses => {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return {}
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
  const out: Focuses = {}
  for (const [id, raw] of Object.entries(parsed as Record<string, unknown>)) {
    if (raw === null || typeof raw !== 'object') continue
    const { issue, title, at } = raw as { issue?: unknown; title?: unknown; at?: unknown }
    if (typeof issue === 'number' && Number.isInteger(issue) && issue >= 1 && typeof title === 'string' && typeof at === 'number' && Number.isFinite(at)) out[id] = { issue, title, at }
  }
  return out
}

/** A title as one clean line: no control characters, white space as single spaces, trimmed, at most 120 characters. */
export const focusTitle = (title: unknown): string =>
  typeof title !== 'string'
    ? ''
    : title
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120)

/** The record with this session's entry set; old entries left out. */
export const setFocus = (all: Focuses, sessionId: string, issue: number, title: string, at: number): Focuses => ({ ...live(all, at, sessionId), [sessionId]: { issue, title, at } })

/** The record without this session's entry; old entries left out. */
export const clearFocus = (all: Focuses, sessionId: string, at: number): Focuses => live(all, at, sessionId)

/** The record with this session's `at` moved to the new time; undefined when this session has no entry that is not old. */
export const touchFocus = (all: Focuses, sessionId: string, at: number): Focuses | undefined => {
  const own = all[sessionId]
  if (own === undefined || !fresh(own, at)) return undefined
  return { ...live(all, at, sessionId), [sessionId]: { ...own, at } }
}

/** This session's entry when it is not old. */
export const ownFocus = (all: Focuses, sessionId: string, at: number): Focus | undefined => {
  const own = all[sessionId]
  return own !== undefined && fresh(own, at) ? own : undefined
}

/** The other sessions' entries that are not old, one per issue (the newest wins), ordered by issue number. */
export const otherFocuses = (all: Focuses, sessionId: string, at: number): Focus[] => {
  const byIssue = new Map<number, Focus>()
  for (const f of Object.values(live(all, at, sessionId))) {
    const had = byIssue.get(f.issue)
    if (had === undefined || f.at > had.at) byIssue.set(f.issue, f)
  }
  return [...byIssue.values()].sort((a, b) => a.issue - b.issue)
}

/** `other sessions: #15, #20`, or '' with none. */
export const othersLine = (others: readonly Focus[]): string => (others.length === 0 ? '' : `other sessions: ${others.map(o => `#${o.issue}`).join(', ')}`)

/** MOD-620 (#950): the facts of the focus line are read at most this often (30 minutes), and a failed read is not tried again for FOCUS_RETRY_MS (5 minutes). */
export const FOCUS_FACTS_MS = 30 * 60 * 1000
export const FOCUS_RETRY_MS = 5 * 60 * 1000
/** The facts the line shows, read at a turn end. */
export type FocusFacts = { issue: number; done: number; total: number; word: 'stories' | 'items'; under: number[]; openQuestions: number; lastUpdateAt?: number; readAt: number; due?: true }

const CHAIN_STEPS = 16

/** The epic's progress from the issue list: every issue whose parent chain reaches the epic (16 steps, loop-safe) is `under`; stories count when there are any, else the direct sub-issues. */
export const focusCounts = (issues: readonly WorkIssue[], epic: number): { done: number; total: number; word: 'stories' | 'items'; under: number[] } => {
  const byNum = new Map<number, WorkIssue>()
  for (const i of issues) if (!byNum.has(i.number)) byNum.set(i.number, i)
  const reaches = (start: WorkIssue): boolean => {
    const seen = new Set<number>([start.number])
    let cur = start.parent
    for (let step = 0; step < CHAIN_STEPS && cur !== undefined; step++) {
      if (cur === epic) return true
      if (seen.has(cur)) return false
      seen.add(cur)
      cur = byNum.get(cur)?.parent
    }
    return false
  }
  const under = [...byNum.values()].filter(i => i.number !== epic && reaches(i)).sort((a, b) => a.number - b.number)
  const nums = under.map(i => i.number)
  const stories = under.filter(i => i.type === 'story')
  if (stories.length > 0) return { done: stories.filter(i => i.closed).length, total: stories.length, word: 'stories', under: nums }
  const direct = under.filter(i => i.parent === epic)
  return { done: direct.filter(i => i.closed).length, total: direct.length, word: 'items', under: nums }
}

/** MOD-634 (#978): an update is due on the epic after this many landed cards, or work on this many days, since the last Update entry. */
export const UPDATE_DUE_LANDED = 5
export const UPDATE_DUE_DAYS = 3

/**
 * The ledger rows (file order) of cards whose issue is in `mine` (the epic and everything under it), newer than `since` (ms): the cards
 * that landed (a `merged` row, or an `accept` row with how `merged` or `accepted`; each task once, first row first), the number of
 * distinct UTC dates among the counted rows, and whether an update is due.
 */
export function updateDue(rows: readonly Record<string, unknown>[], cardIssue: ReadonlyMap<string, number>, mine: ReadonlySet<number>, since: number): { landed: string[]; days: number; due: boolean } {
  const landed: string[] = []
  const dates = new Set<string>()
  for (const r of rows) {
    const task = r.task
    if (typeof task !== 'string') continue
    const issue = cardIssue.get(task)
    if (issue === undefined || !mine.has(issue)) continue
    const at = r.at
    if (typeof at !== 'number' || !Number.isFinite(at) || at <= since) continue
    dates.add(new Date(at).toISOString().slice(0, 10))
    if ((r.kind === 'merged' || (r.kind === 'accept' && (r.how === 'merged' || r.how === 'accepted'))) && !landed.includes(task)) landed.push(task)
  }
  return { landed, days: dates.size, due: landed.length >= UPDATE_DUE_LANDED || dates.size >= UPDATE_DUE_DAYS }
}

/** `no update yet`, `last update today`, `last update 1 day ago`, `last update <n> days ago`. */
export const focusAge = (lastUpdateAt: number | undefined, at: number): string => {
  if (lastUpdateAt === undefined) return 'no update yet'
  const days = Math.max(0, Math.floor((at - lastUpdateAt) / FOCUS_KEEP_MS))
  return days === 0 ? 'last update today' : days === 1 ? 'last update 1 day ago' : `last update ${days} days ago`
}

const SEP = ' \u00b7 '
const othersTail = (others: readonly number[]): string => (others.length === 0 ? '' : `${SEP}other sessions: ${others.map(n => `#${n}`).join(', ')}`)

/** The state section's focus line. */
export const focusLine = (focus: Focus, facts: FocusFacts | undefined, inFlight: number, others: readonly number[], at: number): string => {
  const title = focus.title.length > 60 ? `${focus.title.slice(0, 59)}\u2026` : focus.title
  const head = `- focus: #${focus.issue} ${title}`
  const body = facts === undefined ? '' : `${SEP}${facts.done} of ${facts.total} ${facts.word} done${SEP}in flight: ${inFlight}${SEP}open questions: ${facts.openQuestions}${SEP}${facts.due === true ? 'update due' : focusAge(facts.lastUpdateAt, at)}`
  return head + body + othersTail(others)
}

/** The line for a session with no focus while the repo has an open epic. */
export const noFocusLine = (others: readonly number[]): string => `- focus: none. At the first project message, pick one: the tree tool with focus: true${othersTail(others)}`
