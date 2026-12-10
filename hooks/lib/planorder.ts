// MOD-632: the plan items a card's item waits on, read from the plan files. Pure: no I/O.
import { parseTreePlan, flatten, orderError, type TreeNode } from './landtree'
import { contained } from './scopetree'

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

export type PlanParent = { kind: 'file'; file: string; idx: number[]; owner: TreeNode; parent: TreeNode } | { kind: 'refuse'; line: string }

const CHILD_TYPES = new Set(['story', 'task', 'bug', 'spike'])

/** MOD-633: the plan item a new issue hangs under, when its owner is approved: `file` to file it without confirm, `refuse` when a path sits outside the owner's paths, undefined for every other case. */
export function planParent(plans: readonly { file: string; source: string }[], parent: number, type: string, paths: readonly string[], approved: (n: TreeNode, file: string) => boolean): PlanParent | undefined {
  for (const { file, source } of plans) {
    const parsed = parseTreePlan(source)
    if (!('plan' in parsed) || parsed.plan.version !== 2) continue
    const item = flatten(parsed.plan.items).find(n => n.issue === parent)
    if (item === undefined) continue
    const chain = pathTo(parsed.plan.items, item) ?? [item]
    const owner = [...chain].reverse().find(n => n.type === 'feature') ?? [...chain].reverse().find(n => n.type === 'epic')
    if (owner === undefined || !approved(owner, file)) return undefined
    if (!CHILD_TYPES.has(type) || orderError(item.type, type) !== undefined) return undefined
    if (owner.paths.length > 0) {
      const out = paths.find(p => !contained(p, owner.paths))
      if (out !== undefined) {
        const num = owner.issue !== undefined ? ` (#${owner.issue})` : ''
        const key = owner.key !== undefined ? ` ${owner.key}` : ''
        return { kind: 'refuse', line: `land refused: ${out} sits outside the approved ${owner.type} "${owner.title}"${num} in ${file}; widen its paths and ask the owner to approve it again (/delegation plan approve ${file}${key})` }
      }
    }
    return { kind: 'file', file, idx: item.idx, owner, parent: item }
  }
  return undefined
}

/** MOD-633: appends `child` to the children of the item at the index path in the parsed (raw) file, making the list when it is missing. */
export function addChildAt(raw: unknown, idx: readonly number[], child: Record<string, unknown>): boolean {
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
  let list = (raw as { items?: unknown } | null)?.items
  let node: Record<string, unknown> | undefined
  for (const i of idx) {
    if (!Array.isArray(list) || !isObj(list[i])) return false
    node = list[i] as Record<string, unknown>
    list = node.children
  }
  if (!node) return false
  if (!Array.isArray(node.children)) node.children = []
  ;(node.children as unknown[]).push(child)
  return true
}
