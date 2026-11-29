// MOD-445 (#641): a gateMap key `<id>@win32|darwin|linux` replaces `<id>` on a host of that platform. The host's
// platform is what session.info answers; the dispatch's brief names the command the card's `test` runs.
// The pure parts are in tests/node/platform.node.mjs.
import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import type { TestBody } from 'claude-code/testing'
import { world, commandInput, sessionStart, ROOT } from './harness'
import { FIXTURE_CARD, FIXTURE_CARD_NAME } from './fixtures/sample-card'

type Tester = Parameters<TestBody>[0]
const REPO_FILE = `${ROOT}/.chassis-delegation.json`
const BRIEF = `${ROOT}/.delegation/briefs/BE-101.brief.md`
const PLAIN = 'node --version'
const WIN = 'node --help'
const CARD = FIXTURE_CARD.replace('gate: G2, G8p\n', 'gate: test\n')
const CONFIG = JSON.stringify({ briefTemplate: '/tpl/brief.md', gateMap: { test: PLAIN, 'test@win32': WIN } })

const make = (on: unknown, answer: () => unknown) => {
  ;(on as (name: never, handler: never) => void)('session.info' as never, answer as never)
  return world(on as never, {
    files: { [`${ROOT}/agents/tasks/${FIXTURE_CARD_NAME}`]: CARD, '/tpl/brief.md': 'Rules.\n{{extra}}\n\nGate: {{gate}}\n\n{{body}}\n', [REPO_FILE]: CONFIG },
    dirs: { [`${ROOT}/agents/tasks`]: [FIXTURE_CARD_NAME] },
    store: { 'delegation.agentTypes': ['general-purpose', 'backend', 'frontend'] },
  })
}
/** The brief a dry-run dispatch writes: it names the gate as its command. */
const briefOf = async ($: Tester, w: ReturnType<typeof world>) => {
  await $.session.start(sessionStart)
  await $.command.run(commandInput('BE-101 --dry-run'))
  return w.files.get(BRIEF) ?? ''
}

describe('MOD-445: gateMap <id>@<platform>', () => {
  test('a windows host runs the test@win32 command wherever the card names test', async ($, on) => {
    const w = make(on, () => ({ value: { transcriptPath: '', platform: 'windows' } }))
    const text = await briefOf($, w)
    expect(text).toContain(`Gate: test (\`${WIN}\`)`)
    expect(text).not.toContain(`Gate: test (\`${PLAIN}\`)`)
  })

  test('a macos host runs the plain test command', async ($, on) => {
    const w = make(on, () => ({ value: { transcriptPath: '', platform: 'macos' } }))
    const text = await briefOf($, w)
    expect(text).toContain(`Gate: test (\`${PLAIN}\`)`)
    expect(text).not.toContain(WIN)
  })

  test('a session.info that throws leaves the platform unknown: the plain command', async ($, on) => {
    const w = make(on, () => {
      throw new Error('no info')
    })
    const text = await briefOf($, w)
    expect(text).toContain(`Gate: test (\`${PLAIN}\`)`)
    expect(text).not.toContain(WIN)
  })
})
