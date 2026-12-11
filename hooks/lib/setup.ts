// GH-109: `/delegation setup` and the `setup` tool. Phase 1 checks the repo and
// the tools the mod needs and names the exact fix for each failing check; the
// mod cannot run those fixes (its host-command allowlist has no git init, commit,
// remote or install). Phase 2, only when every required check holds, scaffolds
// the config from what was found and hands over by asking for the first task (GH-111). Pure: no `$`;
// register.ts gathers the probe with allowlisted reads and does the writes.
import { REPO_CONFIG_FILE } from './repoconfig'
import { PLUGIN_CARD_DIR } from './init'
import { DEFAULT_SPEND_BY_TIER } from './cost'
import { isSha } from './allow'
import type { Rules } from './rules'

/** The tool names register.ts looks for on PATH. */
export const PATH_TOOLS = ['git', 'node', 'npm', 'pnpm', 'yarn', 'python3', 'pytest', 'cargo', 'go', 'gh'] as const
/** Files at the root whose presence the checks read. */
export const ROOT_MARKERS = ['package.json', 'pyproject.toml', 'pytest.ini', 'Cargo.toml', 'go.mod', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'requirements.txt', '.claude-plugin/plugin.json'] as const
/** The files and folders of the user's home that would shadow the mod's commands. */
export const SHADOWS = ['.claude/skills/delegation', '.claude/skills/dispatch', '.claude/commands/delegation.md', '.claude/commands/dispatch.md'] as const

export type SetupProbe = {
  root: string
  home: string
  inRepo: boolean
  toplevel?: string
  branch?: string
  hasCommit: boolean
  hasOriginMain: boolean
  /** MOD-547: the baseRef branch the remote has no copy of (the session's own repo, an origin remote); unset when there is no such fault. */
  targetNoCopy?: string
  /** MOD-582: the target branch and the remote's default branch (absent when the read failed); set only for the session's own repo, a branch target and a GitHub origin with gh on PATH. */
  targetView?: { target: string; remoteDefault?: string }
  /** MOD-638: the refusal text when the repo is public (or unreadable) and the redact list is empty; set only when postRefusal gave a text. */
  postFault?: string
  dirty: boolean
  /** ROOT_MARKERS that exist. */
  markers: readonly string[]
  /** The text of package.json, when it exists and was readable. */
  packageJson?: string
  /** MOD-315: the repo's effective gateMap (its config, with /config overrides; refused gates are not in it). */
  gateMap?: Readonly<Record<string, string>>
  /** tests/ holds a test_*.py. */
  pyTests: boolean
  /** The PATH_TOOLS found in a PATH directory. */
  onPath: readonly string[]
  /** The SHADOWS (as `~`-relative paths) that exist. */
  shadows: readonly string[]
  /** Child folders of the root holding `.git`. */
  childRepos: readonly string[]
  /** The root's .gitignore text, if any. */
  gitignore?: string
  autoDebrief: boolean
  /** MOD-586: the target root's own repo file setting (strict, loose, or unset); gatherSetup always sets it. */
  rules?: Rules | 'unset'
}

export type SetupLine = { level: 'required' | 'advice'; ok: boolean; text: string; fix?: string }
export type Stack = 'node' | 'python' | 'rust' | 'go'
export type Gate = { command: string; stack: Stack; pm?: string; runner?: 'pytest' | 'unittest' }

const has = (p: SetupProbe, m: string): boolean => p.markers.includes(m)
const norm = (s: string): string => s.replace(/\/+$/, '')
const base = (s: string): string => norm(s).slice(norm(s).lastIndexOf('/') + 1) || 'project'

/** The package manager the lockfile names (npm without one). */
export const packageManager = (p: SetupProbe): string => (has(p, 'pnpm-lock.yaml') ? 'pnpm' : has(p, 'yarn.lock') ? 'yarn' : 'npm')

/** MOD-315: the first entry of the repo's gateMap, with how many more there are; undefined when it has none. */
export function gateMapFirst(p: SetupProbe): { id: string; command: string; more: number } | undefined {
  const entries = Object.entries(p.gateMap ?? {})
  if (entries.length === 0) return undefined
  const [id, command] = entries[0]!
  return { id, command, more: entries.length - 1 }
}

/** The test command the repo already has, or undefined. */
export function detectGate(p: SetupProbe): Gate | undefined {
  if (has(p, 'package.json') && p.packageJson !== undefined) {
    let test: unknown
    try {
      test = (JSON.parse(p.packageJson) as { scripts?: { test?: unknown } }).scripts?.test
    } catch {
      test = undefined
    }
    if (typeof test === 'string' && test.trim() !== '' && !/no test specified/i.test(test)) {
      const pm = packageManager(p)
      return { command: `${pm} test`, stack: 'node', pm }
    }
  }
  // python: pytest when the repo names it (pytest.ini) or it is installed; else the standard library's unittest, which needs nothing installed
  if (has(p, 'pyproject.toml') || has(p, 'pytest.ini') || p.pyTests) {
    if (has(p, 'pytest.ini') || p.onPath.includes('pytest')) return { command: 'pytest', stack: 'python', runner: 'pytest' }
    return { command: 'python3 -m unittest discover -s tests', stack: 'python', runner: 'unittest' }
  }
  if (has(p, 'Cargo.toml')) return { command: 'cargo test', stack: 'rust' }
  if (has(p, 'go.mod')) return { command: 'go test ./...', stack: 'go' }
  return undefined
}

const gateExample = (p: SetupProbe): string =>
  has(p, 'package.json')
    ? 'for example "scripts": {"test": "node --test"} in package.json'
    : has(p, 'Cargo.toml') || has(p, 'go.mod') || has(p, 'pyproject.toml')
      ? 'for example an empty test that passes'
      : 'for example a package.json with "scripts": {"test": "node --test"}, or a tests/test_ok.py (run with python3 -m unittest, or pytest when it is installed)'

/** The `.gitignore` ignores `name` (a plain folder name, with or without slashes). */
export const gitignored = (gitignore: string | undefined, name: string): boolean =>
  (gitignore ?? '').split(/\r?\n/).some(l => [name, `${name}/`, `/${name}`, `/${name}/`].includes(l.trim()))

/** Whether the mode is repo=here: no origin/main to cut worktrees from. */
export const isHereMode = (p: SetupProbe): boolean => !p.hasOriginMain

/** The base ref setup writes in repo=here mode. */
export const hereBaseRef = (p: SetupProbe): string => (p.branch && p.branch !== 'HEAD' ? p.branch : 'main')

/** MOD-582: the target line: the target branch against the remote's default branch (undefined when the read failed); undefined when nothing needs saying. */
export function targetLine(target: string, remoteDefault: string | undefined): string | undefined {
  if (target === 'HEAD' || isSha(target)) return undefined
  if (remoteDefault === undefined) return "target: the remote's default branch could not be read"
  if (remoteDefault.startsWith('agent/') || remoteDefault.startsWith('worktree-')) return `target: the remote's default branch is ${remoteDefault}, which looks like a worker's branch; set it back in the repo's settings on GitHub`
  if (target !== remoteDefault) return `target: ${target} is not the remote's default branch (${remoteDefault}); fine if this repo lands on a long-lived branch on purpose`
  return undefined
}

/** The ordered checks: required first (1 to 6), then the advice (7 to 13). */
export function setupChecks(p: SetupProbe): SetupLine[] {
  const out: SetupLine[] = []
  const req = (ok: boolean, text: string, fix?: string): void => void out.push({ level: 'required', ok, text, ...(!ok && fix ? { fix } : {}) })
  const adv = (text: string, fix?: string): void => void out.push({ level: 'advice', ok: true, text, ...(fix ? { fix } : {}) })

  req(p.inRepo, p.inRepo ? 'a git repo' : 'a git repo: none here', 'git init -b main')
  const top = p.toplevel ? norm(p.toplevel) : undefined
  const atTop = p.inRepo && top === norm(p.root)
  req(
    atTop,
    atTop ? 'the session root is the repo top level' : p.inRepo ? `the session root is not the repo top level (${top ?? 'unknown'})` : 'the session root is the repo top level: no repo yet',
    p.inRepo ? `start Claude Code in ${top ?? 'the repo top level'}` : 'run git init -b main in this folder, which then is the top level',
  )
  req(p.hasCommit, p.hasCommit ? 'a first commit' : 'a first commit: none yet', 'git add -A && git commit -m "Initial commit"')

  const gate = detectGate(p)
  // MOD-315: a gateMap in the config holds the gate check, with its first gate named
  const mapped = gateMapFirst(p)
  req(
    gate !== undefined || mapped !== undefined,
    mapped ? `a gate: ${mapped.id}: ${mapped.command}${mapped.more > 0 ? ` (+${mapped.more} more)` : ''}` : gate ? `a gate: ${gate.command}` : 'a gate: no test command found',
    `add a test command that passes on the empty project, then run /delegation setup again (${gateExample(p)})`,
  )

  const need = ['git', ...(gate?.stack === 'node' ? ['node', gate.pm ?? 'npm'] : gate?.stack === 'python' ? ['python3', ...(gate.runner === 'pytest' ? ['pytest'] : [])] : gate?.stack === 'rust' ? ['cargo'] : gate?.stack === 'go' ? ['go'] : [])]
  const missing = need.filter(t => !p.onPath.includes(t))
  req(missing.length === 0, missing.length === 0 ? `the tools on PATH: ${need.join(', ')}` : `the tools on PATH: missing ${missing.join(', ')}`, `install ${missing.join(', ')} and put it on PATH`)

  req(
    p.shadows.length === 0,
    p.shadows.length === 0 ? 'no shadowing command or skill' : `a command or skill shadows the mod: ${p.shadows.map(s => `~/${s}`).join(', ')}`,
    `remove ${p.shadows.map(s => `~/${s}`).join(' and ')}`,
  )

  if (p.hasOriginMain) adv('mode: worktree (origin/main resolves; each worker gets its own worktree)')
  else
    adv(
      `mode: repo=here (no origin/main); setup writes "baseRef": "${hereBaseRef(p)}" and cards dispatch with --here`,
      `or give worktree mode a remote: gh repo create ${base(p.root)} --private --source . --push (your call)`,
    )

  if (p.targetNoCopy) adv(`target: ${p.targetNoCopy} has no copy on the remote; merges finish locally until it is published (git push -u origin ${p.targetNoCopy})`)
  const tl = p.targetView ? targetLine(p.targetView.target, p.targetView.remoteDefault) : undefined
  if (tl) adv(tl)
  if (p.postFault) adv(p.postFault)

  const lock = (['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'requirements.txt'] as const).find(l => has(p, l))
  adv(lock ? `a lockfile for the brief's install step: ${lock}` : "no lockfile (package-lock.json, pnpm-lock.yaml, yarn.lock, requirements.txt): the worker will have no install step")

  for (const child of p.childRepos.filter(c => gitignored(p.gitignore, c))) adv(`code in ${child} is its own repo; to delegate there, start Claude Code in ${child}`)

  if (has(p, '.claude-plugin/plugin.json')) adv(`a plugin repo: the cards go under ${PLUGIN_CARD_DIR}/`)

  adv(p.onPath.includes('gh') ? 'gh is on PATH: a report\'s pr= claim can be checked' : "gh is not on PATH: a report's pr= claim can be checked only with it")

  if (p.dirty && p.hasOriginMain) adv('uncommitted changes: in worktree mode they are not in a worker\'s worktree', 'commit them first')

  if (p.autoDebrief) adv('background debrief is on: it spends an agent at a quiet stop', 'turn it off: /delegation config autoDebrief false')
  if (p.rules !== undefined) adv(p.rules === 'unset' ? 'rules: loose (not set); /delegation setup --strict makes this repo strict' : `rules: ${p.rules}`)
  return out
}

/** MOD-586: setup's `rules:` line after a flag: written, or why not (`file`: whether the repo file exists and is a JSON object). */
export const rulesResult = (rules: Rules, file: 'ok' | 'missing' | 'bad'): string =>
  file === 'ok'
    ? `rules: ${rules} (written to ${REPO_CONFIG_FILE})`
    : file === 'missing'
      ? `rules: not written; ${REPO_CONFIG_FILE} does not exist yet (fix the required checks, then run this again)`
      : `rules: not written; ${REPO_CONFIG_FILE} is not a JSON object; fix it first`

/** MOD-586: the answer when the setup tool is asked for `rules: "loose"`. */
export const RULES_LOOSE_REFUSED = 'refused: a repo is made loose by the person: /delegation setup --loose'

/** MOD-285: the six type labels the issue tree files with. */
export const TREE_LABELS = ['type:feature', 'type:epic', 'type:story', 'type:task', 'type:bug', 'type:spike'] as const

/** What register.ts read for the tree group. `skipped` is the reason the reads could not run. */
export type TreeProbe = {
  skipped?: string
  ownerRepo?: string
  /** The label names on origin. */
  labels?: readonly string[]
  /** The project option is set, or the repo file says none. */
  projectSet?: boolean
  /** Some card in the card folder has a parent: field. */
  hasParentCards?: boolean
  /** The effective scopeAmends. */
  scopeAmends?: string
  /** Open issues on origin with no type: label. */
  untyped?: readonly number[]
}

/** The names in `gh label list --json name`; undefined when it is not that. */
export function labelNames(json: string): string[] | undefined {
  try {
    const v: unknown = JSON.parse(json)
    if (!Array.isArray(v)) return undefined
    return v.map(x => (x as { name?: unknown })?.name).filter((n): n is string => typeof n === 'string')
  } catch {
    return undefined
  }
}

/** The numbers of the issues in `gh issue list --json number,labels` with no type: label; undefined when it is not that. */
export function untypedIssues(json: string): number[] | undefined {
  try {
    const v: unknown = JSON.parse(json)
    if (!Array.isArray(v)) return undefined
    const out: number[] = []
    for (const i of v as { number?: unknown; labels?: unknown }[]) {
      if (typeof i?.number !== 'number') continue
      const names = Array.isArray(i.labels) ? i.labels.map(l => (l as { name?: unknown })?.name) : []
      if (!names.some(n => typeof n === 'string' && n.startsWith('type:'))) out.push(i.number)
    }
    return out
  } catch {
    return undefined
  }
}

/** MOD-285: the tree group, advice only: the labels, the project, scopeAmends with parents, open issues with no type. */
export function treeLines(t: TreeProbe): SetupLine[] {
  if (t.skipped !== undefined) return [{ level: 'advice', ok: true, text: `tree checks skipped: ${t.skipped}` }]
  const repo = t.ownerRepo ?? ''
  const out: SetupLine[] = []
  const adv = (text: string, fix?: string): void => void out.push({ level: 'advice', ok: true, text, ...(fix ? { fix } : {}) })
  const missing = TREE_LABELS.filter(l => !(t.labels ?? []).includes(l))
  if (missing.length === 0) adv('tree: the six type labels exist on origin')
  else adv(`tree: ${missing.length} of the six type labels missing on origin: ${missing.join(', ')}`, missing.map(l => `gh label create ${l} --repo ${repo}`).join('\n    '))
  if (t.projectSet) adv('tree: the project option is set (or the repo file says none)')
  else {
    const [owner = '', name = ''] = repo.split('/')
    adv('tree: no GitHub Project is set; one Project per repo is the usual shape', [`gh project create --owner ${owner} --title "${name}"`, '/delegation config repo project <owner>/<number>   (the number is the last part of the URL gh prints)', 'or, to say none on purpose, put "project": "none" in .chassis-delegation.json'].join('\n    '))
  }
  if (t.hasParentCards && t.scopeAmends !== 'within-parent') adv(`tree: cards have a parent: and scopeAmends is ${t.scopeAmends ?? 'apply'}, not within-parent`, '/delegation config scopeAmends within-parent')
  else adv('tree: scopeAmends fits the cards (no parent: cards, or within-parent)')
  const u = t.untyped ?? []
  if (u.length === 0) adv('tree: every open issue has a type: label')
  else {
    const fixes = u.slice(0, 10).map(n => `gh issue edit ${n} --repo ${repo} --add-label type:task`)
    if (u.length > 10) fixes.push(`... and ${u.length - 10} more`)
    adv(`tree: ${u.length} open issue${u.length === 1 ? '' : 's'} ${u.length === 1 ? 'has' : 'have'} no type: label`, fixes.join('\n    '))
  }
  return out
}

/** The tree group's lines, each fix indented under it. */
export function treeText(lines: readonly SetupLine[]): string {
  const out: string[] = []
  for (const l of lines) {
    out.push(`· ${l.text}`)
    if (l.fix) out.push(`    ${l.fix}`)
  }
  return out.join('\n')
}

/** The count of required checks that hold, and the total. */
export const requiredTally = (lines: readonly SetupLine[]): { held: number; total: number } => {
  const r = lines.filter(l => l.level === 'required')
  return { held: r.filter(l => l.ok).length, total: r.length }
}

export const allRequiredHold = (lines: readonly SetupLine[]): boolean => {
  const t = requiredTally(lines)
  return t.held === t.total
}

/** Header, then one line per check, each fix indented under it. */
export function setupText(root: string, lines: readonly SetupLine[]): string {
  const t = requiredTally(lines)
  const out = [`chassis-delegation setup in ${root}: ${t.held} of ${t.total} required checks hold`]
  for (const l of lines) {
    out.push(`${l.level === 'advice' ? '·' : l.ok ? '✓' : '✗'} ${l.text}`)
    if (l.fix) out.push(`    ${l.level === 'required' ? 'fix: ' : ''}${l.fix}`)
  }
  return out.join('\n')
}

/** GH-116: the ceilings for a host whose gate deploys or runs tests remotely (sf, sfdx, deploy, --target-org, gcloud, aws, az, terraform); else the defaults. */
export function proposedSpend(gateCommands: string | readonly string[]): Record<'economy' | 'standard' | 'frontier', number> {
  const cmds = typeof gateCommands === 'string' ? [gateCommands] : gateCommands
  const cloud = cmds.some(c => /(^|[\s;&|(])(sf|sfdx|gcloud|aws|az|terraform)(\s|$)/.test(c) || /\bdeploy/i.test(c) || /--target-org\b/.test(c))
  return cloud ? { economy: 5, standard: 15, frontier: 35 } : { ...DEFAULT_SPEND_BY_TIER }
}

/** What setup found that the config should carry. */
export type Found = { gate?: string; baseRef?: string; cardDir?: string; spendByTier?: Readonly<Record<'economy' | 'standard' | 'frontier', number>> }

export function foundOf(p: SetupProbe): Found {
  const gate = detectGate(p)
  // MOD-315: a repo whose gateMap already holds the gate gets no gateMap written and no gateMap line
  return {
    ...(gateMapFirst(p) === undefined ? { gate: gate?.command ?? '' } : {}),
    ...(isHereMode(p) ? { baseRef: hereBaseRef(p) } : {}),
    ...(has(p, '.claude-plugin/plugin.json') ? { cardDir: PLUGIN_CARD_DIR } : {}),
  }
}

/** The config template with what setup found filled in. Key order is the template's; baseRef goes last. */
export function scaffoldConfig(template: string, found: Found): string {
  const o = JSON.parse(template) as Record<string, unknown>
  if (found.gate !== undefined) o.gateMap = { test: found.gate }
  if (found.cardDir) o.cardDir = found.cardDir
  if (found.baseRef) o.baseRef = found.baseRef
  if (found.spendByTier) o.spendByTier = found.spendByTier
  return `${JSON.stringify(o, null, 2)}\n`
}

/** What setup would have set, when the config already exists and is left alone. */
export function wouldSet(found: Found): string {
  const parts = [...(found.gate !== undefined ? [`"gateMap": {"test": "${found.gate}"}`] : []), ...(found.baseRef ? [`"baseRef": "${found.baseRef}"`] : []), ...(found.cardDir ? [`"cardDir": "${found.cardDir}"`] : [])]
  return parts.length === 0 ? `· ${REPO_CONFIG_FILE} exists and is left as it is` : `· ${REPO_CONFIG_FILE} exists and is left as it is; setup would have set ${parts.join(', ')}`
}

/** One line per key setup set in a fresh config. */
export function configLines(found: Found): string[] {
  const s = found.spendByTier
  const spend = s ? [`config: spendByTier = economy ${s.economy}, standard ${s.standard}, frontier ${s.frontier} (${s.standard === DEFAULT_SPEND_BY_TIER.standard ? 'the defaults' : 'the gate deploys or runs remote tests'})`] : []
  return [...(found.gate !== undefined ? [`config: gateMap.test = ${found.gate}`] : []), ...(found.baseRef ? [`config: baseRef = ${found.baseRef}`] : []), ...(found.cardDir ? [`config: cardDir = ${found.cardDir}`] : []), ...spend]
}

/** A first task the person could say, by the detected stack. */
export function firstTaskExample(gate: Gate | undefined): string {
  const what = 'add a function that reads a file header and returns its size, with'
  if (!gate) return `${what} a test`
  if (gate.stack === 'python') return `${what} a unittest`
  if (gate.stack === 'node') return `${what} a node --test test`
  if (gate.stack === 'rust') return `${what} a cargo test`
  return `${what} a go test`
}

/**
 * What setup ends with: ask for the first task in a sentence; the brain writes
 * the card with the card tool. MOD-12: on go the brain dispatches and makes the
 * Agent call the dispatch returns; the mod shapes and verifies that worker.
 */
export const handoverText = (gate: Gate | undefined, mapped?: string): string =>
  `Set up. Tell Claude your first task in a sentence, for example: "${firstTaskExample(gate)}". Claude writes the card, shows you the brief, and when you say go dispatches it and makes the Agent call that starts the worker; the mod shapes and verifies it.${mapped !== undefined ? ` The gate is ${mapped}.` : ''}`

/** The extra line the setup tool (the brain) gets. */
export const BRAIN_HANDOVER = 'Ask the person for the first task, then call the card tool. On go, call dispatch and make the Agent call its result ends with (the spawn block, verbatim): that call starts the worker.'
