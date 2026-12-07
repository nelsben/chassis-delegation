// GH-113: the brain's own spend, priced and kept apart from the workers', and the delegate-only decision table (pure).
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, sessionStart, stepInput, usage, spawnInput, turnInput, agentResult, SCRATCH, ROOT } from './harness'
import { priceFor } from '../hooks/lib/cost'
import { brainTurn, brainEdit, brainSplit, brainFamily, brainSummary, brainLine, brainTileText, bashWrites, bashCommits, delegateDecision, DELEGATE_DENY, PREMIUM_POSTURE } from '../hooks/lib/brain'
import { mergeConfig, parseRepoConfig, settingsLayer } from '../hooks/lib/repoconfig'

const turn = (model: string, input: number, output: number, read = 0, write = 0) => ({
  model,
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: read,
  cache_creation_input_tokens: write,
})

describe('GH-113: Fable is priced', () => {
  test('fable-5-1 and fable-5 are $10 / $50 per million; the old fable-1 stays unpriced', () => {
    expect(priceFor('claude-fable-5-1')).toEqual({ in: 10, out: 50, cacheRead: 0.25 })
    expect(priceFor('claude-fable-5')).toEqual({ in: 10, out: 50 })
    expect(priceFor('claude-fable-5-1[1m]')).toEqual({ in: 10, out: 50, cacheRead: 0.25 })
    expect(priceFor('us.anthropic.claude-fable-5-1')).toEqual({ in: 10, out: 50, cacheRead: 0.25 })
    expect(priceFor('claude-fable-1')).toBeUndefined()
  })
})

describe('GH-113: the brain record', () => {
  test('main-loop turns add up by model: tokens, dollars, turns', () => {
    let r = brainTurn(undefined, turn('claude-fable-5-1', 100_000, 10_000, 500_000, 20_000))
    // in 1.00 + out 0.50 + read 0.125 (Fable 5.1: $0.25/MTok) + write 0.40 (MOD-348: the 1-hour rate)
    expect(r.usd).toBe(2.025)
    expect(r.turns).toBe(1)
    expect(r.tokens).toEqual({ in: 100_000, out: 10_000, cacheRead: 500_000, cacheWrite: 20_000, cacheWrite1h: 20_000 })
    r = brainTurn(r, turn('claude-fable-5-1', 10_000, 1_000))
    r = brainTurn(r, turn('claude-opus-5-5', 100_000, 10_000)) // 0.40 + 0.20
    expect(r.turns).toBe(3)
    expect(Math.round(r.usd * 1e4) / 1e4).toBe(2.775)
    expect(r.byModel['claude-fable-5-1']).toMatchObject({ turns: 2, usd: 2.175 })
    expect(r.byModel['claude-opus-5-5']).toMatchObject({ turns: 1, usd: 0.6 })
    expect(r.unpriced).toBe(false)
  })
  test('an unpriced model keeps its tokens and flags the record; it adds no dollars', () => {
    const r = brainTurn(brainTurn(undefined, turn('claude-fable-5-1', 1_000_000, 0)), turn('claude-mystery-9', 1000, 1000))
    expect(r.usd).toBe(10)
    expect(r.unpriced).toBe(true)
    expect(r.tokens.in).toBe(1_001_000)
  })
  test('brain edits count apart from turns', () => {
    const r = brainEdit(brainEdit(brainTurn(undefined, turn('claude-fable-5-1', 1, 1))))
    expect(r.edits).toBe(2)
    expect(r.turns).toBe(1)
    expect(brainEdit(undefined).edits).toBe(1)
  })
  test('the family of the brain model', () => {
    expect(brainFamily('claude-fable-5-1')).toBe('fable')
    expect(brainFamily('claude-opus-5-5')).toBe('opus')
    expect(brainFamily('us.anthropic.claude-sonnet-5-5')).toBe('sonnet')
    expect(brainFamily('claude-haiku-5-5')).toBe('haiku')
    expect(brainFamily(undefined)).toBe('other')
  })
})

describe('GH-113: the split', () => {
  test('brain, workers, total and the brain share', () => {
    expect(brainSplit(10, 7.5, 2)).toEqual({ total: 10, brain: 7.5, workers: 2, share: 0.75 })
  })
  test('without a session total it is brain + workers; with nothing at all the share is 0', () => {
    expect(brainSplit(undefined, 3, 1)).toEqual({ total: 4, brain: 3, workers: 1, share: 0.75 })
    expect(brainSplit(undefined, 0, 0).share).toBe(0)
  })
  test('the line and the tile', () => {
    const rec = brainTurn(brainTurn(undefined, turn('claude-fable-5-1', 100_000, 10_000, 500_000, 20_000)), turn('claude-fable-5-1', 0, 0))
    const s = brainSummary(rec, 0.75, 3)
    expect(brainLine(s)).toBe('brain: fable $2.02 over 2 turns · workers $0.75 (3 attempts) · brain share 73%')
    expect(brainTileText(s)).toBe('brain $2.02 / workers $0.75')
  })
})

describe('GH-113: delegate-only: the decision table', () => {
  const base = { root: '/repo/x', cardDir: 'docs/cards' }
  const d = (mode: 'off' | 'warn' | 'deny', family: string, tool: string, paths: string[], extra: { commit?: boolean } = {}) =>
    delegateDecision({ mode, brainFamily: family as never, tool, paths, ...base, ...extra })

  test('off, and a sonnet or haiku brain, are never restricted', () => {
    expect(d('off', 'fable', 'Edit', ['/repo/x/src/a.ts'])).toMatchObject({ action: 'allow' })
    expect(d('deny', 'sonnet', 'Edit', ['/repo/x/src/a.ts'])).toMatchObject({ action: 'allow' })
    expect(d('deny', 'haiku', 'Write', ['/repo/x/src/a.ts'])).toMatchObject({ action: 'allow' })
  })
  test('a source edit by a fable or opus brain: warn lets it run, deny stops it', () => {
    for (const family of ['fable', 'opus']) {
      expect(d('warn', family, 'Edit', ['/repo/x/src/a.ts'])).toEqual({ action: 'warn', edit: true, path: 'src/a.ts' })
      expect(d('deny', family, 'Edit', ['/repo/x/src/a.ts'])).toEqual({ action: 'deny', edit: true, path: 'src/a.ts' })
    }
    for (const tool of ['Write', 'MultiEdit', 'NotebookEdit']) expect(d('deny', 'fable', tool, ['/repo/x/src/a.ts']).action).toBe('deny')
  })
  test('the allowlist: the card folder, .delegation/, the repo file, CHANGELOG.md and any docs/ folder', () => {
    for (const p of ['/repo/x/docs/cards/GH-1.md', '/repo/x/.delegation/briefs/GH-1.brief.md', '/repo/x/.chassis-delegation.json', '/repo/x/CHANGELOG.md', '/repo/x/docs/guide.md', '/repo/x/pkg/docs/a.md'])
      expect(d('deny', 'fable', 'Write', [p])).toEqual({ action: 'allow', edit: true })
    expect(d('deny', 'fable', 'Write', ['/repo/x/docs-not/a.md']).action).toBe('deny')
    expect(d('deny', 'fable', 'Write', ['/repo/x/README.md']).action).toBe('deny')
  })
  test('a path outside the root is no source edit', () => {
    expect(d('deny', 'fable', 'Edit', ['/home/u/.claude/memory/a.md'])).toEqual({ action: 'allow', edit: false })
  })
  test('the card folder follows cardDir', () => {
    expect(delegateDecision({ mode: 'deny', brainFamily: 'fable', tool: 'Write', paths: ['/repo/x/agents/tasks/T-1.md'], root: '/repo/x', cardDir: 'agents/tasks' }).action).toBe('allow')
    expect(delegateDecision({ mode: 'deny', brainFamily: 'fable', tool: 'Write', paths: ['/repo/x/agents/tasks/T-1.md'], root: '/repo/x', cardDir: 'docs/cards' }).action).toBe('deny')
  })
  test('other tools are untouched and no edit', () => {
    expect(d('deny', 'fable', 'Read', ['/repo/x/src/a.ts'])).toEqual({ action: 'allow', edit: false })
    expect(d('deny', 'fable', 'Bash', [])).toEqual({ action: 'allow', edit: false })
  })
  test('MOD-9: the bare commit flag alone never denies; the paths it commits are judged like written paths', () => {
    expect(d('deny', 'fable', 'Bash', [], { commit: true })).toEqual({ action: 'allow', edit: false })
    expect(d('deny', 'fable', 'Bash', ['/repo/x/hooks/lib/brain.ts'], { commit: true })).toEqual({ action: 'deny', edit: true, path: 'hooks/lib/brain.ts' })
    expect(d('deny', 'fable', 'Bash', ['/repo/x/docs/cards/X.md'], { commit: true })).toEqual({ action: 'allow', edit: true })
  })
  test('one path off the allowlist is enough; the first such path is named', () => {
    expect(d('warn', 'opus', 'Bash', ['/repo/x/docs/a.md', '/repo/x/src/b.ts'])).toEqual({ action: 'warn', edit: true, path: 'src/b.ts' })
  })
  test('the texts', () => {
    expect(DELEGATE_DENY).toBe('chassis-delegation: delegateOnly is on: the brain does not edit source. Describe the task and call the card tool, or set delegateOnly off.')
    expect(PREMIUM_POSTURE).toHaveLength(2)
    expect(PREMIUM_POSTURE.join(' ')).toBe(
      'You are the brain on a premium model. Build work goes to workers through the card tool; you read the repo to write cards, verify hand-backs, and read diffs. Do not edit source or run the test suite yourself.',
    )
  })
})

describe('GH-113: what in a Bash command writes to a file', () => {
  const w = (c: string) => bashWrites(c, '/repo/x')
  test('redirections, tee, sed -i, cp and mv into the root', () => {
    expect(w('echo hi > src/a.ts')).toEqual({ paths: ['/repo/x/src/a.ts'], commit: false, outside: [] })
    expect(w('echo hi >> /repo/x/src/a.ts')).toEqual({ paths: ['/repo/x/src/a.ts'], commit: false, outside: [] })
    expect(w('cat a | tee src/b.ts')).toEqual({ paths: ['/repo/x/src/b.ts'], commit: false, outside: [] })
    expect(w("sed -i 's/a/b/' src/c.ts")).toEqual({ paths: ['/repo/x/src/c.ts'], commit: false, outside: [] })
    expect(w('sed -i.bak -e s/a/b/ src/c.ts src/d.ts').paths).toEqual(['/repo/x/src/c.ts', '/repo/x/src/d.ts'])
    expect(w('cp /tmp/a src/e.ts').paths).toEqual(['/repo/x/src/e.ts'])
    expect(w('mv /tmp/a /repo/x/src/f.ts').paths).toEqual(['/repo/x/src/f.ts'])
  })
  test('git commit', () => {
    expect(w('git add -A && git commit -m x')).toEqual({ paths: [], commit: true, outside: [] })
  })
  test('reads, /dev/null, fd redirects and heredoc bodies are no write', () => {
    for (const c of ['cat src/a.ts', 'grep -n x src/a.ts | head', 'ls > /dev/null', 'make 2>&1', 'echo hi >&2', "cat <<'EOF'\n> not a redirect\nsed -i x y\nEOF", 'sed -n 1,5p src/a.ts', 'git status'])
      expect(w(c)).toEqual({ paths: [], commit: false, outside: [] })
  })
})

describe('MOD-8: Bash write targets are resolved before they are judged', () => {
  const w = (c: string, home: string | undefined = '/home/u') => bashWrites(c, '/repo', home)
  test('~, $HOME and a variable set earlier point outside the repo: no path', () => {
    expect(w("M=/home/u/.claude/m; cat >> $M/p.md <<'EOF'\nhi\nEOF").paths).toEqual([])
    expect(w('echo hi >> ~/.claude/m/p.md').paths).toEqual([])
    expect(w('echo hi > ${HOME}/x.md').paths).toEqual([])
    expect(w('echo hi > $HOME/x.md').paths).toEqual([])
    expect(w('M=/home/u/m echo hi > ${M}/x.md').paths).toEqual([])
  })
  test('a relative value, $PWD and a plain relative target still land in the root', () => {
    expect(w('D=src; echo x > $D/a.ts').paths).toEqual(['/repo/src/a.ts'])
    expect(w('echo x > $PWD/hooks/a.ts').paths).toEqual(['/repo/hooks/a.ts'])
    expect(w('echo x > ${PWD}/hooks/a.ts').paths).toEqual(['/repo/hooks/a.ts'])
    expect(w('echo x > hooks/a.ts').paths).toEqual(['/repo/hooks/a.ts'])
  })
  test('an unknown target is not counted', () => {
    expect(w('echo x > $UNSET/a.ts').paths).toEqual([])
    expect(w('echo x > `pwd`/a.ts').paths).toEqual([])
    expect(w('echo x > $(pwd)/a.ts').paths).toEqual([])
    expect(w('N=$(pwd); echo x > $N/a.ts').paths).toEqual([])
    expect(w('echo x > ~/a.ts', undefined).paths).toEqual([])
    expect(w('echo x > $HOME/a.ts', undefined).paths).toEqual([])
  })
})

describe('GH-113: the delegateOnly key', () => {
  test('off | warn | deny; warn by default; a bad value is named and ignored; settings win over the repo file', () => {
    expect(mergeConfig({}, {}).delegateOnly).toBe('warn')
    expect(mergeConfig(parseRepoConfig('{"delegateOnly":"off"}').config, {}).delegateOnly).toBe('off')
    expect(mergeConfig({}, settingsLayer({ delegateOnly: 'off' }).config).delegateOnly).toBe('warn')
    const repo = parseRepoConfig('{"delegateOnly":"warn"}')
    expect(repo.errors).toEqual([])
    expect(mergeConfig(repo.config, {}).delegateOnly).toBe('warn')
    expect(mergeConfig(repo.config, settingsLayer({ delegateOnly: 'deny' }).config).delegateOnly).toBe('deny')
    expect(mergeConfig(repo.config, settingsLayer({ delegateOnly: 'off' }).config).delegateOnly).toBe('warn') // the manifest default is unset
    const bad = parseRepoConfig('{"delegateOnly":"strict"}')
    expect(bad.errors.join()).toContain('delegateOnly')
    expect(mergeConfig(bad.config, {}).delegateOnly).toBe('warn')
  })
})

describe('MOD-9: bashWrites follows cd, git -C and BSD sed -i', () => {
  const w = (c: string) => bashWrites(c, '/repo', '/home/u')
  test('a relative target after a cd into a folder outside the root is no write in it', () => {
    expect(w('cd /repo-MOD-8 && rm -rf .claude-plugin/types && cp -R /repo/.claude-plugin/types .claude-plugin/').paths).toEqual([])
    expect(w('cd /repo && echo x > hooks/x.ts').paths).toEqual(['/repo/hooks/x.ts'])
    expect(w('W=/repo-MOD-8; cd $W && echo x > hooks/x.ts').paths).toEqual([])
    expect(w('cd /elsewhere; echo x > a.md').paths).toEqual([])
  })
  test('cd with no argument or ~ goes home; a relative cd stacks; cd back into the root counts again', () => {
    expect(w('cd && echo x > a.md').paths).toEqual([])
    expect(w('cd ~ && echo x > a.md').paths).toEqual([])
    expect(w('cd src && echo x > a.ts').paths).toEqual(['/repo/src/a.ts'])
    expect(w('cd /elsewhere && cd /repo/docs && echo x > a.md').paths).toEqual(['/repo/docs/a.md'])
    expect(w('cd /repo/src && cd .. && echo x > a.ts').paths).toEqual(['/repo/a.ts'])
  })
  test('an unresolvable cd makes every later relative target unknown; an absolute one still counts', () => {
    expect(w('cd $(mktemp -d) && echo x > hooks/x.ts').paths).toEqual([])
    expect(w('cd $UNSET && echo x > hooks/x.ts && echo y > /repo/hooks/y.ts').paths).toEqual(['/repo/hooks/y.ts'])
    expect(w('cd `pwd`/x && echo x > hooks/x.ts').paths).toEqual([])
  })
  test('a cd inside parentheses is undone at the closing parenthesis', () => {
    expect(w('(cd /elsewhere && echo x > a.md); echo y > hooks/y.ts').paths).toEqual(['/repo/hooks/y.ts'])
    expect(w('(cd /repo/docs && echo x > a.md) && echo y > b.md').paths).toEqual(['/repo/docs/a.md', '/repo/b.md'])
  })
  test('git -C does not move later segments; its own pathspecs are resolved against it', () => {
    expect(w('git -C /elsewhere status; echo x > hooks/x.ts').paths).toEqual(['/repo/hooks/x.ts'])
    expect(bashCommits('git -C /elsewhere/repo commit -m x', '/repo', '/home/u')).toEqual([])
    expect(w('git -C /elsewhere/repo commit -m x').commit).toBe(false)
    expect(bashCommits('git -C /repo/sub commit -m x -- a.ts', '/repo', '/home/u')).toEqual([{ dir: '/repo/sub', all: false, amend: false, pathspecs: ['/repo/sub/a.ts'] }])
  })
  test('git commit is counted where it runs: the cwd after a cd, in the root only', () => {
    expect(w('git add -A && git commit -m x').commit).toBe(true)
    expect(w('cd /elsewhere && git commit -m x').commit).toBe(false)
    expect(w('cd $(mktemp -d) && git commit -m x').commit).toBe(false)
    expect(bashCommits('git commit -am x', '/repo', '/home/u')).toEqual([{ dir: '/repo', all: true, amend: false, pathspecs: [] }])
    expect(bashCommits('git commit --amend --no-edit', '/repo', '/home/u')).toEqual([{ dir: '/repo', all: false, amend: true, pathspecs: [] }])
    expect(bashCommits('git commit -m "a b" docs/x.md', '/repo', '/home/u')[0]?.pathspecs).toEqual(['/repo/docs/x.md'])
  })
  test('BSD sed -i takes an empty or dotted suffix word as the suffix, never as a file; the script is no file', () => {
    expect(bashWrites("sed -i '' 's/a/b/' docs/cards/X.md", '/repo').paths).toEqual(['/repo/docs/cards/X.md'])
    expect(bashWrites("sed -i .bak 's/a/b/' docs/cards/X.md src/a.ts", '/repo').paths).toEqual(['/repo/docs/cards/X.md', '/repo/src/a.ts'])
    expect(bashWrites("sed -i 's/a/b/' src/a.ts", '/repo').paths).toEqual(['/repo/src/a.ts'])
    expect(bashWrites("sed -i '' -e 's/a/b/' src/a.ts", '/repo').paths).toEqual(['/repo/src/a.ts'])
  })
})

describe('MOD-20: text inside quotes inside a command substitution is quoted', () => {
  const w = (c: string) => bashWrites(c, '/repo', '/home/u')
  test('the gh issue close comment carrying <task>-a<n> counts no write, however its quotes nest', () => {
    // the id placeholder holds a `>`; read as a redirect it named /repo/-a and /repo/)
    expect(w(`gh issue close 2 --comment "$(printf 'id <task>-a<n>')"`)).toEqual({ paths: [], commit: false, outside: [] })
    expect(w(`gh issue close 2 --comment "$(printf "id <task>-a<n>")"`)).toEqual({ paths: [], commit: false, outside: [] })
    expect(w(`gh issue close 2 --comment "merged $(printf '%s' "<task>-a<n>") ok"`)).toEqual({ paths: [], commit: false, outside: [] })
    expect(w(`gh issue close 2 --comment "$(printf "%s" "$(echo "id <task>-a<n>")")"`)).toEqual({ paths: [], commit: false, outside: [] })
    expect(w('gh issue close 2 --comment "`printf "id <task>-a<n>"`"')).toEqual({ paths: [], commit: false, outside: [] })
    expect(w(`echo $(printf "id <task>-a<n>")`)).toEqual({ paths: [], commit: false, outside: [] })
  })
  test('a real redirect inside a substitution still counts, quoted or not', () => {
    expect(w('echo $(echo x > hooks/a.ts)').paths).toEqual(['/repo/hooks/a.ts'])
    expect(w('echo "$(echo x > hooks/a.ts)"').paths).toEqual(['/repo/hooks/a.ts'])
    expect(w('echo "done: $(echo "x" > hooks/a.ts)"').paths).toEqual(['/repo/hooks/a.ts'])
    expect(w('echo "`echo x > hooks/a.ts`"').paths).toEqual(['/repo/hooks/a.ts'])
    expect(w('gh issue close 2 --comment "$(printf "id <task>-a<n>" > hooks/a.ts)"').paths).toEqual(['/repo/hooks/a.ts'])
  })
  test('a commit message built with a heredoc inside $( ) is read to its end: the commit counts, its text writes nothing', () => {
    const c = `git commit -m "$(cat <<'EOF'\nfix: a > b, "quoted" and <x>\nEOF\n)"`
    expect(w(c)).toEqual({ paths: [], commit: true, outside: [] })
    expect(w(`${c} && echo y > hooks/y.ts`)).toEqual({ paths: ['/repo/hooks/y.ts'], commit: true, outside: [] })
  })
  test('what the quotes held still resolves as before: a substitution target is unknown, a cd into one is unknown', () => {
    expect(w('echo x > "$(pwd)/a.ts"').paths).toEqual([])
    expect(w('echo x > "dir/$(basename $f).ts"').paths).toEqual([])
    expect(w('cd "$(mktemp -d)" && echo x > hooks/x.ts').paths).toEqual([])
    expect(w('D="src"; echo x > "$D/a.ts"').paths).toEqual(['/repo/src/a.ts'])
    expect(w('echo "a > b" "$(date)" > hooks/a.ts').paths).toEqual(['/repo/hooks/a.ts'])
  })
})

describe('MOD-121: effortNudge.cards unset means the card folder', () => {
  test('default cardDir -> agents/tasks/**; cardDir set -> follows it; explicit cards wins; "" is off; up and down merge key by key', () => {
    expect(mergeConfig({}, {}).effortNudge).toEqual({ cards: 'agents/tasks/**', up: 'high', down: 'medium' })
    expect(mergeConfig({ cardDir: 'work/cards' }, {}).effortNudge.cards).toBe('work/cards/**')
    expect(mergeConfig({ cardDir: 'work/cards', effortNudge: { up: 'max' } }, {}).effortNudge).toEqual({ cards: 'work/cards/**', up: 'max', down: 'medium' })
    expect(mergeConfig({ cardDir: 'work/cards', effortNudge: { cards: 'renders/**' } }, {}).effortNudge.cards).toBe('renders/**')
    expect(mergeConfig({ effortNudge: { cards: '' } }, {}).effortNudge.cards).toBe('')
    expect(mergeConfig({ effortNudge: { cards: '' } }, { effortNudge: { up: 'low' } }).effortNudge).toEqual({ cards: '', up: 'low', down: 'medium' })
    expect(mergeConfig({}, { cardDir: 'c' }, { effortNudge: { cards: 'x/**' } }).effortNudge.cards).toBe('x/**')
  })
})

describe('MOD-239: a brain tool call keeps its drive count in memory', () => {
  const FABLE = 'claude-fable-5-1'
  const mainTurn = (u: ReturnType<typeof usage>) => ({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer', usage: u }) as never
  const BRAIN_KEY = 'delegation.brain.0'

  test('20 Read calls in one turn make at most one store.set of the brain key, at turn.complete, carrying all 20', async ($, on) => {
    const w = world(on, { model: FABLE })
    on('tool.call', () => ({ result: 'ok' }) as never)
    await $.session.start(sessionStart)
    await $.tool.call({ tool: 'Read', file_path: '/repo/first.ts' } as never)
    w.storeSets = {}
    w.usageCalls = 0
    for (let i = 0; i < 19; i++) await $.tool.call({ tool: 'Read', file_path: `/repo/f${i}.ts` } as never)
    expect(w.storeSets[BRAIN_KEY] ?? 0).toBe(0)
    expect(w.usageCalls).toBe(0)
    await $.turn.complete(mainTurn(usage(FABLE, 1000, 10)))
    expect(w.storeSets[BRAIN_KEY]).toBe(1)
    expect((w.store.get(BRAIN_KEY) as { drive: { read: number } }).drive.read).toBe(20)
  })

  test('a stored count survives: the flush adds the delta to what the store holds', async ($, on) => {
    const w = world(on, { model: FABLE, store: { [BRAIN_KEY]: { ...brainEdit(undefined), drive: { run: 0, read: 5, edit: 0, spawn: 0, ctxTokens: 0, ctxCalls: 0 } } } })
    on('tool.call', () => ({ result: 'ok' }) as never)
    await $.session.start(sessionStart)
    for (let i = 0; i < 3; i++) await $.tool.call({ tool: 'Read', file_path: `/repo/f${i}.ts` } as never)
    await $.turn.complete(mainTurn(usage(FABLE, 1000, 10)))
    expect((w.store.get(BRAIN_KEY) as { drive: { read: number } }).drive.read).toBe(8)
  })
})

describe('MOD-342: the judged ledger row carries the brain\'s running total', () => {
  const FABLE = 'claude-fable-5-1'
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const REPORT = '[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=1234abcd gate=pass files=a/x.ts]]'
  const mainTurn = (u: ReturnType<typeof usage>) => ({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer', usage: u }) as never
  const judged = (w: { files: Map<string, string> }) =>
    (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>).filter(r => r.event !== 'spawn' && typeof r.verdict === 'string')

  test('after a brain turn, the hand-back row has brain.turns 1 and brain.usd equal to the record', async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, agentId: 'agent-4', model: FABLE })
    await $.session.start(sessionStart)
    await $.turn.complete(mainTurn(usage(FABLE, 100_000, 10_000)))
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', REPORT))
    const rec = w.store.get('delegation.brain.0') as { usd: number; turns: number }
    expect(rec.turns).toBe(1)
    const rows = judged(w)
    expect(rows).toHaveLength(1)
    const brain = rows[0]?.brain as Record<string, unknown>
    expect(brain).toEqual({ since: 0, usd: rec.usd, turns: 1, edits: 0, pair: 'fable-5.1/default', window: 200000, compactions: 0, pairs: { 'fable-5.1/default': { usd: rec.usd, turns: 1, steps: 1, ctx: expect.any(Number) } }, calls: { run: 0, read: 0, edit: 0, spawn: 0, mod: 0, vcs: 0, other: 0 } })
  })

  test('with no brain turn before the hand-back, the row has no brain key', async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, agentId: 'agent-4', model: FABLE })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', REPORT))
    const rows = judged(w)
    expect(rows).toHaveLength(1)
    expect('brain' in (rows[0] ?? {})).toBe(false)
  })
})

describe('MOD-413: the stamped ledger row carries the brain\'s calls by kind', () => {
  const FABLE = 'claude-fable-5-1'
  const BRIEF = `${SCRATCH}/briefs/T-4.brief.md`
  const HEADER = '[[brief v=1 task=T-4 subtask=main purpose=build tier=standard model=sonnet scope=a/** forbid=b/** gate=prettier budget=3-attempts report=chassis.report.v1]]'
  const REPORT = '[[report v=1 task=T-4 subtask=main branch=agent/frontend/T-4 pr=none sha=1234abcd gate=pass files=a/x.ts]]'
  const mainTurn = (u: ReturnType<typeof usage>) => ({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer', usage: u }) as never

  test('a Read, a git status, a mod tool and another tool by the main loop: the next stamped row has read 1, vcs 1, mod 1, other 1', async ($, on) => {
    const w = world(on, { files: { [BRIEF]: HEADER + '\nbody' }, agentId: 'agent-4', model: FABLE })
    on('tool.call', () => ({ result: 'ok' }) as never)
    await $.session.start(sessionStart)
    await $.tool.call({ tool: 'Read', file_path: '/repo/a.ts' } as never)
    await $.tool.call({ tool: 'Bash', command: 'git status' } as never)
    await $.tool.call({ tool: 'mcp__chassis-delegation__dispatch' } as never)
    await $.tool.call({ tool: 'ToolSearch' } as never)
    await $.turn.complete(mainTurn(usage(FABLE, 100_000, 10_000)))
    await $.agent.spawn(spawnInput({ prompt: `Your brief is the file ${BRIEF}.` }))
    await $.turn.complete(turnInput('agent-4', REPORT))
    const rows = (w.files.get(`${ROOT}/.delegation/ledger.jsonl`) ?? '').trim().split('\n').filter(Boolean).map(l => JSON.parse(l) as Record<string, unknown>).filter(r => r.event !== 'spawn' && typeof r.verdict === 'string')
    expect(rows).toHaveLength(1)
    const brain = rows[0]?.brain as { calls?: Record<string, number> }
    expect(brain.calls).toEqual({ run: 0, read: 1, edit: 0, spawn: 0, mod: 1, vcs: 1, other: 1 })
  })
})

describe('MOD-344: the brain record says which pair ran each turn', () => {
  const FABLE = 'claude-fable-5-1'
  const OPUS = 'claude-opus-5-5'
  const turnDone = (u: ReturnType<typeof usage>) => ({ answer: 'ok', durationMs: 10, isAborted: false, turnId: 'turn-main', reason: 'answer', usage: u }) as never
  const BRAIN_KEY = 'delegation.brain.0'

  test('a main-loop step at medium, then its turn.complete: byPair has opus-5.5/medium with one turn', async ($, on) => {
    const w = world(on, { model: OPUS })
    await $.session.start(sessionStart)
    for await (const chunk of $.turn.step(stepInput(undefined, 'medium'))) void chunk
    await $.turn.complete(turnDone(usage(OPUS, 100_000, 10_000)))
    const rec = w.store.get(BRAIN_KEY) as { byPair: Record<string, { usd: number; turns: number }> }
    expect(Object.keys(rec.byPair)).toEqual(['opus-5.5/medium'])
    expect(rec.byPair['opus-5.5/medium']?.turns).toBe(1)
  })

  test('a subagent step at another effort between them does not change the pair', async ($, on) => {
    const w = world(on, { model: OPUS })
    await $.session.start(sessionStart)
    for await (const chunk of $.turn.step(stepInput(undefined, 'medium'))) void chunk
    for await (const chunk of $.turn.step(stepInput('agent-9', 'xhigh'))) void chunk
    await $.turn.complete(turnDone(usage(OPUS, 100_000, 10_000)))
    const rec = w.store.get(BRAIN_KEY) as { byPair: Record<string, { usd: number; turns: number }> }
    expect(Object.keys(rec.byPair)).toEqual(['opus-5.5/medium'])
  })

  test('MOD-348: main-loop steps are counted per turn, a subagent step is not, and the count resets', async ($, on) => {
    const w = world(on, { model: OPUS })
    await $.session.start(sessionStart)
    for await (const chunk of $.turn.step(stepInput(undefined, 'medium'))) void chunk
    for await (const chunk of $.turn.step(stepInput('agent-9', 'medium'))) void chunk
    for await (const chunk of $.turn.step(stepInput(undefined, 'medium'))) void chunk
    await $.turn.complete(turnDone(usage(OPUS, 100_000, 10_000)))
    const rec1 = w.store.get(BRAIN_KEY) as { byPair: Record<string, { steps: number }> }
    expect(rec1.byPair['opus-5.5/medium']?.steps).toBe(2)
    for await (const chunk of $.turn.step(stepInput(undefined, 'medium'))) void chunk
    await $.turn.complete(turnDone(usage(OPUS, 100_000, 10_000)))
    const rec2 = w.store.get(BRAIN_KEY) as { byPair: Record<string, { steps: number }> }
    expect(rec2.byPair['opus-5.5/medium']?.steps).toBe(3)
  })

  test('the context window the session reports is stamped with the turn', async ($, on) => {
    const w = world(on, { model: FABLE })
    w.context = { window: 1000000, percent: 5 }
    await $.session.start(sessionStart)
    await $.turn.complete(turnDone(usage(FABLE, 1000, 10)))
    expect((w.store.get(BRAIN_KEY) as { window?: number }).window).toBe(1000000)
  })
})
