// MOD-543: the step a running worker shows, and the counts of what the tool-call hook saw of its run. Pure: no `$`, no module state.

import { parseHeader } from './brief'
import { inTempFolder, WRITE_TOOLS } from './brain'
import { donePaths } from './card'
import { runsEngineSuite } from './gates'
import { normalizePath } from './norepo'

/** The worker's step record: the folder it works in, its red test file, the newest mark, and the counts. */
export type StepRecord = {
  dir: string
  red?: string
  step: string
  redDone: boolean
  built: boolean
  calls: number
  reads: number
  writes: number
  shell: number
  gateRuns: number
  commits: number
  outside: number
  /** MOD-570: how many background starts the worker made this attempt; absent at zero. */
  background?: number
  partial?: true
}

/** One call the hook saw: the paths it wrote, its command, whether it ran a gate, whether it committed and did not fail, and how many outside targets its scan listed. */
export type StepCall = { tool: string; paths: readonly string[]; command: string; gate: boolean; commit: boolean; outside: number; background?: boolean }

export type Seen = { calls: number; reads: number; writes: number; shell: number; gateRuns: number; commits: number; outside: number; background?: number; partial?: true }

/** The red test file a brief names: the first path of its `red_test` joined to `dir`; none for `none`, no path or no brief. */
function redTestOf(text: string | undefined, dir: string): string | undefined {
  const red = text === undefined ? undefined : parseHeader(text)?.fields.red_test
  if (red === undefined || red.trim().toLowerCase() === 'none') return undefined
  const p = donePaths(red)[0]
  if (p === undefined || p.startsWith('~')) return undefined
  return normalizePath(p.startsWith('/') ? p : `${dir.replace(/\/+$/, '')}/${p}`)
}

/** An empty record for a worker working in `dir`; `text` is its brief, `partial` says the mod was loaded after the attempt started. */
export function newStepRecord(text: string | undefined, dir: string, partial = false): StepRecord {
  const red = redTestOf(text, dir)
  return { dir: dir.replace(/\/+$/, ''), ...(red !== undefined ? { red } : {}), step: 'started', redDone: false, built: false, calls: 0, reads: 0, writes: 0, shell: 0, gateRuns: 0, commits: 0, outside: 0, ...(partial ? { partial: true as const } : {}) }
}

/** The record after one call that was not refused. */
export function stepAfter(rec: StepRecord, c: StepCall): StepRecord {
  const next: StepRecord = { ...rec, calls: rec.calls + 1 }
  if (c.tool === 'Read' || c.tool === 'Grep' || c.tool === 'Glob') next.reads++
  if (WRITE_TOOLS.includes(c.tool)) next.writes++
  if (c.tool === 'Bash') next.shell++
  for (const p of c.paths) {
    if (rec.red !== undefined && p === rec.red) {
      if (!next.redDone) {
        next.redDone = true
        next.step = 'red saved'
      }
    } else if (!next.built && p.startsWith(`${rec.dir}/`) && !p.startsWith(`${rec.dir}/.delegation/`)) {
      next.built = true
      next.step = 'building'
    }
  }
  if (c.gate) {
    next.gateRuns++
    next.step = `gate run ${next.gateRuns}`
  }
  if (c.commit) {
    next.commits++
    next.step = 'committed'
  }
  next.outside += c.outside
  if (c.background) next.background = (rec.background ?? 0) + 1
  return next
}

/** The step to show: `waiting` while the worker waits on its own job, else the newest mark; none without a record. */
export const stepOf = (rec: StepRecord | undefined, waiting: boolean): string | undefined => (rec === undefined ? undefined : waiting ? 'waiting' : rec.step)

/** The `seen` object of the verdict row. */
export const seenOf = (r: StepRecord): Seen => ({ calls: r.calls, reads: r.reads, writes: r.writes, shell: r.shell, gateRuns: r.gateRuns, commits: r.commits, outside: r.outside, ...(r.background ? { background: r.background } : {}), ...(r.partial ? { partial: true as const } : {}) })

/** The distinct scan targets that are not under `dir` and not in the temporary folder. */
export const outsideTargets = (list: readonly string[], dir: string, tmp?: string): string[] => {
  const d = dir.replace(/\/+$/, '')
  return [...new Set(list)].filter(p => p !== d && !p.startsWith(`${d}/`) && !inTempFolder(p, tmp))
}

/** A gate run: the engine suite, or a command holding the words of one gate template (a placeholder word matches any run of non-space characters). */
export function isGateRun(command: string, templates: readonly (readonly string[])[]): boolean {
  if (runsEngineSuite(command)) return true
  const text = command.replace(/\s+/g, ' ')
  return templates.some(words => {
    if (words.length === 0) return false
    const re = words.map(w => w.split(/(\{(?:files|worktree|outdir)\})/).map(part => (/^\{(?:files|worktree|outdir)\}$/.test(part) ? '\\S+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')).join(' ')
    return new RegExp(re).test(text)
  })
}
