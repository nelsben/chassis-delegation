// MOD-606: the code of `/delegation debrief post`: postCore, with the two helpers only it calls (findFindings, proposalsOf).
// The helpers that stay in hooks/register.ts (they read or write that file's own state, or are shared with other code)
// come in as one parameter, `d`, built there bound to the engine interface for each call; `d.cfg()` reads the live config
// (it is reassigned during a session, so it is never copied). Each function takes the engine interface as a parameter and
// passes it on; none stores it and this file holds no module state, so it imports nothing from hooks/register.ts. Commands
// run through `d.run`, so every argv still passes the refusal check in register.ts.
import { storeGet, readText, homeOf } from './hosthelp'
import { K } from './regconst'
import type { Host, Config, RunOut, NotesRecord, DebriefRecord } from './regtypes'
import { resolveFindings, notFoundLine } from './debriefdir'
import { findingsPathOf, proposalsLines, scrubbedFindings } from './cleanstop'
import { AUTO_POST_CAP, capLine, coveredBy, issueNumberOf, parsePostArg, REDACT_EMPTY, renderPost, survivingWord, type IssueRow, type PostFinding } from './findings'
import type { RedactRules } from './redact'
import { MOD_VERSION } from './version'

/** The helpers of hooks/register.ts that the posting code calls and that must stay there; each is already bound to the engine interface. */
export type PostDeps = {
  run: (argv: string[], init?: { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number }) => Promise<RunOut>
  loadRepoConfig: () => Promise<void>
  redactRules: () => Promise<RedactRules>
  sessionIdOf: () => Promise<string>
  recordDebrief: (sid: string, home: string) => Promise<string | undefined>
  namesIn: (folder: string, ext: string) => Promise<string[]>
  harnessMine: (folder: string, names: readonly string[], sid: string, home: string) => Promise<string[]>
  /** The live config, read at the moment of the call. */
  cfg: () => Config
}

/**
 * MOD-31: the one path that posts. `path` names the findings file (default: the latest); `auto` is the
 * post-right-after-the-scrub form (all, at most AUTO_POST_CAP created, no proposals repeated);
 * `countOnly` (with an empty argument) only fills `info.newCount`: the findings that are new.
 */
export async function postCore($: Host, d: PostDeps, argText: string, opts: { path?: string; auto?: boolean; countOnly?: boolean }, info: { newCount: number }): Promise<string> {
  await d.loadRepoConfig()
  const repo = d.cfg().issueRepo
  if (repo === '') return 'debrief post: issueRepo is empty, so posting is off (the repo file says "", or the mod\'s manifest names no repository). Set issueRepo (owner/name) in .chassis-delegation.json to turn it on; nothing was posted.'
  const arg = argText.trim()
  // MOD-18: nothing is filed while the person's own redact list is empty; the read-only form still shows the drafts, with the warning on top
  if (arg !== '' && d.cfg().redact.length === 0) return `debrief post refused, nothing posted: ${REDACT_EMPTY}`
  const root = (await $.session.root()).replace(/\/+$/, '')
  let path: string
  if (opts.path !== undefined) path = opts.path
  else {
    const found = await findFindings($, d, root)
    if ('looked' in found) return notFoundLine('post', found.looked)
    path = found.path
  }
  // the body files for gh stay where the allowlist lets them be read (<root>/.delegation/debriefs), unless the auto path names its own folder
  const folder = opts.path !== undefined ? path.replace(/\/[^/]*$/, '') : `${root}/.delegation/debriefs`
  const name = path.slice(path.lastIndexOf('/') + 1)
  const text = await readText($, path)
  let parsed: Record<string, unknown> = {}
  try {
    const j: unknown = text === undefined ? undefined : JSON.parse(text)
    if (j !== null && typeof j === 'object' && !Array.isArray(j)) parsed = j as Record<string, unknown>
  } catch {
    // reported below
  }
  const rawList = (Array.isArray(parsed.findings) ? parsed.findings : []).filter((r): r is Record<string, unknown> => r !== null && typeof r === 'object' && typeof (r as Record<string, unknown>).title === 'string' && ((r as Record<string, unknown>).title as string).trim() !== '')
  // MOD-10: the findings about the host are never listed or filed; the count is all post says of them
  const setAside = Array.isArray(parsed.host_findings) ? parsed.host_findings.length : 0
  const asideLine = setAside > 0 ? `${setAside} host_findings set aside (never posted)` : ''
  // MOD-18: the agent's own proposals, from the debrief this findings file was cut from; shown, never posted
  const proposals = await proposalsOf($, parsed.debrief)
  const underFindings = proposals.length > 0 && !opts.auto && !opts.countOnly ? ['', ...proposals] : []
  if (rawList.length === 0) return [`debrief post: ${path} holds no findings`, ...(asideLine ? [asideLine] : []), ...underFindings].join('\n')
  const rules = await d.redactRules()
  // scrubbed again, now: what the file says is not trusted to be clean
  const scrubbed = scrubbedFindings(JSON.stringify({ mod_findings: rawList }), rules) ?? []
  const findings: PostFinding[] = scrubbed.map((f, i) => {
    const raw = rawList[i] ?? {}
    return { ...f, ...(typeof raw.issue === 'number' ? { issue: raw.issue } : {}), ...(typeof raw.commentedOn === 'number' ? { commentedOn: raw.commentedOn } : {}) }
  })
  let issues: IssueRow[] = []
  let trackerWhy = ''
  const listed = await d.run(['gh', 'issue', 'list', '--repo', repo, '--state', 'all', '--limit', '200', '--json', 'number,title,body'])
  if (!listed.ok || listed.exitCode !== 0) trackerWhy = listed.ok ? `gh exited ${listed.exitCode}: ${listed.stderr.trim().slice(0, 200)}` : listed.why
  else {
    try {
      const j: unknown = JSON.parse(listed.stdout)
      if (!Array.isArray(j)) throw new Error('not a list')
      issues = j.filter((r): r is IssueRow => r !== null && typeof r === 'object' && typeof r.number === 'number').map(r => ({ number: r.number, title: String(r.title ?? ''), body: String(r.body ?? '') }))
    } catch (err) {
      trackerWhy = `could not read the issue list: ${String(err).slice(0, 100)}`
    }
  }
  const statusOf = (f: PostFinding): string => (f.issue !== undefined ? `posted as #${f.issue}` : trackerWhy !== '' ? `unchecked (${trackerWhy})` : (() => { const k = coveredBy(f, issues); return k === undefined ? 'new' : `covered by #${k}` })())
  info.newCount = findings.filter(f => f.issue === undefined && (trackerWhy !== '' || coveredBy(f, issues) === undefined)).length
  if (opts.countOnly) return ''
  if (arg === '') {
    const out = [...(d.cfg().redact.length === 0 ? [`warning: ${REDACT_EMPTY}`] : []), `debrief post: ${path} -> ${repo}${d.cfg().issueRepoOwn ? " (the mod's own tracker)" : ''} (nothing is posted by this form; /delegation debrief post all|1,3 posts)`, ...(asideLine ? [asideLine] : [])]
    findings.forEach((f, i) => {
      const { title, body } = renderPost(f, MOD_VERSION)
      out.push('', `[${i + 1}] ${statusOf(f)}`, `title: ${title}`, '', body.trimEnd(), '------')
    })
    return [...out, ...underFindings].join('\n')
  }
  const want = parsePostArg(arg, findings.length)
  if ('error' in want) return `debrief post: ${want.error}`
  if (trackerWhy !== '') return `debrief post: could not check ${repo} for a finding already covered (${trackerWhy}); nothing posted`
  const out: string[] = []
  const post: Record<string, unknown>[] = rawList.map(r => ({ ...r }))
  const base = name.replace(/\.findings\.json$/, '')
  let created = 0
  let held = 0
  for (const n of want.nums) {
    const f = findings[n - 1] as PostFinding
    if (f.issue !== undefined) {
      out.push(`[${n}] skipped: already posted as #${f.issue}`)
      continue
    }
    const k = coveredBy(f, issues)
    if (k !== undefined && want.all) {
      out.push(`[${n}] skipped: covered by #${k} (name it, /delegation debrief post ${n}, to add it as a comment)`)
      continue
    }
    // MOD-31: auto stops at the cap; the rest stay drafts
    if (opts.auto && k === undefined && created >= AUTO_POST_CAP) {
      held++
      continue
    }
    const { title, body } = renderPost(f, MOD_VERSION)
    const left = survivingWord(`${title}\n${body}`, d.cfg().redact)
    if (left !== undefined) {
      out.push(`[${n}] refused: "${left}" from the redact list survives in "${f.title}"; nothing posted for it`)
      continue
    }
    const file = `${folder}/${base}.post-${n}.md`
    await $.fs.write(file, body)
    if (k !== undefined) {
      const r = await d.run(['gh', 'issue', 'comment', String(k), '--repo', repo, '--body-file', file])
      if (!r.ok || r.exitCode !== 0) {
        out.push(`[${n}] not commented on #${k}: ${r.ok ? r.stderr.trim().slice(0, 200) || `gh exited ${r.exitCode}` : r.why}`)
        continue
      }
      ;(post[n - 1] as Record<string, unknown>).commentedOn = k
      out.push(`[${n}] commented on #${k} ${r.stdout.trim()}`.trimEnd())
      continue
    }
    const r = await d.run(['gh', 'issue', 'create', '--repo', repo, '--title', title, '--body-file', file])
    if (!r.ok || r.exitCode !== 0) {
      out.push(`[${n}] not posted: ${r.ok ? r.stderr.trim().slice(0, 200) || `gh exited ${r.exitCode}` : r.why}`)
      continue
    }
    created++
    const num = issueNumberOf(r.stdout)
    if (num !== undefined) (post[n - 1] as Record<string, unknown>).issue = num
    out.push(num !== undefined ? `#${num} ${r.stdout.trim().split('\n').pop()}` : `[${n}] posted: ${r.stdout.trim()} (no issue number found to record)`)
  }
  if (held > 0) out.push(capLine(held))
  if (asideLine && !opts.auto) out.push(asideLine)
  try {
    await $.fs.write(path, JSON.stringify({ ...parsed, findings: post }, null, 2) + '\n')
  } catch (err) {
    out.push(`could not record the issue numbers in ${path}: ${String(err).slice(0, 100)}`)
  }
  return [...out, ...underFindings].join('\n')
}

/** MOD-80: the findings file the by-hand doors read (see resolveFindings): the record's, the repo folder's newest, this session's newest in the harness folder. */
export async function findFindings($: Host, d: PostDeps, root: string): Promise<{ path: string } | { looked: string[] }> {
  const home = (await homeOf($)).replace(/\/+$/, '')
  const sid = await d.sessionIdOf()
  const repoFolder = `${root}/.delegation/debriefs`
  const harnessFolder = `${home}/.claude/harness/debriefs`
  const recd = await d.recordDebrief(sid, home)
  let recordFindings: string | undefined
  // MOD-137: a note ingested after the session's last debrief is the latest findings
  const ing = sid ? await storeGet<NotesRecord>($, K.notes(sid)) : undefined
  const lastDebrief = sid ? (await storeGet<DebriefRecord>($, K.debrief(sid)))?.lastAt : undefined
  if (ing?.path !== undefined && (lastDebrief === undefined || ing.at >= lastDebrief) && (await readText($, ing.path)) !== undefined) return { path: ing.path }
  if (recd !== undefined) {
    const f = findingsPathOf(recd)
    if ((await readText($, f)) !== undefined) recordFindings = f
  }
  const repoNames = await d.namesIn(repoFolder, '.findings.json')
  const harnessNames = repoNames.length > 0 || recordFindings !== undefined ? [] : await d.namesIn(harnessFolder, '.findings.json')
  return resolveFindings({ repoFolder, harnessFolder, recordFindings, repoNames, harnessMine: await d.harnessMine(harnessFolder, harnessNames, sid, home) })
}

/** MOD-18: the agent's own proposals out of the debrief file a findings file names (a leading ~/ is the home folder); [] when there is none to read. */
export async function proposalsOf($: Host, debriefPath: unknown): Promise<string[]> {
  if (typeof debriefPath !== 'string' || debriefPath.trim() === '') return []
  const home = (await homeOf($)).replace(/\/+$/, '')
  const path = debriefPath.startsWith('~/') ? `${home}${debriefPath.slice(1)}` : debriefPath
  const text = await readText($, path)
  return text === undefined ? [] : proposalsLines(text)
}
