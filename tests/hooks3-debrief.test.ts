import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, turnInput, sessionStart, commandInput, composeInput, ROOT, SCRATCH, HOME } from './harness'
import { records } from './hookskit'
import { FIXTURE_CARD, FIXTURE_CARD_NAME } from './fixtures/sample-card'
import { MOD_VERSION } from '../hooks/lib/version'
import { DEFAULT_DEBRIEF_COOLDOWN_HOURS } from '../hooks/lib/cleanstop'

describe('MOD-6: /delegation debrief', () => {
  const delegation = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const FOLDER = `${ROOT}/.delegation/debriefs`
  const DEBRIEF = `${FOLDER}/2026-10-10-mod-run.json`
  const FINDINGS = `${FOLDER}/2026-10-10-mod-run.findings.json`

  test('spawns the debrief agent at once and prints its id, the mode and the folder; a second call while it runs refuses naming it', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const w = world(on, { listAgents: true })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief'))).text)
    expect(w.spawns).toHaveLength(1)
    expect(w.spawns[0]).toMatchObject({ description: '🔵 debrief', model: 'sonnet' })
    expect(String(w.spawns[0]?.prompt)).toContain('mod_findings')
    expect(out).toContain('agent-1')
    expect(out).toContain('events')
    expect(out).toContain(`${FOLDER}/`)
    expect(w.store.get('delegation.debrief.sess-1')).toMatchObject({ agentId: 'agent-1', builtIn: true })
    const again = String((await $.command.run(delegation('debrief'))).text)
    expect(again).toContain('agent-1')
    expect(again.split('\n')).toHaveLength(1)
    expect(w.spawns).toHaveLength(1)
  })

  test('it runs while a worker is running, and says so in one line and in the prompt', { options: { autoEval: false } }, async ($, on) => {
    const w = world(on, { listAgents: true })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-1 subtask=main tier=standard]]\nDo it.' }))
    const out = String((await $.command.run(delegation('debrief'))).text)
    expect(w.spawns).toHaveLength(2)
    expect(out).toMatch(/1 worker running/)
    expect(String(w.spawns[1]?.prompt)).toMatch(/1 worker running/)
  })

  test('the hand-back: a went_wrong finding with a denylisted word leaves a .findings.json without the word and prints a [1] line', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
    const finding = { kind: 'went_wrong', surface: '/delegation accept', fault_class: 'bug', severity: 'P2', title: 'Globex row stayed owed', body: `see ${HOME}/globex-app`, evidence: ['Globex-1 refuted'] }
    const w = world(on, { listAgents: true, files: { [DEBRIEF]: JSON.stringify({ summary: 'x', mod_findings: [finding] }) } })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    const written = w.files.get(FINDINGS) ?? ''
    expect(written).not.toBe('')
    expect(written.toLowerCase()).not.toContain('globex')
    expect(JSON.parse(written)).toMatchObject({ debrief: DEBRIEF, scrubbed: true, findings: [{ kind: 'went_wrong', severity: 'P2', title: '<redacted> row stayed owed' }] })
    const shown = [...w.appended.map(a => a.text), ...w.logs].join('\n')
    expect(shown).toContain('[1] went_wrong · P2 · /delegation accept · <redacted> row stayed owed')
    expect(shown).toContain(`drafts: ${FINDINGS}`)
    expect(shown.toLowerCase()).not.toContain('globex')
  })

  test('an empty mod_findings prints no findings', { options: { autoEval: false } }, async ($, on) => {
    const w = world(on, { listAgents: true, files: { [DEBRIEF]: '{"mod_findings":[]}' } })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    expect([...w.appended.map(a => a.text), ...w.logs].join('\n')).toContain('no findings')
  })
})

describe('MOD-10: the debrief hand-back is validated against its window', () => {
  // MOD-130: a quarter-hour cooldown and a five-minute idle wait (the built-ins are DEFAULT_DEBRIEF_COOLDOWN_HOURS and 20 minutes) keep the simulated idling short; each advance fires every pending timer, so time costs real time
  const IDLE_MIN = 5
  const COOL = Math.min(0.25, DEFAULT_DEBRIEF_COOLDOWN_HOURS)
  const delegation = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const FOLDER = `${ROOT}/.delegation/debriefs`
  const DEBRIEF = `${FOLDER}/2026-10-10-mod-run.json`
  const FINDINGS = `${FOLDER}/2026-10-10-mod-run.findings.json`
  const CRUMBS = `${HOME}/.claude/harness/breadcrumbs/sess-1.jsonl`
  const crumbs = [
    ['2026-10-08T09:00:00Z', 'session_start'],
    ['2026-10-10T10:00:00Z', 'correction'],
    ['2026-10-10T10:05:00Z', 'permission_prompt'],
    ['2026-10-10T10:20:00Z', 'session_end'],
  ].map(([ts, kind]) => JSON.stringify({ ts, kind, detail: {} })).join('\n') + '\n'
  const PRIOR = { lastAt: 5, watermark: 1, lines: 1, sessionId: 'sess-1', mode: 'breadcrumbs' }
  const finding = { kind: 'went_wrong', surface: 'verifier', fault_class: 'bug', severity: 'P2', title: 'Verdict row went missing', body: 'It did.', evidence: ['e'] }
  const files = (debrief: object) => ({ [CRUMBS]: crumbs, [`${CRUMBS.replace(/\.jsonl$/, '.done')}`]: '1\n', [DEBRIEF]: JSON.stringify({ summary: 'x', mod_findings: [finding], ...debrief }) })
  const shown = (w: { appended: { text: string }[]; logs: string[] }) => [...w.appended.map(a => a.text), ...w.logs].join('\n')

  test('an out-of-window entry leaves the debrief record unchanged, writes no findings file and prints the stripped line', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const bad = { tool_denials: [{ text: 'Bash denied', at: '2026-10-08T09:00:00Z' }] }
    const w = world(on, { listAgents: true, store: { 'delegation.debrief.sess-1': PRIOR }, files: files(bad) })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief'))).text)
    expect(out).toContain('lines 2 to 4')
    expect(String(w.spawns[0]?.prompt)).toContain('2026-10-10T10:20:00Z')
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    expect(w.store.get('delegation.debrief.sess-1')).toMatchObject(PRIOR)
    expect(w.store.get('delegation.debrief.sess-1')).toMatchObject({ failedChecks: { watermark: 1, count: 1 } })
    expect(w.files.has(FINDINGS)).toBe(false)
    expect(shown(w)).toContain('stripped 1 tool_denials entry outside the window')
    expect(shown(w)).toContain('record not moved')
    expect(JSON.parse(w.files.get(DEBRIEF) ?? '{}').tool_denials).toEqual([])
    expect(w.files.get(CRUMBS.replace(/\.jsonl$/, '.done'))).toBe('1\n')
  })

  test('MOD-91 (#156): a debrief whose check fails twice starts no third time, says the stopped row once, and leaves .check.txt and .orig.json beside the debrief', { options: { autoEval: false, debriefMode: 'transcript', debriefCooldownHours: COOL, debriefIdleMinutes: IDLE_MIN } }, async ($, on) => {
    const MIN = 60_000
    const HR = 60 * MIN
    const old = Array.from({ length: 10 }, () => JSON.stringify({ ts: '2026-10-08T09:00:00Z', kind: 'session_start', detail: {} }))
    const fresh = Array.from({ length: 30 }, (_, i) => JSON.stringify({ ts: `2026-10-10T10:${String(i % 60).padStart(2, '0')}:00Z`, kind: i % 2 ? 'correction' : 'permission_prompt', detail: {} }))
    const bad = JSON.stringify({ summary: 'x', mod_findings: [finding], tool_denials: [{ text: 'Bash denied', at: '2026-10-08T09:00:00Z' }] })
    const w = world(on, { listAgents: true, store: { 'delegation.debrief.sess-1': { ...PRIOR, lastAt: -30_000_000 } }, files: { [CRUMBS]: [...old, ...fresh].join('\n') + '\n', [CRUMBS.replace(/\.jsonl$/, '.done')]: '10\n', [DEBRIEF]: bad } })
    const mainT = { answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer' } as never
    const idle = async (hours: number) => {
      await w.clock.advance(hours * HR)
      await $.turn.complete(mainT)
      await w.clock.advance(IDLE_MIN * MIN)
    }
    await $.session.start(sessionStart)
    await idle(0)
    expect(w.spawns).toHaveLength(1)
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    // the failed attempt started a moment ago: the cooldown holds, though the last passed debrief is old
    await idle(0)
    expect(w.spawns).toHaveLength(1)
    await idle(COOL)
    expect(w.spawns).toHaveLength(2)
    w.files.set(DEBRIEF, bad)
    await $.turn.complete(turnInput('agent-2', `Wrote ${DEBRIEF}`))
    expect(w.store.get('delegation.debrief.sess-1')).toMatchObject({ watermark: 1, failedChecks: { watermark: 10, count: 2 } })
    await idle(COOL)
    await idle(COOL)
    expect(w.spawns).toHaveLength(2)
    const stopped = 'debrief stopped: the check failed twice on the window from line 10; run /delegation debrief to retry by hand'
    expect(w.appended.map(a => a.text).join('\n').split(stopped)).toHaveLength(2)
    const check = DEBRIEF.replace(/\.json$/, '.check.txt')
    const orig = DEBRIEF.replace(/\.json$/, '.orig.json')
    expect(w.files.get(check)).toContain('stripped 1 tool_denials entry outside the window')
    expect(w.files.get(orig)).toBe(bad)
    expect(shown(w)).toContain(check)
    expect(shown(w)).toContain(orig)
    // by hand still runs
    await $.command.run(delegation('debrief'))
    expect(w.spawns).toHaveLength(3)
  })

  test('a clean hand-back moves the record and writes the findings', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const ok = { tool_denials: [{ text: 'Bash denied', at: 3 }] }
    const w = world(on, { listAgents: true, store: { 'delegation.debrief.sess-1': PRIOR }, files: files(ok) })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    expect(w.store.get('delegation.debrief.sess-1')).toMatchObject({ watermark: 1, lines: 4, agentId: 'agent-1', path: DEBRIEF })
    expect((w.store.get('delegation.debrief.sess-1') as { lastAt: number }).lastAt).toBeGreaterThan(5)
    expect((w.store.get('delegation.debrief.sess-1') as { finishedAt?: number }).finishedAt).toBeDefined()
    expect(JSON.parse(w.files.get(FINDINGS) ?? '{}').findings).toHaveLength(1)
    expect(shown(w)).toContain('debrief check: clean')
  })

  // MOD-38: the breadcrumbs hold no correction (public #89), the transcript does
  const QUIET = ['2026-10-08T09:00:00Z', '2026-10-10T10:05:00Z', '2026-10-10T10:20:00Z'].map((ts, i) => JSON.stringify({ ts, kind: ['session_start', 'permission_prompt', 'session_end'][i], detail: {} })).join('\n') + '\n'
  const SAID = ['Do not touch the lockfile again', 'Use the other branch for this work', 'That summary is too long for me', 'Stop adding comments to every line']
  const userRows = SAID.map(text => ({ role: 'user', text }))
  const TRANSCRIPT = `${HOME}/.claude/projects/-repo-acme-app/sess-1.jsonl`
  const transcriptFile = SAID.map((text, i) => JSON.stringify({ type: 'user', message: { role: 'user', content: text }, timestamp: `2026-10-10T10:1${i}:00Z` })).join('\n') + '\n'
  const fourCorrections = (texts: string[]) => ({ corrections: texts.map((t, i) => ({ text: `"${t}"`, at: `2026-10-10T10:1${i}:30Z` })) })
  const quietFiles = (debrief: object) => ({ ...files(debrief), [CRUMBS]: QUIET })

  test('MOD-38: four corrections the transcript holds come back clean, move the record and send the watermark message', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const w = world(on, { listAgents: true, store: { 'delegation.debrief.sess-1': PRIOR }, files: { ...quietFiles(fourCorrections(SAID)), [TRANSCRIPT]: transcriptFile } })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    expect(shown(w)).toContain('debrief check: clean (4 corrections evidenced by the transcript, none in the breadcrumbs)')
    expect((w.store.get('delegation.debrief.sess-1') as { finishedAt?: number }).finishedAt).toBeDefined()
    expect(w.sent).toHaveLength(1)
    expect(w.sent[0]?.text).toBe(MARK)
    expect(JSON.parse(w.files.get(DEBRIEF) ?? '{}').corrections.map((c: { source?: string }) => c.source)).toEqual(['transcript', 'transcript', 'transcript', 'transcript'])
  })

  test('MOD-38: with no transcript file, the engine\'s user rows match on the quote alone, marked untimed and said so', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const w = world(on, { listAgents: true, mainTranscript: userRows, store: { 'delegation.debrief.sess-1': PRIOR }, files: quietFiles(fourCorrections(SAID)) })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    expect(shown(w)).toContain('4 corrections evidenced by the transcript, 4 untimed')
    expect(JSON.parse(w.files.get(DEBRIEF) ?? '{}').corrections[0].source).toBe('transcript-untimed')
    expect(w.sent).toHaveLength(1)
  })

  test('MOD-38: a correction the transcript does not hold is flagged as before and the record stands', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const w = world(on, { listAgents: true, store: { 'delegation.debrief.sess-1': PRIOR }, files: { ...quietFiles(fourCorrections([...SAID.slice(0, 3), 'Something the user never typed'])), [TRANSCRIPT]: transcriptFile } })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    expect(shown(w)).toContain('flagged corrections')
    expect(w.store.get('delegation.debrief.sess-1')).toMatchObject(PRIOR)
    expect(w.sent).toHaveLength(0)
  })

  const SKILL = `${HOME}/.claude/commands/debrief.md`
  const MARK = 'debrief check: clean. Mark your watermark now, as your instructions say, and stop.'

  test('MOD-32: under the person\'s skill, a clean check sends the debrief agent the mark-your-watermark message, once', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const w = world(on, { listAgents: true, files: { ...files({ tool_denials: [{ text: 'Bash denied', at: 3 }] }), [SKILL]: '# debrief' } })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    expect(w.sent).toHaveLength(1)
    expect(w.sent[0]?.to).toBe('agent-1')
    expect(w.sent[0]?.text).toBe(MARK)
  })

  test('MOD-32: under the person\'s skill, a flagged check sends nothing and the printed result says the watermark was left', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const bad = { tool_denials: [{ text: 'Bash denied', at: '2026-10-08T09:00:00Z' }] }
    const w = world(on, { listAgents: true, files: { ...files(bad), [SKILL]: '# debrief' } })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    expect(w.sent).toHaveLength(0)
    expect(shown(w)).toContain('watermark was left as is')
  })

  test('MOD-32: the built-in template path sends the same message on a clean check', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const w = world(on, { listAgents: true, files: files({ tool_denials: [{ text: 'Bash denied', at: 3 }] }) })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    expect(w.sent).toHaveLength(1)
    expect(w.sent[0]?.text).toBe(MARK)
  })

  test('a finding about the host goes to host_findings in the file and is counted in the printed result', { options: { autoEval: false, autoDebrief: false } }, async ($, on) => {
    const host = { ...finding, surface: 'permission classifier', title: 'The classifier denied a read' }
    const w = world(on, { listAgents: true, files: files({ mod_findings: [finding, host] }) })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
    const written = JSON.parse(w.files.get(FINDINGS) ?? '{}')
    expect(written.findings).toHaveLength(1)
    expect(written.host_findings).toHaveLength(1)
    expect(shown(w)).toContain('1 host_findings set aside')
  })
})

describe('MOD-26: a breadcrumbs debrief carries only the facts inside its window, and a window of session boundaries alone spawns nothing', () => {
  const delegation = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const CRUMBS = `${HOME}/.claude/harness/breadcrumbs/sess-1.jsonl`
  const DONE = CRUMBS.replace(/\.jsonl$/, '.done')
  const crumb = (ts: string, kind: string) => JSON.stringify({ ts, kind, detail: {} })
  const lines = (...rows: [string, string][]) => rows.map(([ts, kind]) => crumb(ts, kind)).join('\n') + '\n'
  const ms = (iso: string): number => Date.parse(iso)
  // what the mod saw hours before the window: a refute at 15:43, a denial at 16:27, a verdict at 18:01
  const EARLIER = {
    'delegation.friction.sess-1': {
      total: 2,
      events: [
        { kind: 'refuted', detail: 'OPS-4 attempt 1 refuted on scope', at: ms('2026-10-10T15:43:09Z') },
        { kind: 'denial', detail: 'Bash: rm -rf build', at: ms('2026-10-10T16:27:14Z') },
      ],
    },
    'delegation.recent.sess-1': [{ task: 'OPS-5', attempt: 1, verdict: 'consistent', line: 'chassis-delegation: OPS-5 attempt 1/2 consistent', at: ms('2026-10-10T18:01:07Z') }],
  }
  const PRIOR = { lastAt: ms('2026-10-10T09:30:00Z'), watermark: 0, lines: 1, sessionId: 'sess-1', mode: 'breadcrumbs', finishedAt: ms('2026-10-10T09:31:00Z') }
  // public issue #55: line 1 was debriefed (the .done mark), lines 2-3 are a session_end and a session_start nine seconds apart
  const BOUNDARY = lines(['2026-10-10T10:00:00Z', 'session_start'], ['2026-10-10T19:20:41Z', 'session_end'], ['2026-10-10T19:20:50Z', 'session_start'])
  const NO_AUTO = { options: { autoEval: false, autoDebrief: false } }
  const factLines = (prompt: unknown) => String(prompt).split('\n').filter(l => l.startsWith('- '))

  test('a window of only session_end and session_start lines spawns nothing and says so, and the record moves past it', NO_AUTO, async ($, on) => {
    const w = world(on, { listAgents: true, store: { 'delegation.debrief.sess-1': PRIOR, ...EARLIER }, files: { [CRUMBS]: BOUNDARY, [DONE]: '1\n' } })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief'))).text)
    expect(w.spawns).toHaveLength(0)
    expect(out).toBe('nothing to debrief in lines 2-3 (session boundaries only)')
    const rec = w.store.get('delegation.debrief.sess-1') as { lastAt: number; watermark: number; lines: number; skippedTo?: number; agentId?: string; finishedAt?: number; window?: unknown }
    expect(rec).toMatchObject({ mode: 'breadcrumbs', watermark: 1, lines: 3, skippedTo: 3 })
    expect(rec.lastAt).not.toBe(PRIOR.lastAt)
    expect(rec.finishedAt).toBeDefined()
    expect(rec.agentId).toBeUndefined()
    expect(rec.window).toBeUndefined()
    // the mod never writes the .done mark; the record is what moved
    expect(w.files.get(DONE)).toBe('1\n')
  })

  test('the next debrief starts after the skipped window: two more lines, and the window is lines 4 to 5', NO_AUTO, async ($, on) => {
    const w = world(on, { listAgents: true, store: { 'delegation.debrief.sess-1': PRIOR, ...EARLIER }, files: { [CRUMBS]: BOUNDARY, [DONE]: '1\n' } })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    w.files.set(CRUMBS, BOUNDARY + lines(['2026-10-10T19:30:00Z', 'correction'], ['2026-10-10T19:31:00Z', 'session_end']))
    const out = String((await $.command.run(delegation('debrief'))).text)
    expect(w.spawns).toHaveLength(1)
    expect(out).toContain('lines 4 to 5')
    const prompt = String(w.spawns[0]?.prompt)
    expect(prompt).toContain('covers breadcrumb lines 4 to 5 (watermark 3, end 5)')
    expect(factLines(prompt)).toEqual([])
  })

  test('a window holding one denial puts exactly that line, dated, in the prompt; the earlier refute, denial and verdict are not there', NO_AUTO, async ($, on) => {
    const stored = { ...EARLIER, 'delegation.friction.sess-1': { total: 3, events: [...EARLIER['delegation.friction.sess-1'].events, { kind: 'denial', detail: 'Bash: git push', at: ms('2026-10-10T19:20:45Z') }] } }
    const crumbs = lines(['2026-10-10T10:00:00Z', 'session_start'], ['2026-10-10T19:20:41Z', 'session_end'], ['2026-10-10T19:20:45Z', 'permission_denied'], ['2026-10-10T19:20:50Z', 'session_start'])
    const w = world(on, { listAgents: true, store: { 'delegation.debrief.sess-1': PRIOR, ...stored }, files: { [CRUMBS]: crumbs, [DONE]: '1\n' } })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief'))).text)
    expect(out).toContain('debrief started')
    expect(w.spawns).toHaveLength(1)
    const prompt = String(w.spawns[0]?.prompt)
    expect(factLines(prompt)).toEqual(['- denial 2026-10-10T19:20:45Z: Bash: git push'])
    for (const stale of ['15:43', '16:27', '18:01', 'OPS-4', 'OPS-5', 'rm -rf']) expect(prompt).not.toContain(stale)
    expect(prompt).toMatch(/cite (?:that|its) time as `at`/)
  })

  test('a boundary-only window with a verdict inside its span is not skipped: the verdict goes in, dated', NO_AUTO, async ($, on) => {
    // a session_end at 15:00 and a session_start at 19:20: the 18:01 verdict falls between them
    const crumbs = lines(['2026-10-10T10:00:00Z', 'session_start'], ['2026-10-10T15:00:00Z', 'session_end'], ['2026-10-10T19:20:50Z', 'session_start'])
    const w = world(on, { listAgents: true, store: { 'delegation.debrief.sess-1': PRIOR, ...EARLIER }, files: { [CRUMBS]: crumbs, [DONE]: '1\n' } })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief'))).text)
    expect(out).not.toContain('nothing to debrief')
    expect(w.spawns).toHaveLength(1)
    // the refute at 15:43 and the denial at 16:27 fall in that span too; all three are dated
    expect(factLines(w.spawns[0]?.prompt)).toEqual([
      '- refuted 2026-10-10T15:43:09Z: OPS-4 attempt 1 refuted on scope',
      '- denial 2026-10-10T16:27:14Z: Bash: rm -rf build',
      '- verdict 2026-10-10T18:01:07Z: chassis-delegation: OPS-5 attempt 1/2 consistent',
    ])
  })

  test('without breadcrumbs the selection is today\'s, and each line is dated', NO_AUTO, async ($, on) => {
    const w = world(on, { listAgents: true, store: { ...EARLIER } })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief'))
    expect(factLines(w.spawns[0]?.prompt)).toEqual([
      '- refuted 2026-10-10T15:43:09Z: OPS-4 attempt 1 refuted on scope',
      '- denial 2026-10-10T16:27:14Z: Bash: rm -rf build',
      '- verdict 2026-10-10T18:01:07Z: chassis-delegation: OPS-5 attempt 1/2 consistent',
    ])
  })
})

describe('MOD-7: /delegation debrief post', () => {
  const delegation = (args: string) => ({ command: 'delegation', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as never
  const FOLDER = `${ROOT}/.delegation/debriefs`
  const FINDINGS = `${FOLDER}/2026-10-10-mod-run.findings.json`
  const REPO_FILE = `${ROOT}/.chassis-delegation.json`
  const one = (over: Record<string, unknown>) => ({ kind: 'went_wrong', surface: '/delegation accept', fault_class: 'bug', severity: 'P2', title: 'Accepted row stayed owed', body: 'It came back.', evidence: ['e1'], ...over })
  const FILE = JSON.stringify({ debrief: 'x', modVersion: '0.6.0', scrubbed: true, findings: [one({}), one({ kind: 'went_well', surface: '/delegation debrief', title: 'Debrief wrote findings at once', fault_class: 'design', severity: 'P3' })] })
  const ISSUES = JSON.stringify([{ number: 4, title: 'Another thing', body: '**Surface:** /delegation dashboard' }])
  const isWrite = (argv: string[]) => argv[0] === 'gh' && argv[1] === 'issue' && (argv[2] === 'create' || argv[2] === 'comment')
  const ghRun = (argv: string[]) => {
    if (argv[0] === 'gh' && argv[2] === 'list') return { exitCode: 0, stdout: ISSUES }
    if (argv[0] === 'gh' && argv[2] === 'create') return { exitCode: 0, stdout: 'https://github.com/owner/mod/issues/31\n' }
    return { exitCode: 0, stdout: '' }
  }
  const files = { [FINDINGS]: FILE, [REPO_FILE]: '{"issueRepo":"owner/mod"}' }
  const dirs = { [FOLDER]: ['2026-10-10-mod-run.findings.json'] }

  test('post alone prints both findings in full with their status and runs no gh write', { options: { autoEval: false } }, async ($, on) => {
    const w = world(on, { files, dirs, run: ghRun })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief post'))).text)
    expect(out).toContain('[1] new')
    expect(out).toContain('[2] new')
    expect(out).toContain('Accepted row stayed owed')
    expect(out).toContain('[went well] Debrief wrote findings at once')
    expect(out).toContain('**Surface:** /delegation accept · **Fault class:** bug · **Severity:** P2')
    expect(out).toContain(`posted by chassis-delegation ${MOD_VERSION} via /delegation debrief`)
    expect(w.runs.some(r => isWrite(r.argv))).toBe(false)
    expect(w.runs.some(r => r.argv.join(' ').includes('issue list'))).toBe(true)
  })

  test('post 1 runs exactly one gh issue create with that argv and records the number', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
    const w = world(on, { files, dirs, run: ghRun })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief post 1'))).text)
    const writes = w.runs.filter(r => isWrite(r.argv))
    expect(writes).toHaveLength(1)
    expect(writes[0]?.argv).toEqual(['gh', 'issue', 'create', '--repo', 'owner/mod', '--title', 'Accepted row stayed owed', '--body-file', `${FOLDER}/2026-10-10-mod-run.post-1.md`])
    expect(out).toContain('#31 https://github.com/owner/mod/issues/31')
    expect(w.files.get(`${FOLDER}/2026-10-10-mod-run.post-1.md`)).toContain('**Surface:** /delegation accept')
    expect(JSON.parse(w.files.get(FINDINGS) ?? '{}').findings[0]).toMatchObject({ issue: 31 })
    // a later post skips it
    await $.command.run(delegation('debrief post all'))
    expect(w.runs.filter(r => isWrite(r.argv)).map(r => r.argv[6])).toEqual(['Accepted row stayed owed', '[went well] Debrief wrote findings at once'])
  })

  test('a covered finding is skipped under all and commented when named', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
    const covered = JSON.stringify([{ number: 9, title: 'Accepted row stayed owed forever', body: '**Surface:** /delegation accept' }])
    const w = world(on, { files, dirs, run: argv => (argv[2] === 'list' ? { exitCode: 0, stdout: covered } : ghRun(argv)) })
    await $.session.start(sessionStart)
    const shown = String((await $.command.run(delegation('debrief post'))).text)
    expect(shown).toContain('[1] covered by #9')
    const all = String((await $.command.run(delegation('debrief post all'))).text)
    expect(all).toContain('#9')
    expect(w.runs.filter(r => isWrite(r.argv)).map(r => r.argv[2])).toEqual(['create'])
    await $.command.run(delegation('debrief post 1'))
    expect(w.runs.filter(r => isWrite(r.argv)).map(r => r.argv.slice(0, 5))).toContainEqual(['gh', 'issue', 'comment', '9', '--repo'])
  })

  test('MOD-10: post with two mod findings and one host finding lists two and says one set aside; it files only the two', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
    const host = one({ surface: 'permission classifier', title: 'The classifier denied a read' })
    const withHost = JSON.stringify({ findings: JSON.parse(FILE).findings, host_findings: [host] })
    const w = world(on, { files: { [FINDINGS]: withHost, [REPO_FILE]: '{"issueRepo":"owner/mod"}' }, dirs, run: ghRun })
    await $.session.start(sessionStart)
    const shown = String((await $.command.run(delegation('debrief post'))).text)
    expect(shown).toContain('[2] new')
    expect(shown).not.toContain('[3]')
    expect(shown).not.toContain('The classifier denied a read')
    expect(shown).toContain('1 host_findings set aside')
    await $.command.run(delegation('debrief post all'))
    expect(w.runs.filter(r => isWrite(r.argv))).toHaveLength(2)
  })

  test('with issueRepo empty it says so and posts nothing', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
    const w = world(on, { files: { [FINDINGS]: FILE, [REPO_FILE]: '{"issueRepo":""}' }, dirs, run: ghRun })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief post 1'))).text)
    expect(out).toContain('issueRepo')
    expect(w.runs.some(r => r.argv[0] === 'gh')).toBe(false)
  })

  test('a body with a redact-list word is scrubbed at post time; nothing leaves with it', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
    const dirty = JSON.stringify({ findings: [one({ body: 'Globex broke it' })] })
    const w = world(on, { files: { [FINDINGS]: dirty, [REPO_FILE]: '{"issueRepo":"owner/mod"}' }, dirs, run: ghRun })
    await $.session.start(sessionStart)
    await $.command.run(delegation('debrief post 1'))
    const body = w.files.get(`${FOLDER}/2026-10-10-mod-run.post-1.md`) ?? ''
    expect(body.toLowerCase()).not.toContain('globex')
    expect(body).toContain('<redacted> broke it')
  })

  const REDACT_WARNING = 'run /delegation config redact <words>, the product, customer, employer and repo names this session must never publish, then post again'
  const MANIFEST = JSON.stringify({ name: 'chassis-delegation', version: '0.7.0', repository: 'https://github.com/acme/mod' })
  /** Puts the mod's manifest where the loaded copy keeps it; the plugin folder is the one /delegation says it loaded from. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const withManifest = async ($: any, w: { files: Map<string, string> }, text: string = MANIFEST): Promise<void> => {
    const first = String((await $.command.run(delegation(''))).text)
    const root = /loaded from (\S+)/.exec(first)?.[1] ?? ''
    w.files.set(`${root}/.claude-plugin/plugin.json`, text)
  }

  test('MOD-18: with the redact list empty, post 1 runs no gh write and prints the set-redact line', { options: { autoEval: false } }, async ($, on) => {
    const w = world(on, { files, dirs, run: ghRun })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief post 1'))).text)
    expect(out).toContain(REDACT_WARNING)
    expect(w.runs.some(r => isWrite(r.argv))).toBe(false)
    expect(w.files.has(`${FOLDER}/2026-10-10-mod-run.post-1.md`)).toBe(false)
    expect(JSON.parse(w.files.get(FINDINGS) ?? '{}').findings[0].issue).toBeUndefined()
    // all is refused the same way
    expect(String((await $.command.run(delegation('debrief post all'))).text)).toContain(REDACT_WARNING)
    expect(w.runs.some(r => isWrite(r.argv))).toBe(false)
  })

  test('MOD-18: with the redact list set, post 1 files as before', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
    const w = world(on, { files, dirs, run: ghRun })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief post 1'))).text)
    expect(out).not.toContain(REDACT_WARNING)
    expect(w.runs.filter(r => isWrite(r.argv)).map(r => r.argv[2])).toEqual(['create'])
    expect(out).toContain('#31')
  })

  test('MOD-18: post alone with the redact list empty still shows the drafts, headed by the same warning', { options: { autoEval: false } }, async ($, on) => {
    const w = world(on, { files, dirs, run: ghRun })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief post'))).text)
    expect(out.split('\n')[0]).toContain(REDACT_WARNING)
    expect(out).toContain('[1] new')
    expect(out).toContain('[2] new')
    expect(w.runs.some(r => isWrite(r.argv))).toBe(false)
  })

  test('MOD-18: post alone with the redact list set carries no warning', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
    world(on, { files, dirs, run: ghRun })
    await $.session.start(sessionStart)
    const out = String((await $.command.run(delegation('debrief post'))).text)
    expect(out).not.toContain(REDACT_WARNING)
    expect(out).toContain('[1] new')
  })

  test('MOD-18: a repo file without issueRepo shows the mod\'s own tracker on /delegation, and one that names a repo shows only that', { options: { autoEval: false } }, async ($, on) => {
    const w = world(on, { files: { [REPO_FILE]: '{"maxWorkers":2}' } })
    await $.session.start(sessionStart)
    await withManifest($, w)
    const out = String((await $.command.run(delegation(''))).text)
    expect(out).toContain("issues: acme/mod (the mod's own tracker)")
    w.files.set(REPO_FILE, '{"issueRepo":"owner/other"}')
    const named = String((await $.command.run(delegation(''))).text)
    expect(named).toContain('issues: owner/other')
    expect(named).not.toContain("own tracker")
    w.files.set(REPO_FILE, '{"issueRepo":""}')
    expect(String((await $.command.run(delegation(''))).text)).not.toContain('issues:')
  })

  test('MOD-18: with no issueRepo in the repo file the default repo is the one gh is asked about, and a post goes to it', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
    const w = world(on, { files: { [FINDINGS]: FILE, [REPO_FILE]: '{"maxWorkers":2}' }, dirs, run: ghRun })
    await $.session.start(sessionStart)
    await withManifest($, w)
    const out = String((await $.command.run(delegation('debrief post 1'))).text)
    expect(out).toContain('#31')
    const gh = w.runs.filter(r => r.argv[0] === 'gh').map(r => r.argv)
    expect(gh.map(a => a[a.indexOf('--repo') + 1])).toEqual(['acme/mod', 'acme/mod'])
    expect(gh.map(a => a[2])).toEqual(['list', 'create'])
  })

  test('MOD-18: a manifest that names no repository leaves posting off, as before', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
    const w = world(on, { files: { [FINDINGS]: FILE }, dirs, run: ghRun })
    await $.session.start(sessionStart)
    await withManifest($, w, JSON.stringify({ name: 'chassis-delegation', version: '0.7.0' }))
    const out = String((await $.command.run(delegation('debrief post 1'))).text)
    expect(out).toContain('issueRepo')
    expect(w.runs.some(r => r.argv[0] === 'gh')).toBe(false)
  })

  describe("MOD-18: the agent's own proposals under the findings", () => {
    const DEBRIEF = `${FOLDER}/2026-10-10-mod-run.json`
    const PROPOSALS = {
      proposed_harness_changes: [
        { target: 'CLAUDE.md', rationale: 'r1', proposed_diff_summary: 'Add a rule that a card names its gate.' },
        { target: 'memory/feedback.md', rationale: 'r2', proposed_diff_summary: 'Note that the verdict row is read first.' },
      ],
      harness_gaps: ['a rule would have stopped the rework'],
      stale_memory: ['the old gate note'],
    }
    const finding = one({})
    const shown = (w: { appended: { text: string }[]; logs: string[] }) => [...w.appended.map(a => a.text), ...w.logs].join('\n')

    test('the hand-back prints the proposals after the findings lines', { options: { autoEval: false } }, async ($, on) => {
      const w = world(on, { listAgents: true, files: { [DEBRIEF]: JSON.stringify({ summary: 'x', mod_findings: [finding], ...PROPOSALS }) } })
      await $.session.start(sessionStart)
      await $.command.run(delegation('debrief'))
      await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
      const text = shown(w)
      expect(text).toContain('proposals: 2 for you to review (never posted)')
      expect(text).toContain('CLAUDE.md · Add a rule that a card names its gate.')
      expect(text).toContain('memory/feedback.md · Note that the verdict row is read first.')
      expect(text).toContain('harness_gaps: 1 · stale_memory: 1')
      expect(text.indexOf('proposals: 2')).toBeGreaterThan(text.indexOf(`drafts: ${FINDINGS}`))
      // never posted: they are not in the findings file
      expect(w.files.get(FINDINGS) ?? '').not.toContain('Add a rule')
    })

    test('proposals still print when there are no mod findings', { options: { autoEval: false } }, async ($, on) => {
      const w = world(on, { listAgents: true, files: { [DEBRIEF]: JSON.stringify({ mod_findings: [], ...PROPOSALS }) } })
      await $.session.start(sessionStart)
      await $.command.run(delegation('debrief'))
      await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
      const text = shown(w)
      expect(text).toContain('no findings')
      expect(text.indexOf('proposals: 2')).toBeGreaterThan(text.indexOf('no findings'))
    })

    test('a debrief with none prints no proposals line', { options: { autoEval: false } }, async ($, on) => {
      const w = world(on, { listAgents: true, files: { [DEBRIEF]: JSON.stringify({ mod_findings: [finding], proposed_harness_changes: [], harness_gaps: [], stale_memory: [] }) } })
      await $.session.start(sessionStart)
      await $.command.run(delegation('debrief'))
      await $.turn.complete(turnInput('agent-1', `Wrote ${DEBRIEF}`))
      expect(shown(w)).not.toContain('proposals:')
    })

    test('/delegation debrief post shows the same block under the findings, from the debrief the findings file names', { options: { autoEval: false, redact: 'globex' } }, async ($, on) => {
      const named = JSON.stringify({ debrief: DEBRIEF, modVersion: '0.7.0', scrubbed: true, findings: [finding] })
      const w = world(on, { files: { [FINDINGS]: named, [DEBRIEF]: JSON.stringify({ mod_findings: [finding], ...PROPOSALS }), [REPO_FILE]: '{"issueRepo":"owner/mod"}' }, dirs, run: ghRun })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(delegation('debrief post'))).text)
      expect(out).toContain('proposals: 2 for you to review (never posted)')
      expect(out).toContain('CLAUDE.md · Add a rule that a card names its gate.')
      expect(out.indexOf('proposals: 2')).toBeGreaterThan(out.indexOf('[1] new'))
      const filed = String((await $.command.run(delegation('debrief post 1'))).text)
      expect(filed).toContain('proposals: 2 for you to review (never posted)')
      expect(w.runs.filter(r => isWrite(r.argv))).toHaveLength(1)
      // and with none in the debrief, nothing
      w.files.set(DEBRIEF, JSON.stringify({ mod_findings: [finding] }))
      expect(String((await $.command.run(delegation('debrief post'))).text)).not.toContain('proposals:')
    })
  })

  describe('MOD-34: per-domain lessons', () => {
    const LDIR = `${ROOT}/agents/tasks`
    const O34 = { options: { briefDir: `${SCRATCH}/briefs` } }
    const lfiles = (): Record<string, string> => ({ [`${LDIR}/${FIXTURE_CARD_NAME}`]: FIXTURE_CARD })
    const ldirs = { [LDIR]: [FIXTURE_CARD_NAME] }

    test('/delegation lesson mod <text> creates the file with a dated line and prints the count and cap', O34, async ($, on) => {
      const f = lfiles()
      f[`${ROOT}/.chassis-delegation.json`] = JSON.stringify({ domains: ['mod', 'ops'] })
      const w = world(on, { files: f, dirs: ldirs })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(delegation("lesson mod 'never forbid tests/** on a bump'"))).text)
      const file = w.files.get(`${LDIR}/lessons/mod.md`) ?? ''
      expect(file).toMatch(/^- \d{4}-\d{2}-\d{2} never forbid tests\/\*\* on a bump\n$/)
      expect(out).toContain('1 line')
      expect(out).toContain('40')
      const shown = String((await $.command.run(delegation('lesson mod'))).text)
      expect(shown).toContain('never forbid tests/** on a bump')
    })

    test('a domain not in the list is refused naming the list', O34, async ($, on) => {
      const w = world(on, { files: lfiles(), dirs: ldirs })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(delegation('lesson nope some text'))).text)
      expect(out).toContain('nope')
      expect(out).toContain('ops')
      expect(w.files.has(`${LDIR}/lessons/nope.md`)).toBe(false)
    })

    test('the dispatch dry run carries the file into the brief and prints lessons: n lines', O34, async ($, on) => {
      const f = lfiles()
      f[`${LDIR}/lessons/backend.md`] = '- 2026-10-10 restate the live-page lesson\n'
      f[`${ROOT}/.chassis-delegation.json`] = JSON.stringify({ briefTemplate: '/tpl/brief.md' })
      f['/tpl/brief.md'] = '{{id}}\n{{body}}\n{{#lessons}}\n\n{{lessons}}\n{{/lessons}}\n'
      const w = world(on, { files: f, dirs: ldirs })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(commandInput('BE-101 --dry-run'))).text)
      expect(out).toContain(`lessons: 1 lines from ${LDIR}/lessons/backend.md`)
      expect(w.files.get(`${SCRATCH}/briefs/BE-101.brief.md`) ?? '').toContain('## Lessons (backend)')
    })

    test('no file prints no lessons line', O34, async ($, on) => {
      world(on, { files: lfiles(), dirs: ldirs })
      await $.session.start(sessionStart)
      expect(String((await $.command.run(commandInput('BE-101 --dry-run'))).text)).not.toContain('lessons:')
    })
  })

  describe('MOD-33: /delegation debrief apply', () => {
    const DEBRIEF = `${FOLDER}/2026-10-10-mod-run.json`
    const SUMMARY = 'Add a rule that a card names its gate.'
    const DJSON = JSON.stringify({ mod_findings: [], proposed_harness_changes: [{ target: 'CLAUDE.md', rationale: 'r1', proposed_diff_summary: SUMMARY }, { target: 'memory/x.md', rationale: 'r2', proposed_diff_summary: 'Note that the verdict row is read first.' }] })
    const adirs = { [FOLDER]: ['2026-10-10-mod-run.json', '2026-10-10-mod-run.findings.json'] }
    const afiles = () => ({ [DEBRIEF]: DJSON, [FINDINGS]: JSON.stringify({ debrief: DEBRIEF, modVersion: '0.7.0', scrubbed: true, findings: [], host_findings: [] }) })
    const O = { options: { autoEval: false } }

    test('apply lists the latest debrief proposals numbered with a status', O, async ($, on) => {
      world(on, { files: afiles(), dirs: adirs })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(delegation('debrief apply'))).text)
      expect(out).toContain(`[1] CLAUDE.md \u00b7 ${SUMMARY} \u00b7 open`)
      expect(out).toContain('[2] memory/x.md')
    })

    test('apply with none prints no proposals in <debrief path>', O, async ($, on) => {
      world(on, { files: { [DEBRIEF]: JSON.stringify({ proposed_harness_changes: [] }) }, dirs: { [FOLDER]: ['2026-10-10-mod-run.json'] } })
      await $.session.start(sessionStart)
      expect(String((await $.command.run(delegation('debrief apply'))).text)).toBe(`no proposals in ${DEBRIEF}`)
    })

    test('apply 2 prints it in full with one instruction block; an unknown n prints one line', O, async ($, on) => {
      const w = world(on, { files: afiles(), dirs: adirs })
      await $.session.start(sessionStart)
      const out = String((await $.command.run(delegation('debrief apply 2'))).text)
      expect(out).toContain('r2')
      expect(out).toContain('draft the edit to memory/x.md as a diff')
      expect(out).toContain('/delegation debrief apply 2 done')
      const bad = String((await $.command.run(delegation('debrief apply 9'))).text)
      expect(bad.split('\n')).toHaveLength(1)
      expect(w.files.get(FINDINGS) ?? '').not.toContain('proposals_status')
    })

    test('apply 2 done <note> writes proposals_status and the list shows it', O, async ($, on) => {
      const w = world(on, { files: afiles(), dirs: adirs })
      await $.session.start(sessionStart)
      await $.command.run(delegation('debrief apply 2 done fixed in memory'))
      const rec = JSON.parse(w.files.get(FINDINGS) ?? '{}').proposals_status
      expect(rec).toHaveLength(1)
      expect(rec[0]).toMatchObject({ n: 2, status: 'done', note: 'fixed in memory' })
      expect(typeof rec[0].at).toBe('string')
      const out = String((await $.command.run(delegation('debrief apply'))).text)
      expect(out).toContain('done: fixed in memory')
      await $.command.run(delegation('debrief apply 1 dismiss not worth it'))
      expect(String((await $.command.run(delegation('debrief apply'))).text)).toContain('dismissed: not worth it')
    })

    test('the next debrief prompt carries already done: / dismissed: for a settled summary', O, async ($, on) => {
      const w = world(on, { listAgents: true, files: afiles(), dirs: adirs })
      await $.session.start(sessionStart)
      await $.command.run(delegation('debrief apply 1 done'))
      await $.command.run(delegation('debrief apply 2 dismiss no'))
      await $.command.run(delegation('debrief'))
      const prompt = w.spawns[0]?.prompt ?? ''
      expect(prompt).toContain(`already done: ${SUMMARY}`)
      expect(prompt).toContain('dismissed: Note that the verdict row is read first.')
    })

    test('the state section carries the open-proposals line while one is open and not after', O, async ($, on) => {
      world(on, { files: afiles(), dirs: adirs })
      await $.session.start(sessionStart)
      const state = async () => (await $.prompt.compose(composeInput(['Agent']))).sections.find(s => s.id === 'chassis-delegation:state')?.text ?? ''
      expect(await state()).toContain('2 debrief proposals open \u2014 /delegation debrief apply')
      await $.command.run(delegation('debrief apply 1 done'))
      expect(await state()).toContain('1 debrief proposals open \u2014 /delegation debrief apply')
      await $.command.run(delegation('debrief apply 2 dismiss'))
      expect(await state()).not.toContain('debrief proposals open')
    })
  })
})
