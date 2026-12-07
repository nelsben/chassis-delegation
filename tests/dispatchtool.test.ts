import { expect, describe } from 'claude-code/testing'
import { test } from './harness'
import { DISPATCH_TOOL, DISPATCH_TOOL_NAME, HERE_NO_REPLAY, parseDispatchArgs, parseDispatchTool, REPLAY_NEEDS_BASE, VERIFY_ALONE, verifyShaRefusal } from '../hooks/lib/dispatch'

describe('the dispatch tool (2A)', () => {
  test('is declared as dispatch, listed as mcp__chassis-delegation__dispatch, with the spec schema and description', () => {
    expect(DISPATCH_TOOL.name).toBe('dispatch')
    expect(DISPATCH_TOOL_NAME).toBe('mcp__chassis-delegation__dispatch')
    expect(DISPATCH_TOOL.description).toBe(
      "Prepare a chassis task card for a worker: writes the brief from the card, cuts the worktree (or, with here, shares the session's own checkout) and picks the tier, then returns the Agent call to make (a spawn block of JSON): the worker starts when you make it, and the mod records and verifies it. When every worker slot is taken it says queued, and tells you when a slot frees. Pass scope/forbid globs when the card's are prose. Pass repo, the absolute path of another local git checkout, for a task that works in that repo (a card written by the card tool with repo set to a path is found by its id alone). With verify (a sha), spawns nothing: runs the verifier on the work already in the task's worktree. With stepUp, after a stop row that carries an offer: starts one more attempt one tier up, once per task.",
    )
    expect(DISPATCH_TOOL.inputSchema).toEqual({
      type: 'object',
      properties: {
        task: { type: 'string', description: 'The task id, e.g. BE-101' },
        scope: { type: 'string', description: "Comma-separated scope globs (paths, not prose); replaces the card's scope in the brief header. Required when the card's scope is prose: dispatch stops until it is given" },
        forbid: { type: 'string', description: 'Comma-separated forbid globs; replaces the card forbid in the brief header' },
        replay: { type: 'boolean', description: 'Re-run a card already merged on main, read at base (needs a sha base)' },
        base: { type: 'string', description: 'origin/main (default) or a 7-40 hex sha to cut the worktree from' },
        dryRun: { type: 'boolean', description: 'Write the brief and print its header; no worktree, no spawn block' },
        here: { type: 'boolean', description: "repo=here: no worktree and no fetch; the worker shares the session's own checkout" },
        repo: { type: 'string', description: "The absolute path of another local git checkout this task is for (the folder holding .git): the worktree is cut from that repo's origin/main beside it, and the verifier, the gate and the config are that repo's. Leave it out for a task of this repo; a card written with repo set to a path remembers it" },
        forceOverlap: { type: 'boolean', description: "repo=here: dispatch even when the card's scope overlaps an in-flight card's" },
        verify: { type: 'string', description: "A 7-40 hex sha, the branch head: run the verifier on the work in the task's worktree with a synthetic report naming the delta; no spawn. Takes no other option but amend" },
        stepUp: { type: 'boolean', description: 'After a stop row that carries an offer: starts one more attempt one tier up, once per task. Takes no other option' },
        amend: { type: 'string', description: "Amend tokens to grant in the task's brief, e.g. 'scope+=hooks/lib/x.ts forbid-=hooks/lib/**': appended as one [[amend]] line (reason brain grant) and the header's scope/forbid rewritten, before the rest of the call. Alone it spawns nothing. A scope+= path under a forbid is refused unless the same line lifts it with forbid-=" },
      },
      required: ['task'],
      additionalProperties: false,
    })
  })

  test('its input means exactly what the same command flags mean', () => {
    expect(parseDispatchTool({ task: 'BE-101' })).toEqual(parseDispatchArgs('BE-101'))
    expect(parseDispatchTool({ task: 'BE-101', dryRun: true, replay: true, base: '96014e3b', scope: 'a/**,b.ts', forbid: 'c/**' })).toEqual(
      parseDispatchArgs('BE-101 --dry-run --replay --base 96014e3b --scope a/**,b.ts --forbid c/**'),
    )
    expect(parseDispatchTool({ task: 'OPS-195b', base: 'origin/main' })).toEqual(parseDispatchArgs('OPS-195b --base origin/main'))
    // GH-16
    expect(parseDispatchTool({ task: 'BE-101', here: true, forceOverlap: true })).toEqual(parseDispatchArgs('BE-101 --here --force-overlap'))
    expect(parseDispatchTool({ task: 'BE-101', here: true })).toEqual({ id: 'BE-101', dryRun: false, base: 'origin/main', here: true })
    // GH-104
    expect(parseDispatchTool({ task: 'T-4', verify: 'abcdef12' })).toEqual(parseDispatchArgs('T-4 --verify abcdef12'))
  })

  test('refuses what the command refuses', () => {
    expect(parseDispatchTool({ task: 'nope' })).toEqual({ error: 'refused task id nope' })
    expect(parseDispatchTool({})).toEqual({ error: 'dispatch: task is required (a task id such as BE-101)' })
    expect(parseDispatchTool({ task: 'BE-101', replay: true })).toEqual({ error: REPLAY_NEEDS_BASE })
    expect(parseDispatchTool({ task: 'BE-101', base: 'HEAD~3' })).toEqual({ error: 'refused --base HEAD~3: use origin/main or a 7-40 character hex sha' })
    expect(parseDispatchTool({ task: 'BE-101', scope: 'a"b' })).toEqual({ error: 'refused --scope glob a"b (no quotes or ]] in a glob)' })
    expect(parseDispatchTool({ task: 'BE-101', scope: 'a b/**' })).toEqual({ error: 'refused --scope glob a b/** (no spaces in a glob)' })
    expect(parseDispatchTool({ task: 'BE-101', scope: ' , ' })).toEqual({ error: '--scope needs comma-separated globs' })
    expect(parseDispatchTool({ task: 'BE-101', dryRun: 'yes' })).toEqual({ error: 'dispatch: dryRun must be a boolean' })
    expect(parseDispatchTool({ task: 'BE-101', here: 'yes' })).toEqual({ error: 'dispatch: here must be a boolean' })
    expect(parseDispatchTool({ task: 'BE-101', here: true, replay: true, base: '96014e3b' })).toEqual({ error: HERE_NO_REPLAY })
    // GH-104: verify takes a sha and no other option
    expect(parseDispatchTool({ task: 'T-4', verify: 'HEAD' })).toEqual({ error: verifyShaRefusal('HEAD') })
    expect(parseDispatchTool({ task: 'T-4', verify: 7 })).toEqual({ error: 'dispatch: verify must be a string' })
    expect(parseDispatchTool({ task: 'T-4', verify: 'abcdef12', here: true })).toEqual({ error: VERIFY_ALONE })
    expect(parseDispatchTool({ task: 'T-4', verify: 'abcdef12', dryRun: false })).toEqual(parseDispatchArgs('T-4 --verify abcdef12'))
  })
})
