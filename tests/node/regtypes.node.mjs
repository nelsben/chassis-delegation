import { test, expect } from './kit.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// MOD-523: the shared types leave hooks/register.ts for hooks/lib/regtypes.ts.
const NAMES = [
  'Host', 'DebriefRecord', 'FrictionRecord', 'HereFields', 'IssueOneFields', 'ClassifierFields', 'HereRecord',
  'SpawnRecord', 'Config', 'LoadedTemplates', 'RunOut', 'Target', 'HostLimit', 'Live', 'RecentRow', 'CostRecord',
  'CardClassRecord', 'LedgerState', 'MergePrep', 'NotesRecord', 'LatestProposals', 'TaskRef', 'LookFor', 'Measured',
  'VerdictNow', 'SpawnEvent', 'SpawnPlan',
]
const read = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8')
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

test('hooks/lib/regtypes.ts exports each of the 27 type names', () => {
  const text = read('hooks/lib/regtypes.ts')
  const missing = NAMES.filter((n) => !new RegExp(`^export (type|interface) ${escape(n)}\\b`, 'm').test(text))
  expect(missing).toEqual([])
})

test('hooks/register.ts declares none of the 27 type names', () => {
  const text = read('hooks/register.ts')
  const declared = NAMES.filter((n) => new RegExp(`^(type|interface) ${escape(n)} `, 'm').test(text))
  expect(declared).toEqual([])
})
