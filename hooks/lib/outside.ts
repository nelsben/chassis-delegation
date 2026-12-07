// MOD-525: the code that lists the folders outside the repo before and after a run. The three functions that need helpers
// which stay in hooks/register.ts (they read or write that file's own state) take them as one parameter, `d`. Each function
// takes the engine interface as a parameter and passes it on; none stores it and this file holds no module state, so it
// imports nothing from hooks/register.ts.
import { storeGet, readText, exists, now, debug, isEnoent } from './hosthelp'
import { K } from './regconst'
import type { Host } from './regtypes'
import { OUTSIDE_WALK_CEILING, outsideRoots, outsideFilePath, isOutsideFile, isAbsolute, type OutsideInput, type RootListing } from './norepo'
import { briefContract } from './verify-native'

/** The helpers of hooks/register.ts that the listing code calls and that must stay there (they read or write its own state). */
export type OutsideDeps = {
  cardRepo: ($: Host, repo?: string) => Promise<string>
  sessionRootOf: ($: Host) => Promise<string>
  storeSet: ($: Host, key: string, value: unknown) => Promise<void>
}

/** A root with more files than this is not listed in the store (MOD-85: it gets a watermark, a time, instead). */
export const OUTSIDE_MAX_ENTRIES = 10000

/**
 * One root as a before-and-after listing: every file under it as (relative path, size, mtime), folders
 * walked and links not followed. A root that is not there yet lists as empty; a root that is a file is
 * itself the one entry (path ''); a root that cannot be read says why. MOD-85: a root past
 * OUTSIDE_MAX_ENTRIES files is recorded as a watermark ({ root, since, files }) and its files are not stored.
 * With `since` (the hand-back walk of a watermark root) the walk has no 10000 cap but a ceiling of
 * OUTSIDE_WALK_CEILING entries, and keeps only the files and folders modified after `since`.
 * MOD-375 (#514): with `full` (no `since`) every file is kept, up to the same ceiling, and the root is never a watermark: a root listed in full at dispatch is listed in full at hand-back.
 */
export async function listRoot($: Host, root: string, since?: number, full?: boolean): Promise<RootListing> {
  const started = await now($)
  let kind: string
  let st: { size: number; mtimeMs: number }
  try {
    const got = await $.fs.stat(root)
    kind = got.kind
    st = got
  } catch (err) {
    return isEnoent(err) ? { root, entries: [] } : { root, error: String(err).slice(0, 160) }
  }
  if (kind === 'file') return { root, entries: [{ path: '', size: st.size, mtimeMs: st.mtimeMs }] }
  if (kind !== 'dir') return { root, error: `${root} is neither a folder nor a file` }
  const entries: { path: string; size: number; mtimeMs: number }[] = []
  const dirs: { path: string; mtimeMs: number }[] = []
  let seen = 0
  let files = 0
  if (since !== undefined && st.mtimeMs > since) dirs.push({ path: '', mtimeMs: st.mtimeMs })
  const walk = async (dir: string, rel: string): Promise<string | undefined> => {
    let listed: { name: string; kind: string; size: number; mtimeMs: number; isLink: boolean }[]
    try {
      listed = await $.fs.list(dir)
    } catch (err) {
      return String(err).slice(0, 160)
    }
    for (const e of listed) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`
      if (++seen > OUTSIDE_WALK_CEILING) return `more than ${OUTSIDE_WALK_CEILING} entries`
      if (e.kind === 'dir' && !e.isLink) {
        if (since !== undefined && e.mtimeMs > since) dirs.push({ path, mtimeMs: e.mtimeMs })
        const why = await walk(`${dir}/${e.name}`, path)
        if (why !== undefined) return why
      } else if (since !== undefined) {
        if (e.mtimeMs > since) entries.push({ path, size: e.size, mtimeMs: e.mtimeMs })
      } else if (full || entries.length <= OUTSIDE_MAX_ENTRIES) entries.push({ path, size: e.size, mtimeMs: e.mtimeMs })
      else files += 1
    }
    return undefined
  }
  const why = await walk(root, '')
  if (why !== undefined) return { root, error: why }
  if (since !== undefined) return { root, entries, dirs }
  return !full && entries.length > OUTSIDE_MAX_ENTRIES ? { root, since: started, files: entries.length + files } : { root, entries }
}

/** MOD-233: the listing kept inline in the store (when its file could not be written) holds at most this many entries per root. */
export const OUTSIDE_INLINE_MAX = 200
export const capListing = (l: RootListing): RootListing => ('entries' in l && l.entries.length > OUTSIDE_INLINE_MAX ? { ...l, entries: l.entries.slice(0, OUTSIDE_INLINE_MAX), truncated: true } : l)

/**
 * The listings /dispatch took of a task's absolute roots, with a way to list them again; undefined when none were taken.
 * MOD-186: the listing is read from the file the store record names; a record that still carries `roots` inline
 * (an older version) is read as before. A file that is gone or unreadable leaves every watched root with a listing
 * error, so the scope claim is unchecked and names the file.
 */
export async function outsideFor($: Host, d: OutsideDeps, task: string | undefined, repo?: string, watched: readonly string[] = []): Promise<OutsideInput | undefined> {
  if (!task) return undefined
  // MOD-97 (#164): the listing is the card's repo's: another repo's task of the same id never lends it one
  // MOD-117 (#185): and a same-id card of another repo the session started in never lends one either
  const saved = await storeGet<{ roots?: RootListing[]; file?: string }>($, K.outside(task, await d.cardRepo($, repo)))
  const list = (root: string, since?: number, full?: boolean) => listRoot($, root, since, full)
  if (Array.isArray(saved?.roots)) return { before: saved.roots, list }
  if (typeof saved?.file !== 'string') return undefined
  const file = saved.file
  const unread = (why: string): OutsideInput => ({ before: (watched.length > 0 ? watched : [file]).map(root => ({ root, error: `the listing file ${file} ${why}` })), list })
  const text = await readText($, file)
  if (text === undefined) return unread('is missing or unreadable')
  try {
    const parsed = JSON.parse(text) as unknown
    return Array.isArray(parsed) ? { before: parsed as RootListing[], list } : unread('does not hold a listing')
  } catch {
    return unread('does not hold a listing')
  }
}

/**
 * MOD-186: drops a listing file the mod wrote. `$.fs` has no delete, so the file is emptied (a few bytes stay on disk);
 * only a file directly under the session's `.delegation/outside/` folder is touched. A failure is a debug line, never a stop.
 */
export async function dropOutsideFile($: Host, d: OutsideDeps, file: unknown): Promise<void> {
  if (typeof file !== 'string') return
  try {
    const root = await d.sessionRootOf($)
    if (!isOutsideFile(root, file) || !(await exists($, file))) return
    await $.fs.write(file, '')
  } catch (err) {
    debug($, `outside listing file ${file} not removed: ${String(err)}`)
  }
}

/** The system temp dir (TMPDIR), or '' when the environment has none. */
export async function tmpDirOf($: Host): Promise<string> {
  try {
    return (await $.env.get('TMPDIR')) ?? ''
  } catch {
    return ''
  }
}

/**
 * At /dispatch: lists every absolute scope and forbid root of the brief and stores the listings for the
 * verifier to compare. A brief that was reused keeps the listing it has, so the delta stays cumulative
 * across attempts. Returns what to say about it, or undefined when the brief names no outside root.
 */
export async function recordOutside($: Host, d: OutsideDeps, task: string, briefPath: string, reused: boolean, repo?: string): Promise<string | undefined> {
  const text = await readText($, briefPath)
  const contract = text !== undefined ? briefContract(text) : undefined
  if (!contract || !contract.ok) return undefined
  const roots = outsideRoots(contract.scope.filter(isAbsolute), contract.forbid.filter(isAbsolute))
  const key = K.outside(task, await d.cardRepo($, repo))
  // MOD-97 (#164): a brief that names no outside root leaves no listing behind for its verifier to read
  if (roots.length === 0) {
    const had = await storeGet<{ file?: string }>($, key)
    if (had != null) {
      await dropOutsideFile($, d, had.file)
      try {
        await $.store.delete(key)
      } catch (err) {
        debug($, `store.delete ${key} failed: ${String(err)}`)
      }
    }
    return undefined
  }
  if (reused && (await storeGet<unknown>($, key)) != null) return `outside: the listing of ${roots.join(', ')} taken at the first dispatch stands`
  const listed: RootListing[] = []
  for (const root of roots) listed.push(await listRoot($, root))
  const files = listed.reduce((n, l) => n + ('entries' in l ? l.entries.length : 0), 0)
  // MOD-186: the listing is a file under the session's .delegation/outside/, so the store holds a pointer only
  const sessionDir = await d.sessionRootOf($)
  const file = sessionDir !== '' ? outsideFilePath(sessionDir, key.slice(K.outside('').length)) : undefined
  let wrote = false
  if (file !== undefined) {
    try {
      await $.fs.write(file, JSON.stringify(listed))
      wrote = true
    } catch (err) {
      debug($, `outside listing file ${file} not written, the listing stays in the store: ${String(err)}`)
    }
  }
  await d.storeSet($, key, wrote && file !== undefined ? { at: await now($), briefPath, file, files } : { at: await now($), briefPath, roots: listed.map(capListing) })
  const bad = listed.filter((l): l is { root: string; error: string } => 'error' in l)
  const marks = listed.filter((l): l is { root: string; since: number; files: number } => 'since' in l)
  return `outside: listed ${roots.join(', ')} before the run (${files} file${files === 1 ? '' : 's'})${bad.length > 0 ? `; ${bad.map(b => `${b.root} could not be listed: ${b.error}`).join('; ')}, so scope will be unchecked there` : ''}${marks.map(m => `; ${m.root} holds more than ${OUTSIDE_MAX_ENTRIES} files, so changes there will be found by modification time`).join('')}`
}
