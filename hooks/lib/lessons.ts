// MOD-453 (#663): lesson proposals. With `lessonProposals` on, a reviewer of a card that passed after a refuted attempt
// may propose one lesson. The mod checks the evidence here, in code, from the ledger rows: the same failure class on
// at least two cards. A proposal that passes is held in `lessons/<domain>.pending.md` until `/delegation lesson
// <domain> --approve <n>` moves it into the lessons file. Pure: no `$`. The failure class is coarse on purpose;
// whether two sightings are really the same mistake is the person's call at approve time.
import type { LedgerRow } from './storeloss'

/** One ledger row's failure class, or undefined. A spawn (or resume) row refuted on a gate names the gate; refuted on
 *  anything else, that value; a review row with refuted rows is `review`. */
export function failureClass(row: LedgerRow): string | undefined {
  if (row.kind === 'spawn' || row.kind === 'resume') {
    if (row.verdict !== 'refuted' || typeof row.firstFailed !== 'string') return undefined
    if (row.firstFailed !== 'gate') return row.firstFailed
    const gates = Array.isArray(row.gates) ? (row.gates as { id?: unknown; ok?: unknown }[]) : []
    const bad = gates.find(g => g && g.ok === false && typeof g.id === 'string')
    return bad ? `gate:${bad.id as string}` : 'gate'
  }
  if (row.kind === 'review') {
    const review = row.review as { refuted?: unknown } | undefined
    return review && typeof review.refuted === 'number' && review.refuted > 0 ? 'review' : undefined
  }
  return undefined
}

/** A failure a later attempt of the same task passed: `task` at `attempt` failed with `cls`. */
export type Sighting = { task: string; attempt: number; cls: string }

const isSpawnRow = (r: LedgerRow): boolean => r.kind === 'spawn' || r.kind === 'resume'

/** Every failure with a passed later attempt (a spawn or resume row of verdict consistent), in ledger order, once each. */
export function sightings(rows: readonly LedgerRow[]): Sighting[] {
  const passedAt = new Map<string, number>()
  for (const r of rows) {
    if (!isSpawnRow(r) || r.verdict !== 'consistent' || typeof r.task !== 'string') continue
    passedAt.set(r.task, Math.max(passedAt.get(r.task) ?? 0, Number(r.attempt)))
  }
  const out: Sighting[] = []
  const seen = new Set<string>()
  for (const r of rows) {
    const cls = failureClass(r)
    if (cls === undefined || typeof r.task !== 'string') continue
    const attempt = Number(r.attempt)
    if ((passedAt.get(r.task) ?? 0) <= attempt) continue
    const key = `${r.task}#${attempt}:${cls}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ task: r.task, attempt, cls })
  }
  return out
}

/** The sightings of other cards with this class, newest first, cut to the cap. */
export function priorSightings(rows: readonly LedgerRow[], task: string, cls: string, cap = 8): Sighting[] {
  return sightings(rows)
    .filter(s => s.task !== task && s.cls === cls)
    .reverse()
    .slice(0, cap)
}

// ---- the block the reviewer writes ---------------------------------------------------------------

export type LessonNone = { kind: 'none' }
export type LessonProposal = { kind: 'proposal'; cls: string; cites: string[]; confidence: 'low' | 'medium' | 'high'; cue: string; lesson: string }
export type LessonBlock = LessonNone | LessonProposal

const CLASS = /^[\w:.-]{1,80}$/
const CITE = /^([A-Za-z0-9][A-Za-z0-9_.-]{0,63})#(\d+)$/
const CONFIDENCE = ['low', 'medium', 'high'] as const

/** The key=value words of a block body, or undefined when a word is not one (a stray quote, for one). `none` is a word of its own. */
function wordsOf(body: string): Map<string, string> | undefined {
  const out = new Map<string, string>()
  let rest = body.trim()
  while (rest !== '') {
    const kv = /^(\w+)=(?:"([^"]*)"|(\S+))/.exec(rest)
    if (kv) {
      if (!out.has(kv[1] as string)) out.set(kv[1] as string, (kv[2] ?? kv[3]) as string)
      rest = rest.slice(kv[0].length).trimStart()
      continue
    }
    const none = /^none(?=\s|$)/.exec(rest)
    if (none) {
      out.set('none', '1')
      rest = rest.slice(4).trimStart()
      continue
    }
    return undefined
  }
  return out
}

/** One block's body as a lesson block for `task`, or undefined when it is not well-formed. */
function blockOf(body: string, task: string): LessonBlock | undefined {
  const w = wordsOf(body)
  if (!w || w.get('v') !== '1' || w.get('task') !== task) return undefined
  if (w.has('none')) return { kind: 'none' }
  const cls = w.get('class') ?? ''
  const cites = (w.get('cites') ?? '').split(',').map(c => c.trim())
  const confidence = w.get('confidence') ?? ''
  const cue = (w.get('cue') ?? '').trim()
  const lesson = (w.get('lesson') ?? '').trim()
  if (!CLASS.test(cls)) return undefined
  if (cites.length === 0 || !cites.every(c => CITE.test(c))) return undefined
  if (!(CONFIDENCE as readonly string[]).includes(confidence)) return undefined
  if (cue.length < 1 || cue.length > 120 || cue.includes('\n')) return undefined
  if (lesson.length < 1 || lesson.length > 200 || lesson.includes('\n')) return undefined
  return { kind: 'proposal', cls, cites, confidence: confidence as LessonProposal['confidence'], cue, lesson }
}

/** The last well-formed `[[lesson v=1 task=<ID> …]]` block for `task` in a reviewer's text; undefined when there is none. */
export function parseLessonBlock(text: string, task: string): LessonBlock | undefined {
  let found: LessonBlock | undefined
  for (const m of text.matchAll(/\[\[lesson\s+([^\n]*?)\]\]/g)) {
    const got = blockOf(m[1] as string, task)
    if (got) found = got
  }
  return found
}

// ---- the check ------------------------------------------------------------------------------------

export type LessonProposalIn = { cls: string; cites: readonly string[] }
export type LessonCheck = { kind: 'ok'; tasks: number } | { kind: 'noted' } | { kind: 'refused'; reason: string }

/**
 * ok when the class is one of `task`'s earlier failures, every cite is a sighting of that class, and the cited cards
 * plus `task` make two or more tasks; noted when the only evidence is `task` itself; refused, with the first rule that
 * failed, otherwise. The count comes from the rows, never from the model's claim.
 */
export function checkProposal(p: LessonProposalIn, rows: readonly LedgerRow[], task: string): LessonCheck {
  if (!rows.some(r => r.task === task && failureClass(r) === p.cls)) return { kind: 'refused', reason: `class ${p.cls} is not a failure of ${task} in the ledger` }
  const sights = sightings(rows)
  const cited: string[] = []
  for (const cite of p.cites) {
    const m = CITE.exec(cite)
    if (!m) return { kind: 'refused', reason: `cite ${cite} is not TASK#n` }
    const t = m[1] as string
    const n = Number(m[2])
    const at = rows.filter(r => r.task === t && Number(r.attempt) === n)
    if (!at.some(r => failureClass(r) === p.cls)) {
      const other = at.map(failureClass).find(c => c !== undefined)
      return { kind: 'refused', reason: other === undefined ? `cite ${cite} names no ledger row` : `cite ${cite} failed with ${other}, not ${p.cls}` }
    }
    if (!sights.some(s => s.task === t && s.attempt === n && s.cls === p.cls)) return { kind: 'refused', reason: `cite ${cite} has no passed attempt after it` }
    cited.push(t)
  }
  const tasks = new Set([...cited, task])
  return tasks.size >= 2 ? { kind: 'ok', tasks: tasks.size } : { kind: 'noted' }
}

// ---- the prompt section ----------------------------------------------------------------------------

export type LessonAskInput = {
  task: string
  /** This card's earlier failed attempts, each with the lines its review refuted, when it has them. */
  failed: readonly { attempt: number; cls: string; lines?: readonly string[] }[]
  /** For each class: the other cards that failed the same way, newest first. */
  priors: readonly { cls: string; list: readonly Sighting[] }[]
}

/** The `## Lesson (optional)` section the reviewer is asked (the empty line after it is part of the value). */
export function lessonAsk(i: LessonAskInput): string {
  const mine = i.failed.flatMap(f => [`- ${i.task}#${f.attempt} ${f.cls}`, ...(f.lines ?? []).map(l => `  - ${l}`)])
  const others = i.priors.map(p => `- ${p.cls}: ${p.list.length === 0 ? '(none)' : p.list.map(s => `${s.task}#${s.attempt} ${s.cls}`).join(', ')}`)
  return [
    '## Lesson (optional)',
    '',
    "This card's earlier failed attempts:",
    ...mine,
    '',
    'Other cards that failed the same way (newest first):',
    ...others,
    '',
    'The default answer is no lesson. Propose one only when the earlier attempt\'s failure and this attempt\'s fix show a rule a future worker could follow, and at least one listed other card failed the same way. Write exactly one lesson block before the review end line, which stays the last line:',
    '',
    `[[lesson v=1 task=${i.task} none]]`,
    `[[lesson v=1 task=${i.task} class=<class> cites=<TASK>#<n>,<TASK>#<n> confidence=<low|medium|high> cue="<when it applies>" lesson="<the rule, one line>"]]`,
    '',
  ].join('\n')
}

// ---- the pending file ------------------------------------------------------------------------------

/** `lessons/<domain>.pending.md` beside the lessons file (`lessonsPath` with `.pending.md` for `.md`). */
export const pendingPathOf = (lessonsFile: string): string => lessonsFile.replace(/\.md$/, '.pending.md')

/** The header a new pending file opens with. */
export const pendingHeader = (domain: string): string => `# Pending lessons: ${domain}`

/** The line a passed proposal is held as. */
export function pendingLine(date: string, p: LessonProposal, task: string): string {
  return `- ${date} ${p.lesson} (cue: ${p.cue}; class ${p.cls}; evidence ${p.cites.join(', ')}; confidence ${p.confidence}; from ${task})`
}

/** The `- ` lines of a pending file, numbered from 1 (other lines are not numbered). */
export function pendingNumbered(text: string): { n: number; line: string; index: number }[] {
  const out: { n: number; line: string; index: number }[] = []
  text.split('\n').forEach((line, index) => {
    if (line.startsWith('- ')) out.push({ n: out.length + 1, line, index })
  })
  return out
}

/** The lessons-file line an approved pending line becomes: date, lesson, `(from <TASK>; evidence …)`; cue and confidence are dropped. */
export function approvedLine(pending: string): string | undefined {
  const m = /^- (\d{4}-\d{2}-\d{2}) (.*?) \(cue: .*?; class .*?; evidence (.*?); confidence [^;]*; from ([^)]*)\)$/.exec(pending)
  if (!m) return undefined
  return `- ${m[1] as string} ${m[2] as string} (from ${m[4] as string}; evidence ${m[3] as string})`
}
