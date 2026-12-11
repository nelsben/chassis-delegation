// MOD-628: where a version 2 plan stands, read from its file each time. Pure: nothing is stored.
import { flatten, parseTreePlan, type TreeNode } from './landtree'
import { planProblems, type RequiredChecks } from './plancheck'
import { scopeOverlap } from './brief'
import { sha256Text } from './land'

export type PlanStateName = 'not checked' | 'check fails' | 'waits for approval' | 'approved, not filed' | 'filed'
/** `text` is the state as printed: the name, or `check fails (3)`. */
export type PlanState = { state: PlanStateName; problems: number; text: string }

const named = (state: PlanStateName, problems = 0): PlanState => ({ state, problems, text: state === 'check fails' ? `check fails (${problems})` : state })

/** The sentence's runs of letters and digits, lower-cased, the first eight, joined with hyphens; `plan` when there is none. */
export function planSlug(sentence: string): string {
  const words = (sentence.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8)
  return words.length === 0 ? 'plan' : words.join('-')
}

export type ApprovalRecord = { sum: string; on: string }
export type Approval = 'approved' | 'changed since approval' | 'approval not recorded here' | 'not approved'

/** MOD-630: the first 12 hex digits of the hash of what the person agreed to: type, title, outcome, acceptance, paths, out of scope. Children are not in it. */
export function approvalSum(n: TreeNode): string {
  return sha256Text(JSON.stringify([n.type, n.title, n.outcome ?? '', (n.acceptance ?? []).map(a => [a.line, a.check]), n.paths, n.outOfScope ?? []])).slice(0, 12)
}

/** The store key of one item's approval: `delegation.planApproval.<abs file>#<key>`. */
export function approvalKey(absFile: string, key: string): string {
  return `delegation.planApproval.${absFile}#${key}`
}

/** not approved: no `approved` field. changed: the field's sum is not approvalSum(n). not recorded: no record, or the record's sum differs from the field's. */
export function approvalOf(n: TreeNode, record: ApprovalRecord | undefined): Approval {
  if (n.approved === undefined) return 'not approved'
  if (n.approved.sum !== approvalSum(n)) return 'changed since approval'
  if (record === undefined || record.sum !== n.approved.sum) return 'approval not recorded here'
  return 'approved'
}

export type PlanGate = 'file' | 'wait' | 'changed'

/**
 * MOD-640: what a filing run does with each item of a version 2 file. An epic or feature that is not filed is filed only when approved; a filed one that changed
 * since its approval is `changed` (nothing under it is visited). A story, task, bug or spike that is not filed is filed only when its nearest feature, else its
 * nearest epic, is approved; with neither above it, it is filed. An item with an issue is reused. The map is keyed by the item path (`at`) and holds the items the
 * run reaches: nothing under a `wait` or a `changed` item. `waiting` counts the items not filed for it: a waiting item and all under it, and all under a changed one.
 */
export function approvalGates(items: readonly TreeNode[], approval: (n: TreeNode) => Approval): { gates: Map<string, PlanGate>; waiting: number } {
  const gates = new Map<string, PlanGate>()
  let waiting = 0
  const size = (n: TreeNode): number => 1 + n.children.reduce((a, c) => a + size(c), 0)
  const go = (list: readonly TreeNode[], epic: boolean | undefined, feature: boolean | undefined): void => {
    for (const n of list) {
      const container = n.type === 'epic' || n.type === 'feature'
      const ap = container ? approval(n) : undefined
      if (container && n.issue !== undefined && ap === 'changed since approval') {
        gates.set(n.at, 'changed')
        waiting += size(n) - 1
        continue
      }
      const owner = feature ?? epic
      const waits = n.issue === undefined && (container ? ap !== 'approved' : owner === false)
      if (waits) {
        gates.set(n.at, 'wait')
        waiting += size(n)
        continue
      }
      gates.set(n.at, 'file')
      go(n.children, n.type === 'epic' ? ap === 'approved' : epic, n.type === 'feature' ? ap === 'approved' : n.type === 'epic' ? undefined : feature)
    }
  }
  go(items, undefined, undefined)
  return { gates, waiting }
}

/** undefined when the run may approve; else the one line to print. The only place origin kinds are named. */
export function ownerRefusal(origin: { kind: string } | undefined): string | undefined {
  if (origin?.kind === 'composer') return undefined
  if (origin?.kind === 'bridge') return "approval is the person's: type this command in the session's own window, not over Remote Control"
  return "approval is the person's: type the command"
}

/** The epics and features of a plan with a key, each with where it stands; for the plan list. Text that is not a parsed version 2 plan gives []. */
export function planApprovals(source: string, records: (n: TreeNode) => ApprovalRecord | undefined): { key: string; approval: Approval }[] {
  const parsed = parseTreePlan(source)
  if ('errors' in parsed) return []
  return flatten(parsed.plan.items).filter(n => (n.type === 'epic' || n.type === 'feature') && n.key !== undefined).map(n => ({ key: n.key as string, approval: approvalOf(n, records(n)) }))
}

/** undefined: the file is not a version 2 plan file and is not listed. */
export function planState(source: string, checks: readonly string[], required: RequiredChecks, rules: 'strict' | 'loose', records: (n: TreeNode) => ApprovalRecord | undefined = () => undefined): PlanState | undefined {
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch {
    return named('not checked')
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || (raw as { version?: unknown }).version !== 2) return undefined
  const parsed = parseTreePlan(source)
  if ('errors' in parsed) return named('not checked')
  if (flatten(parsed.plan.items).every(n => n.issue !== undefined)) return named('filed')
  if (rules === 'strict') {
    const problems = planProblems(parsed.plan, checks, required)
    if (problems.length > 0) return named('check fails', problems.length)
  }
  const targets = flatten(parsed.plan.items).filter(n => n.type === 'epic' || n.type === 'feature')
  if (targets.length > 0 && targets.every(n => approvalOf(n, records(n)) === 'approved')) return named('approved, not filed')
  return named('waits for approval')
}

/** The state-section lines for the open plans: the newest three whose state is not filed. */
export function planLines(plans: readonly { file: string; mtimeMs: number; state: PlanState }[]): string[] {
  return plans
    .filter(p => p.state.state !== 'filed')
    .sort((a, b) => b.mtimeMs - a.mtimeMs || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
    .slice(0, 3)
    .map(p => `- plan: ${p.file} · ${p.state.text}`)
}

/** What `/delegation plan <a sentence>` prints. */
export function planStart(slug: string, exists?: string): string[] {
  return [
    `plan file: .delegation/plans/${slug}.json${exists !== undefined ? ` (exists: ${exists})` : ''}`,
    'load the planning skill first',
    '1. Read the repo and any open epics that touch the same paths.',
    '2. Interview the person: the outcome, who it is for, what is out of scope, how they will know it worked, what must not break.',
    '3. Slice the work: features, then stories that each deliver something a user can see, then tasks.',
    '4. Write acceptance lines for the epic and each story, each naming its check.',
    '5. Set the order: which tasks wait for which.',
    '6. Record the decisions made and the questions still open.',
    '7. Write the plan file ("version": 2) and check it.',
    `check it: /delegation tree import .delegation/plans/${slug}.json --dry-run`,
  ]
}

/** What `/delegation plan` prints. */
export function planList(plans: readonly { file: string; state: PlanState; approvals?: readonly { key: string; approval: Approval }[] }[]): string[] {
  if (plans.length === 0) return ['plans: none (start one: /delegation plan <a sentence>)']
  const sorted = [...plans].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
  return [
    `plans (${sorted.length}):`,
    ...sorted.flatMap(p => [
      `  ${p.file} · ${p.state.text}`,
      ...(p.approvals ?? []).flatMap(a =>
        a.approval === 'changed since approval' ? [`  ${a.key}: changed since approval`] : a.approval === 'approval not recorded here' ? [`  ${a.key}: approval not recorded here · type /delegation plan approve .delegation/plans/${p.file} ${a.key}`] : [],
      ),
    ]),
  ]
}

export type PlanHold = { file: string; title: string }

/** MOD-629: the first unfiled task, bug or spike, in the files' order and then file order, whose paths overlap the scope and whose nearest feature (else epic) is not approved. */
export function planHold(plans: readonly { file: string; source: string }[], scope: readonly string[], approved: (n: TreeNode, file: string) => boolean): PlanHold | undefined {
  for (const { file, source } of plans) {
    const parsed = parseTreePlan(source)
    if ('errors' in parsed || parsed.plan.version !== 2) continue
    const found = holdIn(parsed.plan.items, [], scope, n => approved(n, file))
    if (found !== undefined) return { file, title: found }
  }
  return undefined
}

function holdIn(items: readonly TreeNode[], above: readonly TreeNode[], scope: readonly string[], approved: (n: TreeNode) => boolean): string | undefined {
  for (const n of items) {
    if ((n.type === 'task' || n.type === 'bug' || n.type === 'spike') && n.issue === undefined) {
      const owner = [...above].reverse().find(a => a.type === 'feature') ?? [...above].reverse().find(a => a.type === 'epic')
      if (owner !== undefined && n.paths.some(p => scopeOverlap(scope, [p]) !== undefined) && !approved(owner)) return n.title
    }
    const deeper = holdIn(n.children, [...above, n], scope, approved)
    if (deeper !== undefined) return deeper
  }
  return undefined
}

/** MOD-629: every issue number an item of the file carries, at any depth, closed or not, in file order. Text that is not JSON, or has no items array, gives []. */
export function filedIn(source: string): number[] {
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch {
    return []
  }
  const out: number[] = []
  const walk = (items: unknown): void => {
    if (!Array.isArray(items)) return
    for (const it of items) {
      if (typeof it !== 'object' || it === null) continue
      const o = it as { issue?: unknown; children?: unknown }
      if (typeof o.issue === 'number' && Number.isInteger(o.issue) && o.issue >= 1) out.push(o.issue)
      walk(o.children)
    }
  }
  walk((raw as { items?: unknown } | null)?.items)
  return out
}
