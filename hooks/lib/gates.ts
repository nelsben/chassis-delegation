// Gate commands: what a gate map may name, how a brief's `gate=` resolves to
// the argv the verifier runs, and how the allowlist recognises those argv.
// Pure: no `$`; the one import is drive.ts's cutText (MOD-235).
//
// A gate map (`gateMap`: id → command) is config the person writes (the repo
// file or /config). A command is run by argv, never through a shell: it is
// split on whitespace, every word must be free of shell syntax, `{files}`
// (the files.txt path), `{worktree}` (the absolute path of the tree the gate
// runs in) and `{outdir}` (MOD-22: the card's output folder, outside the repo)
// are the placeholders, and several commands may be chained with
// ` && ` (run in order, the first non-zero exit is the result). The allowlist
// accepts an argv only when it is EXACTLY one of those commands with `{files}`,
// `{worktree}` and `{outdir}` filled by absolute paths.

import { cutText } from './drive'

/** First words a gate command may never start with: deploys, network, privilege, deletion, git and gh. */
export const GATE_DENY = [
  'sf', 'sfdx', 'curl', 'wget', 'ssh', 'scp', 'sftp', 'rsync', 'nc', 'ncat', 'telnet', 'ftp',
  'sudo', 'su', 'doas', 'rm', 'rmdir', 'mv', 'dd', 'chmod', 'chown', 'kill', 'pkill', 'killall',
  'eval', 'exec', 'source', 'git', 'gh', 'open', 'osascript', 'launchctl', 'crontab', 'security', 'env',
] as const

const SHELLS = ['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish']
const PUBLISHERS = ['npm', 'pnpm', 'yarn', 'bun', 'npx', 'cargo', 'poetry', 'twine', 'gem']
const PUBLISH_VERBS = ['publish', 'unpublish', 'login', 'logout', 'adduser', 'owner', 'token', 'deprecate', 'dist-tag', 'access', 'upload', 'yank']
const WORD = /^[A-Za-z0-9_./@%+=:,-]+$/
const FILES = '{files}'
const TREE = '{worktree}'
const OUTDIR = '{outdir}'
/** An absolute path with no `..` and nothing a shell or a flag parser would read. */
const ABS_PATH = /^\/[A-Za-z0-9._@%+=:,/-]*$/

export type GateCheck = { ok: true } | { ok: false; reason: string }
export type GateRun = { label: string; argv: string[] }

/** MOD-122: the gateMap key naming (by gate id, not command) the gate a hand-back with no changed files runs. */
export const EMPTY_GATE_KEY = '_empty'

/**
 * MOD-122 (#199 item 2): the gate ids to run for a changed-files listing. An empty listing with
 * `_empty` set in the map runs that gate id instead of the card's, with the verdict line saying so;
 * an unknown listing, a non-empty one, or no `_empty` runs the card's gates as before.
 */
export function gateForDelta(gate: string | undefined, map: Readonly<Record<string, string>>, delta: readonly string[] | undefined): { gate: string | undefined; line?: string } {
  const id = Object.prototype.hasOwnProperty.call(map, EMPTY_GATE_KEY) ? map[EMPTY_GATE_KEY] : undefined
  if (!gate || !gate.trim() || delta === undefined || delta.length > 0 || id === undefined || id === '' || id === EMPTY_GATE_KEY || !Object.prototype.hasOwnProperty.call(map, id)) return { gate }
  const card = gate.split(',').map(s => s.trim()).filter(Boolean).join(', ')
  return { gate: id, line: `gate: ${card} \u2192 ${EMPTY_GATE_KEY} ${id} (no changed files)` }
}

export const splitCommand = (cmd: string): string[] => cmd.trim().split(/\s+/).filter(Boolean)

const base = (word: string): string => word.slice(word.lastIndexOf('/') + 1)

/** One command of a gate map, as words: the shape rules above. */
export function checkGateWords(words: readonly string[]): GateCheck {
  if (words.length === 0) return { ok: false, reason: 'an empty command' }
  for (const w of words) {
    const bare = w.split(FILES).join('').split(TREE).join('').split(OUTDIR).join('')
    if (w.split(FILES).length > 2) return { ok: false, reason: `${w} holds {files} twice` }
    if (w.split(TREE).length > 2) return { ok: false, reason: `${w} holds {worktree} twice` }
    if (w.split(OUTDIR).length > 2) return { ok: false, reason: `${w} holds {outdir} twice` }
    if (bare !== '' && !WORD.test(bare)) return { ok: false, reason: `${w} holds shell syntax` }
  }
  const first = base(words[0] as string)
  if ((GATE_DENY as readonly string[]).includes(first)) return { ok: false, reason: `a gate may not run ${first}` }
  if (SHELLS.includes(first) && (words[1] ?? '-').startsWith('-')) return { ok: false, reason: `${first} must run a script file, not a flag` }
  if (PUBLISHERS.includes(first) && words.slice(1).some(w => PUBLISH_VERBS.includes(w))) return { ok: false, reason: `a gate may not ${first} publish or log in` }
  return { ok: true }
}

/** A gate-map command (one or more joined by ` && `) → its argv templates, or why it is refused. */
export function gateCommandTemplates(cmd: string): { templates: string[][] } | { reason: string } {
  const parts = cmd.split(' && ').map(splitCommand)
  for (const words of parts) {
    const check = checkGateWords(words)
    if (!check.ok) return { reason: check.reason }
  }
  return { templates: parts }
}

/** Every valid template of a gate map (the allowlist accepts these, `{files}` filled). */
export function gateTemplatesOf(map: Readonly<Record<string, string>>): string[][] {
  const out: string[][] = []
  for (const [id, cmd] of Object.entries(map)) {
    if (id === EMPTY_GATE_KEY) continue
    const t = gateCommandTemplates(cmd)
    if ('templates' in t) for (const words of t.templates) if (!out.some(o => o.join(' ') === words.join(' '))) out.push(words)
  }
  return out
}

/** MOD-615: under a trusted prefix: the prefix as exact text, then nothing, or `/` or `-` and only plain characters. */
export const underTrusted = (path: string, trusted: readonly string[] = []): boolean =>
  trusted.some(p => p.startsWith('/') && !/[\x00-\x1f\x7f]/.test(p) && path.startsWith(p) && /^([/-][A-Za-z0-9._@%+=:,/-]*)?$/.test(path.slice(p.length)))

const isAbs = (path: string, trusted: readonly string[] = []): boolean => (ABS_PATH.test(path) || underTrusted(path, trusted)) && !path.split('/').includes('..')
const escapeRe = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** True when `argv` is the template with `{files}`, `{worktree}` and `{outdir}` filled by absolute paths (no `..`). */
export function matchesTemplate(argv: readonly string[], template: readonly (string)[], trusted: readonly string[] = []): boolean {
  if (argv.length !== template.length) return false
  return template.every((t, i) => {
    const a = argv[i] as string
    if (!t.includes(FILES) && !t.includes(TREE) && !t.includes(OUTDIR)) return a === t
    const pieces = t.split(/(\{files\}|\{worktree\}|\{outdir\})/)
    const re = new RegExp(`^${pieces.map(p => (p === FILES || p === TREE || p === OUTDIR ? '(.+)' : escapeRe(p))).join('')}$`)
    const m = re.exec(a)
    return m !== null && m.slice(1).every(v => isAbs(v, trusted))
  })
}

export const matchesAnyTemplate = (argv: readonly string[], templates: readonly (readonly string[])[], trusted: readonly string[] = []): boolean =>
  templates.some(t => matchesTemplate(argv, t, trusted))

/** Fill `{files}` (and `{worktree}` and `{outdir}`, when given) in a command's words. */
export const fillPlaceholders = (words: readonly string[], filesPath: string, worktree?: string, outdir?: string): string[] =>
  words.map(w => (outdir === undefined ? w : w.split(OUTDIR).join(outdir))).map(w => (worktree === undefined ? w : w.split(TREE).join(worktree)).split(FILES).join(filesPath))
export const fillFiles = fillPlaceholders

export type GateResolution = {
  runs: GateRun[]
  /** Gate ids with no usable command: never run raw. */
  notRerun: { id: string; why: string }[]
  /** The brief names no gate at all. */
  none?: true
}

/**
 * What a brief's `gate=` runs: the whole value as a bare command when the
 * allowlist takes it (`claude plugin validate <folder>`, or a gate-map command
 * written out); else each comma id the gate map has (its command, `{files}`,
 * `{worktree}` and `{outdir}` filled, chained parts in order); an id the map lacks,
 * whose command is refused, or whose command names `{outdir}` when the brief has
 * none (MOD-22), is named and never run.
 */
export function resolveGateRuns(gate: string | undefined, map: Readonly<Record<string, string>>, allowed: (argv: readonly string[]) => boolean, filesPath: string, worktree?: string, outdir?: string): GateResolution {
  if (!gate || !gate.trim()) return { runs: [], notRerun: [], none: true }
  const whole = splitCommand(gate)
  if (whole.length > 1 && !gate.includes(',') && allowed(whole)) return { runs: [{ label: whole.join(' '), argv: whole }], notRerun: [] }
  const runs: GateRun[] = []
  const notRerun: { id: string; why: string }[] = []
  for (const id of gate.split(',').map(s => s.trim()).filter(Boolean)) {
    const cmd = map[id]
    if (cmd === undefined) {
      notRerun.push({ id, why: 'not in gateMap' })
      continue
    }
    const t = gateCommandTemplates(cmd)
    if ('reason' in t) {
      notRerun.push({ id, why: `gateMap command refused: ${t.reason}` })
      continue
    }
    if (outdir === undefined && t.templates.some(words => words.some(w => w.includes(OUTDIR)))) {
      notRerun.push({ id, why: 'the command names {outdir} and the brief has no outdir=' })
      continue
    }
    for (const words of t.templates) {
      const argv = fillPlaceholders(words, filesPath, worktree, outdir)
      if (!runs.some(r => r.argv.join(' ') === argv.join(' '))) runs.push({ label: words.join(' '), argv })
    }
  }
  return { runs, notRerun }
}

// ---- MOD-20: engine-suite gates take turns -------------------------------------------------------
// Two workers' `claude plugin test` runs at once blow the engine's 5 s per-test timeout (a machine
// at load 40 timed out tests neither worker touched). A gate-map command that runs the engine suite
// is an engine gate; the verifiers of one session take turns on it through one store-held lock.
// The lock holds until the gate's own timeout at most, so a crashed holder never wedges the rest.

/** True when `argv` runs the engine suite: `claude plugin test <folder>`. */
export const isEngineGate = (argv: readonly string[]): boolean => argv.length >= 3 && base(argv[0] as string) === 'claude' && argv[1] === 'plugin' && argv[2] === 'test'

const WRAPPERS = new Set(['env', 'timeout', 'npx', 'nice', 'time', 'exec', 'command', 'nohup'])
const VALUE_FLAGS = new Set(['-s', '-k', '--signal', '--kill-after', '-n', '--adjustment'])

/** The words of one simple command with its wrappers (`VAR=1`, `env`, `timeout N`, `npx`, `nice`, `time`, `exec`, `command`, `nohup`) taken off. */
function bareWords(segment: string): string[] {
  const w = segment.split(/\s+/).filter(x => x !== '')
  let i = 0
  for (;;) {
    const word = w[i]
    if (word === undefined) break
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) i++
    else if (WRAPPERS.has(base(word))) {
      const name = base(word)
      i++
      while (w[i] !== undefined && (w[i] as string).startsWith('-')) i += (name === 'timeout' || name === 'nice') && VALUE_FLAGS.has(w[i] as string) ? 2 : 1
      if (name === 'timeout' && /^\d/.test(w[i] ?? '')) i++
    } else break
  }
  return w.slice(i)
}

/**
 * MOD-235: whether a Bash command runs the engine suite (`claude plugin test ...`): plain, after `timeout N`, `env X=1`,
 * `npx` and the like, inside `&&`, `;`, `|` chains, and inside a `bash|sh|zsh -c` body. Quoted prose and heredoc bodies
 * are cut out first (cutText), so `echo "claude plugin test"` does not match. Pure.
 */
export function runsEngineSuite(command: string): boolean {
  return cutText(command)
    .split(/&&|\|\||[;|&\n()`'"]/)
    .some(seg => isEngineGate(bareWords(seg)))
}

/** MOD-235: a tool result with `line` added at the end of its text (the text, else the result string, else its stdout). */
export function withTrailingLine<T extends { text?: unknown; result?: unknown }>(out: T, line: string): T {
  if (typeof out.text === 'string') return { ...out, text: `${out.text}\n${line}` }
  if (typeof out.result === 'string') return { ...out, result: `${out.result}\n${line}` }
  const r = out.result as { stdout?: unknown } | undefined
  if (r && typeof r === 'object' && typeof r.stdout === 'string') return { ...out, result: { ...r, stdout: `${r.stdout}\n${line}` } }
  return { ...out, text: line }
}

/** The store value `delegation.engineGate`: who runs the engine suite, and until when the claim stands. */
export type EngineLock = { holder: string; token: string; since: number; until: number }

/** How often a waiting verifier looks at the lock again. */
export const ENGINE_POLL_MS = 5000

/** A stored value as a lock; anything that is not one reads as none. */
export function readEngineLock(v: unknown): EngineLock | undefined {
  if (typeof v !== 'object' || v === null) return undefined
  const o = v as Record<string, unknown>
  if (typeof o.holder !== 'string' || typeof o.token !== 'string' || typeof o.since !== 'number' || typeof o.until !== 'number') return undefined
  return { holder: o.holder, token: o.token, since: o.since, until: o.until }
}

/** Whether `token` may take the lock now: free, expired or its own; else who holds it and how long to look away. */
export function engineLockDecision(lock: EngineLock | undefined, now: number, token: string): { take: true } | { take: false; holder: string; waitMs: number } {
  if (lock === undefined || lock.until <= now || lock.token === token) return { take: true }
  return { take: false, holder: lock.holder, waitMs: Math.max(1, Math.min(ENGINE_POLL_MS, lock.until - now)) }
}

/** The verdict detail line for a wait: `waited 40 s for MOD-x's engine gate`. */
export const waitedLine = (ms: number, holder: string): string => `waited ${Math.max(1, Math.round(ms / 1000))} s for ${holder}'s engine gate`
