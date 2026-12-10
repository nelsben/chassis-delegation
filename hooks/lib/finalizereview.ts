// MOD-609: the review-closing code: finalizeReview, with proposeLesson, the helper only it calls.
// The helpers that stay in hooks/register.ts (they read or write that file's own state, or are shared with other code)
// come in as one parameter, `d`, built there bound to the engine interface for each call; `d.cfg()` reads the live config
// (it is reassigned during a session, so it is never copied). Each function takes the engine interface as a parameter and
// passes it on; none stores it and this file holds no module state, so it imports nothing from hooks/register.ts.
import { storeGet, readText, now, debug } from './hosthelp'
import { K, OWED_KINDS } from './regconst'
import type { Host, Config, SpawnRecord, Measured, RecentRow, TaskRef } from './regtypes'
import type { DelegationVerdict } from '../types'
import type { AdvisorCue } from './advisor'
import type { AttemptRecord, Lane } from './attempts'
import { attemptsFor, patchReview, taskLabel } from './attempts'
import type { Spend } from './cost'
import { round4 } from './cost'
import type { FrictionEvent } from './cleanstop'
import type { LedgerRow } from './storeloss'
import { lessonsPath } from './dispatch'
import { checkProposal, parseLessonBlock, pendingHeader, pendingLine, pendingNumbered, pendingPathOf } from './lessons'
import { reviewLine, shortNext, type Rendered } from './quiet'
import { ledgerLines, misreportedRows, parseReviewBlock, refutedRows, rowCounts, reviewAdvice, reviewClause, reviewVerdictLine, shownRefuted } from './review'

/** The helpers of hooks/register.ts that the review-closing code calls and that must stay there; each is already bound to the engine interface. */
export type FinalizeDeps = {
  sessionUsd: () => Promise<number | undefined>
  workerCost: (agentId: string, attempt: number) => Promise<Spend | undefined>
  loadAttempts: (ref: TaskRef) => Promise<AttemptRecord[]>
  saveAttempts: (ref: TaskRef, records: readonly AttemptRecord[]) => Promise<void>
  spawnByAgent: (agentId: string | undefined) => Promise<SpawnRecord | undefined>
  raiseAdvisorCue: (cue: AdvisorCue, spawn: { task: string; subtask: string; attempt: number }) => Promise<string>
  owedUnlessRetired: (spawn: SpawnRecord, owed: string | undefined) => Promise<string | undefined>
  noteRecent: (entry: RecentRow) => Promise<void>
  noteFriction: (ev: FrictionEvent) => Promise<unknown>
  appendLedger: (row: Record<string, unknown>) => Promise<unknown>
  setLastVerdict: (v: DelegationVerdict) => Promise<void>
  sessionIdOf: () => Promise<string>
  storeSet: (key: string, value: unknown) => Promise<void>
  ledgerOf: () => Promise<{ text: string; rows: LedgerRow[] }>
  laneOf: (s: { replay?: boolean; base?: string }) => Lane | undefined
  glyphOf: (alias: string | undefined) => string
  hasVerdictText: (s: SpawnRecord) => boolean
  renderedOf: (s: SpawnRecord) => Rendered
  /** The live config, read at the moment of the call. */
  cfg: () => Config
}

/** MOD-453: a reviewer's lesson block, checked in code and held as a pending line. Returns the review row's note line; any failure is a debug line only. */
export async function proposeLesson($: Host, d: FinalizeDeps, spawn: SpawnRecord, text: string): Promise<string | undefined> {
  try {
    const block = parseLessonBlock(text, spawn.task)
    const at = { kind: 'lesson', task: spawn.task, subtask: spawn.subtask, attempt: spawn.attempt, sessionId: await d.sessionIdOf() }
    if (block?.kind !== 'proposal') {
      await d.appendLedger({ ...at, lesson: block ? 'none' : 'absent' })
      return undefined
    }
    const check = checkProposal(block, (await d.ledgerOf()).rows, spawn.task)
    if (check.kind !== 'ok') {
      await d.appendLedger({ ...at, lesson: check.kind === 'noted' ? 'noted' : 'refused', cls: block.cls, cites: block.cites, ...(check.kind === 'refused' ? { reason: check.reason } : {}) })
      return undefined
    }
    const brief = spawn.briefPath ? await readText($, spawn.briefPath) : undefined
    const domain = /^Domain: ([A-Za-z0-9_-]+)\.$/m.exec(brief ?? '')?.[1] ?? ''
    if (!/^[A-Za-z0-9_-]+$/.test(domain)) {
      await d.appendLedger({ ...at, lesson: 'refused', cls: block.cls, cites: block.cites, reason: 'no Domain line in the brief' })
      return undefined
    }
    const pendingAt = pendingPathOf(lessonsPath(await $.session.root(), d.cfg().cardDir, domain))
    const prev = await readText($, pendingAt)
    const date = new Date(await now($)).toISOString().slice(0, 10)
    const body = `${prev === undefined ? `${pendingHeader(domain)}\n` : prev === '' || prev.endsWith('\n') ? prev : `${prev}\n`}${pendingLine(date, block, spawn.task)}\n`
    await $.fs.write(pendingAt, body)
    const n = pendingNumbered(body).length
    await d.appendLedger({ ...at, lesson: 'pending', cls: block.cls, cites: block.cites })
    return `note: lesson proposed: ${pendingAt} line ${n}; /delegation lesson ${domain} --approve ${n} or --reject ${n}`
  } catch (err) {
    debug($, `lesson proposal not recorded: ${String(err).slice(0, 120)}`)
    return undefined
  }
}

/**
 * MOD-21: a reviewer's hand-back. The `[[review]]` block is read (the last well-formed one): nothing refuted, or no
 * usable block, is next=accept (the review never blocks on its own failure); refuted rows are quoted as the resume the
 * worker is owed. The reviewer's attempt keeps the counts; so do the row and the ledger line. The worker's own record
 * and budget are untouched here: a resume that follows is the worker's next attempt, and the main assistant sends it.
 */
export async function finalizeReview($: Host, d: FinalizeDeps, spawn: SpawnRecord, text: string, measured: Measured): Promise<Rendered> {
  if (spawn.verdictAttempt === spawn.attempt && d.hasVerdictText(spawn)) return d.renderedOf(spawn)
  const stored = await storeGet<SpawnRecord>($, K.spawn(spawn.key))
  if (stored && stored.verdictAttempt === stored.attempt && d.hasVerdictText(stored)) return d.renderedOf(stored)
  const label = taskLabel(spawn.task, spawn.subtask)
  const lane = d.laneOf(spawn)
  const t = await now($)
  const own = spawn.agentId ? await d.workerCost(spawn.agentId, spawn.attempt) : undefined
  const usdNow = own && own.usd !== null ? undefined : await d.sessionUsd()
  const usdApprox = !(own && own.usd !== null) && usdNow !== undefined && spawn.usdAtStart !== undefined
  const usd = own && own.usd !== null ? round4(own.usd) : usdNow !== undefined && spawn.usdAtStart !== undefined ? round4(usdNow - spawn.usdAtStart) : undefined
  const model = measured.model ?? spawn.resolvedModel

  const blockCounts = parseReviewBlock(text, spawn.task)
  // MOD-622: no usable review line but a refuted row: the rows are the review
  const counts = blockCounts ?? rowCounts(text, spawn.task)
  const fromRows = !blockCounts && counts !== undefined
  const rows = counts && counts.refuted > 0 ? refutedRows(text) : []
  const shown = shownRefuted(counts, rows, text)
  // MOD-415: misreported rows are read whatever the count says; the block's count wins, else the rows read; shown on accept too
  const misRows = counts ? misreportedRows(text) : []
  const misCount = counts ? (counts.misreported ?? misRows.length) : 0
  const tally = counts && misCount > 0 ? { ...counts, misreported: misCount } : counts
  const before = await d.loadAttempts(spawn)
  const worker = spawn.review?.worker ? await d.spawnByAgent(spawn.review.worker) : undefined
  const advice = reviewAdvice({ counts, refuted: rows, ...(worker?.agentId ? { agentId: worker.agentId } : {}), attempts: attemptsFor(before, spawn.subtask, lane).length, budget: spawn.budget, label })

  const records = patchReview(before, spawn.key, {
    verdict: 'reviewed',
    verdictAt: t,
    ...(counts ? { review: { confirmed: counts.confirmed, refuted: counts.refuted, unverifiable: counts.unverifiable, ...(misCount > 0 ? { misreported: misCount } : {}) } } : {}),
    ...(usd !== undefined ? { usd } : {}),
    ...(usd !== undefined && usdApprox ? { usdApprox: true as const } : {}),
    ...(measured.tokens !== undefined ? { tokens: measured.tokens } : {}),
    ...(model !== undefined ? { resolvedModel: model } : {}),
    // MOD-424: what the review refuted and the sha it read, for the re-check of the next review
    ...(rows.length > 0 ? { refutedLines: ledgerLines(rows) } : {}),
    ...(spawn.review?.sha ? { reviewedSha: spawn.review.sha } : {}),
  })
  await d.saveAttempts(spawn, records)
  const judged = records.find(r => r.kind === 'review' && r.toolUseId === spawn.key)

  const next = advice.next
  if (advice.kind === 'resume' && worker) {
    // the worker's next message is its resume: a message after a failing verdict is the one the session.send hook records; a review refute always goes to the main assistant
    await d.storeSet(K.spawn(worker.key), { ...worker, lastFailed: true })
  }

  // MOD-367: a review that refutes a claim raises the advisor cue, the last line the brain reads for it
  const cueLine = counts && counts.refuted > 0 ? await d.raiseAdvisorCue('review', spawn) : ''
  // MOD-453: a second or later attempt that passed may propose a lesson (lessonProposals on); its note shows on the review row
  const lessonNote = counts && counts.refuted === 0 && spawn.attempt >= 2 && d.cfg().lessonProposals === 'on' ? await proposeLesson($, d, spawn, text) : undefined
  const underRow = [...shown, ...misRows, ...(lessonNote ? [lessonNote] : []), ...(fromRows ? ["no review line: the counts are read from the reviewer's rows"] : [])]
  const cueShown = cueLine !== '' ? [...underRow, cueLine] : underRow
  // MOD-424: a re-check says so on its clause and its quiet row
  const rechecked = spawn.review?.recheck !== undefined
  const long = [reviewVerdictLine({ task: label, attempt: spawn.attempt, budget: spawn.budget, counts: tally, usd, usdApprox, model, next }), reviewClause(tally, rechecked), ...cueShown].join('\n')
  const quiet = reviewLine({ task: label, attempt: spawn.attempt, budget: spawn.budget, alias: spawn.alias, glyph: d.glyphOf(spawn.alias), ...(usd !== undefined ? { usd, usdApprox } : {}), counts: tally, ...(rechecked ? { recheck: true } : {}), next })
  const line = [quiet, ...cueShown].join('\n')
  const latest = (await storeGet<SpawnRecord>($, K.spawn(spawn.key))) ?? spawn
  const { verdictSpawn: _vsp, ...latestNoSpawn } = latest
  await d.storeSet(K.spawn(spawn.key), { ...latestNoSpawn, verdictAttempt: spawn.attempt, lastFailed: false, verdictBlock: long, verdictLine: line })
  await d.setLastVerdict({ task: label, attempt: spawn.attempt, verdict: 'reviewed', next, at: t, text: long })
  const owed = await d.owedUnlessRetired(spawn, OWED_KINDS.includes(advice.kind) ? `${label}: ${shortNext(next)}` : undefined)
  await d.noteRecent({ task: label, attempt: spawn.attempt, verdict: 'reviewed', line: quiet, at: t, ...(owed ? { owed } : {}) })
  if (counts && counts.refuted > 0) void d.noteFriction({ kind: 'refuted', detail: quiet, at: t })
  await d.appendLedger({ ...(judged ?? { task: spawn.task, subtask: spawn.subtask, attempt: spawn.attempt, kind: 'review', ...(counts ? { review: { confirmed: counts.confirmed, refuted: counts.refuted, unverifiable: counts.unverifiable, ...(misCount > 0 ? { misreported: misCount } : {}) } } : {}) }), ...(spawn.review?.workerTier ? { workerTier: spawn.review.workerTier } : {}), ...(spawn.review?.handback ? { handback: spawn.review.handback } : {}), ...(spawn.review?.recheck !== undefined ? { recheck: spawn.review.recheck } : {}), ...(shown.length > 0 ? { refutedLines: ledgerLines(shown) } : {}), ...(misRows.length > 0 ? { misreportedLines: ledgerLines(misRows) } : {}), verdict: 'reviewed', next: shortNext(next), sessionId: await d.sessionIdOf() })
  return { full: long, line }
}
