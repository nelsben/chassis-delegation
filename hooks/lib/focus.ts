// MOD-619 (#948): the session focus record: which open epic each session of a repo is on. Pure; imports nothing.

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
