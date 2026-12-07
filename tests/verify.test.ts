import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, sessionStart, brainSpawn, ROOT, SCRATCH, type RunAnswer } from './harness'
import {
  isFailing,
  advise,
  verdictLine,
  detectRateLimit,
  RATE_LIMIT_MARKERS,
  rateLimitedVerdict,
  contextBlock,
  budgetDenyMessage,
  scratchFor,
  filesPathFor,
  resumeText,
  isProveResume,
  uncheckedClaimLines,
  gateTimedOut,
  amendedLine,
  amendPendingLine,
  amendMalformedLine,
  amendApprovalLine,
  branchDelta,
  isWorkPresentDeny,
  newestRed,
  probeWork,
  sameCommit,
  syntheticReport,
  verifyAdvice,
  workPresentDeny,
  workPresentLine,
  type GitExec,
} from '../hooks/lib/verify'
import {
  nextAttempt,
  attemptsFor,
  lineageResumes,
  escalatesOn,
  escalationSource,
  holdSource,
  judgedShas,
  patchRecord,
  priorRedHashes,
  type AttemptRecord,
} from '../hooks/lib/attempts'

describe('where files.txt goes', () => {
  test('scratch and files.txt sit beside the briefs folder', () => {
    expect(scratchFor('/tmp/s/scratchpad/briefs/FE-1.brief.md')).toBe('/tmp/s/scratchpad')
    expect(scratchFor('/elsewhere/FE-1.brief.md')).toBe('/elsewhere')
    expect(filesPathFor('/tmp/s/scratchpad', 'FE-1')).toBe('/tmp/s/scratchpad/FE-1/files.txt')
  })
})

describe('verdict, advice and budgets', () => {
  test('failing means refuted, no-report, or a report that says gate=fail', () => {
    expect(isFailing('refuted')).toBe(true)
    expect(isFailing('no-report')).toBe(true)
    expect(isFailing('unverified', 'fail')).toBe(true)
    expect(isFailing('unverified', 'pass')).toBe(false)
    expect(isFailing('consistent')).toBe(false)
  })
  const base = { task: 'FE-1', adhoc: false, briefPath: '/s/briefs/FE-1.brief.md', agentId: 'agent-7' }
  test('first failing verdict: resume the same worker', () => {
    const a = advise({ ...base, verdict: 'refuted', attempts: 1, budget: 2, lineageResumes: 0, tier: 'standard' })
    expect(a.kind).toBe('resume')
    expect(a.next).toBe('resume agent=agent-7 — SendMessage it the verifier lines below')
  })
  describe('MOD-96 (#147): a gate the verifier stopped at its time limit', () => {
    const stopped = 'claim gate: unchecked — gate test did not run: Error: process timed out after 540000 ms'
    const inp = { ...base, verdict: 'unverified' as const, reportGate: 'pass', attempts: 1, budget: 3, lineageResumes: 0, tier: 'standard' as const, sha: 'a1b2c3d' }
    test('the helper reads the gate id and the limit from the claim line; a failed or unstarted gate is not one', () => {
      expect(gateTimedOut(stopped)).toEqual({ id: 'test', minutes: 9 })
      expect(gateTimedOut('claim gate: unchecked — gate node did not run: aborted after 300000 ms')).toEqual({ id: 'node', minutes: 5 })
      expect(gateTimedOut('claim gate: unchecked — gate test did not run: refused: not allowed')).toBeUndefined()
      expect(gateTimedOut('claim gate: unchecked — gate not re-run: test (not in gateMap)')).toBeUndefined()
      expect(gateTimedOut('claim gate: failed — gate=pass claimed but the gate is RED at a1b2c3d (exit 1)')).toBeUndefined()
      expect(gateTimedOut('claim red: unchecked — gate x did not run: timed out')).toBeUndefined()
    })
    test('the only unchecked claim: a check naming the by-hand run and the --verify re-run, no resume', () => {
      const a = advise({ ...inp, lines: [stopped] })
      expect(a.kind).toBe('check')
      expect(a.next).toBe('gate test hit the verifier\'s 9-minute limit: time it by hand in the worktree, then re-run the verifier with `/dispatch FE-1 --verify a1b2c3d` (no attempt spent)')
      expect(a.next).not.toContain('resume')
    })
    test('without a sha the line still says --verify', () => {
      const a = advise({ ...inp, sha: undefined, lines: [stopped] })
      expect(a.next).toContain('`/dispatch FE-1 --verify <sha>`')
    })
    test('a gate that failed to start keeps the resume advice', () => {
      const a = advise({ ...inp, lines: ['claim gate: unchecked — gate test did not run: refused: not allowed'] })
      expect(a.kind).toBe('resume')
    })
    test('mixed with another unchecked claim: still a resume, the prove list saying the gate need not be proved', () => {
      const a = advise({ ...inp, lines: [stopped, 'claim red: unchecked — no red= evidence named; the brief asks for the red test\'s failing output'] })
      expect(a.kind).toBe('resume')
      expect(a.next).toContain('gate (timed out at the verifier\'s 9-minute limit; the worker need not prove it)')
      expect(a.next).toContain('red (no red= evidence named')
    })
    test('a refuted verdict is unchanged', () => {
      expect(advise({ ...inp, verdict: 'refuted', lines: [stopped] }).kind).toBe('resume')
    })
  })
  test('second failing verdict: respawn at the next tier with the same brief', () => {
    const a = advise({ ...base, verdict: 'refuted', attempts: 2, budget: 3, lineageResumes: 1, tier: 'standard' })
    expect(a.kind).toBe('respawn')
    expect(a.tier).toBe('frontier')
    expect(a.next).toBe('respawn at frontier — same brief /s/briefs/FE-1.brief.md, make the spawn block below (it names the model)')
  })
  test('GH-104: a no-report is a reporting defect: the first resumes, the second respawns at the SAME tier', () => {
    expect(advise({ ...base, verdict: 'no-report', attempts: 1, budget: 3, lineageResumes: 0, tier: 'standard' }).next).toBe('resume agent=agent-7 — SendMessage it the verifier lines below')
    const a = advise({ ...base, verdict: 'no-report', attempts: 2, budget: 3, lineageResumes: 1, tier: 'standard' })
    expect(a).toEqual({ kind: 'respawn', tier: 'standard', next: 'respawn at standard — same brief /s/briefs/FE-1.brief.md, make the spawn block below (it names the model)' })
    // escalation stays for a confirmed gate=fail; an unconfirmed one (unverified) holds the tier
    expect(advise({ ...base, verdict: 'consistent', reportGate: 'fail', attempts: 2, budget: 3, lineageResumes: 1, tier: 'standard' }).tier).toBe('frontier')
    expect(advise({ ...base, verdict: 'unverified', reportGate: 'fail', attempts: 2, budget: 3, lineageResumes: 1, tier: 'standard' }).tier).toBe('standard')
    expect(escalatesOn('refuted')).toBe(true)
    expect(escalatesOn('consistent', 'fail')).toBe(true)
    expect(escalatesOn('unverified', 'fail')).toBe(false)
    expect(escalatesOn('no-report')).toBe(false)
  })
  test('GH-115: a scope refute advises the amend and never escalates; a files refute says to list the paths', () => {
    const scope = ['claim sha: held — abc', 'claim scope: failed — out-of-scope path: hooks/x.ts']
    const a = advise({ ...base, verdict: 'refuted', attempts: 1, budget: 3, lineageResumes: 0, tier: 'standard', lines: scope })
    expect(a.kind).toBe('resume')
    expect(a.next).toBe('resume agent=agent-7 — amend: [[amend v=1 scope+=hooks/x.ts reason=…]] (the path is outside scope; a scope refute never escalates)')
    const again = advise({ ...base, verdict: 'refuted', attempts: 2, budget: 3, lineageResumes: 1, tier: 'standard', lines: scope })
    expect(again).toEqual({ kind: 'respawn', tier: 'standard', next: 'respawn at standard — same brief /s/briefs/FE-1.brief.md, make the spawn block below (it names the model) (held: a scope refute)' })
    // MOD-22: a stray file in a folder outside the repo is to be removed first
    const outside = advise({ ...base, verdict: 'refuted', attempts: 1, budget: 3, lineageResumes: 0, tier: 'standard', lines: ['claim scope: failed — out-of-scope path: /out/notes/scratch.txt (outside delta, +1 more)'] })
    expect(outside.next).toBe('resume agent=agent-7 — remove /out/notes/scratch.txt, or amend: [[amend v=1 scope+=/out/notes/scratch.txt reason=…]] (the path is outside scope; a scope refute never escalates)')
    const files = advise({ ...base, verdict: 'refuted', attempts: 1, budget: 3, lineageResumes: 0, tier: 'standard', lines: ['claim files: failed — extra paths: a.ts'] })
    expect(files.next).toBe('resume agent=agent-7 — list the paths named above in files= (or revert the extras)')
    // MOD-376: gate green and a sha: re-judge at the same sha; the old resume path stays for a gate fail
    const rejudge = advise({ ...base, verdict: 'refuted', attempts: 1, budget: 3, lineageResumes: 0, tier: 'standard', reportGate: 'pass', sha: 'abc1234', lines: ['claim files: failed — extra paths: a.ts'] })
    expect(rejudge).toEqual({ kind: 'check', next: "files= is wrong, not the tree: check the paths named above are the worker's, then dispatch task=FE-1 verify=abc1234 (re-judges this attempt against the delta; no attempt spent); else resume agent=agent-7 — revert the extras" })
    const gateFail = advise({ ...base, verdict: 'refuted', attempts: 1, budget: 3, lineageResumes: 0, tier: 'standard', reportGate: 'fail', sha: 'abc1234', lines: ['claim files: failed — extra paths: a.ts'] })
    expect(gateFail.next).toBe('resume agent=agent-7 — list the paths named above in files= (or revert the extras)')
    const gate = advise({ ...base, verdict: 'refuted', attempts: 2, budget: 3, lineageResumes: 1, tier: 'standard', lines: ['claim gate: failed — x'] })
    expect(gate.tier).toBe('frontier')
  })
  test('MOD-55: a gate failure with a held forbid-= amend advises approve then resume; never escalates; an exhausted budget still stops', () => {
    const block = '[[amend v=1 forbid-=tests/old.test.ts scope+=tests/old.test.ts reason=the old test pins the value]]'
    const lines = ['claim gate: failed — x', amendApprovalLine({ block }, '/s/briefs/FE-1.brief.md')]
    const want = 'approve the amend (append it to /s/briefs/FE-1.brief.md), then resume agent=agent-7 to make the fix; or refuse it'
    // a confirmed gate=fail
    const confirmed = advise({ ...base, verdict: 'consistent', reportGate: 'fail', attempts: 1, budget: 3, lineageResumes: 0, tier: 'standard', lines })
    expect(confirmed).toEqual({ kind: 'resume', next: want })
    // a gate refute, later in the lineage: still the approve step, same tier
    const refuted = advise({ ...base, verdict: 'refuted', attempts: 2, budget: 3, lineageResumes: 1, tier: 'standard', lines })
    expect(refuted).toEqual({ kind: 'resume', next: want })
    // no agent left: the same brief respawned at the same tier
    const gone = advise({ ...base, agentId: undefined, verdict: 'consistent', reportGate: 'fail', attempts: 2, budget: 3, lineageResumes: 1, tier: 'standard', lines })
    expect(gone.kind).toBe('respawn')
    expect(gone.tier).toBe('standard')
    expect(gone.next.startsWith('approve the amend (append it to /s/briefs/FE-1.brief.md), then respawn at standard — same brief /s/briefs/FE-1.brief.md')).toBe(true)
    expect(gone.next.endsWith('; or refuse it')).toBe(true)
    // a scope+= approval line without forbid-= is not this branch
    const plain = advise({ ...base, verdict: 'consistent', reportGate: 'fail', attempts: 1, budget: 3, lineageResumes: 0, tier: 'standard', lines: ['amend needs approval: [[amend v=1 scope-=a.ts reason=x]] — append it'] })
    expect(plain.next).toBe('resume agent=agent-7 — SendMessage it the verifier lines below')
    // an exhausted budget still stops
    expect(advise({ ...base, verdict: 'consistent', reportGate: 'fail', attempts: 3, budget: 3, lineageResumes: 1, tier: 'standard', lines }).kind).toBe('exhausted')
  })
  test('attempts at budget: exhausted, with the deny wording', () => {
    const a = advise({ ...base, verdict: 'refuted', attempts: 2, budget: 2, lineageResumes: 1, tier: 'standard' })
    expect(a.kind).toBe('exhausted')
    expect(a.next).toBe("stop — budget exhausted for FE-1 (2 attempts); raise budget= in the task's brief to continue (the ladder resumes from attempt 2, the brief is re-read)")
    expect(budgetDenyMessage('FE-1', 2)).toBe("budget exhausted for FE-1 (2 attempts); raise budget= in the task's brief to continue (the ladder resumes from attempt 2, the brief is re-read)")
  })
  test('consistent accepts; unverified is not a pass; ad hoc spawns get no escalation', () => {
    expect(advise({ ...base, verdict: 'consistent', attempts: 1, budget: 2, lineageResumes: 0, tier: 'standard' }).kind).toBe('accept')
    expect(advise({ ...base, verdict: 'unverified', attempts: 1, budget: 2, lineageResumes: 0, tier: 'standard' }).next).toBe('check by hand — unverified is not a pass')
    expect(advise({ ...base, adhoc: true, verdict: 'no-report', attempts: 1, budget: 2, lineageResumes: 0, tier: 'standard' }).kind).toBe('none')
  })
  test('GH-1 item 5: unverified with an agent and budget left resumes, naming each unchecked claim and its reason', () => {
    const lines = [
      'claim branch: held — refs/heads/agent/frontend/FE-1',
      'claim gate: unchecked — tree not at sha: 1 uncommitted path in the worktree; the gate was not re-run',
      `claim red: unchecked — ${'x'.repeat(200)}`,
    ]
    const a = advise({ ...base, verdict: 'unverified', attempts: 1, budget: 2, lineageResumes: 1, tier: 'standard', lines })
    expect(a.kind).toBe('resume')
    expect(a.next).toBe(`resume agent=agent-7 — prove: gate (tree not at sha: 1 uncommitted path in the worktree; the gate was not re-run), red (${'x'.repeat(159)}…)`)
    // past the budget, or with no agent, today's text
    expect(advise({ ...base, verdict: 'unverified', attempts: 2, budget: 2, lineageResumes: 0, tier: 'standard', lines }).next).toBe('check by hand — unverified is not a pass')
    expect(advise({ ...base, agentId: undefined, verdict: 'unverified', attempts: 1, budget: 2, lineageResumes: 0, tier: 'standard', lines }).next).toBe('check by hand — unverified is not a pass')
  })
  test('MOD-59: red unchecked only for a missing failure marker, gate=pass, is a check by hand, not a resume', () => {
    const noMarker = 'claim red: unchecked — no failure marker found in red=.delegation/FE-1/red-1.txt (40 bytes); a state check\'s red file ends with an "expected: …; got: …" line'
    const inp = { ...base, verdict: 'unverified' as const, attempts: 1, budget: 2, lineageResumes: 0, tier: 'standard' as const, reportGate: 'pass' as const, lines: ['claim branch: held — refs/heads/x', noMarker] }
    expect(advise(inp)).toEqual({ kind: 'check', next: 'check red by hand — no failure marker in .delegation/FE-1/red-1.txt; if it shows the red state, accept; else resume agent=agent-7 — prove: red' })
    expect(advise({ ...inp, agentId: undefined })).toEqual({ kind: 'check', next: 'check red by hand — no failure marker in .delegation/FE-1/red-1.txt; if it shows the red state, accept' })
    // red plus another unchecked claim: a resume to prove both, as today
    const both = advise({ ...inp, lines: ['claim gate: unchecked — gate not re-run: test (not in gateMap)', noMarker] })
    expect(both.kind).toBe('resume')
    expect(both.next).toContain('resume agent=agent-7 — prove: gate (')
    // red unchecked for another reason: a resume, as today
    const unnamed = advise({ ...inp, lines: ["claim red: unchecked — no red= evidence named; the brief asks for the red test's failing output"] })
    expect(unnamed.kind).toBe('resume')
    expect(unnamed.next).toBe("resume agent=agent-7 — prove: red (no red= evidence named; the brief asks for the red test's failing output)")
  })
  test('GH-1 item 2: a cardless hand-back accepts when consistent, else says check the diff; never resume or respawn', () => {
    const cardless = { ...base, adhoc: true, cardless: true, attempts: 1, budget: 3, lineageResumes: 0, tier: 'standard' as const }
    expect(advise({ ...cardless, verdict: 'consistent' })).toEqual({ kind: 'accept', next: 'accept' })
    for (const verdict of ['unverified', 'refuted'] as const) expect(advise({ ...cardless, verdict, lines: ['claim gate: unchecked — x'] })).toEqual({ kind: 'check', next: 'check the diff' })
    expect(advise({ ...cardless, verdict: 'consistent', reportGate: 'fail' }).next).toBe('check the diff')
  })
  test('the verdict line and the context cap', () => {
    const line = verdictLine({ verdict: 'refuted', task: 'FE-1', attempt: 1, budget: 2, next: 'resume agent=a — x' })
    expect(line).toBe('chassis-delegation: verdict=refuted task=FE-1 attempt=1/2 next=resume agent=a — x')
    // cost and the resolved model sit before next=, which runs to the end of the line
    expect(verdictLine({ verdict: 'consistent', task: 'OPS-230', attempt: 1, budget: 3, usd: 2.9061, model: 'claude-sonnet-5-5', next: 'accept' })).toBe(
      'chassis-delegation: verdict=consistent task=OPS-230 attempt=1/3 usd=2.91 model=claude-sonnet-5-5 next=accept',
    )
    expect(verdictLine({ verdict: 'consistent', task: 'T', attempt: 1, budget: 3, usd: 0, next: 'accept' })).toBe('chassis-delegation: verdict=consistent task=T attempt=1/3 usd=0.00 next=accept')
    const many = Array.from({ length: 60 }, (_, i) => `claim c${i}: held — ok`)
    const block = contextBlock(line, many)
    expect(block.split('\n')).toHaveLength(40)
    expect(block.split('\n')[0]).toBe(line)
    expect(block.split('\n')[39]).toBe('… 22 more verifier lines cut')
  })
  test('the amend lines on a verdict row', () => {
    const a = { block: '[[amend v=1 scope+=x.sh reason=it lives there]]', ops: ['scope+=x.sh'], reason: 'it lives there' }
    expect(amendedLine(a)).toBe('amended: scope+=x.sh (reason it lives there)')
    expect(amendPendingLine(a, '/s/b.brief.md')).toBe('amend not applied (applyAmends off): [[amend v=1 scope+=x.sh reason=it lives there]] — append it to /s/b.brief.md and re-verify to accept it')
    expect(amendMalformedLine({ block: '[[amend v=1 scope+=x]]', why: 'no reason' })).toBe('amend not applied (malformed: no reason): [[amend v=1 scope+=x]]')
    expect(amendApprovalLine({ block: '[[amend v=1 forbid-=b/** reason=r]]' }, '/s/b.brief.md')).toBe('amend needs approval: [[amend v=1 forbid-=b/** reason=r]] — append it to /s/b.brief.md and re-verify to accept it')
  })
  test('the resume message carries the verifier lines and asks for a fresh report', () => {
    const t = resumeText({ verdict: 'refuted', task: 'FE-1', attempt: 1, budget: 2, lines: ['claim gate: failed — red'] })
    expect(t).toContain('claim gate: failed — red')
    expect(t).toContain('[[report v=1')
  })
  test('GH-1 item 5: a prove resume sends only the unchecked claim lines and asks for proof', () => {
    const lines = ['claim branch: held — refs/heads/x', 'claim gate: unchecked — gate not re-run: test (not in gateMap)', 'claim pr: held — no PR claimed']
    const t = resumeText({ verdict: 'unverified', task: 'FE-1', attempt: 1, budget: 3, lines, prove: true })
    expect(t).toContain('came back unverified')
    expect(t).toContain('claim gate: unchecked — gate not re-run: test (not in gateMap)')
    expect(t).not.toContain('claim branch: held')
    expect(t).toContain('Prove each one')
    expect(t).toContain('[[report v=1')
    expect(uncheckedClaimLines(lines)).toEqual(['claim gate: unchecked — gate not re-run: test (not in gateMap)'])
    expect(isProveResume('unverified')).toBe(true)
    expect(isProveResume('unverified', 'fail')).toBe(false)
    expect(isProveResume('refuted')).toBe(false)
  })
})

describe('attempt arithmetic', () => {
  const rec = (n: number, kind: AttemptRecord['kind'], lineage: number, verdict: AttemptRecord['verdict'], subtask = 'main'): AttemptRecord => ({
    task: 'FE-1', subtask, attempt: n, kind, lineage, tier: 'standard', alias: 'sonnet', verdict, at: n,
  })
  const recs = [rec(1, 'spawn', 1, 'refuted'), rec(2, 'resume', 1, 'refuted'), rec(1, 'spawn', 1, 'consistent', 'retry')]
  test('counts per subtask; a re-brief under a new subtask starts over', () => {
    expect(attemptsFor(recs, 'main')).toHaveLength(2)
    expect(nextAttempt(recs, 'main')).toBe(3)
    expect(nextAttempt(recs, 'other')).toBe(1)
    expect(lineageResumes(recs, 'main', 1)).toBe(1)
  })
  test('replays count in their own lane (replay + base), apart from the real runs', () => {
    const replay = { ...rec(1, 'spawn', 1, 'refuted'), replay: true as const, base: '96014e3b' }
    const all = [...recs, replay]
    expect(attemptsFor(all, 'main')).toHaveLength(2)
    expect(attemptsFor(all, 'main', { replay: true, base: '96014e3b' })).toHaveLength(1)
    expect(nextAttempt(all, 'main', { replay: true, base: '96014e3b' })).toBe(2)
    expect(nextAttempt(all, 'main', { replay: true, base: 'aaaaaaa' })).toBe(1)
    expect(escalationSource(all, 'main', { replay: true, base: '96014e3b' })).toBe('standard')
  })
  test('a respawn after a failed last attempt escalates from that attempt tier', () => {
    expect(escalationSource(recs, 'main')).toBe('standard')
    expect(escalationSource(recs, 'retry')).toBeUndefined()
    expect(escalationSource([rec(1, 'spawn', 1, 'pending')], 'main')).toBeUndefined()
  })
  test('GH-104: a no-report never escalates; the respawn after it is held at its tier', () => {
    const noReport = [rec(1, 'spawn', 1, 'refuted'), { ...rec(2, 'spawn', 2, 'no-report'), tier: 'frontier' as const }]
    expect(escalationSource(noReport, 'main')).toBeUndefined()
    expect(holdSource(noReport, 'main')).toBe('frontier')
    expect(holdSource(recs, 'main')).toBeUndefined()
    // a confirmed gate=fail still escalates; a work-present attempt neither escalates nor holds
    expect(escalationSource([{ ...rec(1, 'spawn', 1, 'consistent'), reportGate: 'fail' }], 'main')).toBe('standard')
    expect(escalationSource([rec(1, 'spawn', 1, 'work-present')], 'main')).toBeUndefined()
    expect(holdSource([rec(1, 'spawn', 1, 'work-present')], 'main')).toBeUndefined()
  })
  test('GH-115: a scope or files refute holds the tier; a gate, red or sha refute (or an old record) escalates', () => {
    const refuted = (firstFailed?: string) => [{ ...rec(1, 'spawn', 1, 'refuted'), ...(firstFailed ? { firstFailed } : {}) }]
    for (const name of ['scope', 'files', 'branch', 'pr']) {
      expect(escalationSource(refuted(name), 'main')).toBeUndefined()
      expect(holdSource(refuted(name), 'main')).toBe('standard')
    }
    for (const name of ['gate', 'red', 'sha']) {
      expect(escalationSource(refuted(name), 'main')).toBe('standard')
      expect(holdSource(refuted(name), 'main')).toBeUndefined()
    }
    expect(escalationSource(refuted(), 'main')).toBe('standard')
  })
  test('GH-104: judged shas are the ones a verdict was given on; pending and work-present are not judged', () => {
    const list = [{ ...rec(1, 'spawn', 1, 'refuted'), sha: '1234abcd' }, { ...rec(2, 'verify', 1, 'work-present'), sha: 'f'.repeat(40) }, rec(3, 'resume', 1, 'pending')]
    expect(judgedShas(list, 'main')).toEqual(['1234abcd'])
  })
  test('GH-20: the record keeps red= and its hash; a later attempt is checked against the earlier ones only', () => {
    const patched = patchRecord(recs, 'main', 1, { red: '.delegation/FE-1/red-1.txt', redHash: 'h1' })
    expect(patched[0]).toMatchObject({ attempt: 1, red: '.delegation/FE-1/red-1.txt', redHash: 'h1' })
    const two = patchRecord(patched, 'main', 2, { red: '.delegation/FE-1/red-2.txt', redHash: 'h2' })
    expect(priorRedHashes(two, 'main', 2)).toEqual([{ attempt: 1, hash: 'h1' }])
    expect(priorRedHashes(two, 'main', 3)).toEqual([{ attempt: 1, hash: 'h1' }, { attempt: 2, hash: 'h2' }])
    expect(priorRedHashes(two, 'retry', 2)).toEqual([])
    expect(priorRedHashes(two, 'main', 1)).toEqual([])
  })
})

describe('GH-104: look before you respawn', () => {
  const REPO = '/w/app-T-4'
  const HEAD = 'abcdef1' + '2'.repeat(33)
  const MB = 'b'.repeat(40)
  /** A git that answers from a table: `<sub> <args…>` → stdout (exit 0), or a non-zero exit; the argv is kept. */
  const git = (answers: Record<string, string | number>) => {
    const seen: string[][] = []
    const exec: GitExec = async argv => {
      seen.push([...argv])
      const key = argv.slice(3).join(' ')
      const a = answers[key]
      if (a === undefined || typeof a === 'number') return { ok: true, exitCode: typeof a === 'number' ? a : 1, stdout: '', stderr: '' }
      return { ok: true, exitCode: 0, stdout: a, stderr: '' }
    }
    return { exec, seen }
  }
  const tree = (o: { status?: string; log?: string } = {}) => ({
    'rev-parse HEAD': `${HEAD}\n`,
    'status --porcelain': o.status ?? '',
    'rev-parse --verify --quiet origin/main': `${MB}\n`,
    'log --format=%H origin/main..HEAD': o.log ?? `${'3'.repeat(40)}\n${'4'.repeat(40)}\n`,
    'rev-parse --abbrev-ref HEAD': 'agent/frontend/T-4\n',
  })

  test('commits ahead of the base and a clean tree: work present, read with git reads only, in the worktree', async () => {
    const g = git(tree())
    expect(await probeWork({ repo: REPO }, g.exec)).toEqual({ present: true, sha: HEAD, branch: 'agent/frontend/T-4', ahead: 2 })
    expect(g.seen.every(a => a[0] === 'git' && a[1] === '-C' && a[2] === REPO && ['rev-parse', 'status', 'log'].includes(a[3] ?? ''))).toBe(true)
  })

  test('a dirty tree, no commits ahead, an unreadable HEAD, or a sha already judged: no work present', async () => {
    expect(await probeWork({ repo: REPO }, git(tree({ status: ' M a/x.ts\n?? b.ts\n' })).exec)).toEqual({ present: false, why: '2 uncommitted paths in the worktree', dirty: true })
    expect(await probeWork({ repo: REPO }, git(tree({ log: '' })).exec)).toEqual({ present: false, why: 'no commits ahead of origin/main' })
    expect(await probeWork({ repo: REPO }, git({}).exec)).toEqual({ present: false, why: `could not read HEAD in ${REPO}` })
    expect(await probeWork({ repo: REPO, judged: ['abcdef12'] }, git(tree()).exec)).toEqual({ present: false, why: 'HEAD abcdef1 is a sha already judged' })
  })

  test('the base: the one given (a replay base, base=, baseRef), else the first of the origin/main chain that resolves', async () => {
    const given = git({ ...tree(), 'log --format=%H 96014e3b..HEAD': `${'3'.repeat(40)}\n` })
    expect(await probeWork({ repo: REPO, base: '96014e3b' }, given.exec)).toMatchObject({ present: true, ahead: 1 })
    expect(given.seen.some(a => a.includes('origin/main'))).toBe(false)
    const local = tree()
    delete (local as Record<string, string>)['rev-parse --verify --quiet origin/main']
    const chain = git({ ...local, 'rev-parse --verify --quiet main': `${MB}\n`, 'log --format=%H main..HEAD': `${'3'.repeat(40)}\n` })
    expect(await probeWork({ repo: REPO }, chain.exec)).toMatchObject({ present: true, ahead: 1 })
  })

  test('the lines: the row, the advice, the spawn hook refusal', () => {
    const w = { sha: HEAD, branch: 'agent/frontend/T-4' }
    expect(workPresentLine(w)).toBe(`work present at abcdef1 on agent/frontend/T-4: verify it (next=verify sha=${HEAD})`)
    expect(verifyAdvice(w)).toEqual({ kind: 'verify', next: `verify sha=${HEAD}` })
    const deny = workPresentDeny('T-4', 'T-4', w)
    expect(deny).toBe(`chassis-delegation: T-4 not spawned — work present at abcdef1 on agent/frontend/T-4: verify it (next=verify sha=${HEAD}); /dispatch T-4 --verify ${HEAD} runs the verifier on it (no spawn)`)
    expect(isWorkPresentDeny(deny)).toBe(true)
    expect(isWorkPresentDeny('queued by chassis-delegation: T-4 starts when a worker slot frees (2 running: T-1, T-2)')).toBe(false)
    expect(sameCommit('ABCDEF1', HEAD)).toBe(true)
    expect(sameCommit('abcdef', HEAD)).toBe(false)
    expect(sameCommit('HEAD', HEAD)).toBe(false)
  })

  test('--verify: the delta as the verifier takes it, the newest red file, the synthetic report', async () => {
    const g = git({ [`rev-parse --verify --quiet ${HEAD}^{commit}`]: `${HEAD}\n`, 'rev-parse --verify --quiet origin/main': `${MB}\n`, [`merge-base origin/main ${HEAD}`]: `${MB}\n`, [`diff --no-renames --name-only ${MB} ${HEAD}`]: 'a/x.ts\na/y.ts\n' })
    expect(await branchDelta({ repo: REPO, sha: HEAD }, g.exec)).toEqual({ files: ['a/x.ts', 'a/y.ts'], base: 'origin/main' })
    expect(await branchDelta({ repo: REPO, sha: 'deadbeef' }, g.exec)).toEqual({ why: `sha deadbeef does not resolve in ${REPO}` })
    expect(newestRed(['red-1.txt', 'notes.md', 'red-10.txt', 'red-2.txt'])).toBe('red-10.txt')
    expect(newestRed(['files.txt'])).toBeUndefined()
    expect(syntheticReport({ task: 'T-4', subtask: 'main', branch: 'agent/frontend/T-4', sha: HEAD, files: ['a/x.ts', 'a/y.ts'], red: '.delegation/T-4/red-2.txt' })).toBe(
      `[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=${HEAD} gate=pass red=.delegation/T-4/red-2.txt files=a/x.ts,a/y.ts]]`,
    )
    expect(syntheticReport({ task: 'T-4', subtask: 'main', branch: 'b', sha: HEAD, files: [] })).toBe(`[[report v=1 task=T-4 subtask=main branch=b pr=none sha=${HEAD} gate=pass files=none]]`)
  })
})

describe('MOD-56: a usage-limit stop', () => {
  const REPORT = '[[report v=1 task=T-4 subtask=main branch=b pr=none sha=abc1234 gate=pass files=a]]'
  test('each marker is read, whatever its case, in a hand-back with no report', () => {
    expect(RATE_LIMIT_MARKERS).toEqual(['hit your weekly limit', 'usage limit', 'rate limit', 'too many requests'])
    for (const m of RATE_LIMIT_MARKERS) expect(detectRateLimit(`Stopped: ${m.toUpperCase()} reached.`)).toEqual({})
    for (const t of ['HTTP 429', 'status 429', 'API Error: 429 {"type":"error"}', '429 Too Many Requests']) expect(detectRateLimit(t)).toEqual({})
    expect(detectRateLimit('API Error: 429 You\'ve hit your weekly limit')).toEqual({})
  })
  test('a hand-back with a report is never read, nor one that names no marker', () => {
    expect(detectRateLimit(`I added rate limit handling (429).\n${REPORT}`)).toBeUndefined()
    expect(detectRateLimit('All done.')).toBeUndefined()
    for (const t of ['committed at a4291c0', 'see register.ts:429', '1429 pass, 0 fail', 'Error in file register.ts:429']) expect(detectRateLimit(t)).toBeUndefined()
    expect(detectRateLimit('')).toBeUndefined()
  })
  test('a named reset time is carried', () => {
    expect(detectRateLimit("You've hit your weekly limit · resets 3pm (America/Los_Angeles)")).toEqual({ resetsAt: '3pm (America/Los_Angeles)' })
    expect(detectRateLimit('usage limit reached. Resets at 14:30.')).toEqual({ resetsAt: '14:30' })
  })
  test('the verdict reads no-report (rate limited[, resets <time>])', () => {
    expect(rateLimitedVerdict({})).toBe('no-report (rate limited)')
    expect(rateLimitedVerdict({ resetsAt: '3pm' })).toBe('no-report (rate limited, resets 3pm)')
  })
})

// MOD-251: one passing hand-back is judged with few git processes (the merged rev-parse calls, one status)
describe('MOD-251: a verify of a clean passing hand-back runs at most 10 git processes', () => {
  const WT = `${ROOT}-T-1`
  const HEAD_SHA = 'abcdef1' + '2'.repeat(33)
  const BR = 'agent/ops/T-1'
  const MBASE = 'b'.repeat(40)
  const TREE = 'c'.repeat(40)
  const CARD = ['---', 'id: T-1', 'title: The first version', 'domain: ops', 'tier: standard', 'status: queued', 'scope: [src/**, tests/**]', 'forbid: []', 'red_test: none', 'gate: test', 'budget: 2-attempts', '---', '## Why', '', 'A thing.', ''].join('\n')
  const text = (r: { result?: unknown; text?: string }) => (typeof r.result === 'string' ? r.result : r.text ?? '')
  const answer = (argv: string[]): RunAnswer | undefined => {
    if (argv[0] === 'npm') return { exitCode: 0, stdout: 'ok\n' }
    if (argv[0] !== 'git') return undefined
    const sub = argv.slice(3)
    if (sub[0] === 'rev-parse') {
      const out = sub.slice(1).filter(a => !a.startsWith('--'))
      const lines = out.map(a => (a.endsWith('^{commit}') ? a.slice(0, -'^{commit}'.length) : a === 'HEAD^{tree}' ? TREE : a === 'HEAD' ? HEAD_SHA : a === 'origin/main' || a === 'main' ? MBASE : HEAD_SHA))
      if (sub.includes('--abbrev-ref')) return { exitCode: 0, stdout: `${BR}\n` }
      return { exitCode: 0, stdout: `${lines.join('\n')}\n` }
    }
    if (sub[0] === 'merge-base' && sub[1] !== '--is-ancestor') return { exitCode: 0, stdout: `${MBASE}\n` }
    if (sub[0] === 'merge-base') return { exitCode: 0, stdout: '' }
    if (sub[0] === 'diff') return { exitCode: 0, stdout: sub.includes('--name-status') ? 'A\tsrc/a.ts\n' : 'src/a.ts\n' }
    if (sub[0] === 'status') return { exitCode: 0, stdout: '' }
    return undefined
  }

  test('git processes in the verify stay within 10, and the verdict is still consistent', { options: { briefDir: `${SCRATCH}/briefs`, verdictVerbosity: 'full' } }, async ($, on) => {
    const w = world(on as never, {
      files: { [`${ROOT}/agents/tasks/T-1-the-first-version.md`]: CARD, [`${ROOT}/.chassis-delegation.json`]: JSON.stringify({ domains: ['ops'], gateMap: { test: 'npm test' } }) },
      dirs: { [`${ROOT}/agents/tasks`]: ['T-1-the-first-version.md'], [WT]: [] },
      run: answer,
      agentId: 'agent-4',
      store: { 'delegation.agentTypes': ['general-purpose', 'ops'] },
    } as never)
    await ($ as any).session.start(sessionStart)
    const out = text(await ($ as any).tool.call({ tool: 'mcp__chassis-delegation__dispatch', task: 'T-1' } as never))
    await brainSpawn($ as any, out)
    const before = w.runs.length
    await ($ as any).turn.complete(turnInput('agent-4', `Done.\n[[report v=1 task=T-1 subtask=main branch=${BR} pr=none sha=${HEAD_SHA} gate=pass red=none files=src/a.ts]]`))
    const gits = w.runs.slice(before).map(r => r.argv.join(' ')).filter(a => /^git /.test(a) && !/ worktree (lock|unlock) /.test(a))
    expect(w.appended.map(a => a.text).concat(w.logs).join('\n')).toContain('verdict=consistent task=T-1')
    // MOD-534: the verify's two patch id commands (the commit's patch, then patch-id) are added to the 8
    expect(gits.length).toBeLessThanOrEqual(10)
  })
})
