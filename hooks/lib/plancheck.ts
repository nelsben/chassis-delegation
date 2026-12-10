// MOD-626: the plan check of a version 2 plan file. Pure: the problems, the build order and the printed block. No I/O.
import { flatten, type TreeNode, type TreePlan } from './landtree'
import { hedgeWord } from './dispatch'

export type PlanProblem = { at: string; title?: string; text: string }
/** The checks a set of paths requires. Nothing supplies one yet: the caller passes () => []. */
export type RequiredChecks = (paths: readonly string[]) => readonly { check: string; path: string }[]

const BUILD_TYPES: ReadonlySet<string> = new Set(['task', 'bug', 'spike'])

/** The loops among the keyed items: each as the keys from its first member, ending with that key again, keyed by the first member. */
function loops(all: readonly TreeNode[]): Map<TreeNode, string[]> {
  const byKey = new Map<string, TreeNode>()
  for (const n of all) if (n.key !== undefined) byKey.set(n.key, n)
  const next = (n: TreeNode): TreeNode[] => (n.after ?? []).flatMap(k => byKey.get(k) ?? [])
  const out = new Map<TreeNode, string[]>()
  const named = new Set<TreeNode>()
  for (const start of all) {
    if (start.key === undefined || named.has(start)) continue
    const seen = new Set<TreeNode>()
    const walk = (n: TreeNode, trail: TreeNode[]): TreeNode[] | undefined => {
      for (const m of next(n)) {
        if (m === start) return [...trail, n]
        if (seen.has(m)) continue
        seen.add(m)
        const r = walk(m, [...trail, n])
        if (r) return r
      }
      return undefined
    }
    const members = walk(start, [])
    if (!members) continue
    for (const m of members) named.add(m)
    out.set(start, [...members.map(m => m.key as string), start.key])
  }
  return out
}

/** The problems that keep a version 2 plan from being built from, in a fixed order. Pure. */
export function planProblems(plan: TreePlan, checks: readonly string[], required: RequiredChecks): PlanProblem[] {
  const all = flatten(plan.items)
  const keys = new Set(all.flatMap(n => (n.key !== undefined ? [n.key] : [])))
  const loopOf = loops(all)
  const out: PlanProblem[] = []
  for (const n of all) {
    const add = (text: string): void => void out.push({ at: n.at, title: n.title, text })
    if (n.type === 'epic') {
      if (n.outcome === undefined) add('an epic needs an outcome')
      if (n.acceptance === undefined || n.acceptance.length === 0) add('an epic needs at least one acceptance line')
    }
    if (n.type === 'story' && (n.acceptance === undefined || n.acceptance.length === 0)) add('a story needs at least one acceptance line')
    for (const [i, a] of (n.acceptance ?? []).entries()) {
      if (!checks.includes(a.check)) add(`acceptance line ${i + 1} names the check "${a.check}", which this repo does not have (it has: ${checks.join(', ')})`)
      const w = hedgeWord(a.line)
      if (w !== undefined) add(`acceptance line ${i + 1} says "${w}": name the outcome`)
    }
    if (n.type === 'task' || n.type === 'bug') {
      for (const r of required(n.paths)) if (!(n.checks ?? []).includes(r.check)) add(`needs the check "${r.check}" for ${r.path}`)
    }
    for (const k of n.after ?? []) if (!keys.has(k)) add(`after names "${k}", which is no item's key`)
    const loop = loopOf.get(n)
    if (loop) add(`the order loops: ${loop.join(', ')}`)
  }
  for (const [i, q] of (plan.openQuestions ?? []).entries()) if (q.blocks) out.push({ at: `open_questions[${i}]`, text: `an open question blocks filing: ${q.text}` })
  return out
}

/** The plan's tasks, bugs and spikes in the order they can be built: each after what it waits on, otherwise in file order. Pure. */
export function planOrder(plan: TreePlan): TreeNode[] {
  const all = flatten(plan.items)
  const parent = new Map<TreeNode, TreeNode>()
  for (const n of all) for (const c of n.children) parent.set(c, n)
  const byKey = new Map<string, TreeNode>()
  for (const n of all) if (n.key !== undefined) byKey.set(n.key, n)
  const buildable = (n: TreeNode): boolean => BUILD_TYPES.has(n.type)
  const waits = (n: TreeNode): TreeNode[] => {
    const set = new Set<TreeNode>()
    for (let a: TreeNode | undefined = n; a; a = parent.get(a)) {
      for (const k of a.after ?? []) {
        const t = byKey.get(k)
        if (!t) continue
        for (const m of buildable(t) ? [t] : flatten(t.children).filter(buildable)) if (m !== n) set.add(m)
      }
    }
    return all.filter(m => set.has(m))
  }
  const listed = new Set<TreeNode>()
  const walking = new Set<TreeNode>()
  const out: TreeNode[] = []
  const visit = (n: TreeNode): void => {
    if (listed.has(n) || walking.has(n)) return
    walking.add(n)
    for (const m of waits(n)) visit(m)
    walking.delete(n)
    listed.add(n)
    out.push(n)
  }
  for (const n of all) if (buildable(n)) visit(n)
  return out
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

/** The block the dry run prints for a version 2 plan. Pure. */
export function planCheckLines(plan: TreePlan, problems: readonly PlanProblem[], rules: 'strict' | 'loose'): string[] {
  const out = [`plan check (${rules})`, 'acceptance:']
  const acc = flatten(plan.items).flatMap(n => (n.acceptance ?? []).map(a => `  ${n.key ?? n.title}: ${a.line} [${a.check}]`))
  out.push(...(acc.length > 0 ? acc : ['  none']), 'order:')
  const order = planOrder(plan)
  out.push(...(order.length > 0 ? order.map((n, i) => `  ${i + 1}. ${n.key !== undefined ? `${n.key}  ${n.title}` : n.title}${n.after !== undefined ? ` (after ${n.after.join(', ')})` : ''}`) : ['  none']))
  if (problems.length === 0) out.push('problems: none')
  else {
    out.push(`problems (${problems.length}):`)
    for (const p of problems) out.push(`  ${rules === 'strict' ? 'refused' : 'warning'}: ${p.at}${p.title !== undefined ? ` "${p.title}"` : ''}: ${p.text}`)
  }
  out.push(problems.length === 0 ? 'result: passes' : rules === 'loose' ? `result: passes with ${plural(problems.length, 'warning')}` : `result: fails (${plural(problems.length, 'problem')})`)
  return out
}
