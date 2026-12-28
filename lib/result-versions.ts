import { whenWords, type When, type WhenWords } from './when'

// A list with every version of the results has old ones, and the backend is the only one that knows which: it answers
// the versions in force to the same question with `latestOnly`. Nothing here works it out from the rows.

/** `not_read`: the versions in force were not read, so nobody can tell. */
export type ResultVersion = 'in_force' | 'old' | 'not_read'

/** `inForce`: the ids of the versions in force, or null when they were not read. */
export const versionOf = (eventId: string, inForce: ReadonlySet<string> | null): ResultVersion =>
  inForce === null ? 'not_read' : inForce.has(eventId) ? 'in_force' : 'old'

export const VERSION_WORDS: Record<ResultVersion, string | null> = { in_force: null, old: 'old version', not_read: 'version in force not read' }

/** When the result is, as this version has it. Only of the one in force can it be said that its figure is missing. */
export const resultWhen = (when: When, version: ResultVersion): WhenWords =>
  whenWords(version !== 'in_force' && when.state === 'due' ? { ...when, state: 'out' } : when, 'results')
