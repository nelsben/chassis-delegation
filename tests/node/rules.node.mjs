// MOD-586: a repo is strict or loose: the repo file's rules key, the pure half.
import { test, expect, describe } from './kit.mjs'

const lib = () => import('../../hooks/lib/rules.ts')

describe('MOD-586: the rules key parser', () => {
  test('strict and loose are taken', async () => {
    const { parseRules } = await lib()
    expect(parseRules('strict')).toBe('strict')
    expect(parseRules('loose')).toBe('loose')
  })
  test('any other value and a non-string are refused', async () => {
    const { parseRules } = await lib()
    for (const v of ['tight', 'Strict', ' strict', '', 1, true, null, undefined, ['strict'], { rules: 'strict' }]) expect(parseRules(v)).toBe(undefined)
  })
})

describe('MOD-586: repoRules', () => {
  test('unset is loose; strict is strict; loose is loose', async () => {
    const { repoRules } = await lib()
    expect(repoRules({})).toBe('loose')
    expect(repoRules({ rules: 'strict' })).toBe('strict')
    expect(repoRules({ rules: 'loose' })).toBe('loose')
  })
})

describe('MOD-586: the setting a repo file text holds', () => {
  test('strict, loose, and unset for anything else', async () => {
    const { rulesOfText } = await lib()
    expect(rulesOfText('{"rules":"strict","gateMap":{}}')).toBe('strict')
    expect(rulesOfText('{"rules":"loose"}')).toBe('loose')
    expect(rulesOfText('{}')).toBe('unset')
    expect(rulesOfText('{"rules":"tight"}')).toBe('unset')
    expect(rulesOfText('[1]')).toBe('unset')
    expect(rulesOfText('not json')).toBe('unset')
    expect(rulesOfText(undefined)).toBe('unset')
  })
})

describe('MOD-586: the setup flags', () => {
  test('flags in any order, alone or beside --scaffold, before the path', async () => {
    const { parseSetupArgs } = await lib()
    expect(parseSetupArgs('')).toEqual({ scaffold: false, rules: undefined, both: false, path: '' })
    expect(parseSetupArgs(' /w/app ')).toEqual({ scaffold: false, rules: undefined, both: false, path: '/w/app' })
    expect(parseSetupArgs('--strict')).toEqual({ scaffold: false, rules: 'strict', both: false, path: '' })
    expect(parseSetupArgs('--loose /w/app')).toEqual({ scaffold: false, rules: 'loose', both: false, path: '/w/app' })
    expect(parseSetupArgs('--scaffold --strict /w/app')).toEqual({ scaffold: true, rules: 'strict', both: false, path: '/w/app' })
    expect(parseSetupArgs('--strict --scaffold')).toEqual({ scaffold: true, rules: 'strict', both: false, path: '' })
  })
  test('both --strict and --loose is flagged', async () => {
    const { parseSetupArgs } = await lib()
    expect(parseSetupArgs('--strict --loose').both).toBe(true)
    expect(parseSetupArgs('--loose --scaffold --strict /w/app').both).toBe(true)
  })
  test('a flag after the path is part of the path', async () => {
    const { parseSetupArgs } = await lib()
    expect(parseSetupArgs('/w/app --strict')).toEqual({ scaffold: false, rules: undefined, both: false, path: '/w/app --strict' })
  })
})
