// MOD-632: the plan items a card's item waits on, read from the plan files. Pure: no I/O.
import { parseTreePlan, flatten, type TreeNode } from './landtree'

export type PlanWait = { key: string; title: string; issue?: number }
export type PlanWaits = { file: string; title: string; waits: PlanWait[]; notes: string[] }

const LEAVES = new Set(['task', 'bug', 'spike'])

/** The node paths from the top list to `target`, parents first, or undefined. */
function pathTo(items: readonly TreeNode[], target: TreeNode): TreeNode[] | undefined {
  for (const n of items) {
    if (n === target) return [n]
    const below = pathTo(n.children, target)
    if (below !== undefined) return [n, ...below]
  }
  return undefined
}

/** What the card for `issue` waits on: the first version 2 plan file, in the order given, holding an item with that issue. */
export function planWaits(plans: readonly { file: string; source: string }[], issue: number): PlanWaits | undefined {
  for (const { file, source } of plans) {
    const parsed = parseTreePlan(source)
    if (!('plan' in parsed) || parsed.plan.version !== 2) continue
    const all = flatten(parsed.plan.items)
    const item = all.find(n => n.issue === issue)
    if (item === undefined) continue
    const chain = pathTo(parsed.plan.items, item) ?? [item]
    const keys: string[] = []
    const add = (list: readonly string[] | undefined): void => {
      for (const k of list ?? []) if (!keys.includes(k)) keys.push(k)
    }
    add(item.after)
    if (LEAVES.has(item.type)) for (const up of chain.slice(0, -1).reverse()) if (up.type === 'story') add(up.after)
    const waits: PlanWait[] = []
    const notes: string[] = []
    for (const k of keys) {
      const hit = all.find(n => n.key === k)
      if (hit === undefined) continue
      let stands: TreeNode[]
      if (LEAVES.has(hit.type)) stands = [hit]
      else if (hit.type === 'story') stands = flatten(hit.children).filter(n => LEAVES.has(n.type))
      else {
        notes.push(`note: after "${k}" names a ${hit.type}; only stories, tasks, bugs and spikes order cards`)
        continue
      }
      for (const s of stands) {
        if (s === item) continue
        if (waits.some(w => (s.key !== undefined ? w.key === s.key : w.key === '' && w.title === s.title))) continue
        waits.push({ key: s.key ?? '', title: s.title, ...(s.issue !== undefined ? { issue: s.issue } : {}) })
      }
    }
    return { file, title: item.title, waits, notes }
  }
  return undefined
}
