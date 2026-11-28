// MOD-426: the verdict text diet. Pure: the spawn block is kept once in the store, and long lines are listed short and capped.

/** Where the reviewer's spawn block was, in a stored verdict text. */
export const SPAWN_SLOT = '[[spawn-block v=1]]'
/** What the slot reads once the block is dropped (its reviewer has started). */
export const SPAWN_GONE = 'spawn block: not kept (its reviewer has started)'

/** text with the first copy of spawnText replaced by SPAWN_SLOT; unchanged when there is nothing to pack, no copy, or a slot already. */
export function packSpawn(text: string, spawnText: string | undefined): string {
  if (!spawnText || text.includes(SPAWN_SLOT)) return text
  const at = text.indexOf(spawnText)
  if (at < 0) return text
  return text.slice(0, at) + SPAWN_SLOT + text.slice(at + spawnText.length)
}

/** The inverse, for the first SPAWN_SLOT only. held undefined: unchanged; held '': SPAWN_GONE; else held. */
export function unpackSpawn(text: string, held: string | undefined): string {
  if (held === undefined) return text
  const at = text.indexOf(SPAWN_SLOT)
  if (at < 0) return text
  return text.slice(0, at) + (held === '' ? SPAWN_GONE : held) + text.slice(at + SPAWN_SLOT.length)
}

/** Both texts packed; verdictSpawn only when at least one changed. A text that already holds the slot packs neither. */
export function packVerdict(full: string, line: string, spawnText: string | undefined): { verdictBlock: string; verdictLine: string; verdictSpawn?: string } {
  if (!spawnText || full.includes(SPAWN_SLOT) || line.includes(SPAWN_SLOT)) return { verdictBlock: full, verdictLine: line }
  const verdictBlock = packSpawn(full, spawnText)
  const verdictLine = packSpawn(line, spawnText)
  if (verdictBlock === full && verdictLine === line) return { verdictBlock, verdictLine }
  return { verdictBlock, verdictLine, verdictSpawn: spawnText }
}

export const LIST_MAX = 20
export const LINE_MAX = 2000

/** Up to max items joined by ', '; more: the first max, then ' (+N more)'. */
export function listed(items: readonly string[], max: number = LIST_MAX): string {
  if (items.length <= max) return items.join(', ')
  return `${items.slice(0, max).join(', ')} (+${items.length - max} more)`
}

function capOne(line: string, max: number): string {
  if (line.length <= max) return line
  let cut = max
  const head = line.slice(0, max)
  const at = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '))
  if (at >= Math.floor(max / 2)) cut = at
  return `${line.slice(0, cut)} … (+${line.length - cut} characters cut)`
}

/** A line of at most max characters is unchanged; a longer one is cut at a list boundary with a count. Capped line by line. */
export function capLine(line: string, max: number = LINE_MAX): string {
  if (line.length <= max && !line.includes('\n')) return line
  return line.split('\n').map(l => capOne(l, max)).join('\n')
}
