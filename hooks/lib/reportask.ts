// MOD-482: the stop-time report ask. A briefed background worker whose turn ends with no report line is asked for it
// once (where the repo file's `early` list names reportAsk) before that turn end is judged. Pure: no `$`, no module state.

import { extractReport } from './brief'
import { extractPause, saysWaiting } from './waitstate'
import { detectRateLimit } from './verify'

/** What a turn end gives the decision. The caller tests the rest (foreground, wrap-up delivered, closed reason, the switch). */
export type ReportAskInput = {
  briefed: boolean
  /** The attempt has a verdict. */
  judged: boolean
  /** This attempt was asked already. */
  asked: boolean
  /** The turn is held as a wait: an agent the worker started still runs. */
  holdsOwnRun: boolean
  /** The answer plus the hand-back, as the judge reads it. */
  text: string
  task: string
}

/** True only when the turn end has none of: a report line, a pause line that parses, waiting words, usage-limit words. */
export function shouldAskReport(i: ReportAskInput): boolean {
  if (!i.briefed || i.judged || i.asked || i.holdsOwnRun) return false
  if (typeof i.text !== 'string' || i.text.trim() === '') return false
  if (extractReport(i.text) !== undefined || extractPause(i.text, i.task) !== undefined) return false
  return !saysWaiting(i.text) && detectRateLimit(i.text) === undefined
}

/** The decision for a stored attempt record: not for one rebuilt from memory or the ledger (its `reportAsked` could not be kept). */
export function askSpawn(s: { task: string; attempt: number; verdictAttempt?: number; reportAsked?: number; fallback?: unknown }, text: string): boolean {
  return s.fallback === undefined && shouldAskReport({ briefed: true, judged: s.verdictAttempt === s.attempt, asked: s.reportAsked === s.attempt, holdsOwnRun: false, text, task: s.task })
}

/** Whether the judged turn end after the ask carries a report line or a pause line that parses. */
export const reportEndFollowed = (text: string, task: string): boolean => extractReport(text) !== undefined || extractPause(text, task) !== undefined

/** The message the worker gets, with the task id in the report marker. */
export function reportAskText(task: string): string {
  return `chassis-delegation: your reply has no report line, so your work cannot be checked yet. Do not redo any work. If the work is done, end your next reply with the report line exactly as the brief's last section gives it (it starts [[report v=1 task=${task}). If you are waiting on a command or a job you started, end with the pause line the brief gives instead. Write nothing after that line.`
}

/** The line the no-report verdict row gains when the worker was asked once and gave none. */
export const REPORT_ASKED_NOTE = 'note: the worker was asked once for its report line and gave none'

/** The ledger field a verdict row gains when the attempt was asked. */
export const askedField = (s: { reportAsked?: number; attempt: number }): { reportAsked?: true } => (s.reportAsked === s.attempt ? { reportAsked: true } : {})
