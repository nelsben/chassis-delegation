// MOD-527: the reminders. A reminder is a message the mod sends unasked that asks the main assistant (the brain) or a
// worker to do something. This file is the list of them, the raised ledger row, and the one-per-turn limit for the
// four that are appended as rows of their own. Pure: no `$`, no module state. A later card that adds a reminder adds a name here.

export type ReminderAudience = 'brain' | 'worker'

export type ReminderEntry = {
  name: string
  audience: ReminderAudience
  /** True for the four reminders under the one-per-turn limit. */
  limited: boolean
  /** What "acted on" means for this reminder (read by the cards that count outcomes). */
  followed: string
}

/** The twelve reminders. */
export const REMINDERS: readonly ReminderEntry[] = [
  { name: 'driveWarn', audience: 'brain', limited: true, followed: 'the span ends (the end of the first turn of the main assistant that starts after the raise) and the warned command was not run again; run again inside the span is not followed' },
  { name: 'freshSession', audience: 'brain', limited: true, followed: 'not decided yet' },
  { name: 'brainEdit', audience: 'brain', limited: true, followed: 'the span ends and the brain made no further edit of a source file; another call the delegate-only decision marks as a brain edit inside the span is not followed' },
  { name: 'notesPrompt', audience: 'brain', limited: true, followed: '/delegation debrief ingest writes a findings file while the raise is waiting; the notes prompt raised again in the same session while the earlier raise is still waiting is not followed' },
  { name: 'readyFallback', audience: 'brain', limited: false, followed: 'a spawn row for the task the line names is written before the first turn of the main assistant that starts after the raise' },
  { name: 'stall', audience: 'brain', limited: false, followed: 'inside the span the brain sends that worker a message (a SendMessage call) or stops it (a stop-task call naming its agent id); not followed when the turn that counts ends with neither and the worker\'s wait state still says stalled; a worker that hands back first drops the raise with no row' },
  { name: 'landNudge', audience: 'brain', limited: false, followed: 'the lead line is cleared by a land, land_plan or card tool call before the person\'s next prompt arrives' },
  { name: 'parentNudge', audience: 'brain', limited: false, followed: 'the parent line is cleared by a land, land_plan or card tool call before the person\'s next prompt arrives' },
  { name: 'recordOutcome', audience: 'brain', limited: false, followed: 'in the first turn of the main assistant that starts after the raise, a land, land_plan, tree_import or card tool call; that turn ending without one is not followed. The mod cannot see a correct "it is not project work", so that also counts as not followed and the rate is a floor' },
  { name: 'advisorCue', audience: 'brain', limited: false, followed: 'not decided yet' },
  { name: 'spendWarn', audience: 'worker', limited: false, followed: 'a turn of the worker ends with a report line for the warned attempt, before the over-spend verdict is written for it' },
  { name: 'reportAsk', audience: 'worker', limited: false, followed: "the worker's next judged turn end for that attempt carries a report line or a pause line" },
]

/** The turn mark: the one limited reminder shown in the main assistant's turn so far, if any. */
export type TurnMark = { shown?: string }

/** The mark of a turn that has shown nothing: what a new turn of the main assistant starts with. */
export function clearedTurnMark(): TurnMark {
  return {}
}

/** Show or hold `name` against the turn mark; a held reminder leaves the mark as it was, a reminder that is not limited never changes it. */
export function reminderTurn(mark: TurnMark, name: string): { show: boolean; mark: TurnMark } {
  if (!REMINDERS.some(r => r.name === name && r.limited)) return { show: true, mark }
  if (mark.shown !== undefined) return { show: false, mark }
  return { show: true, mark: { shown: name } }
}

/** An id that joins a raised row to a later outcome row: unique in a session by the clock reading and a counter the caller keeps. */
export function reminderRid(name: string, at: number, seq: number): string {
  return `${name}-${at.toString(36)}-${seq}`
}

/** The raised row: one is written each time a reminder is shown. The worker fields are present only when given. */
export function raisedRow(i: { name: string; rid: string; at: number; sessionId: string; task?: string; subtask?: string; attempt?: number; agentId?: string }): Record<string, unknown> {
  const audience = REMINDERS.find(r => r.name === i.name)?.audience ?? 'brain'
  return {
    kind: 'reminder',
    event: 'raised',
    name: i.name,
    rid: i.rid,
    audience,
    at: i.at,
    sessionId: i.sessionId,
    ...(i.task !== undefined ? { task: i.task } : {}),
    ...(i.subtask !== undefined ? { subtask: i.subtask } : {}),
    ...(i.attempt !== undefined ? { attempt: i.attempt } : {}),
    ...(i.agentId !== undefined ? { agentId: i.agentId } : {}),
  }
}

// ---- MOD-529: the outcome of four reminders -------------------------------------------------------------
/** A raise of a reminder whose outcome the mod sees, waiting for it. `counting`: a turn of the main assistant has started since the raise (the turn that counts). `key`: the warned command's key (drive warning only). */
export type WaitingRaise = { name: string; rid: string; task?: string; subtask?: string; attempt?: number; agentId?: string; key?: string; counting?: true }

/** What the mod sees that can settle a waiting raise. */
export type OutcomeEvent =
  | { on: 'prompt' } // the person's own prompt
  | { on: 'tool'; tool: 'land' | 'land_plan' | 'card' | 'dispatch' | 'verdict' | 'merge' }
  | { on: 'lineSet'; name: string } // a lead line set again (or set to none): its older raise is dropped
  | { on: 'report'; agentId: string; attempt?: number } // a worker's turn ended with a report line
  | { on: 'overSpend'; task: string; subtask?: string; attempt: number }
  | { on: 'spawn'; task: string } // a spawn row was written
  | { on: 'turnStart' } // a turn of the main assistant started
  | { on: 'turnEnd'; stalled?: readonly string[] } // a turn of the main assistant ended; `stalled`: the workers whose wait state still says stalled
  | { on: 'bash'; key: string } // a Bash call of the main assistant (its commandKey)
  | { on: 'edit' } // a call the delegate-only decision marks as a brain edit
  | { on: 'reach'; agentId: string } // the brain sent that worker a message or stopped it
  | { on: 'handback'; agentId: string } // that worker handed back
  | { on: 'ingest' } // /delegation debrief ingest wrote a findings file
  | { on: 'raise'; name: string } // a reminder was raised again
  | { on: 'reportEnd'; agentId: string; attempt?: number; followed: boolean } // MOD-482: a worker's judged turn end after the report ask; `followed`: it carries a report line or a pause line that parses

export type Outcome = { name: string; rid: string; followed: boolean }

/** The most raises held waiting; past it the oldest is dropped with no row. */
export const WAITING_MAX = 200

const OUTCOME_NAMES = ['landNudge', 'parentNudge', 'recordOutcome', 'spendWarn', 'readyFallback', 'driveWarn', 'brainEdit', 'stall', 'notesPrompt', 'reportAsk']
/** The names whose turn that counts starts with the first turn of the main assistant after the raise. */
const COUNTING_NAMES = ['readyFallback', 'driveWarn', 'brainEdit', 'stall', 'notesPrompt', 'recordOutcome']

/** Add a raise to the waiting list (none for a reminder with no outcome); a lead line set again drops its older raise; past the cap the oldest goes. */
export function waitFor(list: readonly WaitingRaise[], raise: WaitingRaise): WaitingRaise[] {
  if (!OUTCOME_NAMES.includes(raise.name)) return [...list]
  const lead = raise.name === 'landNudge' || raise.name === 'parentNudge' || raise.name === 'recordOutcome'
  return [...list.filter(w => !(lead && w.name === raise.name)), raise].slice(-WAITING_MAX)
}

/** Which waiting raises `ev` settles, and how. A settled or dropped raise leaves the list, so a second event for it writes nothing. */
export function settle(list: readonly WaitingRaise[], ev: OutcomeEvent): { waiting: WaitingRaise[]; outcomes: Outcome[] } {
  const waiting: WaitingRaise[] = []
  const outcomes: Outcome[] = []
  for (const w of list) {
    const verdict = settles(w, ev)
    if (verdict === undefined) waiting.push(ev.on === 'turnStart' && COUNTING_NAMES.includes(w.name) ? { ...w, counting: true } : w)
    else if (verdict !== 'drop') outcomes.push({ name: w.name, rid: w.rid, followed: verdict })
  }
  return { waiting, outcomes }
}

function settles(w: WaitingRaise, ev: OutcomeEvent): boolean | 'drop' | undefined {
  const lead = w.name === 'landNudge' || w.name === 'parentNudge'
  if (w.name === 'recordOutcome') {
    if (ev.on === 'tool') return ev.tool === 'land' || ev.tool === 'land_plan' || ev.tool === 'card' ? true : undefined
    if (ev.on === 'turnEnd') return w.counting ? false : undefined
    return undefined
  }
  switch (ev.on) {
    case 'prompt':
      return lead ? false : undefined
    case 'tool':
      if (!lead) return undefined
      if (ev.tool === 'land' || ev.tool === 'land_plan' || ev.tool === 'card') return true
      // a dispatch, verdict or merge call is other work: the lead line goes and the raise is dropped; the parent line stays for a verdict or merge
      return w.name === 'landNudge' || ev.tool === 'dispatch' ? 'drop' : undefined
    case 'lineSet':
      return w.name === ev.name ? 'drop' : undefined
    case 'report':
      return w.name === 'spendWarn' && w.agentId === ev.agentId && (ev.attempt === undefined || w.attempt === ev.attempt) ? true : undefined
    case 'overSpend':
      return w.name === 'spendWarn' && w.task === ev.task && w.attempt === ev.attempt && (ev.subtask === undefined || w.subtask === ev.subtask) ? false : undefined
    case 'spawn':
      return w.name === 'readyFallback' && w.task === ev.task ? true : undefined
    case 'turnEnd':
      if (!w.counting) return undefined
      if (w.name === 'readyFallback') return false
      if (w.name === 'driveWarn' || w.name === 'brainEdit') return true
      // a stalled worker no longer stalled at the turn's end (gone by another road): no row
      return w.name === 'stall' ? (ev.stalled?.includes(w.agentId ?? '') ? false : 'drop') : undefined
    case 'bash':
      return w.name === 'driveWarn' && w.key === ev.key ? false : undefined
    case 'edit':
      return w.name === 'brainEdit' ? false : undefined
    case 'reach':
      return w.name === 'stall' && w.agentId === ev.agentId ? true : undefined
    case 'handback':
      return w.name === 'stall' && w.agentId === ev.agentId ? 'drop' : undefined
    case 'ingest':
      return w.name === 'notesPrompt' ? true : undefined
    case 'raise':
      return w.name === 'notesPrompt' && ev.name === 'notesPrompt' ? false : undefined
    case 'reportEnd':
      return w.name === 'reportAsk' && w.agentId === ev.agentId && (ev.attempt === undefined || w.attempt === ev.attempt) ? ev.followed : undefined
    default:
      return undefined
  }
}

/** The outcome row, joined to its raised row by `rid`. */
export function outcomeRow(i: { name: string; rid: string; followed: boolean; at: number; sessionId: string }): Record<string, unknown> {
  return { kind: 'reminder', event: 'outcome', name: i.name, rid: i.rid, followed: i.followed, at: i.at, sessionId: i.sessionId }
}
