/**
 * The dates that `when.ts` writes, with the names and the text of the module of the site, so that `when.ts` is the same
 * file in both. Every other date of the back office is of `ui/format.ts`.
 */

export type DateInput = string | number | Date

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
const DAY = /^\d{4}-\d{2}-\d{2}$/
const MONTH = /^\d{4}-\d{2}$/
const QUARTER = /^(\d{4})-Q([1-4])$/

/** The instant a value names, or null. A calendar day, month, quarter (`2026-Q2`) or year is the UTC midnight it starts at. */
export function parseDate(value: DateInput | null | undefined): Date | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value : null
  if (typeof value === 'number') return Number.isFinite(value) ? new Date(value) : null
  const text = value.trim()
  if (!text) return null
  const quarter = QUARTER.exec(text)
  if (quarter) return new Date(Date.UTC(Number(quarter[1]), Number(quarter[2]) * 3 - 3, 1))
  const iso = DAY.test(text) ? `${text}T00:00:00Z` : MONTH.test(text) ? `${text}-01T00:00:00Z` : text
  const time = Date.parse(iso)
  return Number.isFinite(time) ? new Date(time) : null
}

const two = (n: number) => String(n).padStart(2, '0')
const monthDay = (date: Date) => `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`

/** `Nov 28, 2026`. */
export function formatFullDay(value: DateInput | null | undefined): string | null {
  const date = parseDate(value)
  return date ? `${monthDay(date)}, ${date.getUTCFullYear()}` : null
}

/** `Nov 28`, always without the year: only where the surface already gives it. */
export function formatDayMonth(value: DateInput | null | undefined): string | null {
  const date = parseDate(value)
  return date ? monthDay(date) : null
}

/** `14:12 UTC`. */
export function formatTime(value: DateInput | null | undefined): string | null {
  const clock = formatClock(value)
  return clock ? `${clock} UTC` : null
}

/** `14:12`, in UTC: only on a surface that names the zone once ("Times in UTC"). */
export function formatClock(value: DateInput | null | undefined): string | null {
  const date = parseDate(value)
  return date ? `${two(date.getUTCHours())}:${two(date.getUTCMinutes())}` : null
}

/** `Nov 28, 2026, 14:12 UTC`, whatever the year. */
export function formatFullMoment(value: DateInput | null | undefined): string | null {
  const day = formatFullDay(value)
  const time = formatTime(value)
  return day && time ? `${day}, ${time}` : null
}

/** The instant of a clock time on a day in a named zone (`2027-01-06`, `11:00`, `Europe/Luxembourg`), as ISO in UTC. Null for a zone nobody knows. */
export function instantIn(day: string, clock: string, zone: string): string | null {
  const wanted = Date.parse(`${day}T${clock}:00Z`)
  if (!Number.isFinite(wanted)) return null
  try {
    const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    /** What a clock in the zone shows at an instant, read as if it were UTC. */
    const shown = (time: number) => {
      const part = Object.fromEntries(format.formatToParts(time).map(({ type, value }) => [type, Number(value)]))
      return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute)
    }
    // Asked twice: the first guess can fall on the other side of a change of the clocks.
    const guess = wanted - (shown(wanted) - wanted)
    return new Date(guess - (shown(guess) - wanted)).toISOString()
  } catch { return null }
}

/** The place a zone is named after: `New York`. */
export const timeZonePlace = (zone: string): string => zone.split('/').at(-1)!.replaceAll('_', ' ')
