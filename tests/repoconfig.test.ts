import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { world, spawnInput, sessionStart, ROOT, HOME } from './harness'
import { DEFAULT_DOMAINS, DEFAULT_IGNORE, isGitRef, manifestRepo, mergeConfig, parseRepoConfig, resolveIssueRepo, settingsLayer, REPO_CONFIG_FILE, RETIRED_REPO_KEYS } from '../hooks/lib/repoconfig'

describe('5B: the repo file .chassis-delegation.json', () => {
  test('is named .chassis-delegation.json; _comment keys are ignored at every level', () => {
    expect(REPO_CONFIG_FILE).toBe('.chassis-delegation.json')
    const { config, errors } = parseRepoConfig(
      JSON.stringify({
        _comment: 'top',
        gateMap: { _comment: 'id → command', test: 'npm test', lint: 'npx eslint {files}' },
        tierMap: { _comment: 'x', economy: 'sonnet' },
        maxWorkers: 3,
        domains: ['web', 'api'],
        briefExtra: 'Run make setup first.',
        worktreeRoot: '/w',
      }),
    )
    expect(errors).toEqual([])
    expect(config).toEqual({
      gateMap: { test: 'npm test', lint: 'npx eslint {files}' },
      tierMap: { economy: 'sonnet' },
      maxWorkers: 3,
      domains: ['web', 'api'],
      briefExtra: 'Run make setup first.',
      worktreeRoot: '/w',
    })
  })
  test('bad values are named and dropped; the rest stands', () => {
    const { config, errors } = parseRepoConfig(
      JSON.stringify({ gateMap: { ok: 'npm test', bad: 3 }, maxWorkers: 0, tierMap: { economy: 'gpt' }, domains: 'web, Bad Domain', nope: 1, briefExtra: '' }),
    )
    expect(config).toEqual({ gateMap: { ok: 'npm test' }, domains: ['web'] })
    expect(errors).toEqual([
      'gateMap.bad: not a string (ignored)',
      'maxWorkers: needs a whole number of 1 or more (ignored)',
      'tierMap.economy: gpt is not haiku, sonnet, opus or fable (ignored)',
      'domains: "Bad Domain" is not a lowercase word (ignored)',
      'nope: unknown key (ignored)',
    ])
  })
  test('MOD-519 (#743): a repo file that still sets the retired eval keys parses in strict mode with no error line, and the config holds none of them', () => {
    const { config, errors } = parseRepoConfig(JSON.stringify({ gateMap: { test: 'npm test' }, evalCommand: 'npm run eval', autoEval: true, evalLiveCommand: 'npm run live', maxFrontierShare: 0.3, effortNudge: { cards: 'x/**' }, reviewTier: 'frontier', reviewEffort: '', maxConcurrentGates: 4 }))
    expect(errors).toEqual([])
    expect(config).toEqual({ gateMap: { test: 'npm test' } })
    expect(RETIRED_REPO_KEYS).toEqual(['evalCommand', 'autoEval', 'evalLiveCommand', 'maxFrontierShare', 'effortNudge', 'reviewTier', 'reviewEffort', 'maxConcurrentGates', 'issueMatch'])
  })
  test('MOD-587: a repo file that still says issueLink require gets the one line and holds no issueLink; beside rules strict, off, or issueMatch it gets none', () => {
    const LINE = 'issueLink: this option has left; this repo refused a card with no issue and now does so only when it is strict: /delegation setup --strict (ignored)'
    expect(parseRepoConfig('{"issueLink":"require"}')).toEqual({ config: {}, errors: [LINE] })
    expect(parseRepoConfig('{"issueLink":" Require "}')).toEqual({ config: {}, errors: [LINE] })
    expect(parseRepoConfig('{"issueLink":"require","rules":"loose"}')).toEqual({ config: { rules: 'loose' }, errors: [LINE] })
    expect(parseRepoConfig('{"issueLink":"require","rules":"strict"}')).toEqual({ config: { rules: 'strict' }, errors: [] })
    expect(parseRepoConfig('{"issueLink":"off"}')).toEqual({ config: {}, errors: [] })
    expect(parseRepoConfig('{"issueLink":"hint"}')).toEqual({ config: {}, errors: [] })
    expect(parseRepoConfig('{"issueMatch":"require"}')).toEqual({ config: {}, errors: [] })
    expect(settingsLayer({ issueLink: 'require' }).errors).toEqual([])
  })
  test('GH-12: cardDir is a relative folder, validated like worktreeRoot would be; default agents/tasks', () => {
    expect(parseRepoConfig(JSON.stringify({ cardDir: 'docs/cards/' })).config).toEqual({ cardDir: 'docs/cards' })
    for (const bad of ['../x', '/abs', 'a/../b', 3]) expect(parseRepoConfig(JSON.stringify({ cardDir: bad })).errors[0]).toContain('cardDir')
    expect(mergeConfig({}, {}).cardDir).toBe('agents/tasks')
    expect(mergeConfig({ cardDir: 'docs/cards' }, {}).cardDir).toBe('docs/cards')
  })
  test('not JSON, or not an object: nothing, and one error', () => {
    expect(parseRepoConfig('{ nope').config).toEqual({})
    expect(parseRepoConfig('{ nope').errors[0]).toContain('not valid JSON')
    expect(parseRepoConfig('[1]').errors).toEqual(['the file is not a JSON object'])
  })
})

describe('5B: precedence defaults < repo file < user settings', () => {
  test('the defaults alone', () => {
    const e = mergeConfig({}, {})
    expect(e.gateMap).toEqual({})
    expect(e.tierMap).toEqual({ economy: 'haiku', standard: 'sonnet', frontier: 'opus', premium: 'fable' })
    expect(e.domains).toEqual([...DEFAULT_DOMAINS])
    expect(e.domains).toEqual(['frontend', 'backend', 'ops', 'dispatcher', 'cross', 'shared'])
    expect(e.maxWorkers).toBe(2)
    expect(e.worktreeRoot).toBe('')
    expect(e.briefExtra).toBe('')
    // no repo's subagent types are built in (a domain falls to its own type when offered, else general-purpose)
    expect(e.agentTypes).toEqual({})
    expect(e.sources.maxWorkers).toBe('default')
  })
  test('the repo file beats the defaults; settings beat the repo file; maps merge per key', () => {
    const repo = parseRepoConfig(JSON.stringify({ gateMap: { test: 'npm test', lint: 'npm run lint' }, tierMap: { economy: 'sonnet' }, maxWorkers: 3, briefExtra: 'npm run eval' })).config
    const settings = settingsLayer({ gateMap: '{"lint":"pnpm lint"}', tierMap: '', maxWorkers: 4, domains: '', agentTypes: '', briefTemplate: '', briefExtra: '', worktreeRoot: '' })
    const e = mergeConfig(repo, settings.config)
    expect(e.gateMap).toEqual({ test: 'npm test', lint: 'pnpm lint' })
    expect(e.tierMap.economy).toBe('sonnet')
    expect(e.tierMap.standard).toBe('sonnet')
    expect(e.maxWorkers).toBe(4)
    expect(e.briefExtra).toBe('npm run eval')
    expect(e.sources).toMatchObject({ gateMap: 'settings', maxWorkers: 'settings', briefExtra: 'repo', tierMap: 'repo', domains: 'default' })
  })
  test('settings: empty strings and 0 mean unset; JSON strings parse', () => {
    const s = settingsLayer({ gateMap: 'nope', agentTypes: '{"web":"frontend"}', domains: 'web,api', maxWorkers: 0, tierMap: '{"frontier":"fable"}' })
    expect(s.config).toEqual({ agentTypes: { web: 'frontend' }, domains: ['web', 'api'], tierMap: { frontier: 'fable' } })
    expect(s.errors).toEqual(['gateMap (settings): not valid JSON (ignored)'])
  })
})

describe('GH-16: baseRef and ignore', () => {
  test('defaults: no baseRef (the origin/main → main → origin/master → master chain), ignore .delegation/**', () => {
    const e = mergeConfig({}, {})
    expect(e.baseRef).toBe('')
    expect(e.ignore).toEqual(['.delegation/**'])
    expect(DEFAULT_IGNORE).toEqual(['.delegation/**'])
    expect(e.sources).toMatchObject({ baseRef: 'default', ignore: 'default' })
  })
  test('the repo file names them; a bad value is named and dropped like any key', () => {
    const good = parseRepoConfig(JSON.stringify({ baseRef: ' main ', ignore: ['.delegation/**', 'traces/**', ' ', 'traces/**'] }))
    expect(good.errors).toEqual([])
    expect(good.config).toEqual({ baseRef: 'main', ignore: ['.delegation/**', 'traces/**'] })
    expect(mergeConfig(good.config, {})).toMatchObject({ baseRef: 'main', ignore: ['.delegation/**', 'traces/**'] })
    // an explicit empty list means nothing is ignored
    expect(mergeConfig(parseRepoConfig('{"ignore":[]}').config, {}).ignore).toEqual([])
    const bad = parseRepoConfig(JSON.stringify({ baseRef: '--output=/tmp/x', ignore: ['ok/**', 'a b', 3, 'x"y', 'z]]'] }))
    expect(bad.config).toEqual({ ignore: ['ok/**'] })
    expect(bad.errors).toEqual([
      'baseRef: "--output=/tmp/x" is not a git ref (ignored)',
      'ignore: "a b" is not a glob (no spaces, quotes or ]]) (ignored)',
      'ignore: 3 is not a glob (no spaces, quotes or ]]) (ignored)',
      'ignore: "x\\"y" is not a glob (no spaces, quotes or ]]) (ignored)',
      'ignore: "z]]" is not a glob (no spaces, quotes or ]]) (ignored)',
    ])
    expect(parseRepoConfig('{"baseRef":7,"ignore":{}}').errors).toEqual(['baseRef: not a string (ignored)', 'ignore: needs a list of globs (ignored)'])
  })
  test('/config: an empty string is unset; a comma string is the list; settings win over the repo file', () => {
    expect(settingsLayer({ baseRef: '', ignore: '' }).config).toEqual({})
    const s = settingsLayer({ baseRef: 'HEAD', ignore: '.delegation/**, out/**' })
    expect(s.config).toEqual({ baseRef: 'HEAD', ignore: ['.delegation/**', 'out/**'] })
    const e = mergeConfig(parseRepoConfig('{"baseRef":"main","ignore":["a/**"]}').config, s.config)
    expect(e).toMatchObject({ baseRef: 'HEAD', ignore: ['.delegation/**', 'out/**'] })
    expect(e.sources).toMatchObject({ baseRef: 'settings', ignore: 'settings' })
  })
  test('a git ref is one argv word: never an option, never a range', () => {
    for (const ok of ['main', 'origin/develop', 'HEAD', 'HEAD~2', 'v1.2.3', '96014e3b', 'release/2026-10']) expect(isGitRef(ok)).toBe(true)
    for (const no of ['', '-x', '--output=x', 'a..b', 'a b', 'a;b', '$(x)']) expect(isGitRef(no)).toBe(false)
  })
})

describe('MOD-7: issueRepo', () => {
  test('owner/name is kept; a bad value is named and ignored; empty means off', () => {
    expect(parseRepoConfig('{"issueRepo":"owner/mod"}').config.issueRepo).toBe('owner/mod')
    const bad = parseRepoConfig('{"issueRepo":"not a repo"}')
    expect(bad.config.issueRepo).toBeUndefined()
    expect(bad.errors.join('\n')).toContain('issueRepo')
    // MOD-18: an explicit empty string is kept, so it can turn posting off (unset takes the mod's own tracker)
    expect(parseRepoConfig('{"issueRepo":""}').config.issueRepo).toBe('')
    expect(parseRepoConfig('{}').config.issueRepo).toBeUndefined()
  })
})

describe('MOD-319: mergeStyle and finishSkip', () => {
  test('mergeStyle: rebase, merge or squash is kept; anything else is one error line and reads as rebase', () => {
    expect(parseRepoConfig('{"mergeStyle":"squash"}').config.mergeStyle).toBe('squash')
    const bad = parseRepoConfig('{"mergeStyle":"fast-forward"}')
    expect(bad.config.mergeStyle).toBeUndefined()
    expect(bad.errors).toEqual(['mergeStyle: needs rebase, merge or squash (ignored)'])
    expect(mergeConfig(bad.config, {}).mergeStyle).toBe('rebase')
    expect(mergeConfig(parseRepoConfig('{"mergeStyle":"merge"}').config, {}).mergeStyle).toBe('merge')
  })
  test('finishSkip: a list or comma string is kept; a bad entry is named and dropped', () => {
    const ok = parseRepoConfig('{"finishSkip":["bin/","out.log"]}')
    expect(ok.config.finishSkip).toEqual(['bin/', 'out.log'])
    expect(mergeConfig(ok.config, {}).finishSkip).toEqual(['bin/', 'out.log'])
    const bad = parseRepoConfig('{"finishSkip":["bin/","has space"]}')
    expect(bad.config.finishSkip).toEqual(['bin/'])
    expect(bad.errors.join('\n')).toContain('finishSkip')
    expect(mergeConfig({}, {}).finishSkip).toEqual([])
  })
})

describe('MOD-544: the early list', () => {
  test('a repo file with early gives an effective config whose early holds the known names', () => {
    const ok = parseRepoConfig('{"early":["reportAsk","nope"]}')
    expect(ok.config.early).toEqual(['reportAsk'])
    expect(mergeConfig(ok.config, {}).early).toEqual(['reportAsk'])
    expect(mergeConfig({}, {}).early).toEqual([])
  })
})

describe("MOD-18: issueRepo defaults to the mod's own tracker", () => {
  const manifest = (over: Record<string, unknown>) => JSON.stringify({ name: 'chassis-delegation', version: '0.7.0', ...over })
  test('the manifest names it by repository (a string or {url}) or homepage, github.com only', () => {
    expect(manifestRepo(manifest({ repository: 'https://github.com/acme/mod' }))).toBe('acme/mod')
    expect(manifestRepo(manifest({ repository: 'https://github.com/acme/mod.git' }))).toBe('acme/mod')
    expect(manifestRepo(manifest({ repository: { type: 'git', url: 'git+https://github.com/acme/mod.git' } }))).toBe('acme/mod')
    expect(manifestRepo(manifest({ repository: 'git@github.com:acme/mod.git' }))).toBe('acme/mod')
    expect(manifestRepo(manifest({ repository: 'github:acme/mod' }))).toBe('acme/mod')
    expect(manifestRepo(manifest({ homepage: 'https://github.com/acme/mod#readme' }))).toBe('acme/mod')
    expect(manifestRepo(manifest({ repository: 'https://github.com/acme/mod', homepage: 'https://github.com/acme/other' }))).toBe('acme/mod')
    expect(manifestRepo(manifest({ repository: 'https://example.org/docs/page', homepage: 'https://github.com/acme/mod' }))).toBe('acme/mod')
  })
  test('no field, a foreign host, junk or no manifest gives empty', () => {
    expect(manifestRepo(manifest({}))).toBe('')
    expect(manifestRepo(manifest({ repository: 'https://example.org/docs/page' }))).toBe('')
    expect(manifestRepo(manifest({ repository: 42 }))).toBe('')
    expect(manifestRepo('not json')).toBe('')
    expect(manifestRepo(undefined)).toBe('')
  })
  const own = manifest({ repository: 'https://github.com/acme/mod' })
  test('a repo file that leaves issueRepo unset gets the manifest\'s owner/name, marked as the default', () => {
    const e = mergeConfig(parseRepoConfig('{"maxWorkers":2}').config, {})
    expect(resolveIssueRepo(e, own)).toEqual({ repo: 'acme/mod', own: true })
    expect(resolveIssueRepo(mergeConfig({}, {}), own)).toEqual({ repo: 'acme/mod', own: true })
  })
  test('a repo file that says "" turns posting off, whatever the manifest says', () => {
    const e = mergeConfig(parseRepoConfig('{"issueRepo":""}').config, {})
    expect(resolveIssueRepo(e, own)).toEqual({ repo: '', own: false })
  })
  test('a repo file that names a repo keeps it; the default is not offered then', () => {
    const e = mergeConfig(parseRepoConfig('{"issueRepo":"owner/other"}').config, {})
    expect(resolveIssueRepo(e, own)).toEqual({ repo: 'owner/other', own: false })
  })
  test('the manifest names none and the repo file is silent: empty', () => {
    expect(resolveIssueRepo(mergeConfig({}, {}), manifest({}))).toEqual({ repo: '', own: false })
    expect(resolveIssueRepo(mergeConfig({}, {}), undefined)).toEqual({ repo: '', own: false })
  })
})

describe('MOD-98: a refused gate keeps its reason (#160)', () => {
  test('the loader drops the entry from gateMap and keeps why', () => {
    const { config, errors } = parseRepoConfig(JSON.stringify({ gateMap: { test: 'npm test', bad: 'env FOO=1 npm test' } }))
    expect(config.gateMap).toEqual({ test: 'npm test' })
    expect(config.refusedGates).toEqual({ bad: 'a gate may not run env' })
    expect(errors.join('\n')).toContain('gateMap.bad')
  })

  test('the effective config carries the refusals, and an id a later layer defines validly is no longer refused', () => {
    const repo = parseRepoConfig(JSON.stringify({ gateMap: { bad: 'env X=1 make' } })).config
    expect(mergeConfig(repo, {}).refusedGates).toEqual({ bad: 'a gate may not run env' })
    expect(mergeConfig(repo, { gateMap: { bad: 'make' } }).refusedGates).toEqual({})
    expect(mergeConfig({}, {}).refusedGates).toEqual({})
  })

  test('a refusal in the settings layer is kept too', () => {
    const s = settingsLayer({ gateMap: JSON.stringify({ x: 'curl http://a' }) })
    expect(s.config.refusedGates).toEqual({ x: 'a gate may not run curl' })
  })
})

describe('MOD-122: gateMap._empty', () => {
  test('is kept when it names an id of the same map; other _ keys stay comments', () => {
    const { config, errors } = parseRepoConfig(JSON.stringify({ gateMap: { _comment: 'x', test: 'npm test', fast: 'npm run lint', _empty: 'fast' } }))
    expect(config.gateMap).toEqual({ test: 'npm test', fast: 'npm run lint', _empty: 'fast' })
    expect(errors).toEqual([])
  })
  test('a value naming no id in the map is named in the errors and ignored', () => {
    const { config, errors } = parseRepoConfig(JSON.stringify({ gateMap: { test: 'npm test', _empty: 'nope' } }))
    expect(config.gateMap).toEqual({ test: 'npm test' })
    expect(errors.join('\n')).toContain('gateMap._empty')
  })
})

describe('MOD-241: loadRepoConfig reads its three files only when one changed', () => {
  const FILE = `${ROOT}/.chassis-delegation.json`
  const watched = (reads: string[]) => reads.filter(r => r === FILE || r.endsWith('/.claude-plugin/plugin.json') || r.startsWith(HOME))
  test('a second load with unchanged files makes 0 fs.read calls; an edit between calls is picked up', async ($, on) => {
    const w = world(on, { files: { [FILE]: '{"tierMap":{"standard":"opus"}}' } })
    await $.session.start(sessionStart)
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-8 subtask=main tier=standard]]\nDo it.' }))
    expect(w.spawns[0]?.model).toBe('opus')
    w.reads.length = 0
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-9 subtask=main tier=standard]]\nDo it.' }))
    expect(watched(w.reads)).toEqual([])
    expect(w.spawns[1]?.model).toBe('opus')
    w.files.set(FILE, '{"tierMap":{"standard":"haiku"}}')
    await $.agent.spawn(spawnInput({ prompt: '[[brief v=1 task=T-10 subtask=main tier=standard]]\nDo it.' }))
    expect(w.spawns[2]?.model).toBe('haiku')
  })
})

describe('MOD-586: the rules key is the repo file\'s alone', () => {
  test('"rules": "strict" parses with no error and merges to strict, sourced from the repo', () => {
    const { config, errors } = parseRepoConfig('{"rules":"strict"}')
    expect(errors).toEqual([])
    expect(config.rules).toBe('strict')
    const eff = mergeConfig(config, {})
    expect(eff.rules).toBe('strict')
    expect(eff.sources.rules).toBe('repo')
  })
  test('unset is loose, sourced from the default', () => {
    const eff = mergeConfig(parseRepoConfig('{}').config, {})
    expect(eff.rules).toBe('loose')
    expect(eff.sources.rules).toBe('default')
  })
  test('"rules": "tight" gives the one error line and the parsed config holds no rules', () => {
    const { config, errors } = parseRepoConfig('{"rules":"tight"}')
    expect(errors).toEqual(['rules: needs strict or loose (ignored)'])
    expect('rules' in config).toBe(false)
  })
  test('a value in the settings layer is not read', () => {
    const eff = mergeConfig({}, settingsLayer({ rules: 'strict' }).config)
    expect(eff.rules).toBe('loose')
    expect(eff.sources.rules).toBe('default')
  })
  test('a value in the person\'s layer (the third argument) is not read', () => {
    const eff = mergeConfig({}, {}, parseRepoConfig('{"rules":"strict"}').config)
    expect(eff.rules).toBe('loose')
    expect(eff.sources.rules).toBe('default')
  })
})
