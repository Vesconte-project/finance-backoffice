import { formatDayMonth, formatFullDay, formatFullMoment, formatTime, instantIn, timeZonePlace } from './format-date'

/**
 * When an event happens, in words: the one file that has them, for every kind of event and every page
 * (`tests/when.test.ts`). The backend says when in one block, `when`, and `tests/contracts/when_examples.json`
 * has the words of each case, the same bytes in every repository.
 *
 * The day and the hour are those of the place of the event, so every reader sees the same line. An hour is
 * never guessed: one that nobody gives is said to be missing. What is left until then is the only thing that
 * changes with the clock (`components/ui/TimeLeft.tsx`).
 */

const HOUR_IS = ['exact', 'whole_hour', 'usual', 'starts_the_day', 'not_known'] as const
const STATES = ['to_come', 'due', 'out'] as const
const DAY_IS = ['expected', 'tentative', 'scheduled'] as const

export type When = {
  /** At the place of the event, as the hours are. */
  day: string
  hour: string | null
  /** The end of an hour that is only known to be somewhere in it. */
  until: string | null
  /** The last of several days, any of which it can be. */
  lastDay: string | null
  /** Null where nothing is to be said of its hour. */
  hourIs: (typeof HOUR_IS)[number] | null
  /** Null for a place that is not known by its name. */
  timezone: string | null
  at: string | null
  /** `due`: its moment has passed and we have nothing of it. Null for one that was called off. */
  state: (typeof STATES)[number] | null
  /** Of one that is still to come: whether its day is sure. */
  dayIs: (typeof DAY_IS)[number] | null
  /** The day on which we read it, in UTC. */
  knownOn: string | null
}

/** The kinds of event by the name that a reader sees, as the backend serves them (`kindName`). An answer without that name has these. */
export const KIND_NAME = {
  results: 'Results', ex_dividend: 'Ex-dividend date', split: 'Stock split', filing: 'SEC filing',
  release: 'Economic release', meeting: 'Central bank meeting', rate_change: 'Policy rate change', auction: 'Government debt sale',
} as const
export type WhenKind = keyof typeof KIND_NAME

const DAY = /^\d{4}-\d{2}-\d{2}$/, CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/, ZONE = /^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+)$/

/** The block of an answer. Null for what is no such block. A word that the site does not have yet says nothing, and takes nothing away. */
export function readWhen(value: unknown): When | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  const text = (key: keyof When, form: RegExp) => (raw[key] === null || raw[key] === undefined ? null : typeof raw[key] === 'string' && form.test(raw[key]) ? raw[key] : undefined)
  const word = <T extends string>(key: keyof When, known: readonly T[]) => (known.includes(raw[key] as T) ? raw[key] as T : null)
  const read = { day: text('day', DAY), hour: text('hour', CLOCK), until: text('until', CLOCK), lastDay: text('lastDay', DAY), timezone: text('timezone', ZONE), knownOn: text('knownOn', DAY) }
  const at = raw.at === null || raw.at === undefined ? null : typeof raw.at === 'string' && Number.isFinite(Date.parse(raw.at)) ? raw.at : undefined
  if (!read.day || at === undefined || Object.values(read).includes(undefined)) return null
  const hourIs = word('hourIs', HOUR_IS)
  if ((hourIs === 'exact' || hourIs === 'usual' || hourIs === 'whole_hour') && (!read.hour || (hourIs === 'whole_hour' && !read.until))) return null
  return { ...read, at, hourIs, state: word('state', STATES), dayIs: word('dayIs', DAY_IS) } as When
}

/** A day of which nothing else is said. */
export const onDay = (day: string, more: Partial<When> = {}): When => ({ day, hour: null, until: null, lastDay: null, hourIs: null, timezone: null, at: null, state: 'out', dayIs: null, knownOn: null, ...more })

type Row = { when?: unknown; time?: unknown; timezone?: unknown }
/**
 * The block of a row that happens on `day`. An answer from before the block has none: it says the day and, of a release, a meeting or an auction,
 * the hour and its place. Nothing more is said of it, and `today` tells what is still to come. Null for a row that cannot be read.
 */
export const whenOf = (row: Row, kind: string, day: string, today: string, older: Partial<When> = {}): When | null =>
  (row.when === undefined || row.when === null ? beforeTheBlock(row, kind, day, { state: day > today || (day === today && !(kind in BEGINS)) ? 'to_come' : 'out', ...older }) : readWhen(row.when))

function beforeTheBlock({ time = null, timezone = null }: Row, kind: string, day: string, more: Partial<When>): When | null {
  if (!DAY.test(day)) return null
  if (time === null || timezone === null) return onDay(day, { hourIs: kind in BEGINS ? 'starts_the_day' : null, ...more })
  if (typeof time !== 'string' || typeof timezone !== 'string' || !CLOCK.test(time) || !ZONE.test(timezone)) return null
  const at = instantIn(day, time, timezone)
  // Those of an agency came from its usual hour, and those of a bank or an auction from their own.
  return at ? onDay(day, { hour: time, hourIs: kind === 'release' ? 'usual' : 'exact', timezone, at, ...more }) : null
}

/** Whether it is still to come. One that was called off is, until its day has ended. */
export const isToCome = ({ state, day }: When, today: string): boolean => (state === null ? day >= today : state === 'to_come')

/** What begins with its day has no hour of its own. */
const BEGINS: Partial<Record<string, string>> = {
  ex_dividend: 'ex-dividend date: whoever buys from this day on does not get it',
  split: 'first day after the split',
  rate_change: 'first day in force',
}
const SURE = { expected: 'expected day', tentative: 'the day may still move', scheduled: null } as const
const HOUR = { exact: 'hour given by the source', usual: 'usual hour of the source', whole_hour: 'the source gives only the hour', not_known: 'the source gives no hour', starts_the_day: null } as const

/** The clock of an hour: `New York time`. */
export const placeTime = (zone: string): string => (zone === 'UTC' ? zone : `${timeZonePlace(zone)} time`)

export type WhenWords = {
  /** The whole of it on one line: `lead`, `day` and `rest`, which a list sets apart. */
  line: string
  lead: string | null
  day: string
  rest: string | null
  /** The same for a machine: the instant, or the day where no hour is known. */
  stamp: string
  /** For who wants it: the moment in UTC, where the hour is from, and the day on which we read it. */
  technical: string | null
}

export function whenWords(when: When, kind: string): WhenWords {
  const { day, hour, until, lastDay, hourIs, timezone, at, state, dayIs } = when, joined = (parts: readonly (string | null | undefined)[]) => parts.filter(Boolean).join(' · ') || null
  const said = (lead: string | null, shown: string, rest: string | null): WhenWords => ({ line: joined([[lead, shown].filter(Boolean).join(' '), rest])!, lead, day: shown, rest, stamp: hour && at && state !== null ? at : day, technical: joined(technicalOf(when)) })
  const date = formatFullDay(day)!
  // One that was called off has no moment, only the day it was planned for.
  if (state === null) return said(null, date, null)
  if (state === 'due') return said('Expected', date, 'we have no figure yet')
  const sure = dayIs && SURE[dayIs]
  if (lastDay) return said('From', `${day.slice(0, 4) === lastDay.slice(0, 4) ? formatDayMonth(day) : date} to ${formatFullDay(lastDay)}`, dayIs === 'expected' ? 'expected days' : sure)
  const clock = timezone === null ? 'exchange time' : placeTime(timezone)
  const moment = {
    exact: `${hour}, ${clock}`, usual: `${hour}, ${clock}`, whole_hour: `between ${hour} and ${until}, ${clock}`,
    starts_the_day: BEGINS[kind] ?? null, not_known: 'hour not known',
  }
  return said(null, date, joined([hourIs && moment[hourIs], sure]))
}

/** The moment in UTC has its own day where that is not the one of the event. */
function technicalOf({ day, at, state, hourIs, timezone, knownOn }: When): (string | null)[] {
  const moment = at && state !== null && hourIs !== 'starts_the_day' && timezone !== 'UTC' ? at.slice(0, 10) === day ? formatTime(at) : formatFullMoment(at) : null
  return [moment, state && hourIs && HOUR[hourIs], knownOn && `read on ${formatFullDay(knownOn)}`]
}

/** How long is left until an event whose hour is known: `in 7 hours`. Null once it began. */
export function timeLeft({ state, at, hourIs }: Pick<When, 'state' | 'at' | 'hourIs'>, now: number): string | null {
  if (state !== 'to_come' || !at || hourIs === 'starts_the_day') return null
  const minutes = Math.floor((Date.parse(at) - now) / 60_000)
  if (!(minutes >= 0)) return null
  const [many, unit] = minutes < 60 ? [minutes, 'minute'] : minutes < 48 * 60 ? [Math.floor(minutes / 60), 'hour'] : [Math.floor(minutes / 1440), 'day']
  return `in ${many} ${unit}${many === 1 ? '' : 's'}`
}

/** Said once under a list with such hours. */
export const USUAL_HOURS = 'Hours are the usual ones of each source.'
export const hasUsualHour = (rows: readonly { when: When }[]): boolean => rows.some(({ when }) => when.hourIs === 'usual' && when.state !== 'due' && when.state !== null)
