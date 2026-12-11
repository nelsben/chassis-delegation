// MOD-75: `/delegation merge <ID>` and the merge tool. The mod does the local half of
// the merge pipeline the brain typed by hand (rebase the worktree, commit the merged
// card, run the gates) and prints the remote half (push, PR, merge) as one block the
// brain runs verbatim; `--finish` cleans up once the PR has landed. Pure: no `$`.
//
// HARD RULE (part 5A, kept): the mod never pushes, never calls gh and never runs curl
// or sf. The local git writes this command needs are exact shapes in ./allow.ts, bound
// to the one task's worktree, branch and card, and on only while the command runs
// (`AllowConfig.merge`).

import { readVerdict } from './attempts'
import { doneWhenOf } from './card'
import { modelName } from './watch'
import { mergedSubject } from './allow'
import type { GateNote } from './gaterun'
import { survivingWord } from './findings'

export { mergedSubject }

export const MERGE_USAGE = 'usage: /delegation merge <ID> [--review <text> | --review-file <abs path>] | /delegation merge <ID> --finish [--discard]'

export type MergeArgs = { id: string; finish: boolean; discard?: boolean; review?: string; reviewFile?: string }

const TASK_ID = /^[A-Z][A-Z0-9]*-\d+[a-z]?$/

/** `merge <ID> [--finish] [--review <text…>] [--review-file <path>]` (the words after `merge`). */
export function parseMergeArgs(rest: string): MergeArgs | { error: string } {
  const words = rest.trim().split(/\s+/).filter(Boolean)
  const [id = '', ...more] = words
  if (id === '') return { error: MERGE_USAGE }
  if (!TASK_ID.test(id)) return { error: `refused task id ${id}` }
  let finish = false
  let discard = false
  let review: string | undefined
  let reviewFile: string | undefined
  for (let i = 0; i < more.length; i++) {
    const w = more[i] as string
    if (w === '--finish') finish = true
    else if (w === '--discard') discard = true
    else if (w === '--review-file') {
      reviewFile = more[i + 1]
      i++
      if (!reviewFile) return { error: MERGE_USAGE }
    } else if (w === '--review') {
      // the review text runs to the next option, or to the end
      const stop = more.findIndex((x, j) => j > i && (x === '--finish' || x === '--discard' || x === '--review-file'))
      const end = stop === -1 ? more.length : stop
      review = more.slice(i + 1, end).join(' ')
      if (review === '') return { error: MERGE_USAGE }
      i = end - 1
    } else return { error: `${MERGE_USAGE} (unknown option ${w})` }
  }
  if (discard && !finish) return { error: 'refused --discard without --finish' }
  if (finish && (review !== undefined || reviewFile !== undefined)) return { error: 'refused --finish with --review: the review goes in when the card is merged, before the push' }
  if (review !== undefined && reviewFile !== undefined) return { error: 'refused --review with --review-file: name one' }
  if (reviewFile !== undefined && !reviewFile.startsWith('/')) return { error: `refused --review-file ${reviewFile}: name an absolute path` }
  return { id, finish, ...(discard ? { discard } : {}), ...(review !== undefined ? { review } : {}), ...(reviewFile !== undefined ? { reviewFile } : {}) }
}

/** The merge tool's input, as the command's words. */
export function parseMergeTool(input: Record<string, unknown>): MergeArgs | { error: string } {
  const id = typeof input.task === 'string' ? input.task.trim() : ''
  if (id === '') return { error: 'the merge tool needs task=<ID>' }
  if (!TASK_ID.test(id)) return { error: `refused task id ${id}` }
  const finish = input.finish === true
  const discard = input.discard === true
  const review = typeof input.review === 'string' && input.review.trim() !== '' ? input.review.trim() : undefined
  const reviewFile = typeof input.reviewFile === 'string' && input.reviewFile.trim() !== '' ? input.reviewFile.trim() : undefined
  const words = [id, ...(finish ? ['--finish'] : []), ...(discard ? ['--discard'] : []), ...(reviewFile ? ['--review-file', reviewFile] : [])]
  const parsed = parseMergeArgs(words.join(' '))
  if ('error' in parsed) return parsed
  if (review !== undefined && (finish || reviewFile !== undefined)) return { error: finish ? 'refused --finish with --review: the review goes in when the card is merged, before the push' : 'refused --review with --review-file: name one' }
  return { ...parsed, ...(review !== undefined ? { review } : {}) }
}

export const MERGE_TOOL = {
  name: 'merge',
  description:
    'After a consistent verdict with next=accept: rebases the task worktree onto the base, commits the card as merged, runs the card gates there, and returns one line that pushes, opens the PR, merges it and deletes the remote branch, to run as one call. With finish: true, after the PR has landed: removes the root card, pulls, removes the worktree and branch, records the merge, and returns any lines left to run (a failed issue close, the release lines). Before removing anything it lists the untracked and git-ignored files in the worktree (outside a built-in skip list) and stops unless discard: true. Never pushes and never calls gh itself.',
  inputSchema: {
    type: 'object',
    properties: {
      task: { type: 'string', description: 'The task id, e.g. MOD-75.' },
      finish: { type: 'boolean', description: 'true after the PR has merged: clean up and name the release steps.' },
      discard: { type: 'boolean', description: 'With finish: delete the untracked and git-ignored files in the worktree that finish would otherwise stop on (it lists them first).' },
      review: { type: 'string', description: 'Optional: text appended to the merged card as a ## Review section.' },
      reviewFile: { type: 'string', description: 'Optional: the absolute path of a file whose text is the ## Review section.' },
    },
    required: ['task'],
    additionalProperties: false,
  },
} as const

// ---- the verdict a merge needs ------------------------------------------------------------

export type VerdictRow = { verdict: string; next?: string; attempt?: number; sha?: string; kind?: string; gateTree?: Record<string, string>; /** MOD-407: the verifier's gate notes (MOD-406) and the fix rounds the worker made before its hand-back. */ gates?: GateNote[]; tried?: number; /** MOD-411: the `tested:` lines the worker listed in its hand-back. */ testedLines?: string[] }

/**
 * The task's latest verdict row in the ledger text (main subtask). A reviewer's row that says
 * next=accept stands aside for the worker's row it reviewed; one that says anything else is the answer.
 */
export function latestVerdictRow(ledger: string, task: string): VerdictRow | undefined {
  return resolveRows(verdictRows(ledger, task))
}

const TREE_HASH = /^[0-9a-f]{40,64}$/

/** MOD-236: a verdict row's gateTree (gate id -> tree hash), keeping only well-formed entries; undefined when none. */
export function gateTreeOf(v: unknown): Record<string, string> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const out: Record<string, string> = {}
  for (const [k, t] of Object.entries(v as Record<string, unknown>)) if (typeof t === 'string' && TREE_HASH.test(t)) out[k] = t
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * MOD-236: whether a `git diff-tree -r --name-only <recorded> HEAD^{tree}` output (an empty string for none) shows no change
 * but the card's own path: the rebase moved nothing the verifier's gates could have seen.
 */
export const onlyCardMoved = (diffOut: string, cardRel: string | undefined): boolean => diffOut.split('\n').map(l => l.trim()).filter(Boolean).every(l => l === cardRel)

/** MOD-407: a verdict row's gates (the MOD-406 notes), keeping only well-formed entries; undefined when none. */
export function gateNotesOf(v: unknown): GateNote[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: GateNote[] = []
  for (const n of v as unknown[]) {
    if (!n || typeof n !== 'object') continue
    const o = n as Record<string, unknown>
    if (typeof o.id !== 'string' || typeof o.ok !== 'boolean' || typeof o.ms !== 'number' || !Number.isFinite(o.ms)) continue
    out.push({ id: o.id, ok: o.ok, ms: o.ms, ...(typeof o.line === 'string' && o.line !== '' ? { line: o.line } : {}), ...(o.rerun === 'own' || o.rerun === 'timeouts' ? { rerun: o.rerun } : {}) })
  }
  return out.length > 0 ? out : undefined
}

/** MOD-411: the string entries of a row's `testedLines`; undefined when there are none. */
function testedLinesOf(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out = v.filter((x): x is string => typeof x === 'string')
  return out.length > 0 ? out : undefined
}

function verdictRows(ledger: string, task: string): VerdictRow[] {
  const rows: VerdictRow[] = []
  for (const line of ledger.split('\n')) {
    if (line.trim() === '') continue
    let r: Record<string, unknown>
    try {
      r = JSON.parse(line) as Record<string, unknown>
    } catch {
      continue
    }
    if (!r || r.task !== task || typeof r.verdict !== 'string') continue
    if (r.subtask !== undefined && r.subtask !== 'main') continue
    rows.push({ verdict: r.verdict, ...(typeof r.next === 'string' ? { next: r.next } : {}), ...(typeof r.attempt === 'number' ? { attempt: r.attempt } : {}), ...(typeof r.sha === 'string' ? { sha: r.sha } : {}), ...(typeof r.kind === 'string' ? { kind: r.kind } : {}), ...(gateTreeOf(r.gateTree) ? { gateTree: gateTreeOf(r.gateTree) as Record<string, string> } : {}), ...(gateNotesOf(r.gates) ? { gates: gateNotesOf(r.gates) as GateNote[] } : {}), ...(typeof r.tried === 'number' && Number.isFinite(r.tried) ? { tried: r.tried } : {}), ...(testedLinesOf(r.testedLines) ? { testedLines: testedLinesOf(r.testedLines) as string[] } : {}) })
  }
  return rows
}

function resolveRows(rows: VerdictRow[]): VerdictRow | undefined {
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i] as VerdictRow
    if (r.kind === 'review' && isAccept(r.next)) {
      // MOD-231: a review that accepts stands for the consistent row it reviewed (the latest non-review row of its attempt), now next=accept
      const reviewed = reviewedRow(rows, i)
      if (reviewed && readVerdict(reviewed.verdict) === 'consistent') return { ...reviewed, next: 'accept' }
      continue
    }
    return r
  }
  return undefined
}

/** MOD-231: the latest non-review row before `at` that belongs to the review row's attempt (any, when the review names none). */
function reviewedRow(rows: VerdictRow[], at: number): VerdictRow | undefined {
  const review = rows[at] as VerdictRow
  for (let j = at - 1; j >= 0; j--) {
    const r = rows[j] as VerdictRow
    if (r.kind === 'review') continue
    if (review.attempt === undefined || r.attempt === review.attempt) return r
  }
  return undefined
}

/** MOD-231: the attempt whose consistent row the task's newest ledger row, a review with next=accept, accepted; undefined otherwise. */
export function reviewAcceptedAttempt(ledger: string, task: string): number | undefined {
  const rows = verdictRows(ledger, task)
  const last = rows[rows.length - 1]
  if (!last || last.kind !== 'review' || !isAccept(last.next)) return undefined
  const row = resolveRows(rows)
  return row && readVerdict(row.verdict) === 'consistent' ? row.attempt : undefined
}

const isAccept = (next: string | undefined): boolean => next !== undefined && /^accept\b/.test(next.trim())

/** The one-line refusal when the latest verdict is not consistent with next=accept; undefined when it is. */
export function verdictRefusal(id: string, row: VerdictRow | undefined): string | undefined {
  if (!row) return `${id}: no verdict recorded; merge needs consistent/accept`
  const verdict = readVerdict(row.verdict)
  if (verdict === 'consistent' && isAccept(row.next)) return undefined
  return `${id}: last verdict is ${verdict} · next=${row.next ?? '(none)'}; merge needs consistent/accept`
}

// ---- the worktree and the main checkout --------------------------------------------------

/** The worktree `git worktree list --porcelain` shows on `agent/<domain>/<ID>` (never a -replay branch). */
export function worktreeOf(porcelain: string, id: string): { path: string; branch: string } | undefined {
  const want = new RegExp(`^refs/heads/(agent/[A-Za-z0-9_-]+/${id.replace(/[-]/g, '\\-')})$`)
  for (const block of porcelain.split(/\n\s*\n/)) {
    let path: string | undefined
    let branch: string | undefined
    for (const line of block.split('\n')) {
      if (line.startsWith('worktree ')) path = line.slice('worktree '.length).trim()
      const m = line.startsWith('branch ') ? want.exec(line.slice('branch '.length).trim()) : null
      if (m) branch = m[1]
    }
    if (path && branch) return { path, branch }
  }
  return undefined
}

/** The paths `git status --porcelain` lists; `trackedOnly` leaves out untracked (`??`) ones. */
export function statusPaths(porcelain: string, trackedOnly = false): string[] {
  return porcelain
    .split('\n')
    .filter(l => l.trim() !== '')
    .filter(l => !(trackedOnly && l.startsWith('??')))
    .map(l => l.slice(3).trim())
}

// ---- MOD-142: what finish keeps for the brain to copy -----------------------------------------

/** Paths finish never counts as evidence: a folder entry (trailing slash) skips everything under it at any depth; a name skips that file at any depth; `.pyc` skips by suffix. */
export const FINISH_SKIP: readonly string[] = ['.delegation/', 'node_modules/', '.venv/', 'venv/', '__pycache__/', '.pytest_cache/', '.mypy_cache/', '.ruff_cache/', 'dist/', 'build/', 'coverage/', '.next/', '.turbo/', 'target/', '.cache/', '.DS_Store', '.pyc']

const skipped = (path: string, extra: readonly string[] = []): boolean => {
  const parts = path.split('/').filter(Boolean)
  const last = parts[parts.length - 1] ?? ''
  const isDir = path.endsWith('/')
  return [...FINISH_SKIP, ...extra].some(e => {
    if (e.endsWith('/')) {
      const name = e.slice(0, -1)
      return parts.slice(0, isDir ? parts.length : parts.length - 1).includes(name)
    }
    return e.startsWith('.') && e !== '.DS_Store' ? last.endsWith(e) : last === e
  })
}

/** The `??` and `!!` paths of `git status --porcelain --ignored --untracked-files=all`, minus FINISH_SKIP and `extra` (MOD-319: the repo's finishSkip). */
export function finishLeftovers(porcelain: string, only?: '??' | '!!', extra: readonly string[] = []): string[] {
  const out: string[] = []
  for (const l of porcelain.split('\n')) {
    if (!(l.startsWith('?? ') || l.startsWith('!! '))) continue
    if (only && !l.startsWith(`${only} `)) continue
    let p = l.slice(3).trim()
    if (p.length >= 2 && p.startsWith('"') && p.endsWith('"')) p = p.slice(1, -1)
    if (p !== '' && !skipped(p, extra)) out.push(p)
  }
  return out
}

/** Paths as listed: a top-level folder holding more than 3 of them becomes `<folder>/ (<k> files)`. */
export function collapseLeftovers(paths: readonly string[]): string[] {
  const count = new Map<string, number>()
  for (const p of paths) {
    const top = p.includes('/') ? p.slice(0, p.indexOf('/') + 1) : ''
    if (top) count.set(top, (count.get(top) ?? 0) + 1)
  }
  const out: string[] = []
  const done = new Set<string>()
  for (const p of paths) {
    const top = p.includes('/') ? p.slice(0, p.indexOf('/') + 1) : ''
    const k = top ? (count.get(top) ?? 0) : 0
    if (top && k > 3) {
      if (!done.has(top)) out.push(`${top} (${k} files)`)
      done.add(top)
    } else out.push(p)
  }
  return out
}

/** The stop answer: the count, the copy-first line, up to 20 listed entries and `… <m> more`. */
export function finishStopLines(id: string, worktree: string, paths: readonly string[]): string[] {
  const shown = collapseLeftovers(paths)
  return [
    `${id}: the worktree ${worktree} holds ${paths.length} untracked or ignored files the merge does not carry; copy what you need, then run /delegation merge ${id} --finish again, or add --discard to delete them:`,
    ...shown.slice(0, 20),
    ...(shown.length > 20 ? [`… ${shown.length - 20} more`] : []),
  ]
}

const listed = (paths: readonly string[]): string => (paths.length <= 3 ? paths.join(', ') : `${paths.slice(0, 3).join(', ')} and ${paths.length - 3} more`)

export const dirtyWorktreeLine = (id: string, worktree: string, paths: readonly string[]): string => `${id}: the worktree ${worktree} is not clean: ${listed(paths)}; commit or remove ${paths.length === 1 ? 'it' : 'them'} first`
export const mainBranchLine = (id: string, root: string, branch: string, want: string): string => `${id}: the main checkout ${root} is on ${branch || '(no branch)'}, not ${want}; switch it to ${want} first`
export const mainDirtyLine = (id: string, root: string, paths: readonly string[]): string => `${id}: the main checkout ${root} has tracked changes: ${listed(paths)}; commit or stash them first (untracked files are fine)`
export const noWorktreeLine = (id: string): string => `${id}: no worktree on agent/<domain>/${id}; nothing to merge`
export const conflictLine = (id: string, baseRef: string, files: readonly string[]): string => `${id}: rebase onto ${baseRef} conflicts in ${files.length > 0 ? files.join(', ') : '(git named no file)'}; resolve by hand`

/**
 * MOD-312: a conflicted file in diff3 (or zdiff3) style, with every block that only added lines on both sides
 * resolved by keeping both: the ours lines (a rebase's upstream) then the theirs lines (the branch's). A block resolves
 * only when its base section is empty and both sides are non-empty; any other block, and a file with no block, is
 * refused with the reason, and nothing is returned half-resolved.
 */
export function unionResolve(text: string): { text: string } | { why: string } {
  const lines = text.split('\n')
  const out: string[] = []
  const at = (l: string, mark: string): boolean => {
    const t = l.endsWith('\r') ? l.slice(0, -1) : l
    return t === mark || t.startsWith(`${mark} `)
  }
  let blocks = 0
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string
    if (!at(line, '<<<<<<<')) {
      out.push(line)
      continue
    }
    blocks++
    const ours: string[] = []
    const base: string[] = []
    const theirs: string[] = []
    let part: 'ours' | 'base' | 'theirs' = 'ours'
    let hasBase = false
    let closed = false
    for (i++; i < lines.length; i++) {
      const l = lines[i] as string
      if (part === 'ours' && at(l, '|||||||')) {
        part = 'base'
        hasBase = true
      } else if (part !== 'theirs' && at(l, '=======')) part = 'theirs'
      else if (part === 'theirs' && at(l, '>>>>>>>')) {
        closed = true
        break
      } else (part === 'ours' ? ours : part === 'base' ? base : theirs).push(l)
    }
    if (!closed) return { why: 'the conflict block is not closed' }
    if (!hasBase) return { why: 'no base section (conflictStyle is not diff3)' }
    if (base.length > 0) return { why: 'a line changed on both sides' }
    if (ours.length === 0 || theirs.length === 0) return { why: 'one side is empty' }
    const mine = new Set(ours.filter(l => l.trim() !== ''))
    if (theirs.some(l => l.trim() !== '' && mine.has(l))) return { why: 'the same line was added on both sides' }
    out.push(...ours, ...theirs)
  }
  return blocks === 0 ? { why: 'no conflict block in the file' } : { text: out.join('\n') }
}

/** The default branch the base names: `origin/main` → `main`. */
export const defaultBranchOf = (baseRef: string): string => {
  const b = baseRef.trim() || 'origin/main'
  return b.startsWith('origin/') ? b.slice('origin/'.length) : b
}

/**
 * MOD-118 (#186): the branch merge targets. `baseRef` is the repo config's value ('' = unset), `isBranch` says
 * whether origin has a branch of that name. A baseRef that names a branch (with or without `origin/`) is the
 * target; unset, a sha, or a tag keeps the default branch, and `note` says so for the set-but-not-a-branch cases.
 * MOD-546: a branch with no copy on origin (`isLocalOnly`) is the target as the local branch: its name is the ref and the name, `local` set.
 */
export function mergeTarget(baseRef: string, isBranch: boolean, isLocalOnly = false): { baseRef: string; def: string; note?: string; local?: true } {
  const raw = baseRef.trim()
  if (!raw) return { baseRef: 'origin/main', def: 'main' }
  const name = defaultBranchOf(raw)
  if (isBranch) return { baseRef: `origin/${name}`, def: name }
  if (isLocalOnly) return { baseRef: name, def: name, local: true }
  return { baseRef: 'origin/main', def: 'main', note: `baseRef ${raw} is not a branch; merging onto main` }
}

/** MOD-533: the ref the landing check reads: mergeTarget's own (a branch with no copy on the remote is read as the local branch). Unset, a sha, a tag or an unknown name: origin/main. */
export const landingRef = (baseRef: string, isBranch: boolean, isLocalOnly = false): string => mergeTarget(baseRef, isBranch, isLocalOnly).baseRef

/** MOD-546: the ref a finish reads the landing on: the local branch for a target with no copy on the remote, else origin/<def>. */
export const landedRef = (def: string, local?: boolean): string => (local ? def : `origin/${def}`)

/** MOD-546: the lead of the local block. */
export const localLead = (def: string, id: string): string => `local: the target ${def} has no copy on the remote; nothing is pushed and nothing is forced; run these lines verbatim, in order (if the merge line refuses, ${def} has moved: run /delegation merge ${id} again):`

/** MOD-546: the lines of the local block: the fast-forward in the repo the merge runs in, then the finish line. */
export const localLines = (o: { repo: string; branch: string; id: string }): string[] => [`git -C ${shellWord(o.repo)} merge --ff-only ${o.branch}`, `/delegation merge ${o.id} --finish`]

/** MOD-546: the last line of a finish onto a target with no copy on the remote. */
export const publishLine = (def: string): string => `publish: git push -u origin ${def}`

/** `owner/repo` from origin's url (GitHub ssh or https); undefined for anything else. */
export function ownerRepoOf(url: string): string | undefined {
  const u = url.trim()
  const m = /^(?:git@github\.com:|ssh:\/\/git@github\.com\/|https:\/\/github\.com\/)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(u)
  return m ? `${m[1]}/${m[2]}` : undefined
}

// ---- the merged card ---------------------------------------------------------------------

/** MOD-536: the commit the last consistent verdict judged (the full sha) and that attempt's patch id, when it recorded one. */
export type JudgedCommit = { sha: string; patch?: string }

/** The card with `status: merged` in its front matter, a `## Review` section appended when one is given, and (MOD-407) a `## Testing` section directly above `## Review` (at the end with no review) when `testing` lines are given; an old `## Testing` section is replaced. MOD-536: with `judged`, a `judged:` line and (when it has a patch id) a `patch:` line directly after `status:`; lines of those names already in the front matter are replaced. */
export function markMerged(card: string, review?: string, testing?: readonly string[], judged?: JudgedCommit): string {
  let lines = card.split('\n')
  if (lines[0]?.trim() === '---') {
    let end = lines.findIndex((l, i) => i > 0 && l.trim() === '---')
    if (end > 0) {
      if (judged !== undefined) {
        lines = lines.filter((l, i) => !(i > 0 && i < end && /^(judged|patch)\s*:/.test(l)))
        end = lines.findIndex((l, i) => i > 0 && l.trim() === '---')
      }
      const at = lines.findIndex((l, i) => i > 0 && i < end && /^status\s*:/.test(l))
      const added = judged === undefined ? [] : [`judged: ${judged.sha}`, ...(judged.patch !== undefined ? [`patch: ${judged.patch}`] : [])]
      if (at > 0) lines.splice(at, 1, 'status: merged', ...added)
      else lines.splice(end, 0, 'status: merged', ...added)
    }
  }
  let out = lines.join('\n')
  if (review !== undefined && review.trim() !== '') out = `${out.replace(/\s*$/, '')}\n\n## Review\n\n${review.trim()}\n`
  if (testing !== undefined && testing.length > 0) out = withTesting(out, testing)
  return out
}

const TESTING_HEADING = /^##\s+Testing\s*$/
const REVIEW_HEADING = /^##\s+Review\s*$/

/** MOD-407: the card text with its `## Testing` section (if any) taken out: from its heading to the next `## ` heading or the end. */
function withoutTesting(text: string): string[] {
  const lines = text.split('\n')
  const at = lines.findIndex(l => TESTING_HEADING.test(l.trim()))
  if (at < 0) return lines
  const next = lines.findIndex((l, i) => i > at && /^##\s/.test(l))
  return [...lines.slice(0, at), ...(next < 0 ? [] : lines.slice(next))]
}

/** MOD-407: the card text with `## Testing`, a blank line and the lines directly above `## Review` (at the end when there is none); an old section goes first. */
function withTesting(text: string, testing: readonly string[]): string {
  const lines = withoutTesting(text)
  const block = ['## Testing', '', ...testing, '']
  const at = lines.findIndex(l => REVIEW_HEADING.test(l.trim()))
  if (at >= 0) return [...lines.slice(0, at), ...block, ...lines.slice(at)].join('\n')
  return `${lines.join('\n').replace(/\s*$/, '')}\n\n${block.join('\n')}`
}

/** Does this card text read `status: merged` in its front matter? */
export function readsMerged(card: string): boolean {
  const lines = card.split('\n')
  if (lines[0]?.trim() !== '---') return false
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---')
  return lines.slice(1, end > 0 ? end : undefined).some(l => /^status\s*:\s*merged\s*$/.test(l.trim()))
}


/** `Co-Authored-By: Claude <model name> <noreply@anthropic.com>` from the host's model id; undefined when the id cannot be named. */
export function coAuthorTrailer(modelId: string | undefined): string | undefined {
  if (!modelId) return undefined
  const name = modelName(modelId)
  if (name === modelId) return undefined
  return `Co-Authored-By: Claude ${name} <noreply@anthropic.com>`
}

/** The commit argv for the merged card. */
export function commitArgv(worktree: string, id: string, trailer: string | undefined): string[] {
  return ['git', '-C', worktree, 'commit', '-q', '-m', mergedSubject(id), ...(trailer ? ['-m', trailer] : [])]
}

/**
 * The root card and the merged card on origin, compared with the `status:` line (and, in the front matter, the `judged:` and `patch:` lines) aside and the merged
 * card's `## Review` (trailing) and `## Testing` sections allowed as extra: empty when they match, else the lines that differ.
 */
export function cardDiff(origin: string, root: string): string[] {
  const norm = (t: string, dropReview: boolean): string[] => {
    // MOD-536: inside the front matter (the first two `---` lines) a `judged:` and a `patch:` line are aside too; in the body they count
    const all = t.replace(/\r\n/g, '\n').split('\n')
    const end = all[0]?.trim() === '---' ? all.findIndex((l, i) => i > 0 && l.trim() === '---') : -1
    let lines = all.filter((l, i) => !/^status\s*:/.test(l) && !(end > 0 && i < end && /^(judged|patch)\s*:/.test(l)))
    if (dropReview) {
      const at = lines.findIndex(l => /^##\s+Review\s*$/.test(l.trim()))
      if (at >= 0) lines = lines.slice(0, at)
    }
    while (lines.length > 0 && (lines[lines.length - 1] as string).trim() === '') lines.pop()
    return lines
  }
  const rootHasReview = /^##\s+Review\s*$/m.test(root)
  // MOD-407: a merged card may carry a `## Testing` section the root card lacks
  const a = norm(/^##\s+Testing\s*$/m.test(root) ? origin : withoutTesting(origin).join('\n'), !rootHasReview)
  const b = norm(root, false)
  const out: string[] = []
  const n = Math.max(a.length, b.length)
  for (let i = 0; i < n; i++) {
    if (a[i] === b[i]) continue
    if (b[i] !== undefined) out.push(`- ${b[i]}`)
    if (a[i] !== undefined) out.push(`+ ${a[i]}`)
  }
  return out
}

/** MOD-86: the first-line clause when the card is git-ignored: the root card is the only copy, marked merged in place. */
export const cardKeptLocalClause = (rootCardPath: string): string => `card kept local (git-ignored): ${rootCardPath} marked merged`

/** MOD-545: the answer's clause for a card that stays in the session's folder (the other repo has no config). */
export const cardKeptSessionClause = (path: string): string => `card kept in the session's folder: ${path} marked merged`

/** MOD-545: which card case applies. `session`: the session's own repo; `repo`: another repo with its own config (its card folder); `kept`: another repo with no config (the session's folder). */
export const cardCase = (o: { other: boolean; hasConfig: boolean }): 'session' | 'repo' | 'kept' => (!o.other ? 'session' : o.hasConfig ? 'repo' : 'kept')

/** MOD-545: whether the issue steps run: the session's own repo (`sameClone`) always; another clone only when both origins name the same owner and repo (non-empty). */
export const issueStepsRun = (sameClone: boolean, sessionRepo: string | undefined, taskRepo: string | undefined): boolean => sameClone || (sessionRepo !== undefined && sessionRepo !== '' && sessionRepo === taskRepo)

/** MOD-86: --finish for an ignored card cannot find the head on origin: the line names the head. */
export const notLandedIgnoredLine = (id: string, branch: string, head: string, def: string, local?: boolean): string => `${id}: ${branch} (head ${head.slice(0, 10)}) is not in ${landedRef(def, local)} yet; nothing was removed`

// ---- the version a merge releases --------------------------------------------------------

export const VERSION_FILE = 'hooks/lib/version.ts'

/** MOD_VERSION from hooks/lib/version.ts's text. */
export function versionOf(text: string | undefined): string | undefined {
  const m = /MOD_VERSION\s*=\s*['"]([0-9]+\.[0-9]+\.[0-9]+[A-Za-z0-9.-]*)['"]/.exec(text ?? '')
  return m ? m[1] : undefined
}

/** Did the diff `--name-only` list change the version file? */
export const touchesVersion = (names: string): boolean => names.split('\n').some(l => l.trim() === VERSION_FILE)

// ---- the PR body and the two blocks ------------------------------------------------------

export const GENERATED = '🤖 Generated with [Claude Code](https://claude.com/claude-code)'

export type GateResult = { id: string; label: string; ok: boolean }

/** Absolute paths out: each named folder becomes relative (or `.`), and any home folder left becomes `~`. */
export function scrubPaths(text: string, folders: readonly string[]): string {
  let out = text
  for (const f of [...folders].filter(Boolean).sort((x, y) => y.length - x.length)) {
    const d = f.replace(/\/+$/, '')
    out = out.split(`${d}/`).join('').split(d).join('.')
  }
  return out.replace(/\/(?:Users|home)\/[^/\s`'")]+/g, '~')
}

/** The Done-when statements as a checklist: list items become `- [x] …`, their continuation lines kept. */
export function doneChecklist(body: string): string[] {
  const lines = doneWhenOf(body)
  while (lines.length > 0 && (lines[0] as string).trim() === '') lines.shift()
  while (lines.length > 0 && (lines[lines.length - 1] as string).trim() === '') lines.pop()
  return lines.map(l => l.replace(/^(\s*)(?:[-*+]|\d+[.)])\s+(?!\[[ xX]\])/, '$1- [x] '))
}

/** pr.md: the Done-when checklist, the verdict line, the gate results, the Testing section (MOD-407), the trailing generated line. No absolute path survives. */
export function prBody(o: { body: string; verdictLine: string; gates: readonly GateResult[]; folders: readonly string[]; amends?: readonly string[]; issue?: number; rebase?: string; testing?: readonly string[] }): string {
  const done = doneChecklist(o.body)
  const text = [
    '## Done when',
    '',
    ...(done.length > 0 ? done : ['- [x] (the card has no Done when section)']),
    '',
    ...((o.amends ?? []).length > 0 ? ['## Amends', '', ...(o.amends ?? []).map(a => `- ${a}`), ''] : []),
    '## Verdict',
    '',
    o.verdictLine,
    '',
    '## Gates',
    '',
    ...(o.gates.length > 0 ? o.gates.map(g => `- ${g.id} (\`${g.label}\`): ${g.ok ? 'pass' : 'fail'}`) : ['- (the card names no gate)']),
    '',
    ...((o.testing ?? []).length > 0 ? ['## Testing', '', ...(o.testing ?? []), ''] : []),
    ...(o.rebase ? ['## Rebase', '', o.rebase, ''] : []),
    ...(o.issue !== undefined ? [`Refs #${o.issue}`, ''] : []),
    GENERATED,
    '',
  ].join('\n')
  return scrubPaths(text, o.folders)
}

// ---- the Testing section (MOD-407) --------------------------------------------------------

export type TestingInput = {
  /** The card's `red_test` as written. */
  redTest: string
  red?: { path: string; held: boolean }
  gates: readonly GateResult[]
  notes?: readonly GateNote[]
  /** The gate ids the merge did not run again (the verifier's pass stood). */
  reused?: readonly string[]
  testFiles: readonly string[]
  testsAdded: number
  tried?: number
  /** MOD-411: what the worker said it ran beyond the gate, or could not run. */
  tested?: readonly string[]
  attempts: number
}

const TESTING_NAMES = 8

/** A gate's time: `<n> s` under 90 s (whole seconds, at least 1), else `<n> min` to one decimal. */
export function gateTime(ms: number): string {
  if (ms < 90_000) return `${Math.max(1, Math.round(ms / 1000))} s`
  return `${Math.round(ms / 6000) / 10} min`
}

/** MOD-407: the lines of the `## Testing` section (no heading): the planned test, the red result, each gate, the test files changed, the fix rounds, the attempts. */
export function testingSection(i: TestingInput): string[] {
  const planned = i.redTest.trim()
  const out: string[] = [`- Planned: ${planned === '' || planned.toLowerCase() === 'none' ? 'none' : planned}`]
  out.push(i.red ? (i.red.held ? `- Red test: failed before the change (${i.red.path})` : `- Red test: reported at ${i.red.path}, not confirmed`) : '- Red test: none')
  for (const g of i.gates) {
    const n = (i.notes ?? []).find(x => x.id === g.id)
    const parts = [
      ...(n?.line ? [n.line] : []),
      ...(n ? [gateTime(n.ms)] : []),
      ...(n?.rerun === 'timeouts' ? ['run again after timeouts'] : n?.rerun === 'own' ? ['green on a second run'] : []),
      ...((i.reused ?? []).includes(g.id) ? ['verify pass reused at merge'] : []),
    ]
    out.push(`- Gate ${g.id}: ${g.ok ? 'pass' : 'fail'}${parts.length > 0 ? ` · ${parts.join(' · ')}` : ''}`)
  }
  const shown = i.testFiles.slice(0, TESTING_NAMES)
  const more = i.testFiles.length - shown.length
  const files = i.testFiles.length === 0 ? 'none' : `${i.testFiles.length} (${shown.join(', ')}${more > 0 ? `, +${more} more` : ''})`
  out.push(`- Test files changed: ${files}${i.testsAdded > 0 ? `; tests added: ${i.testsAdded}` : ''}`)
  if (i.tested && i.tested.length > 0) out.push('- Worker ran:', ...i.tested.map(t => `  - ${t}`))
  if (i.tried !== undefined && i.tried > 0) out.push(`- Fix rounds before hand-back: ${i.tried}`)
  if (i.attempts > 1) out.push(`- Attempts: ${i.attempts}`)
  return out
}

/** MOD-407: is this repo-relative path a test file? */
export function isTestFile(p: string): boolean {
  if (p.startsWith('test/') || p.startsWith('tests/')) return true
  if (p.includes('/test/') || p.includes('/tests/') || p.includes('/__tests__/')) return true
  const name = p.split('/').pop() ?? p
  return /[._-](?:test|spec)\.[A-Za-z]+$/.test(name) || /^test_.*\.py$/.test(name)
}

/** MOD-407: how many tests a unified diff adds: its added `test(`, `it(`, `it.each(` and `def test_` lines. */
export function testsAdded(diff: string): number {
  return diff.split('\n').filter(l => /^\+\s*(?:test|it)(?:\.\w+)?\s*\(/.test(l) || /^\+\s*(?:async\s+)?def\s+test_/.test(l)).length
}

export { issueRef, issueNote } from './card'

/** MOD-171: one amend block as the merge lists it: its ops and reason. */
export const amendSummary = (a: { ops: readonly string[]; reason: string }): string => `${a.ops.join(' ')} (${a.reason})`

/** MOD-171: the line merge prints for each amend the brief carried. */
export const amendMergeLine = (a: { ops: readonly string[]; reason: string }): string => `amend: ${amendSummary(a)} — check these paths in the diff`

/** A word for a shell line: as it is when plain, else single-quoted. */
export const shellWord = (s: string): string => (/^[A-Za-z0-9_./:@%+=,-]+$/.test(s) ? s : `'${s.split("'").join("'\\''")}'`)

/** The fenced block of lines for the brain to run verbatim, as the dispatch tool prints its spawn block. */
export const remoteBlock = (lead: string, lines: readonly string[], after?: string): string => [lead, '```sh', ...lines, '```', ...(after !== undefined ? [after] : [])].join('\n')

/** MOD-542: the one line that lands a card: the push, the pull-request create, the merge and the delete of the remote branch, joined with ` && ` so a failed step stops the rest. */
export function landLine(o: { worktree: string; branch: string; ownerRepo: string; defaultBranch: string; title: string; prFile: string; id: string; mergeStyle?: 'rebase' | 'merge' | 'squash' }): string {
  return [
    `git -C ${shellWord(o.worktree)} push -u origin ${o.branch}`,
    `gh pr create --repo ${o.ownerRepo} --base ${o.defaultBranch} --head ${o.branch} --title ${shellWord(o.title)} --body-file ${shellWord(o.prFile)}`,
    `gh pr merge --repo ${o.ownerRepo} ${o.branch} --${o.mergeStyle ?? 'rebase'}`,
    `git -C ${shellWord(o.worktree)} push origin --delete ${o.branch}`,
  ].join(' && ')
}

/** MOD-542: the lead of prepare's block for a target on the remote. */
export const REMOTE_LEAD = 'remote: run this block as one call (the mod never pushes nor calls gh). If only its last step, the delete of the remote branch, fails, the merge is done: go on to finish.'

/** MOD-542: the finish command for a task, printed under the fence of a remote block. */
export const finishCommandLine = (id: string): string => `/delegation merge ${id} --finish`

/** MOD-195: the sub-issues in `gh issue view --json subIssues` output (a nodes object or a plain array); undefined when unparsable. */
export function siblingsOf(stdout: string): { number: number; state: string }[] | undefined {
  let j: { subIssues?: unknown }
  try {
    j = JSON.parse(stdout) as { subIssues?: unknown }
  } catch {
    return undefined
  }
  const v = j?.subIssues
  const list = Array.isArray(v) ? v : v && typeof v === 'object' && Array.isArray((v as { nodes?: unknown }).nodes) ? (v as { nodes: unknown[] }).nodes : undefined
  if (!list) return undefined
  const out: { number: number; state: string }[] = []
  for (const s of list) {
    const o = s as { number?: unknown; state?: unknown } | null
    if (o && typeof o.number === 'number') out.push({ number: o.number, state: typeof o.state === 'string' ? o.state : '' })
  }
  return out.length > 0 ? out : undefined
}

/** MOD-200: how a close the mod ran came out: done, or why it failed. */
export type CloseResult = { ok: true } | { ok: false; why: string }

/** MOD-286: the parent's issue number in `gh issue view --json …,parent` output; undefined when there is none or it is unparsable. */
export function parentNumberOf(stdout: string): number | undefined {
  try {
    const n = (JSON.parse(stdout) as { parent?: { number?: unknown } | null } | null)?.parent?.number
    return typeof n === 'number' ? n : undefined
  } catch {
    return undefined
  }
}

/** MOD-286: one ancestor of the task as read: its number and its sub-issues' states. */
export type Ancestor = { number: number; siblings: readonly { number: number; state: string }[]; /** MOD-540 (#775): an epic is never closed by finish; its close is printed for a person to run. */ epic?: boolean }

/** MOD-286: most levels above the task finish walks. */
export const ANCESTOR_LEVELS = 4

/** MOD-286: the ancestors from the direct parent up; each is closed when every sub-issue but the ones just closed below it is CLOSED; the first that is not stops the walk. Pure. */
export function walkAncestors(task: number, chain: readonly Ancestor[]): { closes: { issue: number; comment: string }[]; stop?: { number: number; open: number[]; total: number }; /** MOD-540: the epic reached with every sub-issue closed: no close is pushed for it and the walk ends. */ epic?: { number: number; total: number; comment: string } } {
  const done = new Set<number>([task])
  const closes: { issue: number; comment: string }[] = []
  for (const [i, a] of chain.slice(0, ANCESTOR_LEVELS).entries()) {
    const open = a.siblings.filter(x => !done.has(x.number) && x.state.toUpperCase() !== 'CLOSED').map(x => x.number).sort((p, q) => p - q)
    if (open.length > 0) return { closes, stop: { number: a.number, open, total: a.siblings.length } }
    const comment = `all ${a.siblings.length} ${i === 0 ? 'tasks' : 'sub-issues'} done`
    if (a.epic === true) return { closes, epic: { number: a.number, total: a.siblings.length, comment } }
    closes.push({ issue: a.number, comment })
    done.add(a.number)
  }
  return { closes }
}

type ChainIn = { parent?: number; siblings?: readonly { number: number; state: string }[]; chain?: readonly Ancestor[] }
const chainOf = (o: ChainIn): readonly Ancestor[] | undefined => o.chain ?? (o.parent !== undefined && o.siblings !== undefined ? [{ number: o.parent, siblings: o.siblings }] : undefined)

/** MOD-200: the closes finish runs itself: the task, then each ancestor in order while every sub-issue of it is CLOSED (MOD-286: up to four levels). Comment text only; no I/O. */
export function closesOf(o: { issue?: number; parent?: number; ownerRepo?: string; pr?: number; sha?: string; siblings?: readonly { number: number; state: string }[]; chain?: readonly Ancestor[]; /** MOD-460 (#696): a partial card closes nothing */ partial?: boolean }): { task?: { issue: number; comment: string }; ancestors: { issue: number; comment: string }[] } {
  if (o.issue === undefined || !o.ownerRepo || o.partial) return { ancestors: [] }
  const task = { issue: o.issue, comment: o.pr !== undefined ? `merged in #${o.pr}` : `merged at ${(o.sha ?? '').slice(0, 7)}` }
  const chain = chainOf(o)
  return { task, ancestors: chain ? walkAncestors(o.issue, chain).closes : [] }
}

/** The lines of the remote block after a merge finish. MOD-200: a close in `closed` that succeeded is left out; one that failed keeps its line with `(close failed: <why>)`. */
export function finishLines(o: { branch: string; version?: string; loadedClone?: string; /** MOD-460 (#696): the card says partial: true, so the issue is left open and no parent is named */ partial?: boolean; issue?: number; parent?: number; ownerRepo?: string; pr?: number; sha?: string; /** MOD-195: the parent's sub-issues as read; absent = the hand-check comment. */ siblings?: readonly { number: number; state: string }[]; /** MOD-286: the ancestors as read, direct parent first. */ chain?: readonly Ancestor[]; /** MOD-286: an ancestor above the direct parent whose read failed. */ readFailed?: { number: number; why: string }; /** MOD-200: the closes the mod ran itself (MOD-286: `ancestors` in order, direct parent first). */ closed?: { task?: CloseResult; parent?: CloseResult; ancestors?: readonly (CloseResult | undefined)[] } }): string[] {
  const shown = (r: CloseResult | undefined, line: string): string[] => (r?.ok === true ? [] : [r ? `${line} (close failed: ${r.why})` : line])
  const left = o.partial === true && o.issue !== undefined ? [`# issue #${o.issue} left open: the card says partial: true`] : []
  const plan = closesOf(o)
  const close = plan.task ? shown(o.closed?.task, `gh issue close ${plan.task.issue} --repo ${o.ownerRepo} --comment ${shellWord(plan.task.comment)}`) : []
  const chain = chainOf(o)
  const walk = o.issue !== undefined && chain ? walkAncestors(o.issue, chain) : undefined
  const parent =
    o.issue !== undefined && o.parent !== undefined && o.ownerRepo && o.partial !== true
      ? chain === undefined
        ? [`# parent #${o.parent}: gh issue view ${o.parent} --repo ${o.ownerRepo} --json subIssuesSummary; close it by hand when every task is done`]
        : walk?.stop
          ? [`# parent #${walk.stop.number}: ${walk.stop.open.length} of ${walk.stop.total} ${walk.stop.number === o.parent ? 'tasks ' : ''}still open (${walk.stop.open.map(n => `#${n}`).join(', ')})`]
          : walk?.epic
            ? [`# epic #${walk.epic.number}: all ${walk.epic.total} children closed; it closes on the owner's yes`, `# gh issue close ${walk.epic.number} --repo ${o.ownerRepo} --comment ${shellWord(walk.epic.comment)}`]
            : o.readFailed
              ? [`# parent #${o.readFailed.number}: read failed: ${o.readFailed.why}`]
              : []
      : []
  const results = o.closed?.ancestors ?? (o.closed?.parent ? [o.closed.parent] : [])
  const ancestorCloses = plan.ancestors.flatMap((a, i) => shown(results[i], `gh issue close ${a.issue} --repo ${o.ownerRepo} --comment ${shellWord(a.comment)}`))
  return [
    ...left,
    ...close,
    ...ancestorCloses,
    ...(o.version ? [`git tag -a v${o.version} -m v${o.version}`, `git push origin v${o.version}`, ...(o.loadedClone ? [`git -C ${shellWord(o.loadedClone)} pull --ff-only`] : [])] : []),
    ...parent,
  ]
}

/** The last `n` lines of a command's output. */
export function lastLines(stdout: string, stderr: string, n = 20): string[] {
  const lines = `${stdout}\n${stderr}`.split('\n').map(l => l.replace(/\s+$/, ''))
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines.filter((l, i) => !(l === '' && i === 0)).slice(-n)
}

/** The rebased twin of a commit on the default branch: same tree, same subject. `log` is `%H\t%T\t%s` lines. */
export function twinIn(log: string, tree: string, subject: string): string | undefined {
  for (const line of log.split('\n')) {
    const [sha, t, ...s] = line.split('\t')
    if (sha && t === tree && s.join('\t') === subject) return sha
  }
  return undefined
}

/** MOD-319: a squash landing: a commit on the default branch (not the head) whose tree is the head's tree. `log` is `%H\t%T\t%s` lines. */
export function squashIn(log: string, head: string, tree: string): string | undefined {
  if (tree === '') return undefined
  for (const line of log.split('\n')) {
    const [sha, t] = line.split('\t')
    if (sha && sha !== head && t === tree) return sha
  }
  return undefined
}

// ---- STATUS: what this session merged ----------------------------------------------------

export type MergedEntry = { task: string; sha: string; version?: string; at: number }

export function mergedLines(list: readonly MergedEntry[]): string[] {
  if (list.length === 0) return []
  return ['merged:', ...list.map(m => `- ${m.task} at ${m.sha.slice(0, 10)}${m.version ? ` (v${m.version})` : ''}`)]
}

/** Does a running/pending label (`MOD-1`, `MOD-1/sub`, `MOD-1 (repo)`) name a merged task? */
export const labelIsMerged = (label: string, merged: readonly MergedEntry[]): boolean => {
  const task = label.split(/[/\s]/)[0] ?? label
  return merged.some(m => m.task === task)
}

/** MOD-637: where the pull request text holds a word of the redaction list (the title, the lines of pr.md); undefined when it holds none. The word is never in the text. */
export function prWordHold(o: { id: string; title: string; prText: string; list: readonly string[] }): string | undefined {
  const parts: string[] = []
  if (survivingWord(o.title, o.list) !== undefined) parts.push('title')
  const lines = o.prText.split('\n').flatMap((l, i) => (survivingWord(l, o.list) !== undefined ? [i + 1] : []))
  if (lines.length > 0) parts.push(`.delegation/${o.id}/pr.md ${lines.length === 1 ? 'line' : 'lines'} ${lines.join(', ')}`)
  if (parts.length === 0) return undefined
  return `the pull request text holds a word from your redaction list (${parts.join('; ')}). Change the card's text or the file, then run /delegation merge ${o.id} again`
}
