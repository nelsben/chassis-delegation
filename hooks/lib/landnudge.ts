// MOD-201: the land nudge. Two one-line leads for the brain, never for the person: a prompt that
// describes work and a turn that landed nothing, and a merge finish whose parent still has open
// tasks. Pure: no I/O; register.ts holds the state and draws the line (band.tsx).

const WORK = /\b(?:bug|broken|crash|regression|fails|failing|feature|idea|we need|we should|let['’]s add|add support|todo|follow-up)(?![\w-])/i
const MIN_LENGTH = 20

/** True for a person's prompt that describes a bug, feature or idea. Conservative: whole words only. */
export function describesWork(text: string): boolean {
  const t = text.trim()
  if (t.length < MIN_LENGTH) return false
  if (t.startsWith('/')) return false
  if (/#\d+/.test(t)) return false
  return WORK.test(t)
}

/** The line for the band. */
export function nudgeLine(kind: 'prompt'): string
export function nudgeLine(kind: 'parent', parent: { number: number; open: number }): string
export function nudgeLine(kind: 'prompt' | 'parent', parent?: { number: number; open: number }): string {
  // MOD-588: land shows the issue and files on the person's yes
  if (kind === 'prompt' || !parent) return "lead: propose landing this as an issue (land shows it; file on the person's yes) or say it is not work"
  return `lead: parent #${parent.number} has ${parent.open} open tasks; land the next or close it`
}

/** The first ancestor left open and its still-open count after `issue` merged (MOD-286: the direct parent, then `above` upward while each is closed by the finish); undefined when none is open or the read is missing. */
export function parentNudge(parent: number, issue: number, siblings: readonly { number: number; state: string }[] | undefined, above: readonly { number: number; siblings: readonly { number: number; state: string }[] }[] = []): { number: number; open: number } | undefined {
  if (!siblings) return undefined
  const chain = [{ number: parent, siblings }, ...above].slice(0, 4)
  const done = new Set<number>([issue])
  for (const a of chain) {
    const open = a.siblings.filter(s => !done.has(s.number) && s.state.toUpperCase() !== 'CLOSED').length
    if (open > 0) return { number: a.number, open }
    done.add(a.number)
  }
  return undefined
}

const DECISION = /(?<![\w-])(?:decided|decision|agreed|approved|go with|we will|instead of)(?![\w-])/i

/** MOD-624: true for a prompt that states a decision. No minimum length; an issue number does not rule it out. */
export function statesDecision(text: string): boolean {
  const t = text.trim()
  return !t.startsWith('/') && DECISION.test(t)
}

/** MOD-624: the prompt carries work or a decision. */
export const outcomeSignal = (text: string): boolean => describesWork(text) || statesDecision(text)

/** MOD-624: the line asking the main assistant to record an outcome. */
export function outcomeLine(focus?: number): string {
  if (focus === undefined) return 'lead: pick a focus epic (tree tool, focus: true) and record this there, or say it is not project work'
  return `lead: record this on #${focus} (decision, discovery or design) or say it is not project work`
}
