// MOD-643: the code of `/delegation land` and the land tool: landWith, with planParentOf, addToPlan and viewIssue, which only it calls.
// The helpers that stay in hooks/register.ts (they read or write that file's own state, or are shared with other code) come in as
// one parameter, `d`, built there bound to the engine interface for each call; `d.cfg()` reads the live config (it is reassigned
// during a session, so it is never copied). The two module variables the code sets in that file go through `d.setLandRoot`; this
// file assigns none. It takes the engine interface as a parameter and passes it on; it stores none and holds no module state, so
// it imports nothing from hooks/register.ts. Commands run through `d.run`, so every argv still passes the refusal check in register.ts.
import { readText, exists } from './hosthelp'
import type { Host, Config, RunOut } from './regtypes'
import type { LedgerRow } from './storeloss'
import type { RedactRules } from './redact'
import { gitConfigValue, redact } from './redact'
import { ownerRepoOf, defaultBranchOf, shellWord } from './mergecmd'
import { isSha } from './allow'
import { cardDirPath, type Card } from './dispatch'
import { superseded } from './status'
import { slugOf } from './card'
import { approvalOf, filedIn, type ApprovalRecord } from './planstate'
import { planParent, addChildAt, type PlanParent } from './planorder'
import type { TreeNode } from './landtree'
import { freeName, issueLineOf, subIssuesOf, withoutIssueLine, doneTasks, landedBody, openCards, parentHint, type LandArgs, type LandCard } from './land'

/** The helpers of hooks/register.ts that the land code calls and that must stay there; each is already bound to the engine interface. */
export type LandDeps = {
  run: (argv: string[], init?: { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number }) => Promise<RunOut>
  loadRepoConfig: () => Promise<void>
  postBlocked: (root: string, ownerRepo: string) => Promise<string | undefined>
  indexedCards: (dir: string) => Promise<{ name: string; card: Card }[]>
  ledgerAt: (root: string) => Promise<{ text: string; rows: LedgerRow[]; size: number }>
  redactRules: (forIssue?: boolean) => Promise<RedactRules>
  approvalRecordsOf: (absFile: string, source: string) => Promise<(n: TreeNode) => ApprovalRecord | undefined>
  fileOne: (o: { root: string; ownerRepo: string; file: string; body: string; title: string; type: string; parent?: number }) => Promise<{ failed: string } | { issue: { url: string; number: number } }>
  closeFiled: (root: string, ownerRepo: string, n: number, evidence: string, file: string) => Promise<string>
  addToProject: (root: string, url: string, skip?: boolean) => Promise<string[]>
  /** Sets the two module variables of hooks/register.ts the land code reads: the repo (`owner/name`, or empty) and the session root. */
  setLandRoot: (repo: string, root: string) => void
  /** The live config, read at the moment of the call. */
  cfg: () => Config
}

/**
 * MOD-190/MOD-192: the body of `/delegation land` and the land tool (see runLand in hooks/register.ts): writes a redacted issue body
 * under <root>/.delegation/landed/, then (unless dry-run) files it with gh issue create, adds it to the configured project and writes
 * `issue: #n url` to the end of the file. It spawns nothing, writes no card and no brief.
 */
export async function landWith($: Host, d: LandDeps, a: LandArgs | { error: string }): Promise<string> {
  if ('error' in a) return a.error
  await d.loadRepoConfig()
  const root = (await $.session.root()).replace(/\/+$/, '')
  // MOD-633: inside an approved feature a story, task, bug or spike is filed without confirm; a path outside is refused
  const inPlan = a.parent !== undefined ? await planParentOf($, d, root, a.parent, a.type, a.paths) : undefined
  if (inPlan?.kind === 'refuse') return inPlan.line
  const auto = inPlan?.kind === 'file' && a.dryRun !== true
  const confirmed = a.confirm === true || auto
  const cardDir = cardDirPath(root, d.cfg().cardDir)
  const found: LandCard[] = []
  try {
    for (const { card: c } of await d.indexedCards(cardDir)) found.push({ id: c.id, title: c.title, status: c.status, parent: c.fields.parent, scope: c.scope })
  } catch {
    // no card folder: no open cards
  }
  const open = openCards(found, doneTasks((await d.ledgerAt(root)).rows))
  // git is not on the allow list outside a merge, so the default branch comes from baseRef and origin from .git/config
  const wantName = defaultBranchOf((d.cfg().baseRef ?? '').trim())
  const def = wantName !== '' && !isSha(wantName) ? wantName : 'main'
  const rules = await d.redactRules(true)
  // MOD-204: the title is redacted with the body's rules before the slug, the dry-run line and gh
  const title = redact(a.title, rules)
  // MOD-214: the evidence goes through the same rules before the preview line and the close comment
  const closedEv = a.closed !== undefined ? redact(a.closed, rules) : undefined
  const closedLine = closedEv !== undefined ? [`(filed closed: ${closedEv})`] : []
  const body = redact(landedBody({ ...(a.note !== undefined ? { note: a.note } : {}), ...(a.supersedes !== undefined ? { supersedes: a.supersedes } : {}), paths: a.paths, cards: open.map(c => ({ id: c.id, title: c.title, scope: c.scope })), defaultBranch: def }), rules)
  const folder = `${root}/.delegation/landed`
  let taken = new Set<string>()
  try {
    taken = new Set((await $.fs.list(folder)).map(e => e.name))
  } catch {
    // the folder is not there yet
  }
  const slug = slugOf(title)
  const origin = gitConfigValue((await readText($, `${root}/.git/config`)) ?? '', 'remote "origin"', 'url')
  const ownerRepo = ownerRepoOf(origin ?? '')
  d.setLandRoot(ownerRepo ?? '', root)
  const blocked = ownerRepo ? await d.postBlocked(root, ownerRepo) : undefined
  if (blocked && confirmed && !a.dryRun) return `refused: ${blocked}`
  const wouldRefuse = blocked ? [`would be refused: ${blocked}`] : []
  // MOD-207: the newest <slug>[-n].md whose body is this body (an issue: line aside) is this landing's file; a copy with no issue: line is reused, one with an issue: line is a resume
  let name = ''
  let alreadyFiled: { number: number; url: string; closed?: boolean } | undefined
  let mayBeFiled: { number: number; url: string } | undefined
  const filing = confirmed
  if (!a.dryRun && ownerRepo) {
    let same: { name: string; text: string } | undefined
    for (let n = 1; ; n++) {
      const cand = n === 1 ? `${slug}.md` : `${slug}-${n}.md`
      if (!taken.has(cand) && !(await exists($, `${folder}/${cand}`))) break
      const text = await readText($, `${folder}/${cand}`)
      if (text !== undefined && withoutIssueLine(text) === body) same = { name: cand, text }
    }
    if (same) {
      const prior = issueLineOf(same.text)
      if (!prior) name = same.name
      else if (!filing) {
        name = same.name
        mayBeFiled = prior
      } else {
        const view = await viewIssue(d, root, ownerRepo, prior.number)
        // MOD-214: a landing that is to be filed closed also reuses its issue once it is closed
        if (view?.state === 'OPEN' || (closedEv !== undefined && view?.state === 'CLOSED')) {
          name = same.name
          alreadyFiled = { ...prior, closed: view.state === 'CLOSED' }
        }
      }
    }
  }
  if (name === '') {
    name = freeName(slug, taken)
    while (await exists($, `${folder}/${name}`)) {
      taken.add(name)
      name = freeName(slug, taken)
    }
  }
  const file = `${folder}/${name}`
  if (!alreadyFiled && !mayBeFiled) {
    try {
      await $.fs.write(file, body)
    } catch (err) {
      return `land: ${file} not written: ${String(err)}`
    }
  }
  if (alreadyFiled) {
    // MOD-214: a retry closes the reused issue when it is still open and the call says closed; a closed one is left as is
    const again = closedEv !== undefined && !alreadyFiled.closed ? [await d.closeFiled(root, ownerRepo as string, alreadyFiled.number, closedEv, file)] : []
    return [file, `already filed #${alreadyFiled.number} ${alreadyFiled.url}`, ...again].join('\n')
  }
  const hint = a.parent === undefined ? parentHint(a.paths, open, ownerRepo || undefined) : undefined
  const ghLine = ownerRepo
    ? `gh issue create --repo ${ownerRepo} --title ${shellWord(title)} --label type:${a.type}${a.parent !== undefined ? ` --parent ${a.parent}` : ''} --body-file ${shellWord(file)}`
    : `origin is not a GitHub remote (${(origin ?? '').trim() || 'no url'}); no gh line to print`
  const hintLine = hint ? [`parent hint: #${hint.parent} (from ${hint.card})`] : []
  // MOD-200: the old issue is closed with a comment; the mod never edits it
  const supersedeNote = (a.note ?? title).replace(/\s+/g, ' ').trim()
  const closeArgv = (newNumber: string): string[] | undefined => (a.supersedes !== undefined && ownerRepo ? ['gh', 'issue', 'close', String(a.supersedes), '--repo', ownerRepo, '--comment', superseded(Number(newNumber), supersedeNote)] : undefined)
  const supersedeLine = a.supersedes !== undefined && ownerRepo ? [`gh issue close ${a.supersedes} --repo ${ownerRepo} --comment ${shellWord(`superseded by #<new>: ${supersedeNote}`)}`] : []
  if (a.dryRun || !ownerRepo) return [file, ghLine, ...closedLine, ...supersedeLine, ...hintLine, 'nothing was filed or dispatched', ...wouldRefuse].join('\n')
  // MOD-205: land shows the issue and files only when asked again with confirm
  if (!confirmed) return [file, `title: ${title}`, `type: ${a.type}`, `parent: ${a.parent ?? 'none'}`, ghLine, ...closedLine, ...supersedeLine, ...hintLine, ...(mayBeFiled ? [`may already be filed #${mayBeFiled.number} ${mayBeFiled.url} (checked on confirm)`] : []), 'nothing filed: call land again with confirm: true once the person says yes', ...wouldRefuse].join('\n')
  const r = await d.fileOne({ root, ownerRepo, file, body, title, type: a.type, ...(a.parent !== undefined ? { parent: a.parent } : {}) })
  if ('failed' in r) return [file, `gh issue create failed; the line it tried: ${ghLine}`, `gh said: ${r.failed === '' ? '(nothing on stderr)' : r.failed}`, ...hintLine].join('\n')
  const projectLines = await d.addToProject(root, r.issue.url, a.noProject === true)
  const closing = closeArgv(String(r.issue.number))
  let supersedeLines: string[] = []
  if (closing && a.supersedes !== undefined) {
    const c = await d.run(closing, { cwd: root, timeoutMs: 60000 })
    supersedeLines =
      c.ok && c.exitCode === 0
        ? [`closed #${a.supersedes} as superseded by #${r.issue.number}`]
        : [`gh issue close failed; the line it tried: ${closing.slice(0, 6).join(' ')} --comment ${shellWord(closing[7] as string)}`, `gh said: ${(c.ok ? c.stderr || c.stdout : c.why).trim().slice(0, 400) || '(nothing on stderr)'}`]
  }
  const doneLines = closedEv !== undefined ? [await d.closeFiled(root, ownerRepo, r.issue.number, closedEv, file)] : []
  const lines = [file, `filed #${r.issue.number} ${r.issue.url}`, ...projectLines, ...doneLines, ...supersedeLines, ...hintLine]
  if (auto && inPlan?.kind === 'file') {
    const added = await addToPlan($, root, inPlan, { type: a.type, title, paths: a.paths, issue: r.issue.number })
    lines.splice(lines.length - 1, 0, `filed without confirm: inside the approved ${inPlan.owner.type} "${inPlan.owner.title}" (${inPlan.file})`, added)
  }
  return lines.join('\n')
}

/** MOD-633: planParent over the plan files of `<root>/.delegation/plans` (`.json` only, by name); a missing folder holds nothing. */
export async function planParentOf($: Host, d: LandDeps, root: string, parent: number, type: string, paths: readonly string[]): Promise<PlanParent | undefined> {
  const dir = `${root}/.delegation/plans`
  let entries: Awaited<ReturnType<Host['fs']['list']>>
  try {
    entries = await $.fs.list(dir)
  } catch {
    return undefined
  }
  const plans: { file: string; source: string }[] = []
  const records = new Map<string, (n: TreeNode) => ApprovalRecord | undefined>()
  for (const e of entries.filter(x => x.kind === 'file' && x.name.endsWith('.json')).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const source = await readText($, `${dir}/${e.name}`)
    if (source === undefined) continue
    plans.push({ file: `.delegation/plans/${e.name}`, source })
    records.set(`.delegation/plans/${e.name}`, await d.approvalRecordsOf(`${dir}/${e.name}`, source))
  }
  return planParent(plans, parent, type, paths, (n, file) => approvalOf(n, records.get(file)?.(n)) === 'approved')
}

/** MOD-633: adds the filed item under its parent in the plan file, read again; nothing is added when the file already holds the issue. The line it returns is for the result. */
export async function addToPlan($: Host, root: string, at: Extract<PlanParent, { kind: 'file' }>, child: { type: string; title: string; paths: string[]; issue: number }): Promise<string> {
  const abs = `${root}/${at.file}`
  try {
    const source = await readText($, abs)
    if (source === undefined) return `plan ${at.file} not updated: the file could not be read`
    if (!filedIn(source).includes(child.issue)) {
      const raw: unknown = JSON.parse(source)
      if (!addChildAt(raw, at.idx, child)) return `plan ${at.file} not updated: the parent is no longer at its place in the file`
      await $.fs.write(abs, `${JSON.stringify(raw, null, 2)}\n`)
    }
    return `added to the plan ${at.file} under "${at.parent.title}"`
  } catch (err) {
    return `plan ${at.file} not updated: ${String(err)}`
  }
}

/** MOD-207: the one allowlisted `gh issue view` read: the issue's state and its sub-issues; undefined when it cannot be read. */
export async function viewIssue(d: LandDeps, root: string, ownerRepo: string, n: number): Promise<{ state: string; subs: { number: number; state: string }[] } | undefined> {
  const r = await d.run(['gh', 'issue', 'view', String(n), '--repo', ownerRepo, '--json', 'number,title,state,labels,body,subIssues'], { cwd: root, timeoutMs: 60000 })
  if (!r.ok || r.exitCode !== 0) return undefined
  try {
    const json = JSON.parse(r.stdout) as { state?: unknown } | null
    return { state: typeof json?.state === 'string' ? json.state.toUpperCase() : '', subs: subIssuesOf(json) }
  } catch {
    return undefined
  }
}
