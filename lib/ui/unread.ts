import type { IconName } from '@/components/ui/Icon'
import type { ReadFailure } from '../ops/read'

// What the screen says of a reading that did not work: one table for the whole page, for a
// block of it and for a line above content that is still useful.

export type UnreadForm = 'page' | 'block' | 'line'
export type UnreadText = {
  tone: 'empty' | 'warning' | 'error'; label: string; icon?: IconName; title: string; description: string | null; permissions: readonly string[]
  // What the person can do about it. `clear` needs the address without the filters.
  action: 'again' | 'home' | 'clear' | null
}

/** Null when the backend did not say how long. */
export const waitText = (seconds: number | null, waiting: boolean): string =>
  !waiting ? 'You can try again' : seconds === null ? 'Wait a minute' : `Wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`

/** How long until the backend takes another request, in seconds. 0: nothing to wait for. */
export const waitOf = (reading: { state: 'ok' } | ReadFailure): number => reading.state === 'rate_limited' ? reading.retryAfter ?? 60 : 0

/** The waits of a page, without what was read. */
export const waitsOf = (readings: readonly ({ state: 'ok' } | ReadFailure | null)[]): number[] => readings.map(reading => reading ? waitOf(reading) : 0).filter(seconds => seconds > 0)

type Words = {
  /** What was being read, as in "Map health". */
  name: string
  /** The wait after too many requests is not over. */
  waiting: boolean
  /** The reading was asked for with filters, and there is an address without them. */
  filtered?: boolean
}

export function unreadText(reading: ReadFailure, form: UnreadForm, { name, waiting, filtered = false }: Words): UnreadText {
  const page = form === 'page', line = form === 'line'
  // A line is a sentence, and says which part of the page it is about.
  const text = { permissions: [], description: null, action: page ? 'home' : null } as const
  switch (reading.state) {
    case 'no_permission': return { ...text, tone: 'warning', icon: 'lock', label: 'No permission', title: page ? 'You can’t open this page' : `You can’t read ${name.replace(/^The /, 'the ')}${line ? '.' : ''}`, description: line ? null : 'Ask the owner for this permission.', permissions: reading.permissions }
    case 'not_served': return { ...text, tone: 'empty', icon: 'minus', label: 'Not available', title: `Not on this backend yet${line ? '.' : ''}`, description: page ? 'This backend does not serve this page.' : line ? `${name}.` : null }
    case 'not_found': return { ...text, tone: 'empty', icon: 'minus', label: 'Not found', title: `${name} not found${line ? '.' : ''}` }
    case 'rate_limited': return { ...text, tone: 'warning', icon: 'wait', label: 'Too many requests', action: 'again',
      ...(line ? { title: `${name} could not be read.`, description: `${waitText(reading.retryAfter, waiting)}.` } : { title: waitText(reading.retryAfter, waiting) }) }
    case 'malformed': return { ...text, tone: 'error', label: 'Unreadable', title: `The answer could not be read${line ? '.' : ''}`, description: `${line ? `${name}. ` : ''}Nothing is shown, because it may be wrong.`, action: 'again' }
    case 'invalid': return filtered
      ? { ...text, tone: 'warning', label: 'Not valid', title: `These filters can’t be used${line ? '.' : ''}`, description: reading.message, action: 'clear' }
      : { ...text, tone: 'error', label: 'Refused', title: `${name} could not be read${line ? '.' : ''}`, description: 'The backend refused what was asked.' }
    // To ask again would say the same.
    case 'unavailable': return reading.listing ? { ...text, tone: 'warning', label: 'Not known', title: `The registry does not say what this listing is${line ? '.' : ''}`, description: line ? `${name} could not be read.` : null } : { ...text, tone: 'error', label: 'Unavailable', title: `${name} could not be read${line ? '.' : ''}`, description: line ? null : 'The backend could not answer.', action: 'again' }
  }
}
