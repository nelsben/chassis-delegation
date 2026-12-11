// MOD-646: the code of `/delegation tree import` and the tree_import tool: treeImportWith, with viewIssueForTree, which only it calls.
// The helpers that stay in hooks/register.ts (they read or write that file's own state, or are shared with other code) come in as
// one parameter, `d`, built there bound to the engine interface for each call; `d.cfg()` reads the live config (it is reassigned
// during a session, so it is never copied). The two module variables the code sets in that file go through `d.setLandRoot`; this
// file assigns none. It takes the engine interface as a parameter and passes it on; it stores none and holds no module state, so
// it imports nothing from hooks/register.ts. Commands run through `d.run`, so every argv still passes the refusal check in register.ts.
import { readText } from './hosthelp'
import type { Host } from './regtypes'
import type { PostVisibility } from './postrule'
import { gitConfigValue, redact } from './redact'
import { ownerRepoOf, defaultBranchOf } from './mergecmd'
import { isSha } from './allow'
import { slugOf } from './card'
import { repoRules } from './rules'
import { planCheckLines, planProblems } from './plancheck'
import { approvalGates, approvalOf } from './planstate'
import { entryText } from './entries'
import { freeName, landedBody, planKey } from './land'
import { countsLine, flatten, parseTreeImportArgs, parseTreePlan, planFileOf, rateLimited, setApprovedEntryAt, setIssueAt, setListEntryAt, TREE_BATCH_DEFAULT, treeCounts, treeLines, type TreeNode } from './landtree'
import type { LandDeps } from './landrun'

/** The helpers of hooks/register.ts that the tree-import code calls and that must stay there; each is already bound to the engine interface. */
export type TreeImportDeps = Pick<LandDeps, 'run' | 'loadRepoConfig' | 'postBlocked' | 'redactRules' | 'approvalRecordsOf' | 'fileOne' | 'closeFiled' | 'addToProject' | 'setLandRoot' | 'cfg'> & {
  knownChecks: () => string[]
  pauseOffBudget: (ms: number) => Promise<boolean>
  repoVisibility: (cwd: string, ownerRepo: string | undefined) => Promise<PostVisibility>
  entryPost: (root: string, ownerRepo: string, n: number, vis: PostVisibility, w: Parameters<typeof entryText>[0] & { dryRun?: boolean }, tag?: string) => Promise<{ refused: string } | { text: string; gh?: string } | { posted: string; url?: string }>
  entryRead: (root: string, ownerRepo: string, n: number, timeoutMs: number) => Promise<{ fail: string } | { read: ReturnType<typeof import('./entries').entriesOf> }>
}

/** MOD-314: the tree-import read of a recorded issue; carries gh's text when it cannot be read so a rate limit is recognised. */
export async function viewIssueForTree(d: TreeImportDeps, root: string, ownerRepo: string, n: number): Promise<{ state: string } | { failed: string }> {
  const r = await d.run(['gh', 'issue', 'view', String(n), '--repo', ownerRepo, '--json', 'number,title,state,labels,body,subIssues'], { cwd: root, timeoutMs: 60000 })
  if (!r.ok || r.exitCode !== 0) return { failed: (r.ok ? r.stderr || r.stdout : r.why).trim().slice(0, 400) }
  try {
    const json = JSON.parse(r.stdout) as { state?: unknown } | null
    return { state: typeof json?.state === 'string' ? json.state.toUpperCase() : '' }
  } catch {
    return { failed: 'unreadable output' }
  }
}

export async function treeImportWith($: Host, d: TreeImportDeps, a: ReturnType<typeof parseTreeImportArgs>): Promise<string> {
  if ('error' in a) return a.error
  await d.loadRepoConfig()
  const root = (await $.session.root()).replace(/\/+$/, '')
  const path = planFileOf(root, a.file)
  if (!path) return `tree import: the plan file must be a .json file under .delegation/plans/ (${a.file})`
  const src = await readText($, path)
  if (src === undefined) return `tree import: ${path} could not be read`
  const parsedPlan = parseTreePlan(src)
  if ('errors' in parsedPlan) return [`tree import: ${a.file} not filed; ${parsedPlan.errors.length} error${parsedPlan.errors.length === 1 ? '' : 's'}:`, ...parsedPlan.errors.map(e => `  ${e}`)].join('\n')
  const rules = await d.redactRules(true)
  const redactNode = (n: TreeNode): TreeNode => ({ ...n, title: redact(n.title, rules), ...(n.close !== undefined ? { close: redact(n.close, rules) } : {}), children: n.children.map(redactNode) })
  const plan = { ...parsedPlan.plan, items: parsedPlan.plan.items.map(redactNode) }
  const origin = gitConfigValue((await readText($, `${root}/.git/config`)) ?? '', 'remote "origin"', 'url')
  const ownerRepo = ownerRepoOf(origin ?? '')
  d.setLandRoot(ownerRepo ?? '', root)
  const blocked = ownerRepo ? await d.postBlocked(root, ownerRepo) : undefined
  const total = treeCounts(plan)
  const preview = [`plan: ${a.file}${plan.parent !== undefined ? ` under #${plan.parent}` : ''}`, ...treeLines(plan), countsLine(total)]
  // MOD-626: a version 2 file is checked for whether it can be built from; a strict repo files nothing that fails
  let planFails = 0
  if (plan.version === 2) {
    const setting = repoRules(d.cfg())
    const problems = planProblems(plan, d.knownChecks(), () => [])
    preview.push(...planCheckLines(plan, problems, setting))
    if (setting === 'strict') planFails = problems.length
  }
  // MOD-640: a version 2 file files an epic or feature only when approved, and work only under an approved feature or epic
  const records = plan.version === 2 ? await d.approvalRecordsOf(path, src) : undefined
  const apOf = (n: TreeNode): ReturnType<typeof approvalOf> => approvalOf(n, records?.(n))
  const gate = plan.version === 2 ? approvalGates(parsedPlan.plan.items, apOf) : undefined
  const shown = new Map(flatten(plan.items).map(n => [n.at, n]))
  const gateLine = (n: TreeNode, g: string | undefined): string | undefined => (g === 'wait' ? `not filed: "${n.title}" waits for approval` : g === 'changed' ? `"${n.title}" changed since approval: record a Scope change entry on #${n.issue} and ask the owner to approve it again` : undefined)
  if (gate && (a.dryRun || !a.confirm)) for (const n of flatten(plan.items)) preview.push(...[gateLine(n, gate.gates.get(n.at))].filter((l): l is string => l !== undefined))
  if (a.dryRun || !a.confirm) return [...preview, a.dryRun ? 'nothing filed: dry run' : 'nothing filed: call tree_import again with confirm: true once the person says yes', ...(blocked ? [`would be refused: ${blocked}`] : [])].join('\n')
  if (planFails > 0) return [...preview, `tree import: refused: the plan fails its check (${planFails} problem${planFails === 1 ? '' : 's'}); nothing filed`].join('\n')
  if (!ownerRepo) return [...preview, `origin is not a GitHub remote (${(origin ?? '').trim() || 'no url'}); nothing can be filed`].join('\n')
  if (blocked) return `refused: ${blocked}`
  let raw: unknown
  try {
    raw = JSON.parse(src)
  } catch {
    return `tree import: ${path} is not valid JSON`
  }
  const key = planKey((path.split('/').pop() ?? 'plan').replace(/\.json$/, ''), [], plan.parent)
  const folder = `${root}/.delegation/landed`
  const taken = new Set<string>()
  try {
    for (const e of await $.fs.list(folder)) taken.add(e.name)
  } catch {
    // the folder is not there yet
  }
  const def = ((): string => {
    const want = defaultBranchOf((d.cfg().baseRef ?? '').trim())
    return want !== '' && !isSha(want) ? want : 'main'
  })()
  const batch = TREE_BATCH_DEFAULT
  const totalNew = total.fresh
  const lines: string[] = []
  const issues: { number: number; url: string; title: string }[] = []
  let created = 0
  let reused = 0
  let stop: string | undefined
  // MOD-640: whether anything was written to GitHub in this run; the visibility is read once, before the first post
  let wrote = false
  let postSeq = 0
  let visRead: PostVisibility | undefined
  const issueOf = new Map<string, number>()
  const original = new Map(flatten(parsedPlan.plan.items).map(n => [n.at, n]))
  const save = async (): Promise<unknown> => {
    try {
      await $.fs.write(path, `${JSON.stringify(raw, null, 2)}\n`)
      return undefined
    } catch (err) {
      return err
    }
  }
  /** One entry on issue `num`: its url, or a stop line (`refused` is the surviving-word test, which a caller may go past). */
  const postEntry = async (num: number, w: Parameters<typeof entryText>[0]): Promise<{ url: string; first: string } | { stop: string; refused?: boolean }> => {
    if (wrote) await d.pauseOffBudget(1000)
    visRead ??= await d.repoVisibility(root, ownerRepo)
    const r = await d.entryPost(root, ownerRepo, num, visRead, w, `-${++postSeq}`)
    if ('refused' in r) return { stop: r.refused, refused: true }
    if ('text' in r) return { stop: r.gh ?? r.text }
    wrote = true
    if (r.url === undefined) return { stop: `tree import: an entry was posted on #${num} but gh printed no url; nothing more is filed` }
    return { url: r.url, first: r.posted.split('\n')[0] as string }
  }
  const visit = async (n: TreeNode, parentNum: number): Promise<{ closed: boolean } | undefined> => {
    const g = gate?.gates.get(n.at)
    if (g === 'wait' || g === 'changed') {
      const l = gateLine(n, g)
      if (l !== undefined) lines.push(l)
      if (g === 'changed') issueOf.set(n.at, n.issue as number)
      return { closed: false }
    }
    let num = 0
    let wasClosed = false
    let isReused = false
    let file = ''
    if (n.issue !== undefined) {
      const view = await viewIssueForTree(d, root, ownerRepo, n.issue)
      if ('failed' in view) {
        const rl = rateLimited(view.failed)
        stop = rl
          ? `tree import: GitHub rate limit hit reading #${n.issue}; ${rl.kind === 'primary' ? 'resets within the hour' : 'retry in a few minutes'}: run again then`
          : `tree import: could not read #${n.issue} (${n.at}); remove its "issue" from the file if it is gone`
        return undefined
      }
      // an OPEN issue, or a CLOSED one (with or without close: MOD-221), is already filed
      if (view.state === 'OPEN' || view.state === 'CLOSED') {
        num = n.issue
        wasClosed = view.state === 'CLOSED'
        isReused = true
        reused++
        lines.push(`already filed #${num}${wasClosed ? ' (closed)' : ''} ${n.title}`)
      }
    }
    if (!isReused) {
      if (created >= batch) {
        stop = 'batch'
        return undefined
      }
      if (created > 0) await d.pauseOffBudget(1000)
      const name = freeName(slugOf(n.title), taken)
      taken.add(name)
      file = `${folder}/${name}`
      const body = `${redact(landedBody({ ...(n.note !== undefined ? { note: n.note } : {}), paths: n.paths, noScope: true, ...(n.outcome !== undefined ? { outcome: n.outcome } : {}), ...(n.acceptance !== undefined ? { acceptance: n.acceptance } : {}), ...(n.outOfScope !== undefined ? { outOfScope: n.outOfScope } : {}), cards: [], defaultBranch: def }), rules)}plan: ${key}\n`
      try {
        await $.fs.write(file, body)
      } catch (err) {
        stop = `tree import: ${file} not written: ${String(err)}`
        return undefined
      }
      const r = await d.fileOne({ root, ownerRepo, file, body, title: n.title, type: n.type, ...(parentNum > 0 ? { parent: parentNum } : {}) })
      if ('failed' in r) {
        const rl = rateLimited(r.failed)
        if (rl) {
          stop = `filed ${created} of ${totalNew}; GitHub rate limit hit on "${n.title}"; ${rl.kind === 'primary' ? 'resets within the hour' : 'retry in a few minutes'}: run again then`
          return undefined
        }
        lines.push(`not filed: ${n.title}`, `gh said: ${r.failed === '' ? '(nothing on stderr)' : r.failed}`)
        stop = 'failed'
        return undefined
      }
      created++
      wrote = true
      num = r.issue.number
      lines.push(`filed #${num} ${r.issue.url} ${n.title}`)
      issues.push({ ...r.issue, title: n.title })
      setIssueAt(raw, n.idx, num)
      try {
        await $.fs.write(path, `${JSON.stringify(raw, null, 2)}\n`)
      } catch (err) {
        stop = `tree import: #${num} filed but ${path} not updated: ${String(err)}; add "issue": ${num} to ${n.at} before running again`
        return undefined
      }
    }
    issueOf.set(n.at, num)
    const o = original.get(n.at)
    if (gate && o !== undefined && (o.type === 'epic' || o.type === 'feature') && o.approved !== undefined && o.approved.entry === undefined && apOf(o) === 'approved') {
      const a = o.approved
      const lines0 = [`Approval: ${a.sum}`, ...(n.outcome !== undefined ? [`Outcome: ${n.outcome}`] : []), ...(n.acceptance !== undefined && n.acceptance.length > 0 ? ['Acceptance:', ...n.acceptance.map(x => `- ${x.line} [check: ${x.check}]`)] : [])]
      let title = `approved by the owner on ${a.on}`
      let answersUrl: string | undefined
      let url: string | undefined
      let first = ''
      const fail = (why: string): undefined => {
        stop = `tree import: the approval entry was not posted on #${num}: ${why}`
        return undefined
      }
      if (isReused) {
        const got = await d.entryRead(root, ownerRepo, num, 60000)
        if ('fail' in got) return fail(got.fail)
        if (got.read === undefined) return fail("entry: gh's answer has no comments list")
        const earlier = got.read.entries.filter(e => e.kind === 'decision' && /^(scope change )?approved by the owner/.test(e.title.toLowerCase()))
        const same = earlier.find(e => e.approval === a.sum)
        if (same !== undefined) url = same.url
        else if (earlier.length > 0) {
          title = `scope change approved by the owner on ${a.on}`
          answersUrl = [...got.read.entries].reverse().find(e => e.kind === 'scope-change' && e.open)?.url
        }
      }
      if (url === undefined) {
        const r = await postEntry(num, { kind: 'decision', title, ...(answersUrl !== undefined ? { answersUrl } : {}), body: lines0.join('\n') })
        if ('stop' in r) {
          stop = r.stop.startsWith('tree import:') ? r.stop : `tree import: the approval entry was not posted on #${num}: ${r.stop}`
          return undefined
        }
        url = r.url
        first = r.first
      }
      setApprovedEntryAt(raw, n.idx, url)
      const err = await save()
      if (err !== undefined) {
        stop = `tree import: the approval of #${num} was posted at ${url} but ${path} was not updated: ${String(err)}; add "entry": "${url}" to ${n.at}.approved before running again`
        return undefined
      }
      if (first !== '') lines.push(`posted on #${num}: ${first}`)
    }
    let childrenClosed = true
    for (const c of n.children) {
      const r = await visit(c, num)
      if (!r) return undefined
      if (!r.closed) childrenClosed = false
    }
    let closed = wasClosed
    if (n.close !== undefined) {
      if (wasClosed) closed = true
      else if (childrenClosed) {
        const line = await d.closeFiled(root, ownerRepo, num, n.close, file)
        wrote = true
        closed = line.startsWith('closed')
        if (!closed) lines.push(line)
      } else lines.push(`#${num} left open: not every child is closed`)
    }
    return { closed }
  }
  for (const top of plan.items) if (!(await visit(top, plan.parent ?? 0))) break
  // MOD-640: a version 2 file's decisions and open questions go on its top epic, in a run that reaches the end
  if (gate && stop === undefined) {
    const decisions = (plan.decisions ?? []).map((d, i) => ({ d, i })).filter(x => x.d.entry === undefined)
    const questions = (plan.openQuestions ?? []).map((q, i) => ({ q, i })).filter(x => x.q.entry === undefined)
    if (decisions.length + questions.length > 0) {
      const top = plan.items.find(n => n.type === 'epic')
      const target = top !== undefined ? issueOf.get(top.at) : plan.parent
      if (top === undefined && plan.parent === undefined) lines.push('decisions and questions not posted: the plan has no top epic')
      else if (target === undefined) lines.push('decisions and questions not posted: the top epic is not filed')
      else {
        const cut = (t: string): { title: string; whole: boolean } => {
          const one = t.replace(/\s+/g, ' ').trim()
          return one.length <= 120 && one === t ? { title: one, whole: false } : { title: one.length <= 120 ? one : `${one.slice(0, 119)}…`, whole: true }
        }
        const items: { list: 'decisions' | 'open_questions'; i: number; label: string; w: Parameters<typeof entryText>[0] }[] = [
          ...decisions.map(({ d, i }) => {
            const t = cut(d.text)
            return { list: 'decisions' as const, i, label: 'decision', w: { kind: 'decision' as const, title: t.title, body: t.whole ? `${d.text}\n\n${d.why}` : d.why } }
          }),
          ...questions.map(({ q, i }) => {
            const t = cut(q.text)
            return { list: 'open_questions' as const, i, label: 'question', w: { kind: 'question' as const, title: t.title, ...(q.blocks ? { blocks: true } : {}), ...(t.whole ? { body: q.text } : {}) } }
          }),
        ]
        for (const it of items) {
          const r = await postEntry(target, it.w)
          if ('stop' in r) {
            if (r.refused === true) {
              lines.push(`${it.label} ${it.i + 1} not posted: ${r.stop}`)
              continue
            }
            stop = r.stop.startsWith('tree import:') ? r.stop : `tree import: the ${it.label} ${it.i + 1} entry was not posted on #${target}: ${r.stop}`
            break
          }
          setListEntryAt(raw, it.list, it.i, r.url)
          const err = await save()
          if (err !== undefined) {
            stop = `tree import: the ${it.label} ${it.i + 1} was posted at ${r.url} but ${path} was not updated: ${String(err)}; add "entry": "${r.url}" to ${it.list}[${it.i}] before running again`
            break
          }
          lines.push(`posted on #${target}: ${r.first}`)
        }
      }
    }
  }
  const projectLines: string[] = []
  for (const i of issues) for (const l of await d.addToProject(root, i.url)) projectLines.push(l.startsWith('added') ? l : `${i.title}: ${l}`)
  const failures = projectLines.filter(l => !l.startsWith('added'))
  const project = [...(projectLines.length > 0 && failures.length === 0 ? [projectLines[0] as string] : []), ...failures]
  if (stop === 'batch') return [...preview, ...lines, ...project, `filed ${created} of ${totalNew}; run again to continue`].join('\n')
  if (stop !== undefined) return [...preview, ...lines, ...project, ...(stop === 'failed' ? [] : [stop])].join('\n')
  return [...preview, ...lines, ...project, `tree import: done; filed ${created}, already filed ${reused}${gate !== undefined && gate.waiting > 0 ? `, waiting for approval ${gate.waiting}` : ''}`].join('\n')
}
