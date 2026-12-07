// MOD-578: briefTemplate is a repo-file key only. It is no longer a manifest option, so /config
// does not list it; the repo file still names it. Pure.
import { test, expect, describe } from './kit.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const manifestText = readFileSync(fileURLToPath(new URL('../../.claude-plugin/plugin.json', import.meta.url)), 'utf8')

describe('MOD-578: briefTemplate is a repo-file key, not a /config option', () => {
  test('the manifest names no briefTemplate option', () => {
    expect(manifestText.includes('briefTemplate')).toBe(false)
  })
  test('the config table has no briefTemplate row', async () => {
    const { TABLE_FIELDS, CONFIG_TABLE } = await import('../../hooks/lib/configtable.ts')
    expect(TABLE_FIELDS.includes('briefTemplate')).toBe(false)
    expect('briefTemplate' in CONFIG_TABLE).toBe(false)
  })
  test('REPO_KEYS keeps briefTemplate and RETIRED_REPO_KEYS does not name it', async () => {
    const { REPO_KEYS, RETIRED_REPO_KEYS } = await import('../../hooks/lib/repoconfig.ts')
    expect(REPO_KEYS.includes('briefTemplate')).toBe(true)
    expect(RETIRED_REPO_KEYS.includes('briefTemplate')).toBe(false)
  })
  test('the repo file still sets briefTemplate', async () => {
    const { parseRepoConfig } = await import('../../hooks/lib/repoconfig.ts')
    expect(parseRepoConfig(JSON.stringify({ briefTemplate: '/tpl/brief.md' }))).toEqual({ config: { briefTemplate: '/tpl/brief.md' }, errors: [] })
  })
  test('a user options file that sets it is reported as no such option', async () => {
    const { parseUserOptions } = await import('../../hooks/lib/configeff.ts')
    expect(parseUserOptions('{"briefTemplate":"/tpl/brief.md"}')).toEqual({ options: {}, errors: ['briefTemplate: no such option (ignored)'] })
  })
})
