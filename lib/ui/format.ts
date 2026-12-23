/**
 * Dates, times and durations as the backoffice writes them: UTC, month first, 24 hours.
 * Every function takes the clock as an argument. Nothing here invents a value: what
 * cannot be read comes back as `absent` or `invalid`, or as null.
 */

export type Clock = string | number | Date

/** `time`: as short as it stays clear. `day`: no hour. `datetime`: always day and hour. */
export type TimestampFormat = 'time' | 'day' | 'datetime' | 'relative'

export type TimestampZone = 'utc' | 'both'

export type TimestampOptions = {
  format: TimestampFormat
  now: Clock
  /** `utc` writes the zone; `both` adds Lisbon. Without it the page says UTC once, elsewhere. */
  zone?: TimestampZone
  /** Writes the year even when it is the current one. */
  withYear?: boolean
}

export type TimestampText =
  | {
    state: 'ok'
    text: string
    /** For <time dateTime>. */
    dateTime: string
    /** UTC and Lisbon in full, for a title. Null for a session date, which has no zone. */
    title: string | null
  }
  | { state: 'absent' }
  | { state: 'invalid' }

type Parsed =
  | { kind: 'instant'; ms: number }
  // A session date. `ms` is UTC midnight and only serves arithmetic on days.
  | { kind: 'date'; ms: number; iso: string }
  | { kind: 'absent' }
  | { kind: 'invalid' }

const DAY_MS = 86_400_000
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/
// The offset is required: without one a time could be UTC or local, and we would be guessing.
const INSTANT = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/

function isRealDay(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function parse(value: unknown): Parsed {
  if (value === null || value === undefined || value === '') return { kind: 'absent' }
  if (typeof value !== 'string') return { kind: 'invalid' }
  const match = DATE_ONLY.exec(value) ?? INSTANT.exec(value)
  if (!match || !isRealDay(Number(match[1]), Number(match[2]), Number(match[3]))) return { kind: 'invalid' }
  if (match.length === 4) return { kind: 'date', ms: Date.parse(`${value}T00:00:00Z`), iso: value }
  const ms = Date.parse(value.replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'))
  return Number.isNaN(ms) ? { kind: 'invalid' } : { kind: 'instant', ms }
}

function formatter(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-US', { timeZone, ...options })
}

const UTC = 'UTC'
const LISBON = 'Europe/Lisbon'
const HOUR: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
const DAY: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
const DAY_YEAR: Intl.DateTimeFormatOptions = { ...DAY, year: 'numeric' }

const utcHour = formatter(UTC, HOUR)
const utcDay = formatter(UTC, DAY)
const utcDayYear = formatter(UTC, DAY_YEAR)
const utcWeekday = formatter(UTC, { weekday: 'short' })
const lisbonHour = formatter(LISBON, HOUR)
const lisbonDay = formatter(LISBON, DAY)

function lisbonText(ms: number): string {
  const day = lisbonDay.format(ms)
  // Near midnight Lisbon can already be on the next day.
  return `${lisbonHour.format(ms)} Lisbon${day === utcDay.format(ms) ? '' : `, ${day}`}`
}

function relativeText(ms: number, nowMs: number, wholeDays: boolean): string {
  if (wholeDays) {
    const days = Math.floor(nowMs / DAY_MS) - ms / DAY_MS
    if (days === 0) return 'today'
    return days > 0 ? `${days} d ago` : `in ${-days} d`
  }
  const seconds = Math.floor(Math.abs(nowMs - ms) / 1000)
  if (seconds < 60) return 'just now'
  const amount = seconds < 3600 ? `${Math.floor(seconds / 60)} min`
    : seconds < 86_400 ? `${Math.floor(seconds / 3600)} h` : `${Math.floor(seconds / 86_400)} d`
  return nowMs >= ms ? `${amount} ago` : `in ${amount}`
}

export function formatTimestamp(value: unknown, { format, now, zone, withYear = false }: TimestampOptions): TimestampText {
  const parsed = parse(value)
  if (parsed.kind === 'absent' || parsed.kind === 'invalid') return { state: parsed.kind }
  const { ms } = parsed
  const isDate = parsed.kind === 'date'
  const nowMs = new Date(now).getTime()
  // Without a readable clock only the full form is safe.
  const clock = Number.isNaN(nowMs) ? null : nowMs

  const sameYear = clock !== null && new Date(clock).getUTCFullYear() === new Date(ms).getUTCFullYear()
  const day = (sameYear && !withYear ? utcDay : utcDayYear).format(ms)
  const hour = utcHour.format(ms)
  const daysApart = clock === null ? null : Math.abs(Math.floor(clock / DAY_MS) - Math.floor(ms / DAY_MS))

  let text: string
  if (format === 'relative' && clock !== null) text = relativeText(ms, clock, isDate)
  else if (isDate || format === 'day') text = day
  else if (format === 'time' && !withYear && daysApart === 0) text = hour
  else if (format === 'time' && !withYear && daysApart !== null && daysApart <= 6) text = `${utcWeekday.format(ms)} ${hour}`
  else if (format === 'time' && clock !== null && !sameYear) text = day
  else text = `${day}, ${hour}`

  const showsHour = !isDate && text.endsWith(hour)
  if (zone && showsHour) text += ' UTC'
  if (zone === 'both' && showsHour) text += ` ${lisbonText(ms)}`

  return isDate
    ? { state: 'ok', text, dateTime: parsed.iso, title: null }
    : { state: 'ok', text, dateTime: new Date(ms).toISOString(), title: `${utcDayYear.format(ms)}, ${hour} UTC, ${lisbonText(ms)}` }
}

/** `30 s`, `22 min`, `9 h 30 min`, `2 d 3 h`, rounded down. Null when it is not a duration. */
export function formatDuration(seconds: unknown): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return null
  if (seconds > 0 && seconds < 1) return '<1 s'
  const total = Math.floor(seconds)
  if (total < 60) return `${total} s`
  const pair = (big: number, bigUnit: string, small: number, smallUnit: string) =>
    small === 0 ? `${big} ${bigUnit}` : `${big} ${bigUnit} ${small} ${smallUnit}`
  if (total < 3600) return `${Math.floor(total / 60)} min`
  if (total < 86_400) return pair(Math.floor(total / 3600), 'h', Math.floor((total % 3600) / 60), 'min')
  return pair(Math.floor(total / 86_400), 'd', Math.floor((total % 86_400) / 3600), 'h')
}

/** Seconds between two instants. Null when either is missing, unreadable, only a date, or out of order. */
export function elapsedSeconds(from: unknown, to: unknown): number | null {
  const start = parse(from)
  const end = parse(to instanceof Date && !Number.isNaN(to.getTime()) ? to.toISOString() : to)
  if (start.kind !== 'instant' || end.kind !== 'instant' || end.ms < start.ms) return null
  return (end.ms - start.ms) / 1000
}
