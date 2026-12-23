import type { Written } from '../ops/pipelines'
import { formatDuration, formatTimestamp, type Clock, type TimestampFormat } from '../ui/format'

// How the pages of this group write a value inside a sentence.
export function writtenAt(now: Clock): Written {
  const as = (format: TimestampFormat) => (value: string) => {
    const read = formatTimestamp(value, { format, now })
    return read.state === 'ok' ? read.text : null
  }
  return { time: as('time'), day: as('day'), duration: formatDuration }
}

/** The days between two dates of the calendar, in UTC as every date here is written: yesterday is 1 even less than 24 hours ago. */
export function daysBetween(from: string, to: string): number {
  const day = (value: string) => Math.floor(Date.parse(value) / 86_400_000)
  return day(to) - day(from)
}
