#!/usr/bin/env node
// MOD-434 (#623): type-checks a checkout (the current folder by default) against the engine types. The types are the checkout's own
// .claude-plugin/types when it has them, else the main checkout's: a worker's worktree never has its own, since the engine lays them
// only in a folder a session has opened. The check is tsc, run on a tsconfig written to a fresh temp folder that extends those types.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const TYPES = join('.claude-plugin', 'types')
const NO_TYPES = 'typecheck: no engine types: open this repo in a Claude Code session once so the engine lays .claude-plugin/types'
const NO_TSC = 'typecheck: tsc not found on PATH'

// The main checkout is the parent of a git common dir named .git; a bare repo or no repo at all has none.
const mainCheckoutOf = gitCommonDir => (gitCommonDir && basename(gitCommonDir) === '.git' ? dirname(gitCommonDir) : null)

/** Which types folder the checkout uses. `gitCommonDir` is what `git rev-parse --git-common-dir` answered (null outside a repo); `exists` reads a path. */
export function planTypes({ checkout, gitCommonDir, exists }) {
  const own = join(checkout, TYPES)
  if (exists(join(own, 'tsconfig.json'))) return { typesDir: own }
  const main = mainCheckoutOf(gitCommonDir)
  if (main !== null && exists(join(main, TYPES, 'tsconfig.json'))) return { typesDir: join(main, TYPES) }
  return { typesDir: null }
}

/** The tsconfig object: extends the types folder's tsconfig.json by absolute path, and includes the checkout's hooks and tests folders. */
export function buildTsconfig({ typesDir, checkout }) {
  return { extends: join(typesDir, 'tsconfig.json'), include: [join(checkout, 'hooks'), join(checkout, 'tests')] }
}

// The checkout's git common dir, or null when it is not in a repository.
function gitCommonDirOf(checkout) {
  const r = spawnSync('git', ['-C', checkout, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' })
  if (r.status !== 0) return null
  return r.stdout.trim() || null
}

function run(checkout) {
  const { typesDir } = planTypes({ checkout, gitCommonDir: gitCommonDirOf(checkout), exists: existsSync })
  if (typesDir === null) {
    process.stderr.write(`${NO_TYPES}\n`)
    return 2
  }
  const dir = mkdtempSync(join(tmpdir(), 'typecheck-'))
  try {
    const file = join(dir, 'tsconfig.json')
    writeFileSync(file, `${JSON.stringify(buildTsconfig({ typesDir, checkout }), null, 2)}\n`)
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
