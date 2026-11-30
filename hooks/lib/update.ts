// MOD-3: `/delegation update`. Pure: no `$`. The classification of the loaded
// folder, the changelog slice the brain reads after an update, the repo-config
// migration (text in, text out, byte-stable around the insert), and the lines.
import { DEFAULT_SPEND_BY_TIER } from './cost'
import { DEFAULT_CARD_DIR, DEFAULT_DOMAINS, DEFAULT_IGNORE, DEFAULT_MAX_WORKERS, DEFAULT_TIER_MAP, REPO_KEYS } from './repoconfig'

export const CLONE_URL = 'https://github.com/nelsben/chassis-delegation.git'
export const CHANGELOG_CAP = 40

export type RootClass = {
  /** clone: a git clone (it can be updated); folder: anything else (nothing is changed). */
  kind: 'clone' | 'folder'
  /** turn-end: the engine reloads it when the turn ends; watched: the folder is watched (CLAUDE_CODE_PLUGIN_DIR_WATCH=1) and reloads on its own once it goes quiet; restart: the window must be reloaded; none: nothing was updated. */
  reload: 'turn-end' | 'watched' | 'restart' | 'none'
  reloadStory: string
  devMods: boolean
}

const trimSlash = (s: string): string => s.replace(/\/+$/, '')

/** MOD-28: is the loaded folder one the engine hot-reloads (under `~/.claude/dev-mods`)? */
export const inDevMods = (root: string, home: string): boolean => home !== '' && trimSlash(root).startsWith(`${trimSlash(home)}/.claude/dev-mods/`)

/** The loaded plugin root → what it is and what happens to the session after it moves. `watched` is CLAUDE_CODE_PLUGIN_DIR_WATCH=1. */
export function classifyRoot(root: string, home: string, isClone: boolean, watched = false): RootClass {
  const r = trimSlash(root)
  const devMods = inDevMods(root, home)
  if (!isClone) {
    return {
      kind: 'folder',
      reload: 'none',
      devMods,
      reloadStory: [
        `${r} is not a git clone, so nothing was changed.`,
        `Move it aside and clone the repository in its place:`,
        `  git clone ${CLONE_URL} ${r}`,
      ].join('\n'),
    }
  }
  if (devMods) {
    return { kind: 'clone', reload: 'turn-end', devMods, reloadStory: 'reload: this folder is under ~/.claude/dev-mods, so it reloads when the turn ends.' }
  }
  if (watched) {
    return {
      kind: 'clone',
      reload: 'watched',
      devMods,
      reloadStory: 'reload: this folder is watched (CLAUDE_CODE_PLUGIN_DIR_WATCH=1), so this session loads the new code on its own about 15 seconds after the folder goes quiet, even during a turn; no window reload is needed.',
    }
  }
  return {
    kind: 'clone',
    reload: 'restart',
    devMods,
    reloadStory: [
      `reload: not done. This session does not watch ${r}, so it still runs the old copy: reload the window to load it.`,
      'In the VS Code extension: Developer: Reload Window. In a terminal: restart claude. The session can be reopened with its transcript.',
      'To skip this next time: set CLAUDE_CODE_PLUGIN_DIR_WATCH=1 in the env block of ~/.claude/settings.json (see docs/install.md), then reload once; a terminal session watches the folder without it.',
      'The folder is the one CLAUDE_CODE_PLUGIN_DIRS or --plugin-dir points at.',
    ].join('\n'),
  }
}

/**
 * MOD-28: the version `hooks/lib/version.ts` names, read from the file's text (never imported: an import would
 * give the running copy's own answer). undefined when the text is absent or names none.
 */
export function folderVersion(text: string | undefined): string | undefined {
  const m = /\bMOD_VERSION\b[^=\n]*=\s*(['"`])([^'"`\n]+)\1/.exec(text ?? '')
  return m ? (m[2] as string).trim() || undefined : undefined
}

/**
 * MOD-28: the status and update line when the folder on disk names another version than the code running:
 * the session runs what it loaded, so a pull under it changes nothing until it reloads. '' when the same or unknown.
 */
export function codeSkewLine(running: string, folder: string | undefined, devMods: boolean): string {
  if (folder === undefined || folder === running) return ''
  const head = `code: running ${running}, folder holds ${folder} — `
  return devMods ? `${head}this folder is under ~/.claude/dev-mods, so it reloads when the turn ends` : `${head}reload the window to run it`
}

const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`

export const updateLine = (oldV: string, oldSha: string, newV: string, newSha: string, commits: number): string => `update: ${oldV} (${oldSha}) → ${newV} (${newSha}), ${plural(commits, 'commit')}`
export const upToDateLine = (version: string, sha: string): string => `up to date at ${version} (${sha})`
export const behindLine = (n: number): string => (n > 0 ? `update: ${plural(n, 'commit')} behind origin/main · run /delegation update` : '')

const versionOf = (s: string): number[] | undefined => {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(s.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined
}
/** > 0 when a is newer than b. */
export function compareVersions(a: string, b: string): number {
  const x = versionOf(a) ?? [0, 0, 0]
  const y = versionOf(b) ?? [0, 0, 0]
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] as number) - (y[i] as number)
  return 0
}

/**
 * The CHANGELOG sections newer than `oldVersion` (Unreleased counts as newer),
 * newest first, capped at 40 lines; the upgrading page's `### From <old> to <new>` section
 * gets a pointer when `upgrading` has one.
 */
export function changelogSlice(changelog: string, oldVersion: string, newVersion?: string, upgrading?: string): { text: string; truncated: boolean } {
  const parts = changelog.split(/^(?=## )/m).filter(p => p.startsWith('## '))
  const keep = parts.filter(p => {
    const head = /^## (\S+)/.exec(p)?.[1] ?? ''
    return head.toLowerCase() === 'unreleased' || (versionOf(head) !== undefined && compareVersions(head, oldVersion) > 0)
  })
  const lines = keep.map(p => p.trimEnd()).join('\n\n').split('\n')
  const body = lines.length === 1 && lines[0] === '' ? [] : lines
  const truncated = body.length > CHANGELOG_CAP
  const out = truncated ? [...body.slice(0, CHANGELOG_CAP), `… ${body.length - CHANGELOG_CAP} more lines in CHANGELOG.md`] : body
  const heading = newVersion !== undefined ? `### From ${oldVersion} to ${newVersion}` : undefined
  if (body.length > 0 && heading && upgrading?.split('\n').some(l => l.trimEnd() === heading)) out.push(`docs/upgrading.md: ${heading.slice(4)}`)
  return { text: out.join('\n'), truncated }
}

// ---- repo config migration ----------------------------------------------------
const NOTES: Record<string, string> = {
  tierMap: 'tier → model alias; the built-in ladder',
  maxWorkers: 'workers running at once',
  maxWorkersByTier: 'a lower limit per tier under maxWorkers; a tier not named takes the total alone',
  domains: 'the card domains a branch may carry',
  cardDir: 'where the task cards live, relative to the repo root',
  autoEval: 'run the eval command after a task comes back consistent',
  ignore: 'globs a repo=here delta never counts',
  spendByTier: 'dollars one attempt may spend, per tier; 0 = no ceiling',
  delegateOnly: 'off | warn | deny: whether an opus or fable brain may edit source itself',
}

/** Every REPO_KEYS key with a built-in default, as the JSON the config file would hold. */
export function migrationDefaults(): Record<string, unknown> {
  const all: Record<string, unknown> = {
    tierMap: DEFAULT_TIER_MAP,
    maxWorkers: DEFAULT_MAX_WORKERS,
    domains: [...DEFAULT_DOMAINS],
    cardDir: DEFAULT_CARD_DIR,
    autoEval: false,
    ignore: [...DEFAULT_IGNORE],
    spendByTier: DEFAULT_SPEND_BY_TIER,
    delegateOnly: 'warn',
  }
  return Object.fromEntries(REPO_KEYS.filter(k => k in all).map(k => [k, all[k]]))
}

export type Migration = { text: string; added: string[]; error?: string }

/**
 * Adds each missing defaulted key, with a `_<key>` note, before the object's
 * closing brace. Everything before it and the whitespace after the last
 * property stay byte-identical.
 */
export function migrateConfig(text: string): Migration {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (err) {
    return { text, added: [], error: `not valid JSON: ${String(err).slice(0, 100)}` }
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return { text, added: [], error: 'not a JSON object' }
  const have = parsed as Record<string, unknown>
  const defaults = migrationDefaults()
  const missing = Object.keys(defaults).filter(k => !(k in have))
  if (missing.length === 0) return { text, added: [] }
  const close = text.lastIndexOf('}')
  const body = text.slice(0, close).replace(/\s*$/, '')
  const tail = text.slice(body.length)
  const indent = /\n([ \t]+)"/.exec(text)?.[1] ?? '  '
  const pieces: string[] = []
  for (const k of missing) {
    if (!(`_${k}` in have)) pieces.push(`"_${k}": ${JSON.stringify(NOTES[k] ?? `${k}: the built-in default`)}`)
    pieces.push(`"${k}": ${JSON.stringify(defaults[k])}`)
  }
  const sep = body.endsWith('{') ? '' : ','
  return { text: `${body}${sep}\n${pieces.map(p => indent + p).join(',\n')}${tail}`, added: missing }
}

// ---- upgrade steps (MOD-443) -------------------------------------------------------
/** MOD-443: the steps a note shows at most (the newest). */
export const UPGRADE_STEP_CAP = 12
/** MOD-443: a step's text is cut at this many characters, the ellipsis included. */
export const UPGRADE_TEXT_CAP = 600
export type UpgradeStep = { from: string; to: string; text: string }
export type UpgradeSteps = { steps: UpgradeStep[]; older: number }

/** MOD-443: whether a string begins with a version (what compareVersions reads). */
export const isVersion = (s: string): boolean => versionOf(s) !== undefined

const UPGRADE_HEADING = /^### From (.+?) to (\S+)$/
/** MOD-443: a section's paragraphs, each with its line breaks folded to spaces, joined by one space; cut at UPGRADE_TEXT_CAP. */
const upgradeText = (lines: string[]): string => {
  const flat = lines
    .join('\n')
    .split(/\n\s*\n/)
    .map(p => p.replace(/\s+/g, ' ').trim())
    .filter(p => p !== '')
    .join(' ')
  return flat.length > UPGRADE_TEXT_CAP ? `${flat.slice(0, UPGRADE_TEXT_CAP - 1)}…` : flat
}

/**
 * MOD-443: the `### From <X> to <Y>` sections of docs/upgrading.md with Y newer than `oldVersion` and not newer than
 * `newVersion`, oldest first; the newest UPGRADE_STEP_CAP of them, and `older` how many were left out. A heading
 * without a version for Y is skipped; a section runs to the next `### ` or `## ` line.
 */
export function upgradeSteps(upgrading: string, oldVersion: string, newVersion: string): UpgradeSteps {
  const found: { from: string; to: string; body: string[] }[] = []
  let cur: { from: string; to: string; body: string[] } | undefined
  for (const line of upgrading.split('\n')) {
    if (line.startsWith('### ') || line.startsWith('## ')) {
      cur = undefined
      const m = UPGRADE_HEADING.exec(line.trimEnd())
      if (m && isVersion(m[2] as string)) {
        cur = { from: m[1] as string, to: m[2] as string, body: [] }
        found.push(cur)
      }
      continue
    }
    cur?.body.push(line)
  }
  const kept = found.filter(s => compareVersions(s.to, oldVersion) > 0 && compareVersions(s.to, newVersion) <= 0)
  kept.sort((a, b) => compareVersions(a.to, b.to))
  const shown = kept.slice(-UPGRADE_STEP_CAP)
  return { steps: shown.map(s => ({ from: s.from, to: s.to, text: upgradeText(s.body) })), older: kept.length - shown.length }
}

const UPGRADE_TAIL = 'Tell the person what is owed from this list in one short message, do the steps a brain may do itself, and ask before changing a config or settings file. Steps that say "No action needed" need no mention.'

/** MOD-443: the row the brain reads for a repo whose session runs a newer version; undefined when there are no steps. */
export function upgradeNote(oldVersion: string, newVersion: string, result: UpgradeSteps): string | undefined {
  if (result.steps.length === 0) return undefined
  return [
    `chassis-delegation: this repo last ran ${oldVersion}; the mod is now ${newVersion}. What to do at each step:`,
    ...(result.older > 0 ? [`[… ${result.older} older steps are in docs/upgrading.md]`] : []),
    ...result.steps.map(s => `${s.from} → ${s.to}: ${s.text}`),
    UPGRADE_TAIL,
  ].join('\n')
}
