import { formatTimestamp, type Clock } from './format'

/** A share as CSS reads it, with the same digits on the server and in the browser. */
export function percent(share: number): string {
  return `${Number((share * 100).toFixed(3))}%`
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0

export type Coverage = { share: number; missing: number }

/** Null when either count was not read, or when they contradict each other. */
export function coverage(covered: number | null | undefined, total: number | null | undefined): Coverage | null {
  if (!isCount(covered) || !isCount(total) || total === 0 || covered > total) return null
  return { share: covered / total, missing: total - covered }
}

const HOUR_MS = 3_600_000

export type TimeScale = {
  /** Where an instant falls, from 0 to 1. Null outside the window or when unreadable. */
  at: (value: string | null | undefined) => number | null
  ticks: { label: string; position: number }[]
  from: number
  to: number
}

function instant(value: Clock | null | undefined): number | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') {
    const ms = new Date(value).getTime()
    return Number.isNaN(ms) ? null : ms
  }
  const read = formatTimestamp(value, { format: 'time', now: value })
  // A date without an hour has no place on a scale of hours.
  return read.state === 'ok' && read.title !== null ? Date.parse(read.dateTime) : null
}

/** A window of time with a tick every `hours`, on the UTC clock. Null when the window cannot be read. */
export function timeScale(from: Clock, to: Clock, hours = 3): TimeScale | null {
  const start = instant(from)
  const end = instant(to)
  if (start === null || end === null || end <= start) return null
  const share = (ms: number) => (ms - start) / (end - start)
  const step = hours * HOUR_MS
  const ticks: TimeScale['ticks'] = []
  for (let ms = Math.ceil(start / step) * step; ms <= end; ms += step) {
    ticks.push({ label: new Date(ms).toISOString().slice(11, 16), position: share(ms) })
  }
  return {
    at: value => {
      const ms = instant(value)
      return ms === null || ms < start || ms > end ? null : share(ms)
    },
    ticks,
    from: start,
    to: end,
  }
}

export const RUN_STATES = ['ran', 'running', 'failed', 'unverified', 'unseen'] as const
export type RunState = (typeof RUN_STATES)[number]

export type NightRun = {
  state: RunState
  /** When it started, or when it was due if it was not seen. */
  start: string | null
  /** Null while it runs, or when the end is not known. */
  end?: string | null
  /** The word of the last column, when the state has a closer one, as in "Cancelled". */
  word?: string
} | {
  /** Unfinished and not running, or not counted: "Paused", "Cancelling", "Pending", "No run counted". Nothing is drawn. */
  state: 'word_only'
  word: string
  start?: string | null
  end?: null
}

/**
 * The word of a run that is not drawn, or null for a run with a mark. A running one needs
 * its start to be drawn. A state from outside the list proves nothing, so its word goes too.
 */
export function wordOnly(run: NightRun): string | null {
  if (run.state === 'running') return instant(run.start) === null ? run.word?.trim() || 'Running' : null
  if (run.state === 'word_only') return run.word?.trim() || 'Not verified'
  return RUN_STATES.includes(run.state) ? null : 'Not verified'
}

export type PlacedRun = {
  left: number
  /** Null: no duration is drawn, only the smallest mark. */
  width: number | null
}

/**
 * Where a run is drawn. Null when it cannot be placed: unreadable, outside the window, or with only a word.
 * A run that began before the window and ended inside it is cut at the edge.
 */
export function placeRun(run: NightRun, scale: TimeScale): PlacedRun | null {
  if (wordOnly(run) !== null) return null
  const start = instant(run.start)
  if (start === null || start > scale.to) return null
  const share = (ms: number) => (ms - scale.from) / (scale.to - scale.from)
  if (run.state === 'unseen') return start < scale.from ? null : { left: share(start), width: null }
  const end = run.state === 'running' ? scale.to : instant(run.end)
  if (end === null || end < start) return start < scale.from ? null : { left: share(start), width: null }
  if (end < scale.from) return null
  const left = Math.max(0, share(start))
  return { left, width: Math.min(1, share(end)) - left }
}

/** Rows by the minute of their first run. In the same minute, and without a readable time, they stay in the order they came. */
export function byFirstRun<Row extends { runs: readonly NightRun[] }>(rows: readonly Row[]): Row[] {
  const first = (row: Row) => Math.floor(Math.min(...row.runs.map(run => instant(run.start) ?? Infinity)) / 60_000)
  return rows.map(row => ({ row, start: first(row) })).sort((a, b) => (a.start === b.start ? 0 : a.start - b.start)).map(({ row }) => row)
}

/** The run that ended or began last: the one the last column speaks of. */
export function lastRun<Run extends NightRun>(runs: readonly Run[]): Run | null {
  return runs.reduce<Run | null>((last, run) => (last === null || (instant(run.start) ?? -Infinity) >= (instant(last.start) ?? -Infinity) ? run : last), null)
}

export type ValueScale = { low: number; high: number; ticks: number[]; decimals: number }

const STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]

/** Three round lines around the values. Null without a single value. */
export function valueScale(values: readonly (number | null)[]): ValueScale | null {
  const known = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  if (known.length === 0) return null
  const min = Math.min(...known)
  const max = Math.max(...known)
  // A flat line still needs a band to sit in.
  const span = max - min || Math.abs(max) * 0.02 || 1
  let exponent = Math.floor(Math.log10(span / 2))
  for (;; exponent += 1) {
    for (const mantissa of STEPS) {
      const power = 10 ** exponent
      const step = mantissa * power
      const unit = Number.isInteger(mantissa) ? power : power / 2
      const low = Math.floor(min / unit + 1e-9) * unit
      if (step * 2 < span || low + 2 * step < max) continue
      const decimals = Math.min(8, Math.max(0, -exponent + (Number.isInteger(mantissa) ? 0 : 1)))
      const ticks = [low, low + step, low + 2 * step].map(tick => Number(tick.toFixed(decimals)))
      return { low: ticks[0], high: ticks[2], ticks, decimals }
    }
  }
}

/**
 * An SVG path with one subpath for each stretch of values: a missing one breaks the line.
 * A value alone becomes a point, which needs a round line cap to show.
 */
export function brokenLine(points: readonly ({ x: number; y: number } | null)[]): string {
  let path = ''
  let open = false
  points.forEach((point, index) => {
    if (point) {
      const at = `${Number(point.x.toFixed(2))} ${Number(point.y.toFixed(2))}`
      path += open ? `L${at}` : `M${at}`
      if (!open && !points[index + 1]) path += 'h0'
    }
    open = point !== null
  })
  return path
}

/** Only the values without a neighbour, each as a point. */
export function lonePoints(points: readonly ({ x: number; y: number } | null)[]): string {
  return brokenLine(points.map((point, index) => (points[index - 1] || points[index + 1] ? null : point)))
}

export const SESSION_STATES = ['stored', 'missing', 'unknown'] as const
export type SessionState = (typeof SESSION_STATES)[number]
export type Session = { date: string; state: SessionState }

/** Anything outside the list was not verified. */
export function sessionState(value: unknown): SessionState {
  return SESSION_STATES.includes(value as SessionState) ? value as SessionState : 'unknown'
}

/** The index under a pointer, inside the list whatever the pointer does. */
export function indexAt(offset: number, width: number, count: number): number | null {
  if (count === 0 || !(width > 0) || !Number.isFinite(offset)) return null
  return Math.min(count - 1, Math.max(0, Math.floor((offset / width) * count)))
}

/** First, middle and last positions, without repeats. */
export function axisIndexes(count: number): number[] {
  return [...new Set([0, Math.floor((count - 1) / 2), count - 1])].filter(index => index >= 0 && index < count)
}
