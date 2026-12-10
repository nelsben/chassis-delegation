// GH-113: the brain's own spend, kept apart from the workers', and the
// delegate-only decision table. Every main-loop `turn.complete` with a usage
// adds to one record (tokens, dollars by model, turns, the brain's own source
// edits); the dashboard and /delegation read it. Pure: no `$`.
import { addTurn, priceFor, round4, tokensOf, usdOf, type Tokens, type UsageLike } from './cost'
import type { DriveRecord } from './drive'

export type BrainModel = { usd: number; tokens: number; turns: number }
export type BrainRecord = {
  tokens: Tokens
  /** Dollars of the priced turns. */
  usd: number
  /** True once a turn ran on a model the price table lacks (its tokens count, its dollars cannot). */
  unpriced: boolean
  turns: number
  /** The brain's own writes (Edit, Write, MultiEdit, NotebookEdit, a Bash write into the root), allowed or not. */
  edits: number
  byModel: Record<string, BrainModel>
  /** MOD-344: dollars and turns by `<family>/<effort>` (`opus/medium`); the effort is `default` when the step named none. */
  byPair?: Record<string, { usd: number; turns: number; steps?: number; ctx?: number }>
  /** MOD-344: compactions of the main conversation this session. */
  compactions?: number
  /** MOD-344: the context tokens just before the latest compaction: the window the session really ran at. */
  compactTokens?: number
  /** MOD-344: the context window of the session's model, in tokens, as the host reports it. */
  window?: number
}

export const emptyBrain = (): BrainRecord => ({ tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, usd: 0, unpriced: false, turns: 0, edits: 0, byModel: {} })

/** MOD-348: `<family>-<major>[.<minor>]` of a model id (`fable-5.2`); the bare family for an alias; `other` when no family is named. */
export function brainLabel(model: string | undefined): string {
  const m = (model ?? '').toLowerCase().match(/(fable|opus|sonnet|haiku)-(\d{1,2})(?:-(\d{1,2}))?(?!\d)/)
  return m ? `${m[1]}-${m[2]}${m[3] !== undefined ? `.${m[3]}` : ''}` : brainFamily(model)
}

/** MOD-344: `<label>/<effort>` (`opus-5.5/medium`); the effort is `default` when none was named. */
export function brainPair(model: string | undefined, effort: string | number | undefined): string {
  const e = effort === undefined ? '' : String(effort).trim().toLowerCase()
  return `${brainLabel(model)}/${e === '' ? 'default' : e}`
}

/** The record with one more main-loop turn; with an effort, its dollars and turn also go to its pair. */
export function brainTurn(acc: BrainRecord | undefined, u0: UsageLike, effort?: string | number, steps?: number): BrainRecord {
  // MOD-348: the host's turn usage has no TTL split; the main loop writes 1-hour entries
  const u: UsageLike = u0.cache_creation ? u0 : { ...u0, cache_creation: { ephemeral_1h_input_tokens: u0.cache_creation_input_tokens || 0 } }
  const prev = acc ?? emptyBrain()
  const t = tokensOf(u)
  const price = priceFor(u.model)
  const usd = price ? usdOf(t, price) : 0
  const model = u.model || 'unknown'
  const was = prev.byModel[model] ?? { usd: 0, tokens: 0, turns: 0 }
  const sum = addTurn({ tokens: prev.tokens, usd: 0, turns: prev.turns, models: [] }, u)
  const pair = brainPair(u.model, effort)
  const wasPair = prev.byPair?.[pair] ?? { usd: 0, turns: 0 }
  const n = typeof steps === 'number' && Number.isFinite(steps) && steps >= 1 ? Math.floor(steps) : 1
  return {
    ...prev,
    tokens: sum.tokens,
    usd: round4(prev.usd + usd),
    unpriced: prev.unpriced || price === undefined,
    turns: prev.turns + 1,
    edits: prev.edits,
    byModel: { ...prev.byModel, [model]: { usd: round4(was.usd + usd), tokens: was.tokens + t.in + t.out + t.cacheRead + t.cacheWrite, turns: was.turns + 1 } },
    byPair: { ...prev.byPair, [pair]: { usd: round4(wasPair.usd + usd), turns: wasPair.turns + 1, steps: (wasPair.steps ?? 0) + n, ctx: (wasPair.ctx ?? 0) + t.in + t.cacheRead + t.cacheWrite } },
  }
}

/** MOD-344: the record with one more compaction; `tokens` (when above 0) is the window the session ran at. */
export function brainCompacted(acc: BrainRecord | undefined, tokens?: number): BrainRecord {
  const prev = acc ?? emptyBrain()
  const keep = tokens !== undefined && Number.isFinite(tokens) && tokens > 0
  return { ...prev, compactions: (prev.compactions ?? 0) + 1, ...(keep ? { compactTokens: tokens } : {}) }
}

/** MOD-344: the record with the model's context window; unchanged when the window is not above 0. */
export function brainWindow(acc: BrainRecord | undefined, window: number | undefined): BrainRecord {
  if (window === undefined || !Number.isFinite(window) || window <= 0) return acc ?? emptyBrain()
  return { ...(acc ?? emptyBrain()), window }
}

/** The record with one more brain edit. */
export const brainEdit = (acc: BrainRecord | undefined): BrainRecord => ({ ...(acc ?? emptyBrain()), edits: (acc?.edits ?? 0) + 1 })

export type BrainStamp = {
  since: number
  usd: number
  turns: number
  edits: number
  /** MOD-344: the `<family>/<effort>` pair with the most dollars. */
  pair?: string
  /** MOD-344: the model's context window, in tokens. */
  window?: number
  compactions: number
  /** MOD-344: the context tokens just before the latest compaction. */
  compactTokens?: number
  /** MOD-348: the running totals of every pair; the difference of two stamps of one `since` is what the brain spent between them. */
  pairs?: Record<string, { usd: number; turns: number; steps: number; ctx: number }>
  /** MOD-413: the running totals of the brain's main-loop calls by kind; the difference of two stamps of one `since` is what the brain made between them. Absent when the stamp was made without a drive record. */
  calls?: { run: number; read: number; edit: number; spawn: number; mod: number; vcs: number; other: number }
}

/** MOD-342: the brain's running total for a ledger row; undefined before its first turn. MOD-413: a drive record (the stored counts plus the unflushed ones) adds `calls`. MOD-555: a pending record (the requests of the turn in progress) adds its dollars, and its pairs' dollars, steps and context; `turns` stay the stored record's. */
export function brainStamp(rec: BrainRecord | undefined, since: number, drive?: DriveRecord, pending?: BrainRecord): BrainStamp | undefined {
  if (!rec || !(rec.turns > 0)) return undefined
  const sum = new Map<string, { usd: number; turns: number; steps: number; ctx: number }>()
  for (const [k, v] of Object.entries(rec.byPair ?? {})) sum.set(k, { usd: v.usd, turns: v.turns, steps: v.steps ?? 0, ctx: v.ctx ?? 0 })
  for (const [k, v] of Object.entries(pending?.byPair ?? {})) {
    const w = sum.get(k) ?? { usd: 0, turns: 0, steps: 0, ctx: 0 }
    sum.set(k, { usd: round4(w.usd + v.usd), turns: w.turns, steps: w.steps + (v.steps ?? 0), ctx: w.ctx + (v.ctx ?? 0) })
  }
  const pairs = [...sum.entries()]
  const top = [...pairs].sort((a, b) => b[1].usd - a[1].usd || b[1].turns - a[1].turns || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))[0]
  return {
    since: Number.isFinite(since) ? since : 0,
    usd: round4(rec.usd + (pending?.usd ?? 0)),
    turns: rec.turns,
    edits: rec.edits,
    ...(top ? { pair: top[0] } : {}),
    ...(pairs.length > 0 ? { pairs: Object.fromEntries(pairs.map(([k, v]) => [k, { usd: round4(v.usd), turns: v.turns, steps: v.steps, ctx: v.ctx }])) } : {}),
    ...(rec.window !== undefined ? { window: rec.window } : {}),
    compactions: rec.compactions ?? 0,
    ...(rec.compactTokens !== undefined ? { compactTokens: rec.compactTokens } : {}),
    ...(drive ? { calls: { run: drive.run, read: drive.read, edit: drive.edit, spawn: drive.spawn, mod: drive.mod ?? 0, vcs: drive.vcs ?? 0, other: drive.other ?? 0 } } : {}),
  }
}

export type BrainFamily = 'fable' | 'opus' | 'sonnet' | 'haiku' | 'other'

/** The family of a model alias or id. */
export function brainFamily(model: string | undefined): BrainFamily {
  const m = (model ?? '').toLowerCase()
  for (const f of ['fable', 'opus', 'sonnet', 'haiku'] as const) if (m.includes(f)) return f
  return 'other'
}

export type Split = { total: number; brain: number; workers: number; share: number }

/** The three numbers and the brain's share of the total; the total is brain + workers where the session's is unknown. */
export function brainSplit(sessionUsd: number | undefined, brainUsd: number, workersUsd: number, adhocUsd = 0): Split {
  const total = sessionUsd !== undefined && Number.isFinite(sessionUsd) ? sessionUsd : brainUsd + workersUsd + adhocUsd
  return { total: round4(total), brain: round4(brainUsd), workers: round4(workersUsd), share: total > 0 ? Math.min(1, brainUsd / total) : 0 }
}

/** MOD-37: the session's ad hoc Agent spawns (no brief header): their dollars and how many. */
export type AdHoc = { usd: number; agents: number }

export type BrainSummary = Split & {
  /** MOD-37: ad hoc spawns this session. */
  adhoc: AdHoc
  /** MOD-37: the session total less brain, workers and ad hoc; 0 when the total is unknown or smaller. */
  unattributed: number
  /** The family of the model that spent most. */
  family: BrainFamily
  /** That model's id. */
  model?: string
  tokens: number
  turns: number
  edits: number
  attempts: number
  unpriced: boolean
}

/** What the lines and the dashboard show of a record, beside the workers' dollars and attempts. */
export function brainSummary(rec: BrainRecord | undefined, workersUsd: number, attempts: number, sessionUsd?: number, adhoc: AdHoc = { usd: 0, agents: 0 }): BrainSummary {
  const r = rec ?? emptyBrain()
  const top = Object.entries(r.byModel).sort((a, b) => b[1].usd - a[1].usd || b[1].tokens - a[1].tokens)[0]
  const tokens = r.tokens.in + r.tokens.out + r.tokens.cacheRead + r.tokens.cacheWrite
  const split = brainSplit(sessionUsd, r.usd, workersUsd, adhoc.usd)
  return {
    ...split,
    adhoc,
    unattributed: sessionUsd !== undefined && Number.isFinite(sessionUsd) ? Math.max(0, round4(split.total - split.brain - split.workers - adhoc.usd)) : 0,
    family: brainFamily(top?.[0]),
    ...(top ? { model: top[0] } : {}),
    tokens,
    turns: r.turns,
    edits: r.edits,
    attempts,
    unpriced: r.unpriced,
  }
}

const money = (n: number): string => `$${n.toFixed(2)}`

/**
 * `brain: fable $2.25 over 2 turns · workers $0.75 (3 attempts) · ad hoc $1.00 (1 agents) · unattributed $0.50 · brain share 75%`
 * (MOD-37: the ad hoc part shows once an ad hoc agent ran, the unattributed part from one cent).
 */
export const brainLine = (s: BrainSummary): string =>
  [
    `brain: ${s.family} ${money(s.brain)} over ${s.turns} turns`,
    `workers ${money(s.workers)} (${s.attempts} attempts)`,
    ...(s.adhoc.agents > 0 || s.adhoc.usd > 0 ? [`ad hoc ${money(s.adhoc.usd)} (${s.adhoc.agents} agents)`] : []),
    ...(s.unattributed >= 0.01 ? [`unattributed ${money(s.unattributed)}`] : []),
    `brain share ${Math.round(s.share * 100)}%`,
  ].join(' · ')

/** The KPI tile's value: `brain $2.25 / workers $0.75`. */
export const brainTileText = (s: Pick<BrainSummary, 'brain' | 'workers'>): string => `brain ${money(s.brain)} / workers ${money(s.workers)}`

// ---- delegate-only -------------------------------------------------------------------

export type DelegateMode = 'off' | 'warn' | 'deny'

export const DELEGATE_DENY = 'chassis-delegation: delegateOnly is on: the brain does not edit source. Describe the task and call the card tool, or set delegateOnly off.'

export const warnRow = (path: string): string => `chassis-delegation: the brain edited ${path} itself; a card would have delegated it (delegateOnly=warn)`

/** The two lines a premium brain gets at the top of the delegation state. */
export const PREMIUM_POSTURE: readonly string[] = [
  'You are the brain on a premium model. Build work goes to workers through the card tool; you read the repo to write cards, verify hand-backs, and read diffs.',
  'Do not edit source or run the test suite yourself.',
]

/** MOD-623 (#956): the routine's two lines, shown after the advisor line where the repo file's early list names planRoutine. */
export const ROUTINE_POSTURE: readonly string[] = [
  'Project work: for each message from the person, (1) place it: an item of the focus epic, another epic, or not project work; (2) answer it or do it; (3) record an outcome with the entry tool on the item it concerns; (4) file new work under its parent as backlog and do not start it; (5) if it changes the plan, amend the plan file; if it widens approved work, write a Scope change entry and wait.',
  'Record outcomes, not conversation. A question that was answered and changed nothing gets no entry.',
]

/** MOD-628: the plan-first line, shown after the two routine lines in a strict repo where the early list names planRoutine. */
export const PLAN_FIRST_POSTURE = 'A request larger than one task, with no epic, is planned first: write a plan file and check it before any card.'

export const WRITE_TOOLS: readonly string[] = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']

/** Families delegateOnly restricts: the frontier and the premium. A Sonnet or Haiku brain is never restricted. */
export const isRestricted = (f: BrainFamily): boolean => f === 'opus' || f === 'fable'

const trimDir = (s: string) => s.replace(/^\/+|\/+$/g, '')

/** The path relative to the root, or undefined when it is outside it. */
export function relativeTo(root: string, path: string): string | undefined {
  const r = root.replace(/\/+$/, '')
  const parts: string[] = []
  const abs = path.startsWith('/') ? path : `${r}/${path}`
  for (const p of abs.split('/')) {
    if (p === '' || p === '.') continue
    if (p === '..') parts.pop()
    else parts.push(p)
  }
  const full = `/${parts.join('/')}`
  return full.startsWith(`${r}/`) ? full.slice(r.length + 1) : undefined
}

/** The card folder, `.delegation/`, the repo file, CHANGELOG.md and a docs/ folder: what the brain may write. */
export function isAllowedPath(rel: string, cardDir: string): boolean {
  const card = trimDir(cardDir)
  if (card !== '' && (rel === card || rel.startsWith(`${card}/`))) return true
  if (rel.startsWith('.delegation/')) return true
  if (rel === '.chassis-delegation.json' || rel === 'CHANGELOG.md') return true
  return rel.startsWith('docs/') || rel.includes('/docs/')
}

export type DelegateInput = {
  mode: DelegateMode
  brainFamily: BrainFamily
  tool: string
  /** The paths the call writes (absolute, or relative to the root). */
  paths: readonly string[]
  root: string
  cardDir: string
  /** A Bash command that commits (MOD-9: the flag alone never denies; the paths the commit takes are in `paths`). */
  commit?: boolean
}
export type DelegateDecision = { action: 'allow' | 'warn' | 'deny'; edit: boolean; path?: string }

/**
 * The table. Not a write by the brain: allow, no edit. A write: an edit (it counts)
 * whether or not it is allowed; allowed when the mode is off, the brain is not
 * opus or fable, or every path in the root is on the allowlist; else warn or deny.
 */
export function delegateDecision(i: DelegateInput): DelegateDecision {
  const isWrite = WRITE_TOOLS.includes(i.tool) || (i.tool === 'Bash' && i.paths.length > 0)
  if (!isWrite) return { action: 'allow', edit: false }
  const rels = i.paths.map(p => relativeTo(i.root, p)).filter((r): r is string => r !== undefined)
  if (rels.length === 0) return { action: 'allow', edit: false } // wholly outside the repo
  const offending = rels.find(r => !isAllowedPath(r, i.cardDir))
  if (offending === undefined || i.mode === 'off' || !isRestricted(i.brainFamily)) return { action: 'allow', edit: true }
  return { action: i.mode, edit: true, path: offending }
}

/** The path an Edit-family call writes. */
export function toolPath(input: Record<string, unknown>): string[] {
  const p = typeof input.file_path === 'string' ? input.file_path : typeof input.notebook_path === 'string' ? input.notebook_path : undefined
  return p ? [p] : []
}

// ---- what a Bash command writes ------------------------------------------------------

const SEPS = ['&&', '||', ';;', ';', '|&', '|', '&', '(', ')', '$(', '`']
const ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/
const SKIP_TARGET = /^\/dev\/(null|stdout|stderr|tty)$/

type Tok = { k: 'word' | 'sep' | 'out' | 'dup' | 'in'; t: string }

/**
 * Shell-like tokens: quotes and backslashes honoured; separators; an unquoted
 * `>` / `>>` / `&>` as an `out` token (`>&` a `dup`, `<` an `in`) with its fd
 * prefix dropped; comments and heredoc bodies skipped.
 *
 * MOD-20: a `$( )` or backtick substitution inside double quotes is a command
 * of its own, read like any other (its separators, its redirects, its quotes):
 * the quoted text round it stays quoted, and a `>` inside the substitution's
 * own quotes is no redirect. The word before it is cut with a `$` on its end, so
 * a target that holds a substitution stays unknown.
 */
function lex(text: string): Tok[] {
  const toks: Tok[] = []
  let word = ''
  let inWord = false
  // inside double quotes, as opposed to the command text round them
  let dq = false
  // what each open `(`, `$(` or backtick returns to when it closes: the double quotes it opened in, or command text
  const open: { dq: boolean; tick: boolean }[] = []
  const docs: { delim: string; dash: boolean }[] = []
  const flush = () => {
    if (inWord) toks.push({ k: 'word', t: word })
    word = ''
    inWord = false
  }
  const n = text.length
  let i = 0
  while (i < n) {
    const c = text[i] as string
    if (dq) {
      if (c === '"') dq = false
      else if (c === '\\' && i + 1 < n) {
        word += text[i + 1]
        i += 1
      } else if ((c === '$' && text[i + 1] === '(') || c === '`') {
        const sub = c === '`' ? '`' : '$('
        word += '$'
        flush()
        toks.push({ k: 'sep', t: sub })
        open.push({ dq: true, tick: c === '`' })
        dq = false
        i += sub.length
        continue
      } else word += c
      i += 1
      continue
    }
    if (c === '\\' && i + 1 < n) {
      if (text[i + 1] !== '\n') {
        word += text[i + 1]
        inWord = true
      }
      i += 2
      continue
    }
    if (c === "'") {
      const end = text.indexOf("'", i + 1)
      word += end < 0 ? text.slice(i + 1) : text.slice(i + 1, end)
      inWord = true
      i = end < 0 ? n : end + 1
      continue
    }
    if (c === '"') {
      dq = true
      inWord = true
      i += 1
      continue
    }
    if (c === '#' && !inWord) {
      while (i < n && text[i] !== '\n') i += 1
      continue
    }
    if (c === '<' && text.startsWith('<<', i) && !text.startsWith('<<<', i)) {
      flush()
      let j = i + 2
      const dash = text[j] === '-'
      if (dash) j += 1
      while (j < n && (text[j] === ' ' || text[j] === '\t')) j += 1
      let delim = ''
      while (j < n && !/[\s;&|()<>]/.test(text[j] as string)) {
        const d = text[j] as string
        if (d !== "'" && d !== '"' && d !== '\\') delim += d
        j += 1
      }
      if (delim) docs.push({ delim, dash })
      i = j
      continue
    }
    if (c === '\n') {
      flush()
      toks.push({ k: 'sep', t: '\n' })
      i += 1
      while (docs.length > 0 && i <= n) {
        const doc = docs.shift() as { delim: string; dash: boolean }
        for (;;) {
          if (i >= n) break
          const end = text.indexOf('\n', i)
          const line = end < 0 ? text.slice(i) : text.slice(i, end)
          i = end < 0 ? n : end + 1
          if ((doc.dash ? line.replace(/^\t+/, '') : line) === doc.delim) break
        }
      }
      continue
    }
    if (c === ' ' || c === '\t' || c === '\r') {
      flush()
      i += 1
      continue
    }
    if (c === '&' && text[i + 1] === '>') {
      flush()
      toks.push({ k: 'out', t: '>' })
      i += text[i + 2] === '>' ? 3 : 2
      continue
    }
    if (c === '>' || c === '<') {
      // an fd number glued in front (2>) is part of the operator
      if (inWord && /^\d+$/.test(word)) {
        word = ''
        inWord = false
      } else flush()
      const doubled = text[i + 1] === c
      i += doubled ? 2 : 1
      if (c === '>' && text[i] === '&') {
        toks.push({ k: 'dup', t: '>&' })
        i += 1
      } else {
        if (c === '>' && text[i] === '|') i += 1
        toks.push({ k: c === '>' ? 'out' : 'in', t: c })
      }
      continue
    }
    const sep = SEPS.find(x => text.startsWith(x, i))
    if (sep) {
      flush()
      toks.push({ k: 'sep', t: sep })
      i += sep.length
      // a closing ) or backtick goes back to the double quotes its substitution opened in
      const closing = sep === ')' ? open.pop() : sep === '`' && open.at(-1)?.tick ? open.pop() : undefined
      if (sep === '(' || sep === '$(' || (sep === '`' && !closing)) open.push({ dq: false, tick: sep === '`' })
      if (closing?.dq) {
        dq = true
        inWord = true
      }
      continue
    }
    word += c
    inWord = true
    i += 1
  }
  flush()
  return toks
}

/** A `git commit` that runs in the session's repo (MOD-9): where, and what it was told to commit. */
export type CommitCall = { dir: string; all: boolean; amend: boolean; pathspecs: string[] }

const RESERVED = new Set(['{', 'then', 'do', 'else', 'elif', 'if', 'while', 'until', '!', 'time'])
const CD_OPT = /^(-[LPe@]+|--)$/
/** A sed -i backup suffix given as its own word: empty, or dotted (`.bak`). */
const BSD_SUFFIX = /^(\.[A-Za-z0-9._~-]*)?$/
const COMMIT_VALUE_SHORT = 'mFCctS'
const COMMIT_VALUE_LONG = new Set(['--message', '--file', '--author', '--date', '--reuse-message', '--reedit-message', '--fixup', '--squash', '--cleanup', '--template'])

/** `/a/./b/../c` as `/a/c`. */
function normAbs(path: string): string {
  const parts: string[] = []
  for (const p of path.split('/')) {
    if (p === '' || p === '.') continue
    if (p === '..') parts.pop()
    else parts.push(p)
  }
  return `/${parts.join('/')}`
}

/**
 * Reads a command the way a shell reads words (quotes whole, heredoc bodies skipped)
 * and follows the working directory through it: the files it writes under the root
 * (a `>` / `>>` redirection, `tee`, `sed -i`, `cp` / `mv` destination) and the
 * `git commit`s it runs. An accident tripwire, not adversary-proof.
 *
 * A target is resolved first (MOD-8): `~`, `$HOME` (the `home` argument), `$PWD`
 * (the working directory in force) and a `$NAME` assigned a literal earlier in the
 * command. MOD-9: a relative target resolves against the folder a `cd` / `pushd`
 * left (the root to begin with); a `cd` inside `( )` or `$( )` is undone at the
 * closing parenthesis; a `cd` in a pipeline or run in the background does not
 * move the later segments; a `cd` whose folder cannot be resolved makes every later
 * relative target unknown. A target that stays unresolved is unknown and not counted.
 * MOD-539: `$TMPDIR` resolves to the `tmp` argument (unless the command assigns TMPDIR); a target
 * outside the root is listed in `outside` as well as dropped from `paths`.
 */
function scan(command: string, root: string, home?: string, tmp?: string): { paths: string[]; commits: CommitCall[]; outside: string[] } {
  const toks = lex(command)
  type Seg = { toks: Tok[]; before: string; after: string }
  const segments: Seg[] = [{ toks: [], before: '', after: '' }]
  for (const t of toks) {
    if (t.k === 'sep') {
      ;(segments.at(-1) as Seg).after = t.t
      segments.push({ toks: [], before: t.t, after: '' })
    } else (segments.at(-1) as Seg).toks.push(t)
  }
  const out: string[] = []
  const outside: string[] = []
  const commits: CommitCall[] = []
  const prefix = root.replace(/\/+$/, '')
  const homeDir = home ? home.replace(/\/+$/, '') : undefined
  const tmpDir = tmp ? tmp.replace(/\/+$/, '') : undefined
  // a name assigned a value the scanner cannot resolve is recorded as null: unknown, not the argument
  const vars = new Map<string, string | null>()
  let cwd: string | undefined = normAbs(prefix)
  const stack: (string | undefined)[] = []
  let ticks = false
  const resolve = (p: string): string | undefined => {
    let t = p
    if (t === '~' || t.startsWith('~/')) {
      if (!homeDir) return undefined
      t = homeDir + t.slice(1)
    }
    t = t.replace(/\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/g, (m, a, b) => {
      const name = (a ?? b) as string
      if (name === 'HOME') return homeDir ?? m
      if (name === 'PWD') return cwd ?? m
      if (name === 'TMPDIR' && !vars.has(name)) return tmpDir ?? m
      return vars.get(name) ?? m
    })
    return /[$`]/.test(t) ? undefined : t
  }
  /** An absolute, normalised folder or file for a word, against `base`; undefined when unknown. */
  const absOf = (raw: string, base: string | undefined): string | undefined => {
    const p = resolve(raw)
    if (p === undefined || p.startsWith('~')) return undefined
    if (p.startsWith('/')) return normAbs(p)
    return base === undefined ? undefined : normAbs(`${base}/${p}`)
  }
  const add = (raw: string | undefined, base: string | undefined) => {
    if (!raw || SKIP_TARGET.test(raw)) return
    const p = absOf(raw, base)
    if (p === undefined || SKIP_TARGET.test(p)) return
    const rel = relativeTo(root, p)
    if (rel !== undefined) {
      if (!out.includes(`${prefix}/${rel}`)) out.push(`${prefix}/${rel}`)
    } else if (!outside.includes(p)) outside.push(p)
  }
  for (const seg of segments) {
    // redirections anywhere in the segment, then the command's own words
    const words: string[] = []
    const redirs: (string | undefined)[] = []
    for (let i = 0; i < seg.toks.length; i++) {
      const tk = seg.toks[i] as Tok
      if (tk.k === 'word') words.push(tk.t)
      else {
        const target = seg.toks[i + 1]?.k === 'word' ? (seg.toks[i + 1] as Tok).t : undefined
        if (tk.k === 'out') redirs.push(target)
        if (target !== undefined) i += 1
      }
    }
    const opensSubst = seg.after === '$(' || seg.after === '`'
    let k = 0
    while (k < words.length && (ASSIGN.test(words[k] as string) || RESERVED.has(words[k] as string))) k++
    const assigns = words.slice(0, k).filter(a => ASSIGN.test(a))
    assigns.forEach((a, n) => {
      const eq = a.indexOf('=')
      const val = opensSubst && k === words.length && n === assigns.length - 1 ? undefined : resolve(a.slice(eq + 1))
      vars.set(a.slice(0, eq), val ?? null)
    })
    for (const r of redirs) add(r, cwd)
    const cmd = (words[k] ?? '').replace(/^.*\//, '')
    const args = words.slice(k + 1)
    const plain = args.filter(a => !a.startsWith('-'))
    if (cmd === 'cd' || cmd === 'pushd' || cmd === 'popd') {
      const subshell = seg.before === '|' || seg.before === '|&' || seg.after === '|' || seg.after === '|&' || seg.after === '&'
      if (!subshell) {
        const rest = args.filter(a => !CD_OPT.test(a))
        if (cmd === 'popd' || opensSubst || rest[0] === '-') cwd = undefined
        else if (rest.length === 0) cwd = homeDir ? normAbs(homeDir) : undefined
        else cwd = absOf(rest[0] as string, cwd)
      }
    } else if (cmd === 'git') {
      // the subcommand is the first word that is no option (nor the value of -C / -c); each -C moves this command's folder only
      let dir = cwd
      let j = 0
      while (j < args.length && (args[j] as string).startsWith('-')) {
        if (args[j] === '-C') dir = absOf(args[j + 1] ?? '', dir)
        j += args[j] === '-C' || args[j] === '-c' ? 2 : 1
      }
      if (args[j] === 'commit' && dir !== undefined && (dir === normAbs(prefix) || relativeTo(root, dir) !== undefined)) {
        const call: CommitCall = { dir, all: false, amend: false, pathspecs: [] }
        let past = false
        for (let m = j + 1; m < args.length; m++) {
          const a = args[m] as string
          if (past || !a.startsWith('-')) {
            const p = absOf(a, dir)
            if (p !== undefined) call.pathspecs.push(p)
          } else if (a === '--') past = true
          else if (a === '--all') call.all = true
          else if (a === '--amend') call.amend = true
          else if (COMMIT_VALUE_LONG.has(a)) m += 1
          else if (!a.startsWith('--') && a.length > 1) {
            for (let c = 1; c < a.length; c++) {
              const ch = a[c] as string
              if (ch === 'a') call.all = true
              else if (COMMIT_VALUE_SHORT.includes(ch)) {
                if (c === a.length - 1) m += 1
                break
              }
            }
          }
        }
        commits.push(call)
      }
    } else if (cmd === 'tee') {
      for (const p of plain) add(p, cwd)
    } else if (cmd === 'sed' || cmd === 'gsed') {
      const inPlace = args.some(a => a.startsWith('--in-place') || /^-[A-Za-z]*i/.test(a))
      if (inPlace) {
        // BSD: `-i ''` / `-i .bak` take the next word as the backup suffix
        const suffixAt = args.findIndex((a, n) => /^-[A-Za-z]*i$/.test(a) && n + 1 < args.length && BSD_SUFFIX.test(args[n + 1] as string))
        const rest = args.filter((_, n) => suffixAt < 0 || n !== suffixAt + 1)
        const restPlain = rest.filter(a => !a.startsWith('-'))
        const scripted = rest.some(a => a === '-e' || a === '-f' || a.startsWith('--expression') || a.startsWith('--file'))
        const eArg = rest.reduce<string[]>((acc, a, j) => (a === '-e' || a === '-f' ? [...acc, rest[j + 1] as string] : acc), [])
        const files = restPlain.filter(a => !eArg.includes(a))
        for (const p of scripted ? files : files.slice(1)) add(p, cwd)
      }
    } else if (cmd === 'cp' || cmd === 'mv' || cmd === 'install') {
      const t = args.findIndex(a => a === '-t' || a === '--target-directory')
      if (t >= 0) add(args[t + 1], cwd)
      else add(plain.at(-1), cwd)
    }
    if (seg.after === '(' || seg.after === '$(') stack.push(cwd)
    else if (seg.after === '`') {
      if (ticks) cwd = stack.pop()
      else stack.push(cwd)
      ticks = !ticks
    } else if (seg.after === ')' && stack.length > 0) cwd = stack.pop()
  }
  return { paths: out, commits, outside }
}

/** The files a Bash command writes under the root, the files it writes outside it (MOD-539), and whether it runs `git commit` in the root's repo. */
export function bashWrites(command: string, root: string, home?: string, tmp?: string): { paths: string[]; commit: boolean; outside: string[] } {
  const r = scan(command, root, home, tmp)
  return { paths: r.paths, commit: r.commits.length > 0, outside: r.outside }
}

/** MOD-9: the `git commit`s a command runs in the root's repo (the cwd in force after any cd, or the `-C` folder); one in a repo outside the root, or in an unknown folder, is not listed. */
export const bashCommits = (command: string, root: string, home?: string): CommitCall[] => scan(command, root, home).commits

/** MOD-539: is the path the temporary folder, or under it: /tmp, /private/tmp, /var/tmp, or the `tmp` value (TMPDIR) and its twin across /private. */
export function inTempFolder(path: string, tmp?: string): boolean {
  const p = normAbs(path)
  const roots = ['/tmp', '/private/tmp', '/var/tmp']
  const t = (tmp ?? '').replace(/\/+$/, '')
  if (t !== '') {
    roots.push(t)
    if (t.startsWith('/var/')) roots.push(`/private${t}`)
    else if (t.startsWith('/private/var/')) roots.push(t.slice('/private'.length))
  }
  return roots.some(r => p === r || p.startsWith(`${r}/`))
}
