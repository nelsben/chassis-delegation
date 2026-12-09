// MOD-590: how a worker's turn ended, from the turn-end event's `isAborted` and `reason`. Pure: no `$`, no module state.
// A turn stopped from outside (interrupted) is a labelled pause, not a silent hand-back: it is not asked for its report
// and not held as a wait. The words of the rows live here so hooks/register.ts holds calls only.
import { extractReport } from './brief'
import { detectRateLimit } from './verify'

export type Ended = 'aborted' | 'error' | 'refusal'

/** The turn-end event's two fields; an engine that sends neither gives undefined. */
export function endedOf(e: { isAborted?: unknown; reason?: unknown }): Ended | undefined {
  if (e.isAborted === true || e.reason === 'aborted') return 'aborted'
  if (e.reason === 'error') return 'error'
  if (e.reason === 'refusal') return 'refusal'
  return undefined
}

export const INTERRUPT_REASON = 'stopped from outside (interrupted)'
export const INTERRUPT_NEXT = 'ask the person'
export const interruptCapNext = (agentId: string): string => `ask the person before resuming agent=${agentId}`

/** The note a judged row gains for a turn end that said how it ended. */
export const endedNote = (ended: Ended): string =>
  ended === 'aborted'
    ? 'note: the turn was stopped from outside (interrupted); the mod cannot tell by whom'
    : ended === 'error'
      ? 'note: the turn ended on an error (an API failure or the context limit)'
      : 'note: the turn ended on a refusal'

/** The short row of an interrupt's pause. */
export const interruptQuiet = (p: { task: string; attempt: string; n: number; cap: number }): string =>
  `chassis-delegation: ${p.task} attempt ${p.attempt} paused (${p.n}/${p.cap - 1}) · next=${INTERRUPT_NEXT} — ${INTERRUPT_REASON}`

/** The spawn record's `pausedAs` for an interrupt's pause: no text key can equal it, so the next turn end reopens the attempt. */
export const interruptKey = (n: number): string => `interrupt:${n}`

/** An interrupted turn, before the host-stop test: aborted, no report line, no usage-limit words. The caller tests briefed, foreground, wrap-up, open attempt and host stop. */
export const interruptedText = (ended: Ended | undefined, text: string): boolean => ended === 'aborted' && extractReport(text) === undefined && detectRateLimit(text) === undefined
