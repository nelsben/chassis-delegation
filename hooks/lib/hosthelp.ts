// MOD-524: the small fail-open helpers that wrap one engine call each and never throw. Each takes the engine interface as a
// parameter and passes it on; none stores it and none holds module state, so this file imports nothing from hooks/register.ts.
import { PLUGIN } from './regconst'
import type { Host, RunOut } from './regtypes'

/** Appends a user-role row the brain reads; refused, the row goes to the transcript log and a toast. */
export async function appendRow($: Host, row: string) {
  try {
    await $.session.append({ message: { type: 'user', content: [{ type: 'text', text: row }] } })
  } catch (err) {
    // The model does not read a log line: the toast tells the person to look.
    debug($, `row not appended: ${String(err)}`)
    $.ui.log(row)
    $.ui.toast(row.split('\n')[0] ?? row)
  }
}

/** sha-256 of `bytes`, hex, by the environment's crypto.subtle; undefined when it cannot be taken. */
export async function sha256Hex(bytes: Uint8Array): Promise<string | undefined> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return undefined
  }
}

/** MOD-73: HOME, where the user options file lives; '' when the environment does not say. */
export async function homeDir($: Host): Promise<string> {
  try {
    return (await $.env.get('HOME')) ?? ''
  } catch {
    return ''
  }
}

/** The scrub rules of this session: the repo folder and origin, the git user (read from the git config files, which the allowlist need not run), the /config list. */
export async function homeOf($: Host): Promise<string> {
  try {
    return (await $.env.get('HOME')) ?? ''
  } catch {
    return ''
  }
}

export function debug($: Host, text: string) {
  try {
    $.ui.log(`${PLUGIN}: ${text}`, { to: 'debug' })
  } catch {
    // nothing to do
  }
}

export function logDebug($: Host, text: string) {
  try {
    $.ui.log(text, { to: 'debug' })
  } catch {
    // nothing to do
  }
}

export async function storeGet<T>($: Host, key: string): Promise<T | undefined> {
  try {
    return (await $.store.get(key)) as T | undefined
  } catch {
    return undefined
  }
}

export const hhmm = (ms: number): string => {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export async function readText($: Host, path: string): Promise<string | undefined> {
  try {
    return await $.fs.read(path)
  } catch {
    return undefined
  }
}

export async function exists($: Host, path: string): Promise<boolean> {
  try {
    return await $.fs.exists(path)
  } catch {
    return false
  }
}

export async function now($: Host): Promise<number> {
  try {
    return await $.clock.now()
  } catch {
    return Date.now()
  }
}

export const okOut = (r: RunOut): string | undefined => (r.ok && r.exitCode === 0 ? r.stdout : undefined)

export const isEnoent = (err: unknown): boolean => /ENOENT/.test(String(err))
