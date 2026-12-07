// GH-111: the `card` tool. The person says a task in a sentence; the brain looks
// at the repo, chooses the scope globs and calls this with the fields. Pure: it
// validates them, assigns the next free id in the card folder and renders the
// card the README documents. register.ts writes it and runs the dry run (or the
// dispatch) through the same code `/dispatch <ID>` runs.
// MOD-23: `resources` names what the worker holds while it runs, and `lanes` splits one
// sentence into several cards (one per worker) with sequential ids, the shared fields
// and each lane's own scope.
import { blockersOf, resolveBlockedBy, type BoardCard } from './blocked'
import { isSpacedPath, RESOURCE_NAME, scopeForbidClashes, scopeForbidClashLine, scopeOverlap } from './brief'
import { dollars, spendCeiling } from './cost'
import { advisorFieldRefusal } from './advisor'
import { cardEffort, cleanReason, type CardEffort } from './choice'
import { scopeLooksProse, yamlScalar } from './dispatch'
import { cardKind } from './explore'
import { gateCommandTemplates } from './gates'
import { FINDINGS_GATE } from './spike'
import { matchGlob } from './norepo'
import { mergeCheckRefusal } from './repoconfig'
import { strayGlob } from './scopetree'
import { tierOf, topTierNeedsReason, type Tier } from './tier'
import { globMatches } from './verify-native'

/** What the validation needs from the effective config and the card folder. */
export type CardCtx = {
  domains: readonly string[]
  /** The ids in the effective gateMap. */
  gateIds: readonly string[]
  /** MOD-98: gateMap ids the gate checker refused, id → why (the card tool names the reason). */
  refusedGates?: Readonly<Record<string, string>>
  /** The file names in the card folder. */
  names: readonly string[]
  spendByTier: Readonly<Record<string, number>>
  /** repo=here: the repo has no origin/main, so the worker shares the checkout (the card says `repo: here`). */
  here?: boolean
  /** MOD-44: the checked absolute path of the other local repo this card is for; `domains`, `gateIds` and `spendByTier` are then that repo's. */
  repoPath?: string
  /** MOD-188: the open cards under the same parent (register.ts reads the card folder and the ledger); used only when the input names a parent. */
  siblings?: readonly { id: string; scope: readonly string[] }[]
  /** MOD-328: every card on the board (id, status, issue), so blockedBy resolves an issue number to a card id. */
  board?: readonly BoardCard[]
  /** MOD-328: the task ids with an accepted or merged ledger row; a blocker among them is dropped. */
  done?: ReadonlySet<string>
}

/** MOD-22: where the worker runs: in its own worktree (the default), in the session's checkout, or with no repo at all. */
export type CardRepo = 'worktree' | 'here' | 'none'
export const CARD_REPOS: readonly CardRepo[] = ['worktree', 'here', 'none']

export type NewCard = {
  id: string
  /** The file name inside the card folder. */
  file: string
  text: string
  title: string
  domain: string
  tier: Tier
  scope: string[]
  forbid: string[]
  gate: string[]
  redTest: string
  budget: number
  spend: number
  /** MOD-22: the mode the card was written for; MOD-44: or the absolute path of another local repo. */
  repo: CardRepo | string
  /** MOD-23: the exclusive resources the card holds while it runs. */
  resources: string[]
  /** MOD-124 (#188): the exception blocks the brief pulls from the briefLocal file. */
  allow: string[]
  /** MOD-143: the command merge runs in the worktree before it rebases (`merge_check:` on the card), when the card names one. */
  mergeCheck?: string
  /** MOD-270: the brain's choice, each with a one-line reason; absent when it made none. */
  tierReason?: string
  effort?: CardEffort
  effortReason?: string
  /** MOD-328: the ids this card waits on; non-empty means it was written `status: blocked` (no brief, no worktree). */
  blockers?: string[]
  /** MOD-328: lines for the output (`note: blockedBy X already merged; not a blocker`). */
  notes?: string[]
  /** MOD-341: the merged cards this card repairs (present when the input gave it, possibly empty). */
  fixes?: string[]
}

export const CARD_TOOL = {
  name: 'card',
  description:
    'When the person describes work to delegate, look at the repo to choose scope globs, then call this with the task (research or extraction with outputs outside the repo: repo none or here, scope = the output folder). For several workers at once pass lanes: one { title, scope } per worker, each with its own output folder, and put what the lanes share but none may touch (a notes file) in forbid; name a live app only one worker may use in resources, and the queue runs the lanes that hold it one at a time. It writes the card (one per lane), runs the dry run and returns the brief; show the person the summary and dispatch when they say go (call dispatch, or call this with dispatch: true when they already said to go ahead). Never ask the person to edit a card file. Pick the model by the tier guide (tier, with tierReason); effort defaults to the tier\'s level, and the dry run prints a history line of how each model and effort pair did per confirmed card. That line compares pairs that were given different kinds of card (easy cards go to haiku, hard ones to opus), so it is not by itself a reason to downgrade. Any departure from the defaults is an experiment, at most one level, and needs a tierReason or effortReason. Make every decision in the card or name it there as left to the worker: the worker lists the choices it had to make, and the verdict shows the count.',
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'One line that says what done looks like' },
      why: { type: 'string', description: 'Two or three sentences: why this task' },
      doneWhen: { type: 'array', items: { type: 'string' }, description: 'Checkable statements: what is true when it is done. The worker sees only this card and the domain\'s lessons, never the conversation, so name every decision you do not want it to make' },
      scope: { type: 'array', items: { type: 'string' }, description: 'Globs or paths the worker may change, e.g. ["src/feature/**", "tests/test_feature.py"]; an absolute path or glob (a leading ~ is the home folder) names a folder outside the repo, and the first one is the output folder. Not prose. In a repo path * crosses folders (artifacts/*.html also matches artifacts/kit/index.html), and no repo glob stays in one folder, so list the files. Required unless lanes carry their own; given with lanes, it is refused' },
      forbid: { type: 'array', items: { type: 'string' }, description: 'Globs the worker must not touch (default none); absolute paths and globs too. In a repo path * crosses folders (artifacts/*.html also matches artifacts/kit/index.html), and no repo glob stays in one folder, so list the files' },
      repo: { type: 'string', description: "worktree (default): the worker gets its own worktree; here: it works in this checkout; none: no repo at all. For research or extraction with outputs outside the repo use none or here, with scope = the output folder. An absolute path (the folder holding .git of another local repo, ~ allowed) delegates into that repo: the card goes in its card folder (or, with no .chassis-delegation.json there, under this session's .delegation/cards/<its folder name>/), the worktree is cut from its origin/main beside it, and the gate map, domains and spend are its own (with no config, its detected test command; gate may then be a one-off command such as \"npm run build\")" },
      redTest: { type: 'string', description: 'The command or test that fails now and passes after, or "none" for docs-only work, or "none (test-only)" for a change that is only tests' },
      tier: { type: 'string', description: 'economy, standard (default), frontier or premium' },
      tierReason: { type: 'string', description: 'Why this tier, one line (colons and newlines become spaces, cut to 120 characters); written to the card as tier_reason' },
      effort: { type: 'string', description: 'low, medium or high; absent keeps the tier default (economy low, standard medium, frontier high). Raise it one level for an ambiguous or cross-cutting card, or after an attempt refuted for reasoning; lower it one level for mechanical work (releases, renames, docs). Any departure is an experiment, at most one level, and needs a tierReason or effortReason' },
      effortReason: { type: 'string', description: 'Why this effort, one line (cleaned and cut as tierReason); written to the card as effort_reason' },
      advisor: { type: 'string', enum: ['none', 'once'], description: 'Whether the worker may call the session\'s advisor: none, or once before it changes any file. Absent: none. Set once to let this card\'s worker call it.' },
      domain: { type: 'string', description: 'One of the repo domains (default: ops when the repo has it, else the first)' },
      gate: { type: 'string', description: 'Gate id(s) from gateMap, comma-separated (default: the first); for a repo given as a path also one command (words only, no comma), e.g. "npm run build"' },
      mergeCheck: { type: 'string', description: 'One command merge runs in the worktree before it rebases, e.g. "node check.cjs {card} {sha}"; {card}, {sha} (the full head) and {worktree} are filled in, and a non-zero exit refuses the merge. Same rules as a gateMap command. Optional: a mergeCheckMap entry for one of the card\'s gate ids applies when the card names none' },
      budget: { type: 'number', description: 'Attempts before the task is handed back (default 2)' },
      spend: { type: 'number', description: "Dollars one attempt may spend; 0 = no ceiling (default: the tier's)" },
      allow: { type: 'array', items: { type: 'string' }, description: 'Named exceptions to the repo\'s local rules, e.g. ["live-reads"]: one plain word each. Each must have a "### allow: <id>" block in the file the repo config names as briefLocal; the block is copied into the brief and the id shows on the verdict row' },
      resources: { type: 'array', items: { type: 'string' }, description: 'Exclusive resources the worker holds while it runs, e.g. ["blender-live"] (one live app with one open file): one plain word each. A card that names a resource a running worker holds waits in the queue until that worker hands back' },
      purpose: { type: 'string', enum: ['build', 'spike'], description: 'build (default), or spike: a research card whose hand-back is a cited findings file, checked by the built-in findings gate; needs questions and findings, redTest "none"' },
      questions: { type: 'array', items: { type: 'string' }, description: 'With purpose spike: the questions, one each, numbered in that order; end one with (verdict) to want a Verdict: line' },
      findings: { type: 'string', description: 'With purpose spike: the findings file, a repo path; added to scope when no scope entry matches it' },
      sources: { type: 'array', items: { type: 'string' }, description: 'With purpose spike: the URL prefixes a citation may come from, e.g. ["docs.anthropic.com", "github.com/anthropics"]; absent: any' },
      verdicts: { type: 'array', items: { type: 'string' }, description: 'With purpose spike: the words a (verdict) question may answer with, e.g. ["adopt", "adapt", "skip"]; absent: any word' },
      lanes: {
        type: 'array',
        description: 'Fan-out: one card per lane, with sequential ids, the shared why, gate, tier, repo, resources and forbid, and each lane its own scope (and so its own output folder). Lanes whose scopes overlap are refused. Give the shared title/doneWhen as the umbrella: every lane carries the shared doneWhen, and each lane\'s own doneWhen is added after it',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'One line that says what this lane delivers' },
            scope: { type: 'array', items: { type: 'string' }, description: "The lane's own globs or paths, its output folder first; disjoint from every other lane's" },
            doneWhen: { type: 'array', items: { type: 'string' }, description: 'Checkable statements for this lane, added after the shared doneWhen (which every lane carries)' },
          },
          required: ['title', 'scope'],
          additionalProperties: false,
        },
      },
      issue: { type: 'number', description: "The task's GitHub issue number in this repo (a whole number, 1 or more); not with lanes, one issue per card" },
      parent: { type: 'number', description: 'The issue number this task hangs under (a whole number, 1 or more); the card gains the scope globs of its open sibling cards under the same parent as forbid; a sibling whose scope overlaps makes the card blocked instead' },
      parentScope: { type: 'array', items: { type: 'string' }, description: "The parent issue's scope block, repo-relative globs; every scope glob of the card must sit inside it. Needs parent" },
      parentForbid: { type: 'array', items: { type: 'string' }, description: "The parent issue's forbid block, repo-relative globs, added to the card's forbid. Needs parent" },
      spike: { type: 'string', description: 'A build card: the id of the spike card whose findings it was planned from (e.g. MOD-372); recorded on its ledger rows' },
      fixes: { type: 'array', items: { type: 'string' }, description: "Task ids of merged cards this card repairs (work a verdict passed that later proved wrong). [] says you checked and it repairs none. Not with lanes" },
      blockedBy: { type: 'array', items: { type: ['string', 'number'] }, description: 'task ids or issue numbers this card waits on; the card is written blocked, with no brief or worktree, until they merge' },
      dispatch: { type: 'boolean', description: 'Dispatch right after writing the card, instead of the dry run (default false)' },
    },
    required: ['title', 'why', 'doneWhen', 'redTest'],
    additionalProperties: false,
  },
} as const

export const CARD_TOOL_NAME = 'mcp__chassis-delegation__card'

const GLOB_EXAMPLE = 'game_decompiler/**, tests/test_rom.py'
const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

/** The id prefix of a domain: frontend FE, backend BE, ops OPS, else its first three letters upper-cased. */
export function domainPrefix(domain: string): string {
  if (domain === 'frontend') return 'FE'
  if (domain === 'backend') return 'BE'
  if (domain === 'ops') return 'OPS'
  return domain.slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'OPS'
}

/** The next free number among `names` for `prefix` (OPS-1-a.md, OPS-3b-c.md → 4). */
export function nextNumber(names: readonly string[], prefix: string): number {
  let max = 0
  for (const n of names) {
    const m = new RegExp(`^${prefix}-(\\d+)`).exec(n)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return max + 1
}

/** MOD-98: a spaced path is double-quoted in the card's flow list, so the parser reads it back whole. */
const inList = (e: string): string => (isSpacedPath(e) ? `"${e}"` : e)

/** The title as a file-name slug: lower case, at most six words joined by `-`. */
export const slugOf = (title: string): string => (title.toLowerCase().match(/[a-z0-9]+/g) ?? []).slice(0, 6).join('-') || 'task'

/** MOD-341: a task id like MOD-12. */
const FIX_ID = /^[A-Za-z][A-Za-z0-9]*-\d+$/

/** MOD-341: a card's `fixes:` value (a list, or the `[A, B]` string the tool writes) as the ids that read as task ids. */
export function fixesOf(v: unknown): string[] {
  const parts = Array.isArray(v) ? v : typeof v === 'string' ? v.replace(/^\s*\[|\]\s*$/g, '').split(',') : []
  return [...new Set(parts.filter((x): x is string => typeof x === 'string').map(x => x.trim()).filter(x => FIX_ID.test(x)))]
}

/** MOD-374: a card's `spike:` value: the one task id it names (trimmed), or undefined for anything else. */
export function spikeLinkOf(v: unknown): string | undefined {
  return typeof v === 'string' && SPIKE_ID.test(v.trim()) ? v.trim() : undefined
}
const SPIKE_ID = /^[A-Z][A-Z0-9]*-\d+$/

/** MOD-188: an issue number: absent, or a whole number 1 or more. */
function issueNumber(key: 'issue' | 'parent', v: unknown): number | undefined | { error: string } {
  if (v === undefined) return undefined
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : Number.NaN
  return Number.isInteger(n) && n >= 1 ? n : { error: `${key} must be a whole number, 1 or more (the GitHub issue number)` }
}

function globs(key: 'scope' | 'forbid', v: unknown, required: boolean): string[] | { error: string } {
  if (v === undefined && !required) return []
  if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) return { error: `${key} must be a list of globs, e.g. ${GLOB_EXAMPLE}` }
  const list = (v as string[]).map(s => s.trim()).filter(Boolean)
  if (required && list.length === 0) return { error: `scope needs at least one glob, e.g. ${GLOB_EXAMPLE}` }
  const prose = list.find(s => scopeLooksProse([s]))
  if (prose !== undefined) return { error: `${key} must be globs, e.g. ${GLOB_EXAMPLE} (got "${prose}")` }
  const bad = list.find(s => /[,"'\]\\]/.test(s))
  if (bad !== undefined) return { error: `${key} entry "${bad}" cannot hold a comma, quote, backslash or ]]; list one glob per entry` }
  return list
}

/** MOD-23: the card's `resources`: a list of plain words, each once; none when absent. MOD-124: and `allow`, the same rule. */
function resourceNames(v: unknown, key = 'resources', example = 'blender-live'): string[] | { error: string } {
  if (v === undefined) return []
  if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) return { error: `${key} must be a list of names, e.g. ["${example}"]` }
  const out: string[] = []
  for (const raw of v as string[]) {
    const name = raw.trim()
    if (!RESOURCE_NAME.test(name)) return { error: `${key} entry "${raw}" must be one plain word (letters, digits, . _ : -), e.g. ${example}` }
    if (!out.includes(name)) out.push(name)
  }
  return out
}

/**
 * Validate the tool input and render the card, or say exactly what to change. Writes nothing.
 * `at` (MOD-23, a lane's place) is added to the next free number, so lane 2 takes id N+1.
 */
export function cardFromFields(input: Record<string, unknown>, ctx: CardCtx, at = 0): NewCard | { error: string } {
  const title = text(input.title)
  if (title === '') return { error: 'title is required: one line that says what done looks like' }
  const why = typeof input.why === 'string' ? input.why.trim() : ''
  if (why === '') return { error: 'why is required: two or three sentences' }
  const done = Array.isArray(input.doneWhen) ? (input.doneWhen as unknown[]).map(text).filter(Boolean) : []
  if (done.length === 0) return { error: 'doneWhen is required: a list of checkable statements' }

  const scope = globs('scope', input.scope, true)
  if ('error' in scope) return scope
  // MOD-373 (#512): a spike's findings file is in its scope; added first when no entry matches it (before the overlap and forbid checks)
  if (text(input.purpose).toLowerCase() === 'spike' && typeof input.findings === 'string' && !text(input.findings).startsWith('/') && !text(input.findings).startsWith('~') && !text(input.findings).split('/').includes('..') && text(input.findings) !== '' && !scope.some(g => globMatches(text(input.findings), g))) scope.unshift(text(input.findings))
  const ownForbid = globs('forbid', input.forbid, false)
  if ('error' in ownForbid) return ownForbid
  const resources = resourceNames(input.resources)
  if ('error' in resources) return resources
  // MOD-188: the issue tree
  const issue = issueNumber('issue', input.issue)
  if (typeof issue === 'object') return issue
  const parent = issueNumber('parent', input.parent)
  if (typeof parent === 'object') return parent
  // MOD-341: the merged cards this card repairs
  let fixes: string[] | undefined
  if (input.fixes !== undefined) {
    const raw = input.fixes
    if (!Array.isArray(raw) || raw.length > 5 || raw.some(x => typeof x !== 'string' || !FIX_ID.test(x.trim()))) return { error: 'fixes must be a list of task ids (like MOD-12), at most 5' }
    fixes = [...new Set((raw as string[]).map(x => x.trim()))]
  }
  // MOD-374: the spike this card was planned from
  if (input.spike !== undefined && spikeLinkOf(input.spike) === undefined) return { error: 'spike must be one task id, e.g. MOD-372' }
  const spike = spikeLinkOf(input.spike)
  if (parent === undefined && (input.parentScope !== undefined || input.parentForbid !== undefined)) return { error: 'parentScope and parentForbid need parent: the issue number the task hangs under' }
  const parentScope = globs('scope', input.parentScope, false)
  if ('error' in parentScope) return { error: parentScope.error.replace(/^scope/, 'parentScope') }
  const parentForbid = globs('forbid', input.parentForbid, false)
  if ('error' in parentForbid) return { error: parentForbid.error.replace(/^forbid/, 'parentForbid') }
  if (parent !== undefined && input.parentScope !== undefined) {
    const stray = strayGlob(scope, parentScope)
    if (stray !== undefined) return { error: `scope ${stray} is outside parent #${parent}'s scope (${parentScope.join(', ')})` }
  }
  const siblings = parent === undefined ? [] : (ctx.siblings ?? [])
  // MOD-328: an overlapping open sibling (and each blockedBy id) makes the card blocked, not refused
  const explicit = resolveBlockedBy(input.blockedBy, ctx.board ?? [], ctx.done ?? new Set())
  if ('error' in explicit) return explicit
  const { blockers, overlapping } = blockersOf(scope, siblings, explicit.ids)
  // MOD-227 (#304): a scope path under the card's own forbid can never be touched; refused before any card is written.
  // A parent or sibling forbid is not the card's own: it is added and dispatch warns, naming where it came from.
  const ownClash = scopeForbidClashes(scope, ownForbid)[0]
  if (ownClash !== undefined) return { error: scopeForbidClashLine(ownClash.entry, ownClash.forbid) }
  const forbid = [...new Set([...ownForbid, ...parentForbid, ...siblings.filter(s => !overlapping.has(s.id)).flatMap(s => s.scope)])]
  const allow = resourceNames(input.allow, 'allow', 'live-reads')
  if ('error' in allow) return allow

  // MOD-22: no repo given keeps the old rule (a repo with no origin/main works in the checkout)
  // MOD-44: a path was resolved by the caller (ctx.repoPath); one that was not is refused here
  const repoIn = input.repo === undefined ? undefined : typeof input.repo === 'string' ? text(input.repo) : String(input.repo)
  if (repoIn !== undefined && ctx.repoPath === undefined && !(CARD_REPOS as readonly string[]).includes(repoIn)) {
    return { error: `repo must be worktree, here, none or the absolute path of a git checkout (got "${repoIn}")` }
  }
  const repo: CardRepo | string = ctx.repoPath ?? (repoIn as CardRepo | undefined) ?? (ctx.here ? 'here' : 'worktree')

  const redTest = text(input.redTest)
  if (redTest === '') return { error: 'redTest is required: the command or test that fails now and passes after, or "none" for docs-only work, or "none (test-only)" for a change that is only tests' }

  // MOD-373 (#512): purpose spike: questions, findings, sources and verdicts
  const purposeIn = input.purpose === undefined ? 'build' : text(input.purpose).toLowerCase()
  if (purposeIn !== 'build' && purposeIn !== 'spike') return { error: 'purpose must be build or spike' }
  const spikeKeys = ['questions', 'findings', 'sources', 'verdicts'] as const
  const strayKey = spikeKeys.find(k => input[k] !== undefined)
  if (purposeIn === 'build' && strayKey !== undefined) return { error: `${strayKey} belongs to a spike card (purpose: spike)` }
  let spikeQs: string[] = []
  let spikeFindings = ''
  let spikeSources: string[] = []
  let spikeVerdicts: string[] = []
  if (purposeIn === 'spike') {
    spikeQs = Array.isArray(input.questions) ? (input.questions as unknown[]).map(text).filter(Boolean) : []
    if (spikeQs.length === 0) return { error: 'a spike card needs questions: one string each' }
    spikeFindings = text(input.findings)
    if (spikeFindings === '') return { error: 'a spike card needs findings: the findings file, a repo path' }
    if (spikeFindings.startsWith('/') || spikeFindings.startsWith('~') || spikeFindings.split('/').includes('..')) return { error: 'findings must be a path inside the repo' }
    if (redTest.toLowerCase() !== 'none') return { error: 'a spike card\'s redTest is "none": the findings gate checks it' }
    if (repo === 'none') return { error: 'a spike card writes its findings in a repo' }
    const words = (v: unknown): string[] => (Array.isArray(v) ? (v as unknown[]).map(text).filter(Boolean) : [])
    spikeSources = words(input.sources)
    spikeVerdicts = words(input.verdicts)
  }

  const tierIn = input.tier === undefined ? 'standard' : text(input.tier)
  const tier = tierOf(tierIn)
  if (tier === undefined) return { error: `tier ${tierIn} is not economy, standard, frontier or premium` }

  const domain = input.domain === undefined ? (ctx.domains.includes('ops') ? 'ops' : (ctx.domains[0] ?? 'ops')) : text(input.domain)
  if (!ctx.domains.includes(domain)) return { error: `domain ${domain} is not one of ${ctx.domains.join(', ')}` }

  // MOD-44: for another repo, one command (words, no comma) is a gate of its own, as the person would type it
  const oneOff = ctx.repoPath !== undefined && typeof input.gate === 'string' && text(input.gate) !== '' && !/^[A-Za-z0-9_.-]+(\s*,\s*[A-Za-z0-9_.-]+)*$/.test(text(input.gate))
  if (!oneOff && typeof input.gate === 'string') {
    for (const g of text(input.gate).split(/\s*,\s*/).filter(Boolean)) {
      const why = ctx.refusedGates?.[g]
      if (why !== undefined && !ctx.gateIds.includes(g)) return { error: `gate "${g}" refused: ${why}; put the command in a script file and name the script as the gate` }
    }
  }
  if (ctx.gateIds.length === 0 && !oneOff && purposeIn !== 'spike') {
    return { error: ctx.repoPath !== undefined ? `${ctx.repoPath} has no gate: no gateMap in its .chassis-delegation.json and no test command found (package.json scripts.test, pytest, cargo or go); name one in gate, e.g. "npm run build"` : 'gateMap has no gate; run /delegation setup, or add a gateMap entry in .chassis-delegation.json' }
  }
  let gate: string[]
  if (oneOff) {
    const cmd = text(input.gate)
    if (cmd.includes(',')) return { error: 'a one-off gate command cannot hold a comma; name one command, or gate ids from gateMap' }
    const t = gateCommandTemplates(cmd)
    if ('reason' in t) return { error: `gate command refused: ${t.reason}` }
    gate = [cmd]
  } else {
    gate = input.gate === undefined ? (purposeIn === 'spike' ? [FINDINGS_GATE] : [ctx.gateIds[0] as string]) : text(input.gate).split(/\s*,\s*/).filter(Boolean)
    if (gate.length === 0) return { error: `gate is empty; the ids are ${ctx.gateIds.join(', ')}` }
    // MOD-373: a spike's gate has findings, the built-in one (no gateMap entry); put first when the card named others without it
    if (purposeIn === 'spike' && !gate.includes(FINDINGS_GATE)) gate.unshift(FINDINGS_GATE)
    for (const g of gate) if (g !== FINDINGS_GATE && !ctx.gateIds.includes(g)) return { error: `gate ${g} is not in gateMap; the ids are ${ctx.gateIds.join(', ')}` }
  }

  const mergeCheck = input.mergeCheck === undefined ? '' : text(input.mergeCheck)
  if (input.mergeCheck !== undefined && typeof input.mergeCheck !== 'string') return { error: 'mergeCheck must be one command, e.g. node check.cjs {card} {sha}' }
  if (mergeCheck !== '') {
    const why = mergeCheckRefusal(mergeCheck)
    if (why !== undefined) return { error: `mergeCheck refused: ${why}` }
  }

  const budget = input.budget === undefined ? 2 : Number(input.budget)
  if (!Number.isInteger(budget) || budget < 1) return { error: 'budget must be a whole number of attempts, 1 or more' }
  const spendIn = input.spend === undefined ? undefined : Number(input.spend)
  if (spendIn !== undefined && (!Number.isFinite(spendIn) || spendIn < 0)) return { error: 'spend must be dollars, 0 or more (0 = no ceiling)' }
  const spend = spendIn ?? spendCeiling(undefined, tier, ctx.spendByTier)

  const eff = cardEffort(input.effort)
  if ('error' in eff) return eff
  const tierReason = cleanReason(input.tierReason)
  const topTier = topTierNeedsReason(tier, tierReason)
  if (topTier !== undefined) return { error: topTier }
  const effortReason = cleanReason(input.effortReason)
  // MOD-366: the card's advisor rule, when given: one of the two words
  const advisorIn = input.advisor === undefined || input.advisor === null ? '' : String(input.advisor).trim()
  if (advisorIn !== '' && advisorIn !== 'none' && advisorIn !== 'once') return { error: advisorFieldRefusal(advisorIn) }

  const prefix = domainPrefix(domain)
  const id = `${prefix}-${nextNumber(ctx.names, prefix) + at}`
  if (fixes?.includes(id)) return { error: 'fixes cannot name the card itself' }
  const fixNotes = fixes === undefined && cardKind({ kind: undefined, title, scope }) === 'bug' ? ['note: this reads as a fix; if it repairs a card that already merged, pass fixes: ["<that card\'s id>"], or fixes: [] when it does not'] : []
  const notes = [...explicit.notes, ...fixNotes]
  const body = `---
id: ${id}
title: ${yamlScalar(title)}
domain: ${domain}
tier: ${tier}
${tierReason !== '' ? `tier_reason: ${tierReason}\n` : ''}${eff.effort ? `effort: ${eff.effort}\n` : ''}${effortReason !== '' ? `effort_reason: ${effortReason}\n` : ''}${advisorIn !== '' ? `advisor: ${advisorIn}\n` : ''}${blockers.length > 0 ? `status: blocked\nblocked_by: [${blockers.join(', ')}]` : 'status: queued'}
${issue !== undefined ? `issue: ${issue}\n` : ''}${parent !== undefined ? `parent: ${parent}\n` : ''}${fixes !== undefined ? `fixes: [${fixes.join(', ')}]\n` : ''}${spike !== undefined ? `spike: ${spike}\n` : ''}${parent !== undefined && parentScope.length > 0 ? `parentScope: [${parentScope.map(inList).join(', ')}]\n` : ''}${repo === 'worktree' ? '' : `repo: ${repo}\n`}scope: [${scope.map(inList).join(', ')}]
forbid: [${forbid.map(inList).join(', ')}]
${resources.length > 0 ? `resources: [${resources.join(', ')}]\n` : ''}${allow.length > 0 ? `allow: [${allow.join(', ')}]\n` : ''}${purposeIn === 'spike' ? `purpose: spike\nfindings: ${spikeFindings}\n${spikeSources.length > 0 ? `sources: [${spikeSources.join(', ')}]\n` : ''}${spikeVerdicts.length > 0 ? `verdicts: [${spikeVerdicts.join(', ')}]\n` : ''}` : ''}red_test: ${yamlScalar(redTest)}
gate: ${gate.join(', ')}
${mergeCheck !== '' ? `merge_check: ${yamlScalar(mergeCheck)}\n` : ''}budget: ${budget}-attempts
spend: ${spend}
---
## Why

${why}

${purposeIn === 'spike' ? `## Questions\n\n${spikeQs.map((q, i) => `${i + 1}. ${q}`).join('\n')}\n\n` : ''}## Done when

${done.map(d => `- ${d}`).join('\n')}
`
  return { id, file: `${id}-${slugOf(title)}.md`, text: body, title, domain, tier, scope, forbid, gate, redTest, budget, spend, repo, resources, allow, ...(mergeCheck !== '' ? { mergeCheck } : {}), ...(tierReason !== '' ? { tierReason } : {}), ...(eff.effort ? { effort: eff.effort } : {}), ...(effortReason !== '' ? { effortReason } : {}), ...(blockers.length > 0 ? { blockers } : {}), ...(notes.length > 0 ? { notes } : {}), ...(fixes !== undefined ? { fixes } : {}) }
}

/**
 * MOD-23: the cards one call writes. Without `lanes`, the one card `cardFromFields` renders. With them, one card per
 * lane, in order, ids N, N+1, … : the shared why, gate, tier, repo, resources, budget and forbid, and each lane its own
 * title, scope and (when it has one) doneWhen, added after the shared doneWhen. A shared scope beside lanes is refused, and so are lanes whose scopes
 * overlap, naming both: two workers must not own the same files. Nothing is returned to write on a refusal.
 */
export function cardsFromFields(input: Record<string, unknown>, ctx: CardCtx): NewCard[] | { error: string } {
  if (input.lanes === undefined) {
    const one = cardFromFields(input, ctx)
    return 'error' in one ? one : [one]
  }
  const raw = input.lanes
  if (text(input.purpose).toLowerCase() === 'spike') return { error: 'a spike is one card; drop lanes' }
  if (input.fixes !== undefined) return { error: 'fixes belongs to one card; drop it when lanes are given' }
  if (input.spike !== undefined) return { error: 'spike belongs to one card; drop it when lanes are given' }
  if (input.issue !== undefined) return { error: 'issue belongs to one card; drop it when lanes are given (one issue per card)' }
  if (!Array.isArray(raw) || raw.length === 0) return { error: 'lanes must be a list of { title, scope, doneWhen? }, one per worker' }
  if (input.scope !== undefined) return { error: 'scope belongs to each lane when lanes are given (lanes: [{ title, scope }]); drop the shared scope' }
  const lanes: { title: string; scope: string[]; doneWhen?: string[] }[] = []
  for (const [i, entry] of (raw as unknown[]).entries()) {
    const n = i + 1
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return { error: `lane ${n} must be { title, scope, doneWhen? }` }
    const lane = entry as Record<string, unknown>
    const title = text(lane.title)
    if (title === '') return { error: `lane ${n} needs a title: one line that says what the lane delivers` }
    const scope = globs('scope', lane.scope, true)
    if ('error' in scope) return { error: `lane ${n} (${title}): ${scope.error}` }
    let doneWhen: string[] | undefined
    if (lane.doneWhen !== undefined) {
      doneWhen = Array.isArray(lane.doneWhen) ? (lane.doneWhen as unknown[]).map(text).filter(Boolean) : []
      if (doneWhen.length === 0) return { error: `lane ${n} (${title}): doneWhen must be a list of checkable statements` }
    }
    lanes.push({ title, scope, ...(doneWhen ? { doneWhen } : {}) })
  }
  for (let i = 0; i < lanes.length; i += 1) {
    for (let j = i + 1; j < lanes.length; j += 1) {
      const a = lanes[i] as (typeof lanes)[number]
      const b = lanes[j] as (typeof lanes)[number]
      const pair = scopeOverlap(a.scope, b.scope)
      if (pair) return { error: `lanes overlap: lane ${i + 1} "${a.title}" scope ${pair.mine} overlaps lane ${j + 1} "${b.title}" scope ${pair.theirs}; give each lane its own output folder` }
    }
  }
  const { lanes: _lanes, ...shared } = input
  // MOD-162: every lane carries the shared doneWhen, and a lane's own statements follow it
  const sharedDone = Array.isArray(shared.doneWhen) ? (shared.doneWhen as unknown[]).map(text).filter(Boolean) : []
  const made: NewCard[] = []
  for (const [i, lane] of lanes.entries()) {
    const one = cardFromFields({ ...shared, title: lane.title, scope: lane.scope, ...(lane.doneWhen ? { doneWhen: [...sharedDone, ...lane.doneWhen] } : {}) }, ctx, i)
    if ('error' in one) return one
    made.push(one)
  }
  return made
}

/** `OPS-1 · standard → sonnet · scope a, b · gate test · red: cmd · 2 attempts · $6 ceiling`; a card that is not a worktree card names its repo after the scope (`… · repo none · gate test …`). */
export const cardSummary = (c: Pick<NewCard, 'id' | 'tier' | 'scope' | 'gate' | 'redTest' | 'budget' | 'spend'> & { repo?: CardRepo | string; resources?: readonly string[]; allow?: readonly string[] }, alias: string): string =>
  [c.id, `${c.tier} → ${alias}`, `scope ${c.scope.join(', ')}`, ...(c.repo && c.repo !== 'worktree' ? [`repo ${c.repo}`] : []), ...(c.resources && c.resources.length > 0 ? [`resources ${c.resources.join(', ')}`] : []), ...(c.allow && c.allow.length > 0 ? [`allow ${c.allow.join(', ')}`] : []), `gate ${c.gate.join(', ')}`, `red: ${c.redTest}`, `${c.budget} attempts`, c.spend > 0 ? `${dollars(c.spend)} ceiling` : 'no ceiling'].join(' · ')

/** The closing line of the dry-run answer; MOD-23: with lanes, every id. */
export const sayGo = (ids: string | readonly string[]): string => `Say go and Claude dispatches ${typeof ids === 'string' ? ids : ids.join(', ')}.`

// ---- MOD-29: the forbid collisions the dry run warns about -----------------------------
// A forbid glob that can match a path the card's scope or done-when names is refused by the
// verifier on that path, so the dry run says so before a worker spends an attempt on it. The
// rule is the verifier's own: a repo glob (globMatches) lets * cross folders, an absolute one
// (matchGlob) keeps * inside one folder. A literal path is matched by that matcher; a glob
// against a glob is an intersection test over the same token rules. Pure.

/** One token of a glob: a literal character, a run of characters (`*`), or one character passing a test (`?`, a class). */
type GlobTok = { kind: 'lit'; c: string } | { kind: 'star'; slash: boolean } | { kind: 'one'; test: (c: string) => boolean }

/** A leading `/` or `~` names a folder outside the repo: the absolute rule. */
const isAbsoluteGlob = (g: string): boolean => g.startsWith('/') || g.startsWith('~')

/**
 * MOD-351: in a repo path a double star is a single star, so `dir/` + double star + `/x` needs a folder between and misses
 * `dir/x`. For each scope then forbid entry that holds such a part, the fill (a leading double-star folder dropped, every
 * double-star folder between slashes made one slash) is the path it misses; when no other entry of the same list equals or
 * matches the fill, one `warning:` line names the entry to add. Absolute entries are skipped (there it spans zero folders).
 * Pure; nothing is refused and the matcher does not change.
 */
export function globGapWarnings(scope: readonly string[], forbid: readonly string[]): string[] {
  const out: string[] = []
  for (const [list, entries] of [['scope', scope], ['forbid', forbid]] as const) {
    const seen = new Set<string>()
    for (const entry of entries) {
      if (entry === '' || isAbsoluteGlob(entry) || seen.has(entry)) continue
      seen.add(entry)
      const fill = (entry.startsWith('**/') ? entry.slice(3) : entry).replaceAll('/**/', '/')
      if (fill === entry) continue
      if (entries.some(o => o !== '' && o !== entry && (o === fill || globMatches(fill, o)))) continue
      out.push(`warning: ${list} ${entry} needs a folder at every **/ here, so it misses ${fill}: add ${fill} to the ${list}`)
    }
  }
  return out
}

/** The glob characters the verifier reads for this rule (an absolute glob reads `{` and not `[`). */
const hasWild = (g: string, abs: boolean): boolean => (abs ? /[*?{]/ : /[*?[]/).test(g)

/** The verifier's repo rule as tokens: `*` crosses folders, `?` is one character, `[…]` a class, a trailing `/` means everything under it. */
function repoToks(glob: string): GlobTok[] {
  const g = glob.endsWith('/') ? `${glob}*` : glob
  const out: GlobTok[] = []
  for (let i = 0; i < g.length; i += 1) {
    const c = g[i] as string
    if (c === '*') out.push({ kind: 'star', slash: true })
    else if (c === '?') out.push({ kind: 'one', test: () => true })
    else if (c === '[' && g.indexOf(']', i + 2) >= 0) {
      const close = g.indexOf(']', i + 2)
      const body = g.slice(i + 1, close).replace(/^!/, '^')
      let re: RegExp | undefined
      try {
        re = new RegExp(`^[${body}]$`, 's')
      } catch {
        re = undefined
      }
      if (re) out.push({ kind: 'one', test: ch => (re as RegExp).test(ch) })
      else for (const ch of g.slice(i, close + 1)) out.push({ kind: 'lit', c: ch })
      i = close
    } else out.push({ kind: 'lit', c })
  }
  return out
}

/** The absolute rule (globToRegExp) as alternative token lists: `*` stays in one folder, `**` crosses, `?` is one non-`/` character, `{a,b}` either, and a double star then a slash zero or more folders. */
function absAlts(g: string, i: number): GlobTok[][] {
  if (i >= g.length) return [[]]
  const c = g[i] as string
  if (c === '*' && g[i + 1] === '*') {
    if (g[i + 2] === '/') {
      const tails = absAlts(g, i + 3)
      return [...tails, ...tails.map(t => [{ kind: 'star', slash: true } as GlobTok, { kind: 'lit', c: '/' } as GlobTok, ...t])]
    }
    return absAlts(g, i + 2).map(t => [{ kind: 'star', slash: true } as GlobTok, ...t])
  }
  if (c === '*') return absAlts(g, i + 1).map(t => [{ kind: 'star', slash: false } as GlobTok, ...t])
  if (c === '?') return absAlts(g, i + 1).map(t => [{ kind: 'one', test: ch => ch !== '/' } as GlobTok, ...t])
  if (c === '{') {
    const close = g.indexOf('}', i)
    if (close >= 0) {
      const tails = absAlts(g, close + 1)
      return g.slice(i + 1, close).split(',').flatMap(alt => tails.map(t => [...alt.split('').map(ch => ({ kind: 'lit', c: ch }) as GlobTok), ...t]))
    }
  }
  return absAlts(g, i + 1).map(t => [{ kind: 'lit', c } as GlobTok, ...t])
}

const globAlts = (glob: string, abs: boolean): GlobTok[][] => (abs ? absAlts(glob, 0) : [repoToks(glob)])

/** Whether one character can be both tokens' character (a class against a class or a wildcard is taken as possible). */
const accepts = (t: GlobTok, c: string): boolean => (t.kind === 'lit' ? t.c === c : t.kind === 'one' ? t.test(c) : t.slash || c !== '/')
const meets = (x: GlobTok, y: GlobTok): boolean => (x.kind === 'lit' ? accepts(y, x.c) : y.kind === 'lit' ? accepts(x, y.c) : true)

/** Whether some path matches both token lists: a product walk over the two patterns, a star skipping or taking a character. */
function globsCollide(a: readonly GlobTok[], b: readonly GlobTok[]): boolean {
  const width = b.length + 1
  const seen = new Set<number>()
  const todo: [number, number][] = [[0, 0]]
  while (todo.length > 0) {
    const [i, j] = todo.pop() as [number, number]
    if (seen.has(i * width + j)) continue
    seen.add(i * width + j)
    if (i === a.length && j === b.length) return true
    const x = a[i]
    const y = b[j]
    if (x?.kind === 'star') todo.push([i + 1, j])
    if (y?.kind === 'star') todo.push([i, j + 1])
    if (x === undefined || y === undefined || (x.kind === 'star' && y.kind === 'star')) continue
    if (!meets(x, y)) continue
    if (x.kind === 'star') todo.push([i, j + 1])
    else if (y.kind === 'star') todo.push([i + 1, j])
    else todo.push([i + 1, j + 1])
  }
  return false
}

/** Whether a scope entry, a done-when path or a forbid glob can name the same path (the verifier's rule for each). */
function collides(entry: string, forbid: string): boolean {
  const abs = isAbsoluteGlob(forbid)
  if (isAbsoluteGlob(entry) !== abs) return false
  // a literal entry is matched exactly as the verifier matches it
  if (!hasWild(entry, abs)) return abs ? matchGlob(entry, forbid) : globMatches(entry, forbid)
  const mine = globAlts(entry, abs)
  const theirs = globAlts(forbid, abs)
  return mine.some(x => theirs.some(y => globsCollide(x, y)))
}

/**
 * MOD-52: a word with its trailing punctuation and leading quotes off, and its emphasis off only in pairs: a run of `*` or `_`
 * at the start and the same run at the end (`**x**`, `*x*`, `__x__`) goes together. `**a/b.md:**` and `**a/b.md**:` both give
 * `a/b.md`; a glob word with a star inside (a double star then a folder, a star before a dot) comes through unchanged.
 */
const cleanWord = (w: string): string => {
  let s = w
  for (;;) {
    s = s.replace(/^["'(]+/, '').replace(/["'),;:!?.]+$/, '')
    const lead = /^[*_]+/.exec(s)?.[0] ?? ''
    const trail = /[*_]+$/.exec(s)?.[0] ?? ''
    if (lead === '' || lead !== trail || s.length <= 2 * lead.length) return s
    s = s.slice(lead.length, s.length - trail.length)
  }
}

/** MOD-52: whether a scope entry names this path: equal to it, or a glob that matches it under the rule of its own kind (repo or absolute). */
function namedBy(path: string, entry: string): boolean {
  if (entry === path) return true
  if (isAbsoluteGlob(entry) !== isAbsoluteGlob(path)) return false
  return isAbsoluteGlob(entry) ? matchGlob(path, entry) : globMatches(path, entry)
}

/** The path-like words of one done-when statement: a word with a slash and a dot, in backticks or bare, cleaned (MOD-52). */
export function donePaths(statement: string): string[] {
  const ticked = [...statement.matchAll(/`([^`]+)`/g)].map(m => cleanWord(m[1] as string))
  const bare = statement.replace(/`[^`]*`/g, ' ').split(/\s+/).map(cleanWord)
  return [...ticked, ...bare].filter(w => w.includes('/') && w.includes('.') && !/\s/.test(w))
}

/** The lines of a card body's `## Done when` section, up to the next `## ` heading (the Why is not read). */
export function doneWhenOf(body: string): string[] {
  const out: string[] = []
  let on = false
  for (const line of body.split('\n')) {
    if (/^##\s/.test(line)) {
      on = /^##\s+Done when\s*$/i.test(line.trim())
      continue
    }
    if (on) out.push(line)
  }
  return out
}

/** MOD-54: how many statements a Done when section holds: its list items, or its non-blank lines when it has no list. */
export function doneStatementCount(lines: readonly string[]): number {
  const items = lines.filter(l => /^\s*(?:[-*+]|\d+[.)])\s+\S/.test(l)).length
  return items > 0 ? items : lines.filter(l => l.trim() !== '').length
}

/** MOD-98: the verbs that make a done-when statement a write: written, changed, created, added, updated (and their kin). */
const WRITE_VERB = /\b(?:writ(?:e|es|ten|ing)|wrote|chang(?:e|es|ed|ing)|creat(?:e|es|ed|ing)|add(?:s|ed|ing)?|updat(?:e|es|ed|ing)|edit(?:s|ed|ing)?|modif(?:y|ies|ied|ying))\b/i

/** MOD-450: the verbs that make a done-when statement a run or a read of a path (run, pass, exit, read): the path is not written, and the mention is not a warning. */
const RUN_VERB = /\b(?:run|runs|ran|running|execute|executes|executed|executing|pass|passes|passed|passing|exit|exits|exited|read|reads)\b/i

/** MOD-318: the words that say a path is not written (a forbid, a read-only or untouched path); the negation wins over a write verb in the same window. */
const NEGATION = /\b(?:forbidden|forbid|untouched|unchanged|not touched|not changed|not written|never written|never changed|stays|stay|stayed|kept|keeps|as it is|as they are|not edited|never edited|not modified|left alone|read-only|only read)\b/i

/** MOD-98: whether a done-when statement naming `path` says it is written: a write verb within a few words of the path. MOD-318: 'negated' when a mention says it is not written (and none says it is), 'other' otherwise. */
function mentionOf(path: string, statements: readonly string[]): 'write' | 'negated' | 'run' | 'other' {
  let negated = false
  let ran = false
  // the words next to the path, up to the clause end or the next path
  const near = (words: string[]): string[] => {
    const stop = words.findIndex(w => w.includes('/'))
    return stop < 0 ? words : words.slice(0, stop)
  }
  for (const st of statements) {
    for (let at = st.indexOf(path); at >= 0; at = st.indexOf(path, at + path.length)) {
      const after = near((st.slice(at + path.length).split(/;|\.(?:\s|$)/)[0] ?? '').split(/\s+/).filter(Boolean).slice(0, 5)).join(' ')
      const before = near((st.slice(0, at).split(/;|\.\s/).pop() ?? '').split(/\s+/).filter(Boolean).slice(-4).reverse()).reverse().join(' ')
      const win = `${before} ${after}`
      if (NEGATION.test(win)) { negated = true; continue }
      if (WRITE_VERB.test(win)) return 'write'
      if (RUN_VERB.test(win)) ran = true
    }
  }
  return negated ? 'negated' : ran ? 'run' : 'other'
}

/**
 * The warnings for each forbid glob that collides with the card: `warning: forbid <glob> matches scope <entry>`
 * for a scope entry (literal or glob) the forbid can name, and `warning: forbid <glob> matches <path> named in
 * done-when` for a path-like word of a done-when statement the verb of which writes it (MOD-98); the other paths share
 * one line, `warning: forbid covers paths done-when names: <path> (<glob>), …`. Nothing is refused; the card is still written.
 */
export function forbidCollisions(scope: readonly string[], forbid: readonly string[], doneWhen: readonly string[]): string[] {
  const out: string[] = []
  const paths = [...new Set(doneWhen.flatMap(donePaths))]
  const mention = new Map(paths.map(p => [p, mentionOf(p, doneWhen)] as const))
  const own: string[] = []
  const quiet: string[] = []
  for (const f of forbid) {
    if (f === '') continue
    for (const s of scope) {
      const line = s === '' ? undefined : `warning: forbid ${f} matches scope ${s}`
      if (line !== undefined && collides(s, f) && !out.includes(line)) out.push(line)
    }
    for (const p of paths) {
      // MOD-52: a path the scope already names is covered by the scope warning above
      if (scope.some(s => s !== '' && namedBy(p, s))) continue
      if (!collides(p, f)) continue
      // MOD-98: a path the done-when says is written keeps its own line; the others share one
      if (mention.get(p) === 'write') {
        const line = `warning: forbid ${f} matches ${p} named in done-when`
        if (!own.includes(line)) own.push(line)
      } else if (mention.get(p) === 'other') {
        const entry = `${p} (${f})`
        if (!quiet.includes(entry)) quiet.push(entry)
      }
    }
  }
  return [...out, ...own, ...(quiet.length > 0 ? [`warning: forbid covers paths done-when names: ${quiet.join(', ')}`] : [])]
}

/**
 * MOD-141: `fix: forbid=<the forbid list without each glob that covers a path the done-when names, comma-joined>` for the
 * brain to pass back to dispatch as --forbid, or `fix: forbid= (none left)` when every glob goes; undefined when no glob
 * covers a named path.
 */
export function forbidFix(forbid: readonly string[], doneWhen: readonly string[]): string | undefined {
  const paths = [...new Set(doneWhen.flatMap(donePaths))]
  const covers = (f: string): boolean => paths.some(p => collides(p, f))
  if (!forbid.some(f => f !== '' && covers(f))) return undefined
  return `fix: forbid=${forbid.filter(f => f !== '' && !covers(f)).join(',') || ' (none left)'}`
}

/**
 * MOD-460 (#696): the text with each quoted span removed whole (backticks inside it too), each span replaced by one space. A span
 * opens at a `'` or `"` at the start or after whitespace, `(`, `[`, `,` or `=` and closes at the next same character; an
 * opening quote with no close removes nothing, and an apostrophe inside a word (`card's`) opens nothing.
 */
export function withoutQuoted(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; ) {
    const c = text.charAt(i)
    if ((c === '"' || c === "'") && (i === 0 || /[\s([,=]/.test(text.charAt(i - 1)))) {
      const close = text.indexOf(c, i + 1)
      if (close !== -1) {
        out += ' '
        i = close + 1
        continue
      }
    }
    out += c
    i++
  }
  return out
}

/**
 * MOD-55: the warnings for each path-like word of the red_test (the donePaths rule) the brief cannot let the worker
 * write: `warning: red_test names <path>, which is outside scope`, or `… which is inside forbid <glob>`. Nothing is
 * added to the scope; the card is still written. MOD-146 (#234): a path word (a slash) holding an `<…>` placeholder gets
 * `warning: red_test names <path>, which holds a placeholder <…>; name the real file or command` instead, and no scope line.
 */
export function redTestWarnings(redTest: string, scope: readonly string[], forbid: readonly string[]): string[] {
  const out: string[] = []
  // MOD-460 (#696): quoted sample text ('docs/a.md runs') names no file the red test touches, so it is read as nothing
  const text = withoutQuoted(redTest)
  const ticked = [...text.matchAll(/`([^`]+)`/g)].map(m => cleanWord(m[1] as string))
  const bare = text.replace(/`[^`]*`/g, ' ').split(/\s+/).map(cleanWord)
  const placeholderWords = [...ticked, ...bare].filter(w => w.includes('/') && /<[^<>\s]*>/.test(w))
  for (const p of new Set([...donePaths(text), ...placeholderWords])) {
    const ph = /<[^<>\s]*>/.exec(p)
    if (p.includes('/') && ph !== null) {
      out.push(`warning: red_test names ${p}, which holds a placeholder ${ph[0]}; name the real file or command`)
      continue
    }
    // MOD-219: red_test is read, not written; a path outside the repo (leading / or ~) is a read-only helper and never warns
    if (isAbsoluteGlob(p)) continue
    const f = forbid.find(g => g !== '' && collides(p, g))
    if (f !== undefined) out.push(`warning: red_test names ${p}, which is inside forbid ${f}`)
    else if (!scope.some(s => s !== '' && namedBy(p, s))) out.push(`warning: red_test names ${p}, which is outside scope`)
  }
  return out
}

const ISSUE_URL = /^https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/issues\/([1-9]\d*)\/?$/i

/**
 * MOD-189, MOD-216: a card's `issue:` or `parent:` value as an issue number. `12`, `#12` and an issue URL read as 12; with
 * `ownerRepo` given, a URL naming another repo is undefined. Anything else is undefined.
 */
export const issueRef = (v: unknown, ownerRepo?: string): number | undefined => {
  const t = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : ''
  const plain = /^#?([1-9]\d*)$/.exec(t)
  if (plain) return Number(plain[1])
  const url = ISSUE_URL.exec(t)
  if (url && (!ownerRepo || (url[1] as string).toLowerCase() === ownerRepo.toLowerCase())) return Number(url[2])
  return undefined
}

/** MOD-216: the one warning line for a card's `issue:` or `parent:` that is set but not read (absent or read: undefined). */
export function issueNote(key: 'issue' | 'parent', v: unknown, ownerRepo?: string): string | undefined {
  const t = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : ''
  if (t === '' || issueRef(t, ownerRepo) !== undefined) return undefined
  const effect = key === 'issue' ? 'no status comments or close for this card' : 'no parent close for this card'
  const url = ISSUE_URL.exec(t)
  if (url) return `${key}: ${t} names ${url[1]}, not ${ownerRepo}; ${effect}`
  return `${key}: ${t} is not an issue number; ${effect}`
}
