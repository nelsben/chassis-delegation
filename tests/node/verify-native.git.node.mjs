// 5G: the native verifier against REAL git repositories built in a temp folder
// under tests/.tmp/ (Node only: `claude plugin test` cannot run git for a
// test). Every argv the verifier runs goes through the mod's own allowlist
// first, exactly as `run()` does in a session, so a command the allowlist
// refuses fails here too. Run by tests/node/run.mjs.
import { test, expect, describe } from './kit.mjs'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { verifyNative } from '../../hooks/lib/verify-native.ts'
import { parseReport } from '../../hooks/lib/brief.ts'
import { checkArgv } from '../../hooks/lib/allow.ts'
import { gateTemplatesOf } from '../../hooks/lib/gates.ts'

const TMP = fileURLToPath(new URL('../.tmp/', import.meta.url))
const GATE_MAP = { check: 'bash gate.sh' }
const ALLOW = { gateTemplates: gateTemplatesOf(GATE_MAP) }

/** Setup only (not through the allowlist): a fixed identity, no hooks, no signing. */
function sh(dir, ...args) {
  return execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { encoding: 'utf8' }).trim()
}

function write(dir, path, text) {
  const full = join(dir, path)
  mkdirSync(full.slice(0, full.lastIndexOf('/')), { recursive: true })
  writeFileSync(full, text)
}

/**
 * A repo with main (README.md, gate.sh) and agent/ops/T-1 carrying two
 * commits (src/a.ts, then docs/x.md); `other` is a branch off main with its
 * own commit. The gate passes while src/a.ts exists.
 */
function makeRepo() {
  mkdirSync(TMP, { recursive: true })
  const dir = mkdtempSync(join(TMP, 'repo-'))
  execFileSync('git', ['init', '-q', '-b', 'main', dir])
  write(dir, 'README.md', '# t\n')
  write(dir, 'gate.sh', 'test -f src/a.ts\n')
  write(dir, 'src/old/x.md', 'a moved file with enough text to be detected as a rename\n')
  sh(dir, 'add', '-A')
  sh(dir, 'commit', '-q', '-m', 'base')
  sh(dir, 'checkout', '-q', '-b', 'other')
  write(dir, 'other.txt', 'x\n')
  sh(dir, 'add', '-A')
  sh(dir, 'commit', '-q', '-m', 'other')
  const otherSha = sh(dir, 'rev-parse', '--short', 'HEAD')
  sh(dir, 'checkout', '-q', 'main')
  sh(dir, 'checkout', '-q', '-b', 'agent/ops/T-1')
  write(dir, 'src/a.ts', 'export const a = 1\n')
  sh(dir, 'add', '-A')
  sh(dir, 'commit', '-q', '-m', 'one')
  write(dir, 'docs/x.md', 'x\n')
  sh(dir, 'add', '-A')
  sh(dir, 'commit', '-q', '-m', 'two')
  return { dir, sha: sh(dir, 'rev-parse', '--short', 'HEAD'), otherSha }
}

function io() {
  const ran = []
  const refused = []
  const files = {}
  return {
    ran,
    refused,
    files,
    exec: async (argv, init) => {
      const check = checkArgv(argv, ALLOW)
      if (!check.ok) {
        refused.push(argv.join(' '))
        return { ok: false, why: `refused: ${check.reason}` }
      }
      ran.push(argv.join(' '))
      const r = spawnSync(argv[0], argv.slice(1), { cwd: init?.cwd, encoding: 'utf8', timeout: init?.timeoutMs ?? 30000 })
      if (r.error) return { ok: false, why: String(r.error) }
      return { ok: true, exitCode: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
    },
    write: async (path, text) => {
      files[path] = text
    },
    // GH-20: what register.ts does through $.fs, with Node's own fs and sha-256
    readRed: async path => {
      if (!existsSync(path)) return { exists: false }
      const bytes = readFileSync(path)
      return { exists: true, bytes: bytes.length, text: bytes.toString('utf8'), hash: createHash('sha256').update(bytes).digest('hex') }
    },
  }
}

const BRIEF = '[[brief v=1 task=T-1 subtask=main purpose=build tier=standard scope=src/**,docs/ forbid=secrets/** gate=check budget=2-attempts report=chassis.report.v1]]\n\nbody\n'
const report = (f) => parseReport(`[[report v=1 task=T-1 subtask=main branch=${f.branch ?? 'agent/ops/T-1'} pr=none sha=${f.sha} gate=${f.gate ?? 'pass'} files=${f.files ?? 'src/a.ts,docs/x.md'}]]`)
const input = (repo, f) => ({ repo, report: report(f), briefText: BRIEF, gateMap: GATE_MAP, allowed: argv => checkArgv(argv, ALLOW).ok, filesPath: '/x/.delegation/T-1/files.txt' })
const BRIEF_RED = BRIEF.replace(' gate=check', ' red_test="bash gate.sh" gate=check')

describe('5G: native verify against a real git repository', () => {
  test('two commits on the branch, everything as reported: consistent', async () => {
    const { dir, sha } = makeRepo()
    try {
      const t = io()
      const r = await verifyNative(input(dir, { sha }), t)
      expect(t.refused).toEqual([])
      expect(r.lines).toContain('claim branch: held — refs/heads/agent/ops/T-1')
      expect(r.lines).toContain('claim files: held — files= matches the sha delta exactly')
      expect(r.lines).toContain(`claim gate: held — gate green at ${sha} (gate=pass confirmed)`)
      expect(r.verdict).toBe('consistent')
      // files.txt is the actual delta in git's order, not the report's
      expect(t.files['/x/.delegation/T-1/files.txt']).toBe('docs/x.md\nsrc/a.ts\n')
      expect(t.ran).toContain('bash gate.sh')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('GH-102: a worker commit that git mv-s a file lists it once, at the new path: held', async () => {
    const { dir } = makeRepo()
    try {
      mkdirSync(join(dir, 'src/new'), { recursive: true })
      sh(dir, 'mv', 'src/old/x.md', 'src/new/x.md')
      sh(dir, 'commit', '-q', '-m', 'move')
      const sha = sh(dir, 'rev-parse', '--short', 'HEAD')
      const t = io()
      const r = await verifyNative(input(dir, { sha, files: 'src/a.ts,docs/x.md,src/new/x.md' }), t)
      expect(t.refused).toEqual([])
      expect(r.lines).toContain('claim files: held — files= matches the sha delta exactly')
      const both = await verifyNative(input(dir, { sha, files: 'src/a.ts,docs/x.md,src/old/x.md,src/new/x.md' }), io())
      expect(both.lines).toContain('claim files: held — files= matches the sha delta exactly (1 rename collapsed)')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a sha that is not on the branch: refuted', async () => {
    const { dir, otherSha } = makeRepo()
    try {
      const r = await verifyNative(input(dir, { sha: otherSha }), io())
      expect(r.verdict).toBe('refuted')
      expect(r.lines).toContain(`claim sha: failed — sha ${otherSha} exists but is NOT reachable on agent/ops/T-1`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a dirty tree: the gate is unchecked and never run', async () => {
    const { dir, sha } = makeRepo()
    try {
      write(dir, 'src/b.ts', 'uncommitted\n')
      const t = io()
      const r = await verifyNative(input(dir, { sha }), t)
      expect(r.verdict).toBe('unverified')
      expect(r.lines).toContain('claim gate: unchecked — tree not at sha: 1 uncommitted path in the worktree; the gate was not re-run')
      expect(t.ran.includes('bash gate.sh')).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('files= that misses a changed path: refuted, naming it', async () => {
    const { dir, sha } = makeRepo()
    try {
      const r = await verifyNative(input(dir, { sha, files: 'src/a.ts' }), io())
      expect(r.verdict).toBe('refuted')
      expect(r.lines).toContain('claim files: failed — files= does not match the actual delta (omits or invents a path): omits docs/x.md')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a sha that does not exist: refuted as a fabrication', async () => {
    const { dir } = makeRepo()
    try {
      const r = await verifyNative(input(dir, { sha: 'deadbeef' }), io())
      expect(r.verdict).toBe('refuted')
      expect(r.lines).toContain(`claim sha: failed — sha 'deadbeef' does not exist in ${dir} (fabrication)`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a red gate under gate=pass: refuted', async () => {
    const { dir } = makeRepo()
    try {
      sh(dir, 'rm', '-q', 'src/a.ts')
      sh(dir, 'commit', '-q', '-m', 'drop a')
      const sha = sh(dir, 'rev-parse', '--short', 'HEAD')
      const r = await verifyNative(input(dir, { sha, files: 'docs/x.md' }), io())
      expect(r.verdict).toBe('refuted')
      expect(r.lines).toContain(`claim gate: failed — gate=pass claimed but the gate is RED at ${sha} (exit 1)`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('GH-20: a red file in the worktree (.delegation/ ignored, so the tree stays clean): the red claim holds with its sha-256', async () => {
    const { dir, sha } = makeRepo()
    try {
      writeFileSync(join(dir, '.git/info/exclude'), '.delegation/\n')
      write(dir, '.delegation/T-1/red-1.txt', 'bash gate.sh\nexit code 1: src/a.ts not found\n')
      const body = `${BRIEF_RED.split('\n')[0]}\n\nbody\n`
      const rep = parseReport(`[[report v=1 task=T-1 subtask=main branch=agent/ops/T-1 pr=none sha=${sha} gate=pass red=.delegation/T-1/red-1.txt files=src/a.ts,docs/x.md]]`)
      const t = io()
      const r = await verifyNative({ ...input(dir, { sha }), briefText: body, report: rep }, t)
      expect(t.refused).toEqual([])
      expect(r.lines).toContain(`claim gate: held — gate green at ${sha} (gate=pass confirmed)`)
      expect(r.lines).toContain('claim red: held — .delegation/T-1/red-1.txt, 45 bytes, first failure line: exit code 1: src/a.ts not found')
      expect(r.verdict).toBe('consistent')
      expect(r.red?.hash).toBe(createHash('sha256').update('bash gate.sh\nexit code 1: src/a.ts not found\n').digest('hex'))
      // the same file named again by a later attempt is attempt 1's file again
      const again = await verifyNative({ ...input(dir, { sha }), briefText: body, report: rep, priorRed: [{ attempt: 1, hash: r.red?.hash }] }, io())
      expect(again.verdict).toBe('refuted')
      expect(again.lines).toContain("claim red: failed — red evidence is attempt 1's file again (red=.delegation/T-1/red-1.txt is byte-identical to it)")
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// GH-16: repo=here against a real checkout: the brain's main, dirty, shared with another worker
describe('GH-16: repo=here against a real git checkout', () => {
  const HERE_BRIEF = '[[brief v=1 task=GH-16 subtask=main purpose=build tier=standard scope=src/**,docs/ forbid=secrets/** gate=check repo=here ignore=.delegation/** budget=2-attempts report=chassis.report.v1]]\n\nbody\n'
  function makeCheckout() {
    mkdirSync(TMP, { recursive: true })
    const dir = mkdtempSync(join(TMP, 'here-'))
    execFileSync('git', ['init', '-q', '-b', 'main', dir])
    write(dir, 'src/a.ts', 'export const a = 1\n')
    write(dir, 'docs/old.md', 'old\n')
    write(dir, 'gate.sh', 'test -f src/a.ts && test -f docs/new.md\n')
    sh(dir, 'add', '-A')
    sh(dir, 'commit', '-q', '-m', 'base')
    // the worker's changes, never committed: unstaged, staged, a staged rename
    write(dir, 'src/a.ts', 'export const a = 2\n')
    write(dir, 'src/new.ts', 'export const n = 1\n')
    sh(dir, 'add', 'src/new.ts')
    sh(dir, 'mv', 'docs/old.md', 'docs/new.md')
    // the brain's scratch and another in-flight worker's file, untracked
    write(dir, '.delegation/briefs/GH-16.brief.md', HERE_BRIEF)
    write(dir, 'src/b.ts', 'export const b = 1\n')
    return dir
  }
  const hereInput = (dir, others, files = 'src/a.ts,src/new.ts,docs/new.md') => ({
    repo: dir,
    here: true,
    report: parseReport(`[[report v=1 task=GH-16 subtask=main branch=main pr=none sha=HEAD gate=pass files=${files}]]`),
    briefText: HERE_BRIEF,
    gateMap: GATE_MAP,
    allowed: argv => checkArgv(argv, ALLOW).ok,
    filesPath: '/x/.delegation/GH-16/files.txt',
    others,
  })

  test('the dirty-tree delta less ignore= and the other card: consistent, the gate run on the dirty tree', async () => {
    const dir = makeCheckout()
    try {
      const t = io()
      const r = await verifyNative(hereInput(dir, [{ card: 'GH-19', files: ['src/b.ts'] }]), t)
      expect(t.refused).toEqual([])
      expect(r.lines).toContain(`claim branch: held — main is the current branch of ${dir}`)
      expect(r.lines).toContain('ignored: 1 path by ignore= (.delegation/briefs/GH-16.brief.md), 1 path belonging to GH-19 (src/b.ts)')
      expect(r.lines).toContain('claim files: held — files= matches the dirty-tree delta exactly')
      expect(r.verdict).toBe('consistent')
      expect(t.ran).toContain('bash gate.sh')
      expect(t.ran.some(c => c.includes('worktree') || c.includes('fetch'))).toBe(false)
      // the rename is its new path only
      expect((t.files['/x/.delegation/GH-16/files.txt'] ?? '').split('\n').filter(Boolean).sort()).toEqual(['docs/new.md', 'src/a.ts', 'src/new.ts'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test("without the other card in flight, its file is in the delta: refuted, naming it", async () => {
    const dir = makeCheckout()
    try {
      const r = await verifyNative(hereInput(dir, []), io())
      expect(r.verdict).toBe('refuted')
      expect(r.lines).toContain('claim files: failed — files= does not match the actual delta (omits or invents a path): omits src/b.ts')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('MOD-272: a worker rebased onto a newer main keeps only its own delta', () => {
  const BRIEF_F = (base) => `[[brief v=1 task=T-1 subtask=main purpose=build tier=standard scope=src/**,docs/ forbid=secrets/** gate=check base=${base} budget=2-attempts report=chassis.report.v1]]\n\nbody\n`
  // dispatch at X; another branch adds forbidden secrets/f.txt and is merged into main (Y); the worker branch is rebased onto Y
  function setup(workerAddsF) {
    const { dir } = makeRepo()
    const x = sh(dir, 'rev-parse', 'main')
    sh(dir, 'checkout', '-q', 'main')
    write(dir, 'secrets/f.txt', 'f\n')
    sh(dir, 'add', '-A')
    sh(dir, 'commit', '-q', '-m', 'other card merged')
    sh(dir, 'checkout', '-q', 'agent/ops/T-1')
    if (workerAddsF) {
      write(dir, 'secrets/mine.txt', 'm\n')
      sh(dir, 'add', '-A')
      sh(dir, 'commit', '-q', '-m', 'worker forbidden')
    }
    sh(dir, 'rebase', '-q', 'main')
    return { dir, x, sha: sh(dir, 'rev-parse', '--short', 'HEAD') }
  }
  const run = (dir, x, sha, files) => verifyNative({ ...input(dir, { sha, files }), briefText: BRIEF_F(x) }, io())

  test('the delta excludes the file main gained; the scope line names the rebase', async () => {
    const { dir, x, sha } = setup(false)
    try {
      const r = await run(dir, x, sha, 'src/a.ts,docs/x.md')
      expect(r.lines.some(l => l.startsWith('claim scope: held') && l.includes('since main (rebased past '))).toBe(true)
      expect(r.lines).toContain('claim files: held — files= matches the sha delta exactly')
      expect(r.verdict).toBe('consistent')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('MOD-499: the scope line names the ref the newest base came from, not always main', async () => {
    const { dir, x, sha } = setup(false)
    try {
      // main goes back to the dispatch commit; only origin/main holds the newer one the worker rebased onto
      sh(dir, 'update-ref', 'refs/remotes/origin/main', 'main')
      sh(dir, 'branch', '-f', 'main', x)
      const r = await run(dir, x, sha, 'src/a.ts,docs/x.md')
      expect(r.lines.some(l => l.startsWith('claim scope: held') && l.includes('since origin/main (rebased past '))).toBe(true)
      expect(r.lines.some(l => l.includes('since main (rebased past '))).toBe(false)
      expect(r.verdict).toBe('consistent')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a worker that itself adds the forbidden file is still refuted', async () => {
    const { dir, x, sha } = setup(true)
    try {
      const r = await run(dir, x, sha, 'src/a.ts,docs/x.md,secrets/mine.txt')
      expect(r.lines.some(l => l.startsWith('claim scope: failed') && l.includes('secrets/mine.txt'))).toBe(true)
      expect(r.verdict).toBe('refuted')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a worker that did not rebase gets the recorded base, no rebase note', async () => {
    const { dir } = makeRepo()
    try {
      const x = sh(dir, 'rev-parse', 'main')
      const sha = sh(dir, 'rev-parse', '--short', 'HEAD')
      const r = await run(dir, x, sha, 'src/a.ts,docs/x.md')
      expect(r.lines.some(l => l.includes('rebased past'))).toBe(false)
      expect(r.verdict).toBe('consistent')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// MOD-372 (#512): the built-in findings gate, judged by the verifier in a real repository
const SPIKE_BRIEF = '[[brief v=1 task=T-1 subtask=main purpose=build tier=standard scope=src/**,docs/,findings/ forbid=secrets/** gate=findings findings=findings/spike.md sources=docs.example.com verdicts=adopt,defer,reject budget=2-attempts report=chassis.report.v1]]\n\n## The card\n\n## Questions\n\n1. Does X hold? (verdict)\n2. Where is Y?\n'
const SPIKE_FILES = 'src/a.ts,docs/x.md,findings/spike.md'
const GOOD = ['# Findings', '', '## Q1', 'X holds, see src/a.ts:12 and https://docs.example.com/page.', 'Verdict: adopt', '', '## Q2', 'Unanswered: the docs were silent on Y.', '', '## Decisions this implies', '- adopt X', ''].join('\n')
const MISSING_Q2 = ['# Findings', '', '## Q1', 'Verdict: adopt', 'src/a.ts:12', '', '## Decisions this implies', '- adopt X', ''].join('\n')
const GOOD_SUMMARY = 'findings/spike.md: 2 questions, 1 answered, 1 unanswered, 2 citations, 0 flags'

/** makeRepo plus one commit on the branch: the findings file (text), or another file when text is undefined. */
function spikeRepo(text) {
  const { dir } = makeRepo()
  if (text !== undefined) write(dir, 'findings/spike.md', text)
  else write(dir, 'findings/other.txt', 'x\n')
  sh(dir, 'add', '-A')
  sh(dir, 'commit', '-q', '-m', 'findings')
  return { dir, sha: sh(dir, 'rev-parse', '--short', 'HEAD') }
}

const spikeInput = (repo, f, brief = SPIKE_BRIEF, map = GATE_MAP) => ({ ...input(repo, f), briefText: brief, gateMap: map })

describe('MOD-372: the built-in findings gate on a real repository', () => {
  test('a clean findings file at the sha under gate=findings: held, and its tree recorded', async () => {
    const { dir, sha } = spikeRepo(GOOD)
    try {
      const t = io()
      const r = await verifyNative(spikeInput(dir, { sha, files: SPIKE_FILES }), t)
      expect(t.refused).toEqual([])
      expect(r.lines).toContain(`claim gate: held — findings gate green at ${sha}: ${GOOD_SUMMARY}`)
      expect(r.lines.some(l => l.includes('not re-run'))).toBe(false)
      expect(t.ran.some(c => c.includes('gate.sh'))).toBe(false)
      expect(r.gateTree?.findings).toBe(sh(dir, 'rev-parse', 'HEAD^{tree}'))
      expect(r.verdict).toBe('consistent')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a findings file that misses a question under gate=pass: refuted, the problem line shown', async () => {
    const { dir, sha } = spikeRepo(MISSING_Q2)
    try {
      const r = await verifyNative(spikeInput(dir, { sha, files: SPIKE_FILES }), io())
      expect(r.lines).toContain(`claim gate: failed — gate=pass claimed but the findings gate is RED at ${sha}: 1 problem(s), first: Q2 has no section`)
      expect(r.lines).toContain('  - Q2 has no section')
      expect(r.verdict).toBe('refuted')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('MOD-460: a first problem longer than 160 characters is cut in the claim, with the cut marked', async () => {
    const long = `https://evil.example.net/${'p'.repeat(200)}`
    const body = GOOD.replace('see src/a.ts:12 and https://docs.example.com/page.', `see src/a.ts:12 and ${long}`)
    const { dir, sha } = spikeRepo(body)
    try {
      const r = await verifyNative(spikeInput(dir, { sha, files: SPIKE_FILES }), io())
      const full = `${long} is not under an allowed source (docs.example.com)`
      expect(full.length > 160).toBe(true)
      expect(r.lines).toContain(`claim gate: failed — gate=pass claimed but the findings gate is RED at ${sha}: 1 problem(s), first: ${full.slice(0, 159)}…`)
      expect(r.verdict).toBe('refuted')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('the findings file absent at the sha: refuted with not found', async () => {
    const { dir, sha } = spikeRepo(undefined)
    try {
      const r = await verifyNative(spikeInput(dir, { sha, files: 'src/a.ts,docs/x.md,findings/other.txt' }), io())
      expect(r.lines).toContain(`claim gate: failed — gate=pass claimed but the findings gate is RED at ${sha}: 1 problem(s), first: findings file findings/spike.md not found`)
      expect(r.lines).toContain('  - findings file findings/spike.md not found')
      expect(r.verdict).toBe('refuted')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('gate=findings,check: the built-in check and the gateMap command both claim', async () => {
    const { dir, sha } = spikeRepo(GOOD)
    try {
      const t = io()
      const r = await verifyNative(spikeInput(dir, { sha, files: SPIKE_FILES }, SPIKE_BRIEF.replace('gate=findings ', 'gate=findings,check ')), t)
      expect(r.lines).toContain(`claim gate: held — findings gate green at ${sha}: ${GOOD_SUMMARY}`)
      expect(r.lines).toContain(`claim gate: held — gate green at ${sha} (gate=pass confirmed)`)
      expect(t.ran).toContain('bash gate.sh')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a gateMap with its own findings id and no findings= in the brief: the map command runs', async () => {
    const { dir, sha } = makeRepo()
    try {
      const t = io()
      const r = await verifyNative(spikeInput(dir, { sha }, BRIEF.replace(' gate=check', ' gate=findings'), { ...GATE_MAP, findings: 'bash gate.sh' }), t)
      expect(t.ran).toContain('bash gate.sh')
      expect(r.lines).toContain(`claim gate: held — gate green at ${sha} (gate=pass confirmed)`)
      expect(r.lines.some(l => l.includes('findings gate'))).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('findings= outside the repo: the gate is not run and the claim is unchecked', async () => {
    const { dir, sha } = spikeRepo(GOOD)
    try {
      const r = await verifyNative(spikeInput(dir, { sha, files: SPIKE_FILES }, SPIKE_BRIEF.replace('findings=findings/spike.md', 'findings=../spike.md')), io())
      expect(r.lines).toContain('claim gate: unchecked — findings gate not run: findings= must be a path inside the repo')
      expect(r.verdict).not.toBe('refuted')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
