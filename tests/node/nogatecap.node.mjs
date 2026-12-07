// MOD-571 (#857): the maxConcurrentGates option and its gate queue are removed; gates run at once. Pure.
import { test, expect, describe } from './kit.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseRepoConfig, RETIRED_REPO_KEYS } from '../../hooks/lib/repoconfig.ts'
import { CONFIG_TABLE, TABLE_FIELDS } from '../../hooks/lib/configtable.ts'
import * as gaterun from '../../hooks/lib/gaterun.ts'

const manifestText = readFileSync(fileURLToPath(new URL('../../.claude-plugin/plugin.json', import.meta.url)), 'utf8')

describe('MOD-571: no gate cap', () => {
  test('the manifest names no maxConcurrentGates anywhere in its text', () => {
    expect(manifestText.includes('maxConcurrentGates')).toBe(false)
  })
  test('the config table has no row of that name', () => {
    expect(TABLE_FIELDS.includes('maxConcurrentGates')).toBe(false)
    expect(CONFIG_TABLE.maxConcurrentGates).toBeUndefined()
  })
  test('RETIRED_REPO_KEYS ends with issueMatch, with maxConcurrentGates just before it', () => {
    expect(RETIRED_REPO_KEYS[RETIRED_REPO_KEYS.length - 1]).toBe('issueMatch')
    expect(RETIRED_REPO_KEYS[RETIRED_REPO_KEYS.length - 2]).toBe('maxConcurrentGates')
  })
  test('a repo file that still sets the key, with any value, gets no error and the value is ignored', () => {
    for (const v of [2, 17]) {
      expect(parseRepoConfig(JSON.stringify({ gateMap: { test: 'npm test' }, maxConcurrentGates: v }))).toEqual({ config: { gateMap: { test: 'npm test' } }, errors: [] })
    }
  })
  test('gaterun.ts has no export named gateQueue', () => {
    expect('gateQueue' in gaterun).toBe(false)
  })
})
