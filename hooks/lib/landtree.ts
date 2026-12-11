// MOD-215: tree import. Pure: the plan file validator, the preview lines, the counts, the folder rule, the batch option,
// the tool shape. No I/O, no gh; hooks/register.ts files the tree.
import { contained } from './scopetree'

export const TREE_TYPES = ['feature', 'epic', 'story', 'task', 'bug', 'spike'] as const   // MOD-422: the six levels land takes
export type TreeType = (typeof TREE_TYPES)[number]
/** Types the counts line names only when the plan has one, so a plan without them reads as before. */
const EXTRA_TYPES: ReadonlySet<TreeType> = new Set<TreeType>(['bug', 'spike'])
export const TREE_MAX_DEPTH = 4
export const SUB_ISSUE_CAP = 100
export const TREE_BATCH_DEFAULT = 20
export const TREE_IMPORT_USAGE = '/delegation tree import <file under .delegation/plans/> [--dry-run] [--confirm]'

export type TreeNode = {
  type: TreeType
  title: string
  paths: string[]
  note?: string
  /** Evidence the item was done before filing; it is closed with it once all its children are closed. */
  close?: string
  /** The issue number the file already holds for this item (the manifest). */
  issue?: number
  /** MOD-625, version 2 files only: the fields below. */
  key?: string
  outcome?: string
  acceptance?: { line: string; check: string }[]
  outOfScope?: string[]
  checks?: string[]
  after?: string[]
  /** MOD-630: the owner's approval of an epic or feature. */
  approved?: { on: string; sum: string; entry?: string }
  children: TreeNode[]
  /** The item path in the file, such as `items[2].children[0]`. */
  at: string
  /** The index path from the top list: [2, 0] is items[2].children[0]. */
  idx: number[]
}
export type TreePlan = {
  parent?: number
  items: TreeNode[]
  /** MOD-625: 2 for a version 2 file; absent for version 1. */
  version?: 2
  decisions?: { text: string; why: string; entry?: string }[]
  openQuestions?: { text: string; blocks: boolean; entry?: string }[]
}

/** MOD-625: the item fields a version 2 file adds, and the types each goes on. */
const V2_ITEM_FIELDS: Record<string, readonly TreeType[]> = {
  key: TREE_TYPES,
  outcome: ['epic', 'feature'],
  acceptance: ['epic', 'feature', 'story'],
  out_of_scope: ['epic', 'feature'],
  checks: ['task', 'bug'],
  after: ['story', 'task', 'bug', 'spike'],
  approved: ['epic', 'feature'],
}
const BASE_ITEM_FIELDS = ['type', 'title', 'paths', 'note', 'close', 'issue', 'children']
const KEY_RE = /^[a-z0-9][a-z0-9-]{0,39}$/
const KEY_ERR = 'key must be 1 to 40 lower-case letters, digits or hyphens, starting with a letter or digit'
const present = (v: unknown): boolean => v !== undefined && v !== null
const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
/** A list of non-empty text, trimmed; undefined when it is not one. */
const textList = (v: unknown): string[] | undefined => (Array.isArray(v) && v.every(text) ? (v as string[]).map(x => x.trim()) : undefined)
/** The entries of a list of two-field objects: the entries, plus an unknown-field error per stray field. Undefined entries when the form is wrong. */
function pairs<T>(v: unknown, label: string, names: string[], ok: (o: Record<string, unknown>) => T | undefined, errors: string[]): T[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: T[] = []
  let bad = false
  for (const [i, e] of v.entries()) {
    if (!isObj(e)) { bad = true; continue }
    const stray = Object.keys(e).filter(k => !names.includes(k))
    for (const k of stray) errors.push(`${label}[${i}]: unknown field "${k}"`)
    const r = ok(e)
    if (r === undefined) bad = true
    else out.push(r)
  }
  return bad ? undefined : out
}

/** MOD-284: a child ranks below its parent: epic 0, feature 1, story 2, then task, bug and spike 3. */
const TYPE_RANK = new Map<string, number>([['epic', 0], ['feature', 1], ['story', 2], ['task', 3], ['bug', 3], ['spike', 3]])

/** MOD-284: the error for a child whose type does not rank below its parent's (equal rank included), or undefined when it is in order or a type is unknown. */
export function orderError(parent: string, child: string): string | undefined {
  const p = TYPE_RANK.get(parent)
  const c = TYPE_RANK.get(child)
  if (p === undefined || c === undefined || c > p) return undefined
  return `${child === 'epic' ? 'an' : 'a'} ${child} cannot hang under a ${parent} (order: epic, feature, story, then task, bug or spike)`
}

/** MOD-640: the url of a posted entry, as written back into the plan file. */
const isEntryUrl = (v: unknown): v is string => typeof v === 'string' && v.startsWith('https://')
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1

/** The plan file's text as the normalised tree, or every error with its item path. Nothing is filed on any error. */
export function parseTreePlan(source: string): { plan: TreePlan } | { errors: string[] } {
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch (err) {
    return { errors: [`the file is not valid JSON: ${String(err instanceof Error ? err.message : err).slice(0, 200)}`] }
  }
  if (!isObj(raw)) return { errors: ['the file must hold a JSON object'] }
  const errors: string[] = []
  if (raw.version !== 1 && raw.version !== 2) errors.push('version must be 1 or 2')
  const v2 = raw.version === 2
  const keys = new Map<string, string>()
  let parent: number | undefined
  if (raw.parent !== undefined && raw.parent !== null) {
    if (!whole(raw.parent)) errors.push('parent must be a whole number, 1 or more')
    else parent = raw.parent
  }
  const walk = (list: unknown[], base: string, depth: number, parentPaths: readonly string[], idx: number[], parentType?: string): TreeNode[] => {
    const out: TreeNode[] = []
    for (const [i, it] of list.entries()) {
      const at = `${base}[${i}]`
      const here = [...idx, i]
      if (!isObj(it)) {
        errors.push(`${at}: must be an object`)
        continue
      }
      if (depth > TREE_MAX_DEPTH) {
        errors.push(`${at}: nested deeper than ${TREE_MAX_DEPTH} levels`)
        continue
      }
      const before = errors.length
      const type = it.type as TreeType
      if (v2) {
        for (const k of Object.keys(it)) if (!BASE_ITEM_FIELDS.includes(k) && !Object.hasOwn(V2_ITEM_FIELDS, k)) errors.push(`${at}: unknown field "${k}"`)
      } else if (raw.version === 1) {
        for (const k of Object.keys(V2_ITEM_FIELDS)) if (k in it) errors.push(`${at}: "${k}" needs "version": 2`)
      }
      if (typeof it.type !== 'string' || !TREE_TYPES.includes(type)) errors.push(`${at}: type must be one of ${TREE_TYPES.join(', ')}`)
      if (parentType !== undefined && typeof it.type === 'string') {
        const oe = orderError(parentType, it.type)
        if (oe !== undefined) errors.push(`${at}: ${oe}`)
      }
      const title = typeof it.title === 'string' ? it.title.replace(/\s+/g, ' ').trim() : ''
      if (title === '') errors.push(`${at}: needs a title`)
      let paths: string[] = []
      if (it.paths !== undefined && it.paths !== null) {
        if (!Array.isArray(it.paths) || it.paths.some(p => typeof p !== 'string')) errors.push(`${at}: paths must be a list of text`)
        else paths = (it.paths as string[]).map(p => p.trim()).filter(p => p !== '')
      }
      if (type === 'task' && paths.length === 0) errors.push(`${at}: a task needs at least one path`)
      if (parentPaths.length > 0) {
        const stray = paths.find(p => !contained(p, parentPaths))
        if (stray !== undefined) errors.push(`${at}: path ${stray} is outside the parent paths (${parentPaths.join(', ')})`)
      }
      let note = ''
      if (it.note !== undefined && it.note !== null) {
        if (typeof it.note !== 'string') errors.push(`${at}: note must be text`)
        else note = it.note.trim()
      }
      let close = ''
      if (it.close !== undefined && it.close !== null) {
        close = typeof it.close === 'string' ? it.close.replace(/\s+/g, ' ').trim() : ''
        if (close === '') errors.push(`${at}: close must be evidence text`)
      }
      let issue: number | undefined
      if (it.issue !== undefined && it.issue !== null) {
        if (!whole(it.issue)) errors.push(`${at}: issue must be a whole number, 1 or more`)
        else issue = it.issue
      }
      const extra: Partial<TreeNode> = {}
      if (v2) {
        const typeOk = typeof it.type === 'string' && TREE_TYPES.includes(type)
        const has = (f: string): boolean => {
          if (!present(it[f])) return false
          const goes = V2_ITEM_FIELDS[f] as readonly TreeType[]
          if (typeOk && !goes.includes(type)) {
            errors.push(`${at}: "${f}" does not go on ${type === 'epic' ? 'an' : 'a'} ${type} (it goes on: ${goes.join(', ')})`)
            return false
          }
          return true
        }
        if (has('key')) {
          if (typeof it.key !== 'string' || !KEY_RE.test(it.key.trim())) errors.push(`${at}: ${KEY_ERR}`)
          else {
            const k = it.key.trim()
            const first = keys.get(k)
            if (first !== undefined) errors.push(`${at}: key "${k}" is also the key of ${first}`)
            else keys.set(k, at)
            extra.key = k
          }
        }
        if (has('outcome')) {
          if (!text(it.outcome)) errors.push(`${at}: outcome must be text, not empty`)
          else extra.outcome = it.outcome.trim()
        }
        if (has('acceptance')) {
          const a = pairs(it.acceptance, `${at}: acceptance`, ['line', 'check'], o => (text(o.line) && text(o.check) ? { line: o.line.trim(), check: o.check.trim() } : undefined), errors)
          if (a === undefined) errors.push(`${at}: acceptance must be a list of { "line", "check" }, both text and not empty`)
          else if (a.length > 0) extra.acceptance = a
        }
        if (has('out_of_scope')) {
          const l = textList(it.out_of_scope)
          if (l === undefined) errors.push(`${at}: out_of_scope must be a list of text`)
          else if (l.length > 0) extra.outOfScope = l
        }
        if (has('approved')) {
          const a = it.approved as { on?: unknown; sum?: unknown; entry?: unknown } | null
          if (isObj(a) && typeof a.on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.on) && typeof a.sum === 'string' && /^[0-9a-f]{12}$/.test(a.sum) && (a.entry === undefined || isEntryUrl(a.entry))) extra.approved = { on: a.on, sum: a.sum, ...(a.entry !== undefined ? { entry: a.entry as string } : {}) }
          else errors.push(`${at}: "approved" must be { "on": "YYYY-MM-DD", "sum": "<12 hex>" }`)
        }
        if (has('checks')) {
          const l = textList(it.checks)
          if (l === undefined) errors.push(`${at}: checks must be a list of text`)
          else if (l.length > 0) extra.checks = l
        }
        if (has('after')) {
          const l = textList(it.after)
          if (l === undefined || l.some(k => !KEY_RE.test(k))) errors.push(`${at}: after must be a list of keys`)
          else if (l.length > 0) extra.after = l
        }
      }
      let children: TreeNode[] = []
      if (it.children !== undefined && it.children !== null) {
        if (!Array.isArray(it.children)) errors.push(`${at}: children must be a list`)
        else {
          if (it.children.length > SUB_ISSUE_CAP) errors.push(`${at}: ${it.children.length} children; GitHub allows ${SUB_ISSUE_CAP} sub-issues per parent`)
          children = walk(it.children, `${at}.children`, depth + 1, paths.length > 0 ? paths : [], here, typeof it.type === 'string' && TREE_TYPES.includes(type) ? type : undefined)
        }
      }
      if (errors.length === before) out.push({ type, title, paths, ...(note !== '' ? { note } : {}), ...(close !== '' ? { close } : {}), ...(issue !== undefined ? { issue } : {}), ...extra, children, at, idx: here })
    }
    return out
  }
  let items: TreeNode[] = []
  if (!Array.isArray(raw.items) || raw.items.length === 0) errors.push('items must be a list of 1 or more')
  else {
    if (parent !== undefined && raw.items.length > SUB_ISSUE_CAP) errors.push(`items: ${raw.items.length} items under #${parent}; GitHub allows ${SUB_ISSUE_CAP} sub-issues per parent`)
    items = walk(raw.items, 'items', 1, [], [])
  }
  let decisions: { text: string; why: string; entry?: string }[] | undefined
  let openQuestions: { text: string; blocks: boolean; entry?: string }[] | undefined
  if (v2) {
    for (const k of Object.keys(raw)) if (!['version', 'parent', 'items', 'decisions', 'open_questions'].includes(k)) errors.push(`unknown field "${k}"`)
    if (present(raw.decisions)) {
      const d = pairs(raw.decisions, 'decisions', ['text', 'why', 'entry'], o => (text(o.text) && text(o.why) && (o.entry === undefined || isEntryUrl(o.entry)) ? { text: o.text.trim(), why: o.why.trim(), ...(o.entry !== undefined ? { entry: o.entry as string } : {}) } : undefined), errors)
      if (d === undefined) errors.push('decisions must be a list of { "text", "why" }, both text and not empty')
      else if (d.length > 0) decisions = d
    }
    if (present(raw.open_questions)) {
      const q = pairs(raw.open_questions, 'open_questions', ['text', 'blocks', 'entry'], o => (text(o.text) && typeof o.blocks === 'boolean' && (o.entry === undefined || isEntryUrl(o.entry)) ? { text: o.text.trim(), blocks: o.blocks, ...(o.entry !== undefined ? { entry: o.entry as string } : {}) } : undefined), errors)
      if (q === undefined) errors.push('open_questions must be a list of { "text", "blocks" }, text not empty and blocks true or false')
      else if (q.length > 0) openQuestions = q
    }
  } else if (raw.version === 1) {
    for (const k of ['decisions', 'open_questions']) if (k in raw) errors.push(`"${k}" needs "version": 2`)
  }
  if (errors.length > 0) return { errors }
  return { plan: { ...(v2 ? { version: 2 as const } : {}), ...(parent !== undefined ? { parent } : {}), items, ...(decisions ? { decisions } : {}), ...(openQuestions ? { openQuestions } : {}) } }
}

/** Every node, parents before their children. */
export function flatten(items: readonly TreeNode[]): TreeNode[] {
  const out: TreeNode[] = []
  for (const n of items) out.push(n, ...flatten(n.children))
  return out
}

export type TreeCounts = { byType: Record<TreeType, number>; total: number; fresh: number; reuse: number; closed: number }

/** Items per type, how many are new (no `issue` in the file), may be reused (have one) and will be filed closed. */
export function treeCounts(plan: TreePlan): TreeCounts {
  const byType: Record<TreeType, number> = { feature: 0, epic: 0, story: 0, task: 0, bug: 0, spike: 0 }
  let reuse = 0
  let closed = 0
  const all = flatten(plan.items)
  for (const n of all) {
    byType[n.type]++
    if (n.issue !== undefined) reuse++
    if (n.close !== undefined) closed++
  }
  return { byType, total: all.length, fresh: all.length - reuse, reuse, closed }
}

/** The tree, one line per item, two spaces a level. */
export function treeLines(plan: TreePlan): string[] {
  const out: string[] = []
  const go = (list: readonly TreeNode[], depth: number) => {
    for (const n of list) {
      out.push(`${'  '.repeat(depth)}${n.type}: ${n.title} [${n.paths.length > 0 ? n.paths.join(', ') : 'scope: none'}]${n.issue !== undefined ? ` may reuse #${n.issue} (checked on confirm)` : ''}${n.close !== undefined ? ` (filed closed: ${n.close})` : ''}`)
      go(n.children, depth + 1)
    }
  }
  go(plan.items, 0)
  return out
}

export const countsLine = (c: TreeCounts): string => `counts: ${TREE_TYPES.filter(t => !EXTRA_TYPES.has(t) || c.byType[t] > 0).map(t => `${t} ${c.byType[t]}`).join(', ')} (${c.total} items); new ${c.fresh}, may reuse ${c.reuse}, filed closed ${c.closed}`

/** The plan file as an absolute path, only when it is a .json file under <root>/.delegation/plans/ (no `..` out of it). */
export function planFileOf(root: string, file: string): string | undefined {
  const f = file.trim()
  if (f === '' || !f.endsWith('.json')) return undefined
  const base = root.replace(/\/+$/, '')
  const parts: string[] = []
  for (const seg of (f.startsWith('/') ? f : `${base}/${f}`).split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') {
      if (parts.length === 0) return undefined
      parts.pop()
    } else parts.push(seg)
  }
  const abs = `/${parts.join('/')}`
  return abs.startsWith(`${base}/.delegation/plans/`) && abs.length > `${base}/.delegation/plans/`.length ? abs : undefined
}

/** Puts `issue: <n>` on the item at the index path in the parsed (raw) file. */
export function setIssueAt(raw: unknown, idx: readonly number[], n: number): boolean {
  let list = (raw as { items?: unknown } | null)?.items
  let node: Record<string, unknown> | undefined
  for (const i of idx) {
    if (!Array.isArray(list) || !isObj(list[i])) return false
    node = list[i] as Record<string, unknown>
    list = node.children
  }
  if (!node) return false
  node.issue = n
  return true
}

/** MOD-630: puts `approved` on the item at the index path in the parsed (raw) file. */
export function setApprovedAt(raw: unknown, idx: readonly number[], value: { on: string; sum: string }): boolean {
  let list = (raw as { items?: unknown } | null)?.items
  let node: Record<string, unknown> | undefined
  for (const i of idx) {
    if (!Array.isArray(list) || !isObj(list[i])) return false
    node = list[i] as Record<string, unknown>
    list = node.children
  }
  if (!node) return false
  node.approved = value
  return true
}

/** MOD-640: puts `entry` on the `approved` of the item at the index path; false when the item has no `approved` object. */
export function setApprovedEntryAt(raw: unknown, idx: readonly number[], url: string): boolean {
  let list = (raw as { items?: unknown } | null)?.items
  let node: Record<string, unknown> | undefined
  for (const i of idx) {
    if (!Array.isArray(list) || !isObj(list[i])) return false
    node = list[i] as Record<string, unknown>
    list = node.children
  }
  if (!node || !isObj(node.approved)) return false
  node.approved.entry = url
  return true
}

/** MOD-640: puts `entry` on `decisions[i]` or `open_questions[i]` of the parsed (raw) file. */
export function setListEntryAt(raw: unknown, list: 'decisions' | 'open_questions', i: number, url: string): boolean {
  const l = (raw as Record<string, unknown> | null)?.[list]
  if (!Array.isArray(l) || !isObj(l[i])) return false
  ;(l[i] as Record<string, unknown>).entry = url
  return true
}

/** `<file> [--dry-run] [--confirm]` of the command. */
export function parseTreeImportArgs(text: string): { file: string; confirm: boolean; dryRun: boolean } | { error: string } {
  let file = ''
  let confirm = false
  let dryRun = false
  for (const w of text.split(/\s+/).filter(x => x !== '')) {
    if (w === '--dry-run') dryRun = true
    else if (w === '--confirm') confirm = true
    else if (file === '' && !w.startsWith('--')) file = w
    else return { error: `usage: ${TREE_IMPORT_USAGE}` }
  }
  return file === '' ? { error: `usage: ${TREE_IMPORT_USAGE}` } : { file, confirm, dryRun }
}

/** The tree_import tool's input as the command's arguments. */
export function parseTreeImportTool(input: Record<string, unknown>): { file: string; confirm: boolean; dryRun: boolean } | { error: string } {
  const file = typeof input.file === 'string' ? input.file.trim() : ''
  return file === '' ? { error: `usage: ${TREE_IMPORT_USAGE}` } : { file, confirm: input.confirm === true, dryRun: input.dryRun === true }
}

export const TREE_IMPORT_TOOL = {
  name: 'tree_import',
  description:
    'Files a large multi-level plan (feature, epic, story, task, bug, spike; up to 4 levels) from a JSON file under .delegation/plans/: {"version":1,"parent"?:n,"items":[{"type","title","paths"?,"note"?,"close"?,"children"?:[...]}]}. The whole file is checked first (every error names its item path). Without confirm it prints the tree with counts and files nothing, and runs no gh. With confirm: true it files parents before children, at most 20 creates per run, writes each issue number back into the file as "issue", and a re-run files only what is missing. Show the dry run to the person and call with confirm: true only after they say yes.',
  inputSchema: {
    type: 'object',
    properties: {
      file: { type: 'string', description: 'The plan file, a .json path under .delegation/plans/ (relative to the repo root, or absolute).' },
      dryRun: { type: 'boolean', description: 'true: print the tree and counts only, whatever confirm says.' },
      confirm: { type: 'boolean', description: 'true only after the person has said yes to the dry run; otherwise nothing is filed.' },
    },
    required: ['file'],
    additionalProperties: false,
  },
} as const

/** MOD-314: reads gh's error text for a GitHub rate limit; secondary is checked first because its 403 text also says "rate". */
export function rateLimited(text: string): { kind: 'primary' | 'secondary' } | undefined {
  if (/secondary rate limit/i.test(text) || /submitted too quickly/i.test(text)) return { kind: 'secondary' }
  if (/API rate limit (already )?exceeded/i.test(text) || (/\b(403|429)\b/.test(text) && /rate/i.test(text))) return { kind: 'primary' }
  return undefined
}
