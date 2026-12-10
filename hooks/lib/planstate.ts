// MOD-628: where a version 2 plan stands, read from its file each time. Pure: nothing is stored.
import { flatten, parseTreePlan } from './landtree'
import { planProblems, type RequiredChecks } from './plancheck'

export type PlanStateName = 'not checked' | 'check fails' | 'waits for approval' | 'approved, not filed' | 'filed'
/** `text` is the state as printed: the name, or `check fails (3)`. */
export type PlanState = { state: PlanStateName; problems: number; text: string }

const named = (state: PlanStateName, problems = 0): PlanState => ({ state, problems, text: state === 'check fails' ? `check fails (${problems})` : state })

/** The sentence's runs of letters and digits, lower-cased, the first eight, joined with hyphens; `plan` when there is none. */
export function planSlug(sentence: string): string {
  const words = (sentence.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8)
  return words.length === 0 ? 'plan' : words.join('-')
}

/** undefined: the file is not a version 2 plan file and is not listed. */
export function planState(source: string, checks: readonly string[], required: RequiredChecks, rules: 'strict' | 'loose'): PlanState | undefined {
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
export function planList(plans: readonly { file: string; state: PlanState }[]): string[] {
  if (plans.length === 0) return ['plans: none (start one: /delegation plan <a sentence>)']
  const sorted = [...plans].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
  return [`plans (${sorted.length}):`, ...sorted.map(p => `  ${p.file} · ${p.state.text}`)]
}
