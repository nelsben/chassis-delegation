// bin/typecheck.mjs: the type-check gate's plan and tsconfig are pure (no tsc run); the exit path runs the script as a child process.
import { test, expect } from './kit.mjs'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { planTypes, buildTsconfig, parseVersion, compareVersions } from '../../bin/typecheck.mjs'

const script = fileURLToPath(new URL('../../bin/typecheck.mjs', import.meta.url))
const NO_TYPES = 'typecheck: no engine types: open this repo in a Claude Code session once so the engine lays .claude-plugin/types'

const WT = '/work/wt'
const MAIN = '/work/main'
const GIT_COMMON = '/work/main/.git'
const onlyFiles = (...paths) => p => paths.includes(p)

const folderOf = root => join(root, '.claude-plugin/types')
const declsOf = folder => join(folder, 'claude-code', 'index.d.ts')
const header = v => `// Written by Claude Code ${v}.`
// A fake disk: `files` maps a path to its first line (a null first line is an existing file with no readable header).
const disk = files => ({
  exists: p => Object.prototype.hasOwnProperty.call(files, p),
  firstLine: p => (Object.prototype.hasOwnProperty.call(files, p) ? files[p] : null),
})
const plan = (files, over = {}) =>
  planTypes({ checkout: WT, gitCommonDir: GIT_COMMON, chassisTypes: undefined, bundledFiles: () => [], ...disk(files), ...over })

const BUNDLED_332 = '/tmp/claude-1/bundled-skills/2.1.332/aaa/plugin-authoring/types/claude-code.d.ts'
const BUNDLED_332B = '/tmp/claude-1/bundled-skills/2.1.332/bbb/plugin-authoring/types/claude-code.d.ts'

test('MOD-434 a checkout that holds its own .claude-plugin/types/tsconfig.json uses its own types', () => {
  const picked = plan({
    [join(folderOf(WT), 'tsconfig.json')]: '',
    [declsOf(folderOf(WT))]: header('2.1.332'),
    [join(folderOf(MAIN), 'tsconfig.json')]: '',
    [declsOf(folderOf(MAIN))]: header('2.1.332'),
  })
  expect(picked.kind).toBe('folder')
  expect(picked.path).toBe(folderOf(WT))
  expect(picked.version).toEqual([2, 1, 332])
})

test('MOD-434 a checkout without them uses the main checkout\'s types', () => {
  const picked = plan({ [join(folderOf(MAIN), 'tsconfig.json')]: '', [declsOf(folderOf(MAIN))]: header('2.1.287') })
  expect(picked.kind).toBe('folder')
  expect(picked.path).toBe(folderOf(MAIN))
})

test('MOD-434 neither a checkout nor its main checkout has them: the plan says there are no types', () => {
  expect(plan({})).toBeNull()
  expect(plan({}, { gitCommonDir: null })).toBeNull()
})

test('MOD-434 the folder tsconfig object extends the types folder\'s tsconfig.json by absolute path and includes exactly the checkout\'s hooks and tests folders', () => {
  const cfg = buildTsconfig({ picked: { kind: 'folder', path: folderOf(MAIN), version: [2, 1, 287] }, checkout: WT })
  expect(cfg).toEqual({
    extends: join(folderOf(MAIN), 'tsconfig.json'),
    include: [join(WT, 'hooks'), join(WT, 'tests')],
  })
})

test('MOD-438 the main checkout\'s folder at 2.1.287 and a plugin-authoring file at 2.1.332: the 2.1.332 file is picked', () => {
  const picked = plan(
    { [join(folderOf(MAIN), 'tsconfig.json')]: '', [declsOf(folderOf(MAIN))]: header('2.1.287'), [BUNDLED_332]: header('2.1.332') },
    { bundledFiles: () => [BUNDLED_332] },
  )
  expect(picked.kind).toBe('file')
  expect(picked.path).toBe(BUNDLED_332)
  expect(picked.version).toEqual([2, 1, 332])
})

test('MOD-438 two candidates at the same version: the earlier in the order wins (checkout, main checkout, CHASSIS_TYPES, plugin-authoring)', () => {
  const ENV = '/env/types.d.ts'
  const files = {
    [join(folderOf(MAIN), 'tsconfig.json')]: '',
    [declsOf(folderOf(MAIN))]: header('2.1.332'),
    [ENV]: header('2.1.332'),
    [BUNDLED_332]: header('2.1.332'),
  }
  expect(plan(files, { chassisTypes: ENV, bundledFiles: () => [BUNDLED_332] }).path).toBe(folderOf(MAIN))
  delete files[join(folderOf(MAIN), 'tsconfig.json')]
  expect(plan(files, { chassisTypes: ENV, bundledFiles: () => [BUNDLED_332] }).path).toBe(ENV)
  expect(plan(files, { bundledFiles: () => [BUNDLED_332, BUNDLED_332B] }).path).toBe(BUNDLED_332)
})

test('MOD-438 versions compare numerically, part by part', () => {
  expect(compareVersions([2, 1, 332], [2, 1, 40])).toBeGreaterThan(0)
  expect(compareVersions([2, 10, 0], [2, 9, 99])).toBeGreaterThan(0)
  expect(compareVersions([2, 1, 40], [2, 1, 332])).toBeLessThan(0)
  expect(compareVersions([2, 1, 5], [2, 1, 5])).toBe(0)
  const picked = plan(
    { [join(folderOf(MAIN), 'tsconfig.json')]: '', [declsOf(folderOf(MAIN))]: header('2.9.99'), [BUNDLED_332]: header('2.10.0') },
    { bundledFiles: () => [BUNDLED_332] },
  )
  expect(picked.path).toBe(BUNDLED_332)
})

test('MOD-438 the first line is read as `// Written by Claude Code X.Y.Z`; anything else has no version', () => {
  expect(parseVersion('// Written by Claude Code 2.1.332.')).toEqual([2, 1, 332])
  expect(parseVersion('// Written by Claude Code 2.1.332')).toEqual([2, 1, 332])
  expect(parseVersion('// Written by something else')).toBeNull()
  expect(parseVersion('')).toBeNull()
  expect(parseVersion(null)).toBeNull()
})

test('MOD-438 a CHASSIS_TYPES entry ending in .d.ts is a file, one holding tsconfig.json is a folder; an entry that is neither and an empty one are skipped', () => {
  const FILE = '/env/a/claude-code.d.ts'
  const FOLDER = '/env/b'
  const files = {
    [FILE]: header('2.1.300'),
    [join(FOLDER, 'tsconfig.json')]: '',
    [declsOf(FOLDER)]: header('2.1.310'),
    '/env/c/other.txt': 'x',
  }
  const entries = [FILE, '', '/env/missing.d.ts', FOLDER, '/env/c/other.txt', '/env/nowhere'].join(delimiter)
  expect(plan(files, { chassisTypes: entries, gitCommonDir: null }).path).toBe(FOLDER)
  expect(plan(files, { chassisTypes: entries, gitCommonDir: null }).kind).toBe('folder')
  expect(plan(files, { chassisTypes: [FILE, '', '/env/c/other.txt'].join(delimiter), gitCommonDir: null })).toEqual({ kind: 'file', path: FILE, version: [2, 1, 300] })
  expect(plan(files, { chassisTypes: ['', '/env/c/other.txt', '/env/nowhere'].join(delimiter), gitCommonDir: null })).toBeNull()
})

test('MOD-438 a candidate whose first line does not match ranks below any versioned one, and is picked when it is the only one', () => {
  const ODD = '/env/odd.d.ts'
  const ODD2 = '/env/odd2.d.ts'
  const files = { [ODD]: '// not a header', [ODD2]: '// also not', [BUNDLED_332]: header('2.1.332') }
  expect(plan(files, { gitCommonDir: null, chassisTypes: ODD, bundledFiles: () => [BUNDLED_332] }).path).toBe(BUNDLED_332)
  expect(plan(files, { gitCommonDir: null, chassisTypes: [ODD, ODD2].join(delimiter) })).toEqual({ kind: 'file', path: ODD, version: null })
})

test('MOD-438 the file-kind tsconfig has no extends, the exact compiler options, the file, and the checkout\'s hooks and tests', () => {
  const cfg = buildTsconfig({ picked: { kind: 'file', path: BUNDLED_332, version: [2, 1, 332] }, checkout: WT })
  expect(cfg).toEqual({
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
    files: [BUNDLED_332],
    include: [join(WT, 'hooks'), join(WT, 'tests')],
  })
})

test('MOD-434 running the script in a fresh temp folder with no types and no git repo exits 2 with the no-engine-types line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'typecheck-test-'))
  const emptyTmp = mkdtempSync(join(tmpdir(), 'typecheck-tmproot-'))
  try {
    // CHASSIS_TYPES is dropped and the engine's temp root points at an empty folder, so what is on this machine cannot change the answer.
    const env = { ...process.env, CHASSIS_TYPECHECK_TMP_ROOT: emptyTmp }
    delete env.CHASSIS_TYPES
    const r = spawnSync(process.execPath, ['--no-warnings', script, dir], { encoding: 'utf8', cwd: dir, env })
    expect(r.status).toBe(2)
    expect(r.stderr.trim()).toBe(NO_TYPES)
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(emptyTmp, { recursive: true, force: true })
  }
})
