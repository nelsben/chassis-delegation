// MOD-6: the mechanical scrub a debrief's mod_findings go through before they
// are written beside the debrief, ready to post. Pure: no `$`.

/** What the scrub knows about this session and this person. Every field is optional; an empty one scrubs nothing. */
export type RedactRules = {
  /** The session root's folder name (the repo). */
  repo?: string
  /** The origin remote's URL; both `owner/name` and the full URL become the repo. */
  origin?: string
  /** git user.name. */
  userName?: string
  /** git user.email. */
  userEmail?: string
  /** The person's own list (the /config option `redact`); never read from the repo file, which is public. */
  words?: readonly string[]
  /** MOD-218: the issue goes to the origin repo itself, whose name is already public there: the origin and repo-name rules are skipped. */
  sameRepo?: boolean
}
// one private-use character per placeholder, so a placeholder is never rescanned by a later rule
const MARKS = { home: '\uE001', repo: '\uE002', person: '\uE003', redacted: '\uE004' } as const
const M = (name: keyof typeof MARKS): string => MARKS[name]
const PLACEHOLDERS: Record<string, string> = { [MARKS.home]: '<home>', [MARKS.repo]: '<repo>', [MARKS.person]: '<person>', [MARKS.redacted]: '<redacted>' }

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Not preceded or followed by a letter, digit, underscore (or hyphen, for names that carry one). */
const wholeWord = (s: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRe(s)}(?![\\p{L}\\p{N}_])`, 'giu')
const wholeName = (s: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}_-])${escapeRe(s)}(?![\\p{L}\\p{N}_-])`, 'giu')
/** MOD-218: a name that is a dotfolder path segment (`~/.name/`, `/x/.name`) is a folder, not the repo: not matched. */
const notDotfolder = (re: RegExp): RegExp => new RegExp(`(?<!\\/\\.)${re.source}`, re.flags)

/** The comma-separated /config option as a list: trimmed, empties dropped. */
export const parseRedactList = (text: string | undefined): string[] =>
  (text ?? '')
    .split(',')
    .map(w => w.trim())
    .filter(w => w !== '' && w !== '0')

/** MOD-644: the note lines for a set of the redaction list: the earlier words the new list lacks, then one warning per word under 4 characters. */
export function redactSetNotes(before: readonly string[], after: readonly string[]): string[] {
  const kept = new Set(after.map(w => w.trim().toLowerCase()))
  const dropped = before.filter(w => !kept.has(w.trim().toLowerCase()))
  const out: string[] = []
  if (dropped.length > 0)
    out.push(`note: this replaced the whole list; ${dropped.length} of its ${before.length} earlier words left it: ${dropped.join(', ')}. Set the list again with them in it to keep them.`)
  for (const w of after) {
    const t = w.trim()
    if (t.length < 4)
      out.push(`note: "${t}" has fewer than 4 characters; the post and merge checks find a listed word inside longer words too, in any case, so it may hold ordinary text. A longer form, such as "${t}-", holds less.`)
  }
  return out
}

/** `owner/name` out of a remote URL (https, ssh or scp-like); undefined when it has no such tail. */
export function ownerNameOf(origin: string): string | undefined {
  const m = /[:/]([^/:\s]+\/[^/:\s]+?)(?:\.git)?\/?$/.exec(origin.trim())
  return m ? m[1] : undefined
}

/** Home folder prefixes: `/Users/<name>` and `/home/<name>`. */
const HOME_PREFIX = /\/(?:Users|home)\/[^/\s"'`<>()\\]+/g
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g

/**
 * Scrubs one string. Order matters: the origin URL before owner/name before the
 * bare repo name; the home prefix; the person; the person's word list last.
 */
export function redact(text: string, rules: RedactRules = {}): string {
  let out = text
  const repoMark = M('repo')
  const origin = (rules.origin ?? '').trim()
  if (origin !== '' && rules.sameRepo !== true) {
    out = out.replace(new RegExp(escapeRe(origin), 'giu'), repoMark)
    const on = ownerNameOf(origin)
    if (on) out = out.replace(wholeName(on), repoMark)
  }
  out = out.replace(HOME_PREFIX, M('home'))
  const repo = (rules.repo ?? '').trim()
  if (repo !== '' && rules.sameRepo !== true) out = out.replace(notDotfolder(wholeName(repo)), repoMark)
  const email = (rules.userEmail ?? '').trim()
  if (email !== '') out = out.replace(new RegExp(escapeRe(email), 'giu'), M('person'))
  const name = (rules.userName ?? '').trim()
  if (name !== '') out = out.replace(wholeWord(name), M('person'))
  // any other email address is a person too
  out = out.replace(EMAIL, M('person'))
  for (const w of rules.words ?? []) if (w.trim() !== '') out = out.replace(notDotfolder(wholeWord(w.trim())), M('redacted'))
  return out.replace(/[\uE001-\uE004]/g, c => PLACEHOLDERS[c] ?? '')
}

/** `[section "name"] key = value` values out of a git config file's text, e.g. ('remote "origin"', 'url'). */
export function gitConfigValue(text: string, section: string, key: string): string | undefined {
  let current = ''
  let found: string | undefined
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const head = /^\[\s*([^\]]*?)\s*\]$/.exec(line)
    if (head) {
      current = (head[1] ?? '').replace(/^(\w+)\s+"([^"]*)"$/, '$1 "$2"').toLowerCase()
      continue
    }
    const kv = /^([A-Za-z][\w-]*)\s*=\s*(.*)$/.exec(line)
    if (kv && current === section.toLowerCase() && (kv[1] ?? '').toLowerCase() === key.toLowerCase()) found = (kv[2] ?? '').replace(/^"(.*)"$/, '$1').trim()
  }
  return found === '' ? undefined : found
}

// ---- MOD-124 (#188): the local rules a brief carries are never quoted by the debrief ----

/** A line shorter than this is too common to count as a quote. */
const QUOTE_MIN = 12

const normSpace = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** The lines of every section headed `## Local rules (not for debrief)` or `## Exception for this card:` in a brief's text, up to the next `## ` heading. */
export function localSectionLines(briefText: string): string[] {
  const out: string[] = []
  let inside = false
  for (const line of briefText.replace(/\r\n/g, '\n').split('\n')) {
    if (/^## /.test(line)) inside = line.startsWith('## Local rules (not for debrief)') || line.startsWith('## Exception for this card:')
    else if (inside) {
      const t = normSpace(line)
      if (t.length >= QUOTE_MIN && !t.startsWith('### ')) out.push(t)
    }
  }
  return out
}

/** The findings that quote no line of a brief's local sections; a finding that does is dropped whole. */
export function dropLocalQuotes<T extends { title: string; body?: string; evidence?: readonly string[]; surface?: string }>(findings: readonly T[], briefTexts: readonly string[]): T[] {
  const lines = briefTexts.flatMap(localSectionLines)
  if (lines.length === 0) return [...findings]
  return findings.filter(f => {
    const hay = normSpace([f.title, f.body ?? '', f.surface ?? '', ...(f.evidence ?? [])].join('\n'))
    return !lines.some(l => hay.includes(l))
  })
}
