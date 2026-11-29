#!/usr/bin/env node
// MOD-434 (#623), MOD-438 (#631): type-checks a checkout (the current folder by default) against the newest engine types it can find:
// the checkout's own .claude-plugin/types, the main checkout's, the folders or .d.ts files named in CHASSIS_TYPES, and the single file the
// engine writes for the plugin-authoring skill under its temp folder. The engine lays .claude-plugin/types only in a folder a session has
// opened, so those can be many versions old. The check is tsc, run on a tsconfig written to a fresh temp folder.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const TYPES = join('.claude-plugin', 'types')
const NO_TYPES = 'typecheck: no engine types: open this repo in a Claude Code session once so the engine lays .claude-plugin/types'
const NO_TSC = 'typecheck: tsc not found on PATH'
const VERSION_LINE = /^\/\/ Written by Claude Code (\d+)\.(\d+)\.(\d+)\b/

// The main checkout is the parent of a git common dir named .git; a bare repo or no repo at all has none.
const mainCheckoutOf = gitCommonDir => (gitCommonDir && basename(gitCommonDir) === '.git' ? dirname(gitCommonDir) : null)

/** The [major, minor, patch] a declarations file's first line names, or null when the line is not `// Written by Claude Code X.Y.Z`. */
export function parseVersion(line) {
  const m = typeof line === 'string' ? VERSION_LINE.exec(line) : null
  return m === null ? null : [Number(m[1]), Number(m[2]), Number(m[3])]
}

/** Negative, zero or positive: a against b, part by part as numbers. */
export function compareVersions(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

/**
 * The types the checkout is checked against: `{ kind: 'folder' | 'file', path, version }` (version null when the first line does not name one),
 * or null when there are none. Candidates in tie-break order: the checkout's folder, the main checkout's folder, each `chassisTypes` entry
 * (a path list; `.d.ts` file or folder holding tsconfig.json), then `bundledFiles()` (the plugin-authoring single files). The highest
 * version wins, the earlier candidate on a tie; an unversioned one only when none has a version.
 * `gitCommonDir` is what `git rev-parse --git-common-dir` answered (null outside a repo); `exists` and `firstLine` read a path.
 */
export function planTypes({ checkout, gitCommonDir, chassisTypes, bundledFiles, exists, firstLine }) {
  const candidates = []
  const folder = dir => {
    if (exists(join(dir, 'tsconfig.json'))) candidates.push({ kind: 'folder', path: dir })
  }
  folder(join(checkout, TYPES))
  const main = mainCheckoutOf(gitCommonDir)
  if (main !== null) folder(join(main, TYPES))
  for (const entry of (chassisTypes ?? '').split(delimiter)) {
    if (entry === '') continue
    if (entry.endsWith('.d.ts')) {
      if (exists(entry)) candidates.push({ kind: 'file', path: entry })
    } else folder(entry)
  }
  for (const file of bundledFiles()) if (exists(file)) candidates.push({ kind: 'file', path: file })

  let best = null
  for (const c of candidates) {
    const version = parseVersion(firstLine(c.kind === 'folder' ? join(c.path, 'claude-code', 'index.d.ts') : c.path))
    const cand = { ...c, version }
    if (best === null || (version !== null && (best.version === null || compareVersions(version, best.version) > 0))) best = cand
  }
  return best
}

/** The tsconfig object for the picked types: a folder is extended by its tsconfig.json, a file gets the compiler options that fit a hooks module. */
export function buildTsconfig({ picked, checkout }) {
  const include = [join(checkout, 'hooks'), join(checkout, 'tests')]
  if (picked.kind === 'folder') return { extends: join(picked.path, 'tsconfig.json'), include }
  return {
    compilerOptions: {
      target: 'es2023',
      lib: ['es2023'],
      types: [],
      module: 'esnext',
      moduleResolution: 'bundler',
      strict: true,
      noUncheckedIndexedAccess: true,
      noEmit: true,
      skipLibCheck: true,
      jsx: 'react',
      jsxFactory: 'h',
      jsxFragmentFactory: 'Fragment',
    },
    files: [picked.path],
    include,
  }
}

// The checkout's git common dir, or null when it is not in a repository.
function gitCommonDirOf(checkout) {
  const r = spawnSync('git', ['-C', checkout, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' })
  if (r.status !== 0) return null
  return r.stdout.trim() || null
}

// The first line of a file, or null when it cannot be read.
function firstLineOf(path) {
  try {
    return readFileSync(path, 'utf8').split('\n', 1)[0]?.replace(/\r$/, '') ?? null
  } catch {
    return null
  }
}

// The plugin-authoring single files under the engine's temp folder: <root>/bundled-skills/<version>/<hash>/plugin-authoring/types/claude-code.d.ts.
// The root is /tmp/claude-<uid>; CHASSIS_TYPECHECK_TMP_ROOT replaces it (the tests point it at an empty folder). No uid (Windows): none.
function bundledTypeFiles() {
  const root = process.env.CHASSIS_TYPECHECK_TMP_ROOT ?? (typeof process.getuid === 'function' ? join('/tmp', `claude-${process.getuid()}`) : null)
  if (root === null) return []
  const subdirs = dir => {
    try {
      return readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => join(dir, e.name))
    } catch {
      return []
    }
  }
  const out = []
  for (const versionDir of subdirs(join(root, 'bundled-skills'))) {
    for (const hashDir of subdirs(versionDir)) out.push(join(hashDir, 'plugin-authoring', 'types', 'claude-code.d.ts'))
  }
  return out
}

function run(checkout) {
  const picked = planTypes({
    checkout,
    gitCommonDir: gitCommonDirOf(checkout),
    chassisTypes: process.env.CHASSIS_TYPES,
    bundledFiles: bundledTypeFiles,
    exists: existsSync,
    firstLine: firstLineOf,
  })
  if (picked === null) {
    process.stderr.write(`${NO_TYPES}\n`)
    return 2
  }
  const named = picked.version === null ? 'of unknown version' : picked.version.join('.')
  process.stderr.write(`typecheck: engine types ${named} from ${picked.path}\n`)
  const dir = mkdtempSync(join(tmpdir(), 'typecheck-'))
  try {
    const file = join(dir, 'tsconfig.json')
    writeFileSync(file, `${JSON.stringify(buildTsconfig({ picked, checkout }), null, 2)}\n`)
    const r = spawnSync('tsc', ['-p', file, '--noEmit'], { stdio: 'inherit' })
    if (r.error) {
      if (r.error.code === 'ENOENT') {
        process.stderr.write(`${NO_TSC}\n`)
        return 2
      }
      throw r.error
    }
    return r.status ?? 1
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = run(resolve(process.argv[2] ?? '.'))
}
