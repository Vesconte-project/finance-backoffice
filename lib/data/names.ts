import { regionName, type Name } from '../ops/names'
import { formatTimestamp, type Clock } from '../ui/format'
import type { StatusView } from '../ui/status'

// The words of the data pages for the codes of the backend.

const COUNTRIES = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' })
// Null: not recorded. A code without a name shows as it is.
export function countryName(country: string | null): string | null {
  if (!country || country === 'UNKNOWN') return null
  return (/^[A-Z]{2}$/.test(country) ? COUNTRIES.of(country) : undefined) ?? country
}

// The groups of the technical build: `mic:XNYS`, `exchange:LSE`, `region:eu` or `unmapped`.
export function groupName(group: string): Name {
  if (group === 'unmapped') return { text: 'Not mapped', code: false }
  const [, kind, value] = /^(mic|exchange|region):(.+)$/.exec(group) ?? []
  if (kind === 'mic') return { text: value, code: true }
  if (kind === 'exchange') return { text: `${value} (exchange code)`, code: false }
  if (kind === 'region') return { text: `${regionName(value)!.text} (region)`, code: false }
  return { text: group, code: true }
}

// All the exchanges of the US share one calendar here.
export const exchangeLabel = (mic: string): Name => mic === 'XNYS' ? { text: 'US (XNYS calendar)', code: false } : { text: mic, code: true }

const BUILDS = new Map<string, StatusView>([
  ['success', { status: 'normal', label: 'Completed' }], ['partial', { status: 'partial' }], ['failed', { status: 'failed' }],
  ['abandoned', { status: 'unknown', label: 'Abandoned' }], ['running', { status: 'running' }],
])
export const buildView = (status: string): StatusView => BUILDS.get(status) ?? { status: 'unknown' }

/** For the places that take a text and not a Timestamp: a title or a sentence. */
export const dayText = (now: Clock) => (date: string): string => {
  const read = formatTimestamp(date, { format: 'day', now })
  return read.state === 'ok' ? read.text : date
}

/** One day with its year. */
export const yearDayText = (date: string): string => `${dayText(date)(date)}, ${date.slice(0, 4)}`

/** Always with the year, once when it is the same. */
export function rangeText(from: string, to: string): string {
  // Read from its own year, a day leaves the year out.
  const day = (date: string) => dayText(date)(date), year = (date: string) => date.slice(0, 4)
  return `${day(from)}${year(from) === year(to) ? '' : `, ${year(from)}`} to ${day(to)}, ${year(to)}`
}
