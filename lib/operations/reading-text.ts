import type { ReadFailure } from '../ops/read'

// What a page says of a reading that did not work. `line` is for one block; `page` for the
// main reading of a page. `name` is the thing read: "Pipelines", "Host state".

export type ReadingText = { tone: 'empty' | 'warning' | 'error'; title: string; description: string | null; permissions: readonly string[]; again: boolean }

const wait = (seconds: number | null) => seconds === null ? 'Wait a minute' : `Wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`
const WRONG = 'Nothing is shown, because it may be wrong.'

export function lineText(name: string, failure: ReadFailure): ReadingText {
  switch (failure.state) {
    case 'not_served': return { tone: 'empty', title: 'Not on this backend yet.', description: `${name}.`, permissions: [], again: false }
    case 'no_permission': return { tone: 'warning', title: `You can’t read ${name}`, description: null, permissions: failure.permissions, again: false }
    case 'malformed': return { tone: 'error', title: 'The answer could not be read.', description: `${name}. ${WRONG}`, permissions: [], again: true }
    case 'rate_limited': return { tone: 'warning', title: `${wait(failure.retryAfter)}.`, description: `${name}.`, permissions: [], again: true }
    // These routes name no object and no parameter that a person wrote.
    case 'not_found': case 'invalid': case 'unavailable': return { tone: 'error', title: `${name} could not be read`, description: null, permissions: [], again: true }
  }
}

export function pageText(name: string, failure: ReadFailure): ReadingText {
  const line = lineText(name, failure)
  switch (failure.state) {
    case 'not_served': return { ...line, title: 'Not on this backend yet', description: 'This backend does not serve this page.' }
    case 'no_permission': return { ...line, title: 'You can’t open this page', description: 'Ask the owner for this permission.' }
    case 'malformed': return { ...line, title: 'The answer could not be read', description: WRONG }
    case 'rate_limited': return { ...line, title: wait(failure.retryAfter), description: 'The backend asked for a pause.' }
    default: return { ...line, description: 'The backend could not answer.' }
  }
}

// How long until the page reads again by itself, in seconds. Null: only the person does it.
export const readsAgainIn = (failure: ReadFailure): number | null => failure.state === 'rate_limited' ? failure.retryAfter ?? 60 : null
