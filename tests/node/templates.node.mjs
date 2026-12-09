// 5C/5E: the templates the mod ships, read from disk (Node only: an engine
// test cannot read files). The brief template is repo-neutral; the debrief
// template carries the same JSON schema as the harness /debrief skill.
import { test, expect, describe } from './kit.mjs'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = rel => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8')

describe('MOD-254: the install line is conditional on the existing install', () => {
  test('npm ci runs unless node_modules/.package-lock.json is newer than package-lock.json, first attempt and resume alike', async () => {
    const { renderSections, installStep } = await import('../../hooks/lib/dispatch.ts')
    const want = 'npm ci unless node_modules/.package-lock.json exists and is newer than package-lock.json'
    expect(installStep(['package-lock.json'])).toBe(want)
    const out = renderSections(read('hooks/templates/brief.md'), false)
    expect(out.includes('{{install}}')).toBe(true)
    expect(installStep(['package-lock.json']) === installStep(['package-lock.json', 'README.md'])).toBe(true)
  })
})

describe('MOD-230: the brief tells the worker to re-run a timeout failure once', () => {
  test('every mode that runs the gate carries the sentence', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    const t = read('hooks/templates/brief.md')
    for (const here of [true, false]) {
      const out = renderSections(t, here)
      expect(out.includes('If the gate fails with timeouts (ETIMEDOUT, a test timing out), run it once more on its own before handing back gate=fail, and say in the report that it was re-run.')).toBe(true)
    }
  })
})

describe('5C: hooks/templates/brief.md is repo-neutral', () => {
  test('no product-specific line survives', () => {
    const t = read('hooks/templates/brief.md')
    for (const gone of ['npm ci`', 'keychain', 'vite build', 'chassis protocol', 'post statuses']) {
      expect(t.includes(gone)).toBe(false)
    }
  })
  test('it says: the worktree only, the install step, red first, the gate, commit and hold, never push, the report and amend lines', () => {
    const t = read('hooks/templates/brief.md')
    for (const want of ['{{worktree}}', '{{branch}}', '{{install}}', '{{extra}}', '{{redTest}}', '{{gate}}', '{{body}}', 'never push', '[[report v=1 task={{id}}', '[[amend v=1 scope+=']) {
      expect(t.includes(want)).toBe(true)
    }
    // MOD-12: the worker is told how it started and that the mod sees it
    expect(t.includes("You were started by the brain's own Agent call")).toBe(true)
    // no line STARTS with an amend block: the verifier would read it as an amendment of every brief
    expect(t.split('\n').some(l => l.trim().startsWith('[[amend'))).toBe(false)
  })
  test('MOD-16: it tells the worker its identity, and that the mod already sets it in every Bash call', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    const t = read('hooks/templates/brief.md')
    const lines = t.split('\n').filter(l => l.includes('CHASSIS_SESSION_ID'))
    expect(lines).toHaveLength(1)
    for (const want of ['{{id}}-a<attempt>', 'CHASSIS_TASK', 'CHASSIS_ATTEMPT', 'already exports', 'every Bash call', 'do not set them yourself']) expect(lines[0].includes(want)).toBe(true)
    // both modes carry it, and it is not an amend or report line
    for (const here of [true, false]) {
      const out = renderSections(t, here)
      expect(out.split('\n').filter(l => l.includes('CHASSIS_SESSION_ID'))).toHaveLength(1)
      expect(out.split('\n').some(l => l.includes('CHASSIS_SESSION_ID') && (l.trim().startsWith('[[amend') || l.trim().startsWith('[[report')))).toBe(false)
    }
  })

  test('GH-20: it says to save the red output before any source change, one proof of red per task, and to name it red= in the report', () => {
    const t = read('hooks/templates/brief.md')
    for (const want of ['before you change any source', '.delegation/{{id}}/red-<attempt>.txt', 'make the folder', 'gitignored', 'the verifier reads the tree, not git', 'one proof of red per task', 'red=<path>']) {
      expect(t.includes(want)).toBe(true)
    }
    const reportLine = t.split('\n').find(l => l.startsWith('[[report v=1 task={{id}}')) ?? ''
    expect(reportLine.includes(' red=')).toBe(true)
  })

  test('MOD-59: the rendered brief tells a state check to end its red file with an expected/got line', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    const t = read('hooks/templates/brief.md')
    for (const here of [true, false]) {
      const out = renderSections(t, here)
      expect(out.includes('not a test runner')).toBe(true)
      expect(out.includes('`expected: <the green condition>; got: <what the output shows>`')).toBe(true)
    }
  })

  test('GH-16: a repo=here section says the checkout is shared, touch only your scope, commit only if the card says, report sha=HEAD', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    // MOD-373: the spike section is decided by stageBrief, before renderSections
    const t = read('hooks/templates/brief.md').replace(/\{\{#spike\}\}[\s\S]*?\{\{\/spike\}\}\n?/g, '')
    const here = renderSections(t, true)
    for (const want of ['repo=here: no worktree', 'You share it with the brain and maybe other workers', 'touch only your scope', 'Do not commit unless the card says so', 'never push', 'branch={{branch}} pr=none sha=HEAD', 'else the short sha you committed']) {
      expect(here.includes(want)).toBe(true)
    }
    for (const gone of ['Work ONLY there', 'Leave the worktree clean', 'sha=<short sha>', '{{#', '{{/']) expect(here.includes(gone)).toBe(false)
    const worktree = renderSections(t, false)
    for (const gone of ['repo=here', 'sha=HEAD', '{{#', '{{/']) expect(worktree.includes(gone)).toBe(false)
    expect(worktree.includes('Work ONLY there')).toBe(true)
    expect(here.split('\n').some(l => l.trim().startsWith('[[amend'))).toBe(false)
  })
})

describe('MOD-22: the brief template for research cards', () => {
  test('it names the output folder and the scratch folder (helper files never in the repo), and artefacts= and metrics= in the report', async () => {
    const t = read('hooks/templates/brief.md')
    for (const want of ['{{#outdir}}', '{{outdir}}', '{{#scratch}}', '{{scratch}}', 'never in the repo', 'artefacts=', 'metrics=', '{{reportExtra}}', '{{#none}}']) {
      expect(t.includes(want)).toBe(true)
    }
    const { renderBrief, parseCard } = await import('../../hooks/lib/dispatch.ts')
    const card = parseCard('---\nid: OPS-9\ntitle: Extract the model\ndomain: ops\nrepo: none\nscope: [/out/a/**]\nred_test: none\ngate: check\n---\nThe body.\n')
    const base = { card, worktree: '/w/main', branch: 'none', cardPath: '/w/cards/OPS-9.md' }
    const none = renderBrief(t, { ...base, mode: 'none', outdir: '/out/a', scratch: '/tmp/cd/OPS-9', reportExtra: ' artefacts=<paths> metrics="<k=v,k=v>"' })
    for (const want of ['repo=none', 'Output folder: /out/a', 'Scratch: /tmp/cd/OPS-9', 'never in the repo', 'branch=none pr=none sha=none', ' artefacts=<paths> metrics="<k=v,k=v>"]]']) {
      expect(none.includes(want)).toBe(true)
    }
    for (const gone of ['Work ONLY there', 'Install first', 'sha=HEAD', 'sha=<short sha>', 'Leave the worktree clean', '{{#', '{{/', '{{']) expect(none.includes(gone)).toBe(false)
    expect(none.split('\n').some(l => l.trim().startsWith('[[amend'))).toBe(false)
    expect(none.split('\n').filter(l => l.startsWith('[[report v=1 task=OPS-9'))).toHaveLength(1)
    // a plain worktree card renders none of it
    const plain = renderBrief(t, { ...base, branch: 'agent/ops/OPS-9' })
    for (const gone of ['Output folder', 'Scratch:', 'artefacts=', 'repo=none', '{{']) expect(plain.includes(gone)).toBe(false)
    // repo=here with an output folder keeps its own sections and gains the folders
    const here = renderBrief(t, { ...base, mode: 'here', outdir: '/out/a', scratch: '/tmp/cd/OPS-9', reportExtra: ' artefacts=<paths>' })
    for (const want of ['repo=here: no worktree', 'Output folder: /out/a', 'Scratch: /tmp/cd/OPS-9', 'sha=HEAD', ' artefacts=<paths>]]']) expect(here.includes(want)).toBe(true)
    expect(here.includes('repo=none')).toBe(false)
  })
})

describe('5E: hooks/templates/debrief.md, the built-in debrief', () => {
  test('the harness schema, and where it writes', () => {
    const t = read('hooks/templates/debrief.md')
    for (const key of ['"session_id"', '"date"', '"summary"', '"outcomes"', '"corrections"', '"tool_denials"', '"stale_memory"', '"proposed_harness_changes"', '"harness_wins"', '"harness_gaps"']) {
      expect(t.includes(key)).toBe(true)
    }
    expect(t.includes('.delegation/debriefs/YYYY-MM-DD-<slug>.json')).toBe(true)
    expect(t.includes('.delegation/ledger.md')).toBe(true)
  })
  test('MOD-597: the opening does not explain which debrief file was chosen', () => {
    const t = read('hooks/templates/debrief.md')
    expect(t.includes('uses this file only when')).toBe(false)
    expect(t.includes('that skill, when present, wins')).toBe(false)
  })
  test('MOD-6: it documents mod_findings with one example of each kind', () => {
    const t = read('hooks/templates/debrief.md')
    expect(t.includes('"mod_findings"')).toBe(true)
    expect(t.includes('"kind": "went_well"')).toBe(true)
    expect(t.includes('"kind": "went_wrong"')).toBe(true)
  })
})

describe('MOD-21: hooks/templates/review.md, the reviewer prompt', () => {
  // the keys register.ts fills (hooks/lib/review.ts, ReviewVars)
  const KEYS = ['id', 'subtask', 'attempt', 'budget', 'brief', 'worktree', 'branch', 'sha', 'base', 'report', 'handback', 'gaterecord', 'readable', 'outdirrule', 'lessonask'] // MOD-422, MOD-453

  test('it fills only keys the mod knows, and uses the ones a reviewer cannot do without', () => {
    const t = read('hooks/templates/review.md')
    const used = [...new Set([...t.matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]))]
    for (const key of used) expect(KEYS.includes(key)).toBe(true)
    for (const key of ['id', 'brief', 'worktree', 'sha', 'report', 'handback', 'gaterecord']) expect(used.includes(key)).toBe(true)
  })

  test('it says: read the brief, the report and the diff at the sha; one row per claim; the three labels; the deciding command or file:line; edit nothing', () => {
    const t = read('hooks/templates/review.md')
    for (const want of ['The brief', 'the report', 'the diff', 'one row per', 'confirmed', 'refuted', 'unverifiable', 'file:line', 'Edit nothing', 'never fix']) expect(t.includes(want)).toBe(true)
  })

  test('it ends with the review block the mod parses, and no line of it starts as a brief, report or amend block', () => {
    const t = read('hooks/templates/review.md').trimEnd()
    expect(t.split('\n').at(-1)).toBe('[[review v=1 task={{id}} attempt={{attempt}} sha={{sha}} confirmed=N refuted=N unverifiable=N misreported=N]]')
    for (const line of t.split('\n')) {
      expect(line.trim().startsWith('[[brief')).toBe(false)
      expect(line.trim().startsWith('[[report')).toBe(false)
      expect(line.trim().startsWith('[[amend')).toBe(false)
    }
  })

  test('the row format it asks for is the one the mod reads: a label, a colon, the claim, the evidence', async () => {
    const { reviewRows } = await import('../../hooks/lib/review.ts')
    const t = read('hooks/templates/review.md')
    const example = t.split('\n').filter(l => /^(confirmed|refuted|unverifiable): /.test(l))
    expect(example.map(l => l.split(':')[0])).toEqual(['confirmed', 'refuted', 'unverifiable'])
    expect(reviewRows(example.join('\n')).map(r => r.label)).toEqual(['confirmed', 'refuted', 'unverifiable'])
  })
})

describe('MOD-28: what the mod loads is what it ships', () => {
  test('TEMPLATE_FILES names every file under hooks/templates/: a template added there is read at load or this fails', async () => {
    const { TEMPLATE_FILES } = await import('../../hooks/lib/dispatch.ts')
    const onDisk = readdirSync(fileURLToPath(new URL('../../hooks/templates', import.meta.url))).sort()
    expect([...TEMPLATE_FILES].sort()).toEqual(onDisk)
  })

  test('the shipped brief.md renders with no leftover marker in every mode, with and without a spend ceiling and the two folders', async () => {
    const { renderBriefChecked, parseCard } = await import('../../hooks/lib/dispatch.ts')
    const t = read('hooks/templates/brief.md')
    const card = parseCard('---\nid: OPS-9\ntitle: Extract the model\ndomain: ops\nrepo: none\nscope: [/out/a/**]\nred_test: none\ngate: check\n---\nThe body quotes {{#none}} and {{/repo}}.\n')
    const base = { card, worktree: '/w/main', branch: 'b', cardPath: '/w/cards/OPS-9.md' }
    for (const mode of ['worktree', 'here', 'none']) {
      for (const spend of [0, 6]) {
        for (const folders of [{}, { outdir: '/out/a', scratch: '/tmp/cd/OPS-9', reportExtra: ' artefacts=<paths>' }]) {
          const out = renderBriefChecked(t, { ...base, mode, spend, ...folders })
          expect(out.leftover).toBeUndefined()
        }
      }
    }
  })

  test('the shipped review.md uses only keys the reviewer spawn fills, and debrief.md carries no {{ marker at all', () => {
    const filled = ['id', 'subtask', 'attempt', 'budget', 'brief', 'worktree', 'branch', 'sha', 'base', 'report', 'handback', 'gaterecord', 'readable', 'outdirrule', 'lessonask'] // MOD-422, MOD-453
    const keys = [...read('hooks/templates/review.md').matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1])
    for (const k of keys) expect(filled.includes(k)).toBe(true)
    expect(read('hooks/templates/debrief.md').includes('{{')).toBe(false)
  })
})

describe('MOD-120 (#199 item 1): the brief shows the gate as the command it is judged by', () => {
  test('{worktree}, {outdir} and {files} are filled, with one line to write the file; no {files} no line', async () => {
    const { renderBrief, parseCard, gateLineText } = await import('../../hooks/lib/dispatch.ts')
    const t = read('hooks/templates/brief.md')
    const map = { test: 'node run.mjs {files}', pack: 'bash pack.sh {worktree} {outdir}', plain: 'claude plugin validate {worktree}' }
    const g = gateLineText(['test', 'pack', 'nomap'], map, { worktree: '/w/T-1', outdir: '/out/a', filesPath: '/s/T-1/files.txt', base: 'origin/main' })
    expect(g.gate).toBe('test (`node run.mjs /s/T-1/files.txt`), pack (`bash pack.sh /w/T-1 /out/a`), nomap')
    expect(g.note.startsWith(' ')).toBe(true)
    expect(g.note).toContain('git diff --name-only origin/main')
    expect(g.note).toContain('/s/T-1/files.txt')
    expect(g.note).toContain('one path a line')
    expect(gateLineText(['plain'], map, { worktree: '/w/T-1', filesPath: '/s/T-1/files.txt' })).toEqual({ gate: 'plain (`claude plugin validate /w/T-1`)', note: '' })
    const card = parseCard('---\nid: OPS-9\ntitle: T\ndomain: ops\nscope: [a/**]\nred_test: x\ngate: test\n---\nB\n')
    const base = { card: { ...card, gateText: g.gate }, worktree: '/w/T-1', branch: 'agent/ops/OPS-9', cardPath: '/c.md', gateNote: g.note }
    for (const mode of ['worktree', 'here', 'none']) {
      const out = renderBrief(t, { ...base, mode })
      expect(out.includes('node run.mjs /s/T-1/files.txt')).toBe(true)
      expect(out.includes('git diff --name-only origin/main')).toBe(true)
      expect(out.includes('{{')).toBe(false)
    }
    expect(renderBrief(t, { ...base, mode: 'worktree', gateNote: '' }).includes('git diff --name-only')).toBe(false)
  })
})

describe('MOD-596: the review template reads one form of its end line', () => {
  test('the read-only rule lists merge-base, which step 3 runs', () => {
    const t = read('hooks/templates/review.md')
    expect(t.includes('- Run only read-only commands: git diff, show, log, status and merge-base, cat, grep, ls.\n')).toBe(true)
    expect(t.includes('merge-base {{base}}')).toBe(true)
  })
})

describe('MOD-253: the review template reads the verifier\'s gate record', () => {
  test('it carries the record, tells the reviewer not to re-run the suite, and keeps the report instruction last', () => {
    const t = read('hooks/templates/review.md')
    expect(t.includes('{{gaterecord}}')).toBe(true)
    expect(t.includes('do not re-run the suite')).toBe(true)
    expect(t.includes('run the suite')).toBe(true)
    expect(t.includes('(about 2 minutes under a lock)')).toBe(false) // MOD-596: one repo's suite timing
    expect(t.includes('a test run only if it writes nothing')).toBe(false)
    expect(t.trimEnd().endsWith('[[review v=1 task={{id}} attempt={{attempt}} sha={{sha}} confirmed=N refuted=N unverifiable=N misreported=N]]')).toBe(true)
  })
})

describe('MOD-245: the brief drops the red-test lines when red_test is none, and stays small', () => {
  const mk = async (redTest, mode = 'worktree') => {
    const { renderBrief, parseCard } = await import('../../hooks/lib/dispatch.ts')
    const t = read('hooks/templates/brief.md')
    const card = parseCard(`---\nid: OPS-9\ntitle: T\ndomain: ops\nscope: [a/**]\nred_test: ${redTest}\ngate: test\n---\nB\n`)
    return renderBrief(t, { card, worktree: '/w/T-1', branch: 'agent/ops/OPS-9', cardPath: '/c.md', mode, spend: 5 })
  }
  test('red_test=none: no red-evidence line, no Red test first rule, the report says red=none', async () => {
    for (const mode of ['worktree', 'here']) {
      const out = await mk('none', mode)
      expect(out.includes('Red test first')).toBe(false)
      expect(out.includes('Red evidence')).toBe(false)
      expect(out.includes('red-<attempt>')).toBe(false)
      expect(out.includes(' red=none ')).toBe(true)
    }
  })
  test('a real red test keeps both lines and red=<path>', async () => {
    const out = await mk('node t.mjs')
    expect(out.includes('Red test first: node t.mjs')).toBe(true)
    expect(out.includes('Red evidence')).toBe(true)
    expect(out.includes(' red=<path> ')).toBe(true)
  })
  test('the pause bullet and the gate-timeout sentence are never dropped', async () => {
    for (const red of ['none', 'node t.mjs']) {
      const out = await mk(red)
      expect(out.includes('[[pause v=1 task=OPS-9 reason=<one line>]]')).toBe(true)
      expect(out.includes('run it once more on its own before handing back gate=fail')).toBe(true)
    }
  })
  test('the output folder line only renders with an outdir', async () => {
    expect((await mk('none')).includes('Output folder')).toBe(false)
  })
})

describe('MOD-306: the gate line tells the worker to run the gate in the foreground, in all three modes', () => {
  const want = 'Run it in the foreground (not run_in_background)'
  test('the worktree gate line says so', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    expect(renderSections(read('hooks/templates/brief.md'), 'worktree').includes(want)).toBe(true)
  })
  test('the none gate line says so', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    expect(renderSections(read('hooks/templates/brief.md'), 'none').includes(want)).toBe(true)
  })
  test('the here gate line says so', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    expect(renderSections(read('hooks/templates/brief.md'), 'here').includes(want)).toBe(true)
  })
})

describe('MOD-338: the brief asks for choice lines in every mode', () => {
  test('a brief rendered in each of the three modes contains choice: none', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    const t = read('hooks/templates/brief.md')
    for (const mode of ['worktree', 'here', 'none']) expect(renderSections(t, mode).includes('choice: none')).toBe(true)
    expect(t.includes('choice: none')).toBe(true)
    expect(t.includes('choice lines go above those.')).toBe(true)
  })
})

describe('MOD-369: the brief states the stop rule in every mode', () => {
  test('each mode holds the stop rule once, directly above the advisor line', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    const t = read('hooks/templates/brief.md')
    const stop = t.split('\n').find(l => l.startsWith('- Stop rule:'))
    expect(stop).toBeDefined()
    expect(stop.includes('Hand back with gate=fail and one line per round: `tried: <what you changed> -> <what still fails>`.')).toBe(true)
    for (const mode of ['worktree', 'here', 'none']) {
      const out = renderSections(t, mode).split('\n')
      expect(out.filter(l => l === stop)).toHaveLength(1)
      const i = out.indexOf(stop)
      expect(out[i + 1]).toBe('{{advisor}}')
      expect(out.some(l => l.startsWith('- Gate:') && l.includes('If the gate fails with timeouts'))).toBe(true)
    }
  })
})

describe('MOD-457: the brief tells the worker to end its background commands before the report line', () => {
  const line = 'Before your report line, every background command you started has ended or you have stopped it, and you start none after it.'
  test('the brief template holds the line that starts "Before your report line, every background command you started has ended"', () => {
    expect(read('hooks/templates/brief.md').includes(line)).toBe(true)
  })
  test('the new line comes before the pause line', () => {
    const lines = read('hooks/templates/brief.md').split('\n')
    const at = lines.findIndex(l => l.startsWith('- Before your report line, every background command you started has ended'))
    const pause = lines.findIndex(l => l.startsWith('- To wait on a background command or a monitor you started'))
    expect(at).toBeGreaterThan(-1)
    expect(pause).toBeGreaterThan(at)
  })
})

describe('MOD-570: the brief tells the worker a wait on its own background work is not an attempt', () => {
  test('the brief template holds the new wait-and-pause line word for word', () => {
    const line = '- To wait on a background command or a monitor you started, end your message there: you are woken when it ends, and the wait is not an attempt. To stop for any other reason, print as the last line of that message a pause line, not a report: `[[pause v=1 task={{id}} reason=<one line>]]`. A pause is not an attempt; a third in one attempt, or a stop with neither line while nothing of yours runs in the background, is charged.'
    expect(read('hooks/templates/brief.md').split('\n').includes(line)).toBe(true)
  })
})

describe('MOD-574: the gate line says how to run a long gate', () => {
  const want = "with the command's timeout raised to cover it (up to 10 minutes); a gate that runs longer is started in the background, and you end your message and are woken when it ends;"
  test('the worktree gate line says so', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    expect(renderSections(read('hooks/templates/brief.md'), 'worktree').includes(want)).toBe(true)
  })
  test('the none gate line says so', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    expect(renderSections(read('hooks/templates/brief.md'), 'none').includes(want)).toBe(true)
  })
  test('the here gate line says so', async () => {
    const { renderSections } = await import('../../hooks/lib/dispatch.ts')
    expect(renderSections(read('hooks/templates/brief.md'), 'here').includes(want)).toBe(true)
  })
  test('the template no longer holds the old bare foreground sentence', () => {
    expect(read('hooks/templates/brief.md').split('Run it in the foreground (not run_in_background);').length - 1).toBe(0)
  })
})
