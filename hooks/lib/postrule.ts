// MOD-636: nothing is filed on a public repo while the redaction list is empty. Pure: the caller reads the visibility.

export type PostVisibility = 'public' | 'private' | 'unknown'

export const REDACT_ASK = '/delegation config redact <words> (the product, customer, employer and repo names you must never publish)'

/** The refusal text (no prefix), or undefined when the repo is private or the list holds a word. */
export function postRefusal(repo: string, visibility: PostVisibility, words: number): string | undefined {
  if (visibility === 'private' || words > 0) return undefined
  return visibility === 'public'
    ? `${repo} is public and your redaction list is empty; nothing is posted there until it is set: ${REDACT_ASK}`
    : `${repo}'s visibility could not be read, so it is treated as public, and your redaction list is empty; nothing is posted there until it is set: ${REDACT_ASK}`
}
