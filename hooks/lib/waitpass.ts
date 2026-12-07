// MOD-560 (#827): `/delegation waiting --pass`: the words, the subject filter, the answer lines, the accept lines and the report. Pure: no `$`, no module state.

import { ageText } from './waiting'

export const PASS_USAGE = 'usage: /delegation waiting [--pass [--confirm]]'

/** What a pass found, one entry per task of the set. `id` is the task, with `/subtask` when it is not main; `at`, `root` and `sha` are the waiting row's own (a match's `sha` is the commit's). */
type Entry = { id: string; at?: number; root?: string; sha?: string }
export type PassResult = {
  /** the landing check found it: its route, the judged sha and the branch it sits on when that is not the target */
  found: (Entry & { route: string; on?: string })[]
  /** a commit subject holds the id, nothing else does */
  matched: (Entry & { subject: string })[]
  /** nothing found; `failed`: the check threw */
  nothing: (Entry & { failed?: boolean })[]
  /** the row names a repo folder that is not there */
  gone: Entry[]
}

/** The words after `waiting`: `--pass`, or `--pass` and `--confirm` in either order; anything else is undefined. */
export function passWords(rest: string): { confirm: boolean } | undefined {
  const words = rest.split(/\s+/).filter(Boolean).sort().join(' ')
  return words === '--pass' ? { confirm: false } : words === '--confirm --pass' ? { confirm: true } : undefined
}

/** The subject search's command: the target's commits since the dispatch (`at`, in milliseconds; none: no `--since`) whose message holds the task id. */
export const subjectLog = (root: string, id: string, at: number | undefined, ref: string): string[] => ['git', '-C', root, 'log', ...(at !== undefined ? [`--since=@${Math.floor(at / 1000)}`] : []), '--format=%H%x09%s', '-F', `--grep=${id}`, ref]

const isWord = (c: string | undefined): boolean => c !== undefined && /[A-Za-z0-9]/.test(c)

/** The lines of `git log --format=%H%x09%s` whose subject (the text after the tab) holds `id` with no letter or digit directly before or after it, in the log's order. */
export function subjectHits(out: string, id: string): { sha: string; subject: string }[] {
  const hits: { sha: string; subject: string }[] = []
  for (const line of out.split('\n')) {
    const tab = line.indexOf('\t')
    if (tab < 0) continue
    const subject = line.slice(tab + 1)
    for (let at = subject.indexOf(id); at >= 0 && id !== ''; at = subject.indexOf(id, at + 1)) {
      if (isWord(subject[at - 1]) || isWord(subject[at + id.length])) continue
      hits.push({ sha: line.slice(0, tab).trim(), subject })
      break
    }
  }
  return hits
}

const routes = (found: PassResult['found'], sep: string): string => {
  const n = (r: string): number => found.filter(f => f.route === r).length
  return `ancestor ${n('ancestor')}${sep}patch ${n('patch')}${sep}card ${n('card')}`
}

/** The answer's lines: the count, what was (or would be) recorded and the rest, then the report's path (`file`) or the dry run's closing line. An empty set reads `waiting --pass: none`; `owed` is the number of tasks left to the session's own check. */
export function passLines(r: PassResult, o: { confirm: boolean; n: number; owed: number; file?: string }): string {
  const end = o.owed > 0 ? `; ${o.owed} owed here left to this session's own check` : ''
  if (o.n === 0) return `waiting --pass: none${end}`
  const rest = `subject match only ${r.matched.length} · nothing found ${r.nothing.length} · repo not found ${r.gone.length}`
  return [
    `waiting --pass: ${o.n} passed with no closing record${end}`,
    `${o.confirm ? 'recorded' : 'would record'} ${r.found.length} (${routes(r.found, ', ')}) · ${rest}`,
    o.confirm ? `report: ${o.file ?? ''}` : 'nothing written; /delegation waiting --pass --confirm records them and writes the report',
  ].join('\n')
}

/** `/delegation accept` lines for the ids, at most twenty ids to a line, each ending with the note `subject match`. */
export function acceptLines(ids: readonly string[]): string[] {
  const lines: string[] = []
  for (let i = 0; i < ids.length; i += 20) lines.push(`/delegation accept ${ids.slice(i, i + 20).join(' ')} subject match`)
  return lines
}

const two = (n: number): string => String(n).padStart(2, '0')
const stamp = (ms: number): { date: string; hms: string } => {
  const d = new Date(ms)
  return { date: `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`, hms: `${two(d.getUTCHours())}${two(d.getUTCMinutes())}${two(d.getUTCSeconds())}` }
}

/** The report's file name from a time in milliseconds (UTC): `waiting-pass-<YYYY-MM-DD>-<HHMMSS>.md`. */
export function reportName(ms: number): string {
  const s = stamp(ms)
  return `waiting-pass-${s.date}-${s.hms}.md`
}

/** The report's text: four parts in order; a part with a count of 0 keeps its heading and its sentence and has no list. */
export function passReport(r: PassResult, o: { now: number; here: string; n: number }): string {
  const s = stamp(o.now)
  const here = o.here.replace(/\/+$/, '')
  const repo = (e: Entry): string => (e.root === undefined || e.root.replace(/\/+$/, '') === here ? 'here' : e.root.replace(/\/+$/, ''))
  const sha7 = (x: string | undefined): string => (x ? x.slice(0, 7) : '-')
  const part = (head: string, count: number, prose: string[], list: string[]): string[] => [`## ${head}: ${count}`, ...prose, ...(count > 0 ? list : [])]
  const blocks = [
    `# Waiting pass ${s.date} ${s.hms.slice(0, 2)}:${s.hms.slice(2, 4)}:${s.hms.slice(4)} UTC`,
    `${o.n} passed cards with no closing record in ${here}.`,
    ...part('Recorded as landed', r.found.length, [routes(r.found, ' · ')], [r.found.map(f => `- ${f.id} · ${f.route} · ${sha7(f.sha)}${f.on ? ` · on ${f.on}` : ''}`).join('\n')]),
    ...part('Matched by a commit subject only', r.matched.length, ["Not recorded. Look at each commit; where it is the card's work, run the line below."], [r.matched.map(m => `- ${m.id} · ${sha7(m.sha)} · ${m.subject}`).join('\n'), acceptLines(r.matched.map(m => m.id)).join('\n')]),
    ...part('Nothing found', r.nothing.length, [], [r.nothing.map(n => `- ${n.id} · ${n.at !== undefined ? ageText(o.now - n.at) : '?'} · ${repo(n)}${n.failed ? ' · check failed' : ''}`).join('\n')]),
    ...part('Repo not found', r.gone.length, [], [r.gone.map(g => `- ${g.id} · ${repo(g)}`).join('\n')]),
  ]
  return `${blocks.join('\n\n')}\n`
}
