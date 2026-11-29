// bin/typecheck.mjs: the type-check gate's plan and tsconfig are pure (no tsc run); the exit path runs the script as a child process.
import { test, expect } from './kit.mjs'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { planTypes, buildTsconfig } from '../../bin/typecheck.mjs'

const script = fileURLToPath(new URL('../../bin/typecheck.mjs', import.meta.url))
const NO_TYPES = 'typecheck: no engine types: open this repo in a Claude Code session once so the engine lays .claude-plugin/types'

const WT = '/work/wt'
const MAIN = '/work/main'
const GIT_COMMON = '/work/main/.git'
const onlyFiles = (...paths) => p => paths.includes(p)

test('MOD-434 a checkout that holds its own .claude-plugin/types/tsconfig.json uses its own types', () => {
  const plan = planTypes({
    checkout: WT,
    gitCommonDir: GIT_COMMON,
    exists: onlyFiles(join(WT, '.claude-plugin/types/tsconfig.json'), join(MAIN, '.claude-plugin/types/tsconfig.json')),
  })
  expect(plan.typesDir).toBe(join(WT, '.claude-plugin/types'))
})

test('MOD-434 a checkout without them uses the main checkout\'s types', () => {
  const plan = planTypes({
    checkout: WT,
    gitCommonDir: GIT_COMMON,
    exists: onlyFiles(join(MAIN, '.claude-plugin/types/tsconfig.json')),
  })
  expect(plan.typesDir).toBe(join(MAIN, '.claude-plugin/types'))
})

test('MOD-434 neither a checkout nor its main checkout has them: the plan says there are no types', () => {
  const plan = planTypes({ checkout: WT, gitCommonDir: GIT_COMMON, exists: () => false })
  expect(plan.typesDir).toBeNull()
  const notGit = planTypes({ checkout: WT, gitCommonDir: null, exists: () => false })
  expect(notGit.typesDir).toBeNull()
})

test('MOD-434 the tsconfig object extends the types folder\'s tsconfig.json by absolute path and includes exactly the checkout\'s hooks and tests folders', () => {
  const cfg = buildTsconfig({ typesDir: join(MAIN, '.claude-plugin/types'), checkout: WT })
  expect(cfg).toEqual({
    extends: join(MAIN, '.claude-plugin/types/tsconfig.json'),
    include: [join(WT, 'hooks'), join(WT, 'tests')],
  })
})

test('MOD-434 running the script in a fresh temp folder with no types and no git repo exits 2 with the no-engine-types line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'typecheck-test-'))
  try {
    const r = spawnSync(process.execPath, ['--no-warnings', script, dir], { encoding: 'utf8', cwd: dir })
    expect(r.status).toBe(2)
    expect(r.stderr.trim()).toBe(NO_TYPES)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
