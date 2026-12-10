// MOD-607: the code of the card tool: runCardBody, with the one helper only it calls (upstreamNames).
// The helpers that stay in hooks/register.ts (they read or write that file's own state, or are shared with other code)
// come in as one parameter, `d`, built there bound to the engine interface for each call; `d.cfg()` and `d.hostPlatform()`
// read the live values (they are reassigned during a session, so they are never copied). Each function takes the engine
// interface as a parameter and passes it on; none stores it and this file holds no module state, so it imports nothing
// from hooks/register.ts. Commands run through `d.run`, so every argv still passes the refusal check in register.ts.
import { exists, debug } from './hosthelp'
import { K } from './regconst'
import type { Host, Config, RunOut, Target } from './regtypes'
import { cardNamesFromLsTree, cardDirPath, briefDirFor, defaultBriefDir, type Card, type DispatchArgs } from './dispatch'
import { DEFAULT_CARD_DIR, type GatePlatform } from './repoconfig'
import { isRepoPath } from './paths'
import { resolveRepo, loadTarget, targetCardsDir } from './targets'
import { EMPTY_GATE_KEY } from './gates'
import { doneTasks } from './land'
import { issueRef, cardsFromFields, cardSummary, sayGo, type NewCard } from './card'
import { openSiblings, type SiblingCard } from './scopetree'
import { issueLinkCheck, ISSUE_LINK_HINT, suggestionLine as plannedLine, type Planned } from './issuematch'
import { repoRules } from './rules'
import type { PlanHold } from './planstate'
import type { PlanWait } from './planorder'
import { finalAlias, classifierText, CLASSIFIER_LABELS, type Tier } from './tier'
import { cardClassName, cardKind, cardSize } from './explore'
import type { ClassOf } from './choice'
import type { LedgerRow } from './storeloss'

/** MOD-629: the line the card tool and dispatch print for a card held by a plan that is not approved. */
export const planHoldLine = (h: PlanHold): string =>
  `refused: this card's scope overlaps "${h.title}" in the plan ${h.file}, which is not approved. Ask for approval (/delegation plan approve ${h.file}) or drop the plan (/delegation plan drop ${h.file})`

/** The helpers of hooks/register.ts that the card tool calls and that must stay there; each is already bound to the engine interface. */
export type CardDeps = {
  run: (argv: string[], init?: { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number }) => Promise<RunOut>
  loadRepoConfig: () => Promise<void>
  sessionIdOf: () => Promise<string>
  ledgerAt: (root: string) => Promise<{ text: string; rows: LedgerRow[]; size: number }>
  indexedCards: (dir: string) => Promise<{ name: string; card: Card }[]>
  plannedFor: (root: string, scope: readonly string[], cardDirs: readonly string[]) => Promise<(Planned & { overlap: number })[]>
  /** MOD-629: the plan item, if any, whose approval a card with this scope waits for. */
  planHold: (root: string, scope: readonly string[]) => Promise<PlanHold | undefined>
  /** MOD-632: what the plan file holding this issue says its item waits on, each wait with whether its issue is closed. */
  planWaits: (root: string, issue: number) => Promise<{ file: string; title: string; waits: (PlanWait & { closed: boolean })[]; notes: string[] } | undefined>
  storeSet: (key: string, value: unknown) => Promise<void>
  cardRepo: (repo?: string) => Promise<string>
  seatLine: (action: string) => Promise<string | undefined>
  runDispatch: (parsed: DispatchArgs) => Promise<string>
  classOfFor: (root: string, rows: LedgerRow[]) => Promise<ClassOf>
  choiceLines: (rows: readonly LedgerRow[], c: { tier: Tier; alias: string; tierReason: string; effort: string | undefined; effortReason: string; cls?: string; suggestCls?: string; classOf?: ClassOf }) => string[]
  /** The live config, read at the moment of the call. */
  cfg: () => Config
  /** The live host platform, read at the moment of the call. */
  hostPlatform: () => GatePlatform | undefined
}

/** MOD-444 (#640): the card files on origin/main and the remote agent branches as names (`<id>.branch`), read without a fetch. A failed read adds nothing; `here` (no origin/main) reads no folder. */
export async function upstreamNames(d: CardDeps, repo: string, cardDir: string | undefined, here: boolean): Promise<string[]> {
  const out: string[] = []
  if (!here) {
    const dir = (cardDir || DEFAULT_CARD_DIR).replace(/^\/+|\/+$/g, '')
    const listed = await d.run(['git', '-C', repo, 'ls-tree', '--name-only', 'origin/main', `${dir}/`], { cwd: repo, timeoutMs: 10000 })
    if (listed.ok && listed.exitCode === 0) out.push(...cardNamesFromLsTree(listed.stdout))
  }
  const refs = await d.run(['git', '-C', repo, 'for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/agent/'], { cwd: repo, timeoutMs: 10000 })
  if (refs.ok && refs.exitCode === 0) {
    for (const line of refs.stdout.split('\n')) {
      const last = line.trim().split('/').pop()
      if (last) out.push(`${last}.branch`)
    }
  }
  return out
}
export async function runCardBody($: Host, d: CardDeps, input: Record<string, unknown>, seat: { line?: string }): Promise<string> {
  if (input.dispatch !== undefined && typeof input.dispatch !== 'boolean') return 'card: dispatch must be true or false'
  await d.loadRepoConfig()
  const root = await $.session.root()
  // MOD-44: repo set to a path delegates into that checkout: its card folder, its gate map, domains and spend
  let target: Target | undefined
  const repoIn = typeof input.repo === 'string' ? input.repo.trim() : undefined
  if (repoIn !== undefined && isRepoPath(repoIn)) {
    const r = await resolveRepo($, repoIn, root)
    if ('error' in r) return `card refused: repo ${repoIn} ${r.error}`
    target = await loadTarget($, r.path, d.hostPlatform())
  }
  const dir = target ? targetCardsDir(root, target) : cardDirPath(root, d.cfg().cardDir)
  const listNames = async (folder: string): Promise<string[]> => {
    try {
      return (await $.fs.list(folder)).map(e => e.name)
    } catch {
      return []
    }
  }
  // an id is free in the session's own board too: the ledger, the briefs and the store are keyed by the id alone
  const cardNames = target ? [...new Set([...(await listNames(dir)), ...(await listNames(cardDirPath(root, d.cfg().cardDir)))])] : await listNames(dir)
  // MOD-87: an id that owns a brief or a ledger row is taken too, or a deleted card's old brief, tier and attempts come back
  const briefNames = [...(await listNames(briefDirFor(root, d.cfg().briefDir)))]
  if (!d.cfg().briefDir) {
    const sid = await d.sessionIdOf()
    if (sid) briefNames.push(...(await listNames(defaultBriefDir(root, sid))))
  }
  const ledgerNames: string[] = []
  for (const r of (await d.ledgerAt(root)).rows) if (typeof r.task === 'string' && r.task) ledgerNames.push(`${r.task}.ledger`)
  // repo=here when the repo has no origin/main (worktree mode cuts from it); a baseRef alone says nothing about the mode
  const originMain = target ? undefined : await d.run(['git', '-C', root, 'rev-parse', '--verify', '--quiet', 'origin/main'])
  const here = target ? false : !(originMain?.ok && originMain.exitCode === 0)
  // MOD-444 (#640): the ids origin/main and a remote agent branch already hold count too (read without a fetch)
  const names = [...cardNames, ...briefNames, ...ledgerNames, ...(await upstreamNames(d, target ? target.path : root, target ? target.cardDir : d.cfg().cardDir, here))]
  // MOD-188: the open cards under the same parent; the ledger decides "done" (the card status lags)
  let siblings: { id: string; scope: readonly string[] }[] = []
  const parentIn = Number(input.parent)
  const hasParent = input.parent !== undefined && Number.isInteger(parentIn) && parentIn >= 1
  // MOD-632: the plan's order for this issue, read before the board; a card for another repo or for none is not held by this repo's plans
  const issueIn = Number(input.issue)
  const plan = Number.isInteger(issueIn) && issueIn >= 1 && target === undefined && repoIn !== 'none' ? await d.planWaits(root, issueIn) : undefined
  const planOpen = plan?.waits.filter(w => !(w.issue !== undefined && w.closed)) ?? []
  // MOD-328: the board (id, status, issue) and the done set, read when the card has a parent, names blockedBy or waits on the plan
  const board: { id: string; status?: string; issue?: number }[] = []
  let done: Set<string> = new Set()
  let wide = done
  if (hasParent || input.blockedBy !== undefined || planOpen.length > 0) {
    const rows = (await d.ledgerAt(root)).rows
    done = doneTasks(rows, false) // MOD-575: a set-aside blocker stays a blocker
    wide = doneTasks(rows)
    const found: SiblingCard[] = []
    // MOD-244: through the index; the session's own board is read too when the target's folder differs, as cardNames above does
    const folders = target ? [...new Set([dir, cardDirPath(root, d.cfg().cardDir)])] : [dir]
    for (const folder of folders) {
      let indexed: { name: string; card: Card }[] = []
      try {
        indexed = await d.indexedCards(folder)
      } catch {
        // an unlistable folder holds no sibling
      }
      for (const { card: sib } of indexed) {
        found.push({ id: sib.id, status: sib.status, parent: sib.fields.parent, scope: sib.scope })
        const ref = issueRef(sib.fields.issue)
        board.push({ id: sib.id, ...(sib.status !== undefined ? { status: sib.status } : {}), ...(ref !== undefined ? { issue: ref } : {}) })
      }
    }
    if (hasParent) siblings = openSiblings(found, parentIn, wide)
  }
  // MOD-632: each wait in order; the first refusal wins and nothing is written
  const planNotes: string[] = []
  let blockedByIn: unknown = input.blockedBy
  if (plan !== undefined) {
    const added: string[] = []
    for (const w of plan.waits) {
      if (w.issue === undefined) return `card refused: this item waits on "${w.title}", which is not filed yet; file the plan first (/delegation tree import ${plan.file} --dry-run)`
      if (w.closed) continue
      const hit = board.find(b => b.issue === w.issue)
      if (hit === undefined) return `card refused: this item waits on #${w.issue} "${w.title}", which has no card yet; cut that card first`
      const named = Array.isArray(input.blockedBy) && (input.blockedBy as unknown[]).some(e => {
        const t = String(e).trim()
        return t === hit.id || (/^#?\d+$/.test(t) && Number(t.replace('#', '')) === w.issue)
      })
      if (!named && !added.includes(`#${w.issue}`)) added.push(`#${w.issue}`)
      planNotes.push(`note: the plan ${plan.file} orders this item after #${w.issue} "${w.title}"`)
    }
    if (added.length > 0 && (input.blockedBy === undefined || Array.isArray(input.blockedBy))) blockedByIn = [...((input.blockedBy as unknown[] | undefined) ?? []), ...added]
  }
  const made = cardsFromFields(blockedByIn === input.blockedBy ? input : { ...input, blockedBy: blockedByIn }, {
    siblings,
    board,
    done,
    domains: target ? target.domains : d.cfg().domains,
    gateIds: Object.keys(target ? target.gateMap : d.cfg().gateMap).filter(k => k !== EMPTY_GATE_KEY),
    refusedGates: target ? target.refusedGates : d.cfg().refusedGates,
    names,
    spendByTier: target ? target.spendByTier : d.cfg().spendByTier,
    here,
    ...(target ? { repoPath: target.path } : {}),
  })
  if ('error' in made) return `card refused: ${made.error}`
  // MOD-287: a card with no issue is matched against the planned tasks
  const folders = [...new Set([dir, cardDirPath(root, d.cfg().cardDir)])]
  const matchesOf: (Planned & { overlap: number })[][] = []
  for (const c of made) matchesOf.push(input.issue === undefined ? await d.plannedFor(root, c.scope, folders) : [])
  // MOD-629: a card with no issue whose scope overlaps an unfiled item of a plan that is not approved is refused, in a strict and a loose repo alike; a card for another repo or for none is not held by this repo's plans
  if (input.issue === undefined && target === undefined) {
    for (const c of made) {
      if (c.repo === 'none') continue
      const hold = await d.planHold(root, c.scope)
      if (hold !== undefined) return `card refused: ${planHoldLine(hold)}`
    }
  }
  // MOD-359, MOD-587: a card with no issue is told so (a loose repo) or refused (a strict one, with the planned tasks listed); release, no-repo and outside-the-repo cards are exempt
  let issueLinkHint = false
  for (const [i, c] of made.entries()) {
    const chk = issueLinkCheck(repoRules(d.cfg()) === 'strict' ? 'require' : 'hint', { title: c.title, scope: c.scope, repo: c.repo, hasIssue: input.issue !== undefined, lanes: input.lanes !== undefined, matched: (matchesOf[i] ?? []).length > 0 })
    if (chk.refuse !== undefined) return `card refused: ${[chk.refuse, ...(matchesOf[i] ?? []).map(plannedLine)].join('\n')}`
    if (chk.hint !== undefined) issueLinkHint = true
  }
  // all or none: every lane's file is checked before the first is written
  for (const c of made) {
    const path = `${dir}/${c.file}`
    if (cardNames.includes(c.file) || (await exists($, path))) return `card refused: ${path} exists; cards are never overwritten`
  }
  const wrote: string[] = []
  for (const c of made) {
    const path = `${dir}/${c.file}`
    try {
      await $.fs.write(path, c.text)
    } catch (err) {
      return [...wrote, `card not written: ${path}: ${String(err)}`].join('\n')
    }
    wrote.push(`wrote ${path}`)
    // MOD-44: the id alone finds a card for another repo
    if (target) await d.storeSet(K.taskRepo(c.id, await d.cardRepo()), target.path)
  }
  // MOD-444 (#640): the card tool's write is a brain act in this repo
  seat.line = await d.seatLine(`card ${made.map(c => c.id).join(', ')}`)
  for (const m of matchesOf) wrote.push(...m.map(p => plannedLine(p)))
  if (issueLinkHint) wrote.push(ISSUE_LINK_HINT)
  wrote.push(...(plan?.notes ?? []), ...planNotes)
  for (const c of made) wrote.push(...(c.notes ?? []))
  // MOD-22: dispatch reads the mode from the card (`repo:`); here is passed only when the card says repo: here
  const dispatchArgs = (c: NewCard, dryRun: boolean): DispatchArgs => ({ id: c.id, dryRun, base: 'origin/main', ...(c.repo === 'here' ? { here: true as const } : {}), ...(target ? { repo: target.path } : {}) })
  // MOD-328: a blocked card is a card file only: no dry run, no dispatch, even with dispatch: true; each lane is judged on its own
  const blockedText = (c: NewCard): string => `${c.id} · blocked by ${(c.blockers ?? []).join(', ')} · no brief or worktree yet; merge --finish of its last blocker releases it`
  if (input.dispatch === true) {
    if (made.length === 1) return [...wrote, (made[0] as NewCard).blockers ? blockedText(made[0] as NewCard) : await d.runDispatch(dispatchArgs(made[0] as NewCard, false))].join('\n')
    const results: string[] = []
    for (const c of made) results.push(`--- ${c.id} ---`, c.blockers ? blockedText(c) : await d.runDispatch(dispatchArgs(c, false)))
    return [...wrote, ...results].join('\n')
  }
  const shown: string[] = []
  const shownIds: string[] = []
  for (const c of made) {
    if (c.blockers) {
      shown.push(blockedText(c))
      continue
    }
    const dry = await d.runDispatch(dispatchArgs(c, true))
    const lines = dry.split('\n')
    const header = lines.at(-1) ?? ''
    if (!header.startsWith('[[brief ')) {
      // the dry run stopped before a header (a refusal): say so for this card, and carry on to the others
      shown.push(dry)
      continue
    }
    const alias = finalAlias({ tier: c.tier, source: 'brief' }, d.cfg().tierMap[c.tier], { allowFable: d.cfg().allowFable }).alias
    const notes = lines.filter(l => /^\s+(note|warning|hint|repo|merge check):/.test(l)).map(l => l.trim())
    // GH-114: one classifier call per card written, on the dry run only
    let second: string | undefined
    if (d.cfg().classifierSecondOpinion) {
      try {
        const said = await $.model.classify(classifierText(c.text), CLASSIFIER_LABELS)
        if ((CLASSIFIER_LABELS as readonly string[]).includes(said ?? '')) {
          await d.storeSet(K.classifier(c.id, await d.cardRepo(target?.path)), { card: c.tier, classifier: said })
          second = said === c.tier ? `card says ${c.tier} · classifier agrees` : `card says ${c.tier} · classifier says ${said}`
        }
      } catch (err) {
        debug($, `classifier second opinion failed: ${String(err)}`)
      }
    }
    // MOD-275: the card's class, as the dry run names it, so the suggestion is for this kind of card
    const cardClass = cardClassName(cardKind({ title: c.title, scope: c.scope }), cardSize(c.scope))
    const choiceLedger = await d.ledgerAt(root)
    const choice = d.choiceLines(choiceLedger.rows, { classOf: await d.classOfFor(root, choiceLedger.rows), tier: c.tier, alias, tierReason: c.tierReason ?? '', effort: c.effort, effortReason: c.effortReason ?? '', suggestCls: cardClass })
    shown.push([cardSummary(c, alias), ...choice, ...(second ? [second] : []), '', '```', header, '```', ...(notes.length > 0 ? ['', ...notes] : [])].join('\n'))
    shownIds.push(c.id)
  }
  // a dry run that showed no header for the only card is its own answer, as it was before lanes
  if (shownIds.length === 0) return [...wrote, ...shown].join('\n')
  return [...wrote, ...shown.flatMap((block, i) => (i === 0 ? [block] : ['', block])), '', sayGo(shownIds)].join('\n')
}
