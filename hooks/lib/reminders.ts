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

/** The ten reminders. */
export const REMINDERS: readonly ReminderEntry[] = [
  { name: 'driveWarn', audience: 'brain', limited: true, followed: 'the brain stops repeating or polling that command and takes the move the row names (a longer wait, a monitor, or a card) in its next calls' },
  { name: 'freshSession', audience: 'brain', limited: true, followed: 'not decided yet' },
  { name: 'brainEdit', audience: 'brain', limited: true, followed: 'the brain\'s next change to the repo is made by a card and not by its own edit' },
  { name: 'notesPrompt', audience: 'brain', limited: true, followed: 'a review note with a "For the mod owner" section is ingested after the row' },
  { name: 'readyFallback', audience: 'brain', limited: false, followed: 'the brain dispatches the queued task the line names' },
  { name: 'stall', audience: 'brain', limited: false, followed: 'the brain resumes, nudges or stops the stalled worker the row names' },
  { name: 'landNudge', audience: 'brain', limited: false, followed: 'the brain calls the land, land_plan or card tool after the prompt' },
  { name: 'parentNudge', audience: 'brain', limited: false, followed: 'the brain lands the parent\'s next task or closes the parent' },
  { name: 'advisorCue', audience: 'brain', limited: false, followed: 'not decided yet' },
  { name: 'spendWarn', audience: 'worker', limited: false, followed: 'the worker hands back at its next turn end' },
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
