// MOD-549: the pure function that says whether the mod sends the first resume itself under the repo file's early name modResume.
import { test, expect, describe } from './kit.mjs'
import { modResumes } from '../../hooks/lib/verify.ts'
import { parseEarly, EARLY_KNOWN } from '../../hooks/lib/early.ts'

const failed = name => `claim ${name}: failed — ${name} did not hold`
const AMEND_FORBID = 'amend needs approval: [[amend v=1 forbid-=b/** reason=the fix lives in b]] — append it to /x/T-4.brief.md and re-verify to accept it'
const AMEND_SCOPE = 'amend needs approval: [[amend v=1 scope-=a/** reason=narrower]] — append it to /x/T-4.brief.md and re-verify to accept it'

describe('MOD-549: modResumes', () => {
  test('a refuted verdict whose first failed claim is sha, gate or red is true, from the given name', () => {
    for (const name of ['sha', 'gate', 'red']) expect(modResumes('refuted', 'pass', name, [])).toBe(true)
  })
  test('the name is read from the lines when none is given', () => {
    for (const name of ['sha', 'gate', 'red']) expect(modResumes('refuted', 'pass', undefined, ['claim branch: held — ok', failed(name)])).toBe(true)
  })
  test('a first failed claim of scope, files, branch or pr is false', () => {
    for (const name of ['scope', 'files', 'branch', 'pr']) {
      expect(modResumes('refuted', 'pass', name, [])).toBe(false)
      expect(modResumes('refuted', 'pass', undefined, [failed(name), failed('gate')])).toBe(false)
    }
  })
  test('a refuted verdict with no failed claim is false', () => {
    expect(modResumes('refuted', 'pass', undefined, [])).toBe(false)
    expect(modResumes('refuted', 'pass', undefined, ['claim gate: unchecked — not in gateMap'])).toBe(false)
  })
  test('a no-report is false, and so is a refused verdict', () => {
    expect(modResumes('no-report', undefined, undefined, [])).toBe(false)
    expect(modResumes('refused', 'pass', 'gate', [])).toBe(false)
  })
  test('a consistent verdict is false, with a failed gate in the report or not', () => {
    expect(modResumes('consistent', 'fail', undefined, [])).toBe(false)
    expect(modResumes('consistent', 'fail', 'gate', [failed('gate')])).toBe(false)
    expect(modResumes('consistent', 'pass', undefined, [])).toBe(false)
  })
  test('a gate failure whose lines hold an amend that lifts a forbid is false', () => {
    expect(modResumes('refuted', 'pass', 'gate', [failed('gate'), AMEND_FORBID])).toBe(false)
    expect(modResumes('refuted', 'fail', undefined, [failed('red'), AMEND_FORBID])).toBe(false)
  })
  test('an amend that approves something other than a forbid does not hold the resume back', () => {
    expect(modResumes('refuted', 'pass', 'gate', [failed('gate'), AMEND_SCOPE])).toBe(true)
  })
  test('an unverified verdict is true when the report does not say the gate failed (a prove resume), false when it does', () => {
    expect(modResumes('unverified', 'pass', undefined, ['claim gate: unchecked — gate prettier did not run'])).toBe(true)
    expect(modResumes('unverified', undefined, undefined, [])).toBe(true)
    expect(modResumes('unverified', 'fail', undefined, [])).toBe(false)
  })
})

describe('MOD-549: the early name', () => {
  test('modResume is a known name and parses; a name next to it is kept in order', () => {
    expect(EARLY_KNOWN).toContain('modResume')
    const errors = []
    expect(parseEarly(['reportAsk', 'modResume', 'nope'], errors, '')).toEqual(['reportAsk', 'modResume'])
    expect(errors).toEqual(['early: "nope" is not a known name (ignored)'])
  })
})
