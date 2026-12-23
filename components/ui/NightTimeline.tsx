import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { elapsedSeconds, formatDuration, formatTimestamp, type Clock } from '@/lib/ui/format'
import { RUN_STATES, byFirstRun, lastRun, percent, placeRun, timeScale, wordOnly, type NightRun, type RunState, type TimeScale } from '@/lib/ui/scale'
import ChartKey from './ChartKey'
import MissingValue from './MissingValue'
import Timestamp from './Timestamp'
import styles from './NightTimeline.module.css'

export type { NightRun, RunState } from '@/lib/ui/scale'

export type NightRow = {
  key: string
  label: string
  href?: string
  /** Every run of the night, one bar each. A run that was due and not seen is one of them. */
  runs: readonly NightRun[]
}

type NightTimelineProps = {
  rows: readonly NightRow[]
  from: string
  /** The end of the window. A run still going reaches it. */
  to: string
  now: Clock
  /** What ran outside the window, in one sentence. */
  note?: ReactNode
}

const WORDS: Record<RunState, string> = {
  ran: 'Ran',
  running: 'Running',
  failed: 'Failed',
  unverified: 'Output not verified',
  unseen: 'No run seen',
}

const KEY = RUN_STATES.map(shape => ({ shape, label: WORDS[shape] }))

const wordOf = (run: NightRun) => wordOnly(run) ?? (run.word?.trim() || WORDS[run.state as RunState])

function describeRun(run: NightRun, now: Clock): string {
  const at = formatTimestamp(run.start, { format: 'time', now })
  const word = wordOf(run)
  if (wordOnly(run) !== null) return at.state === 'ok' ? `${word}, started ${at.text}` : word
  const start = at.state === 'ok' ? at.text : 'at a time not known'
  if (run.state === 'unseen') return `${word}, due ${start}`
  const took = formatDuration(elapsedSeconds(run.start, run.end))
  return `${word}, started ${start}${took ? `, ${took}` : run.state === 'running' ? '' : ', duration not known'}`
}

/** The fewer words for a narrow screen, where the whole ones are only read aloud. */
const Both = ({ long, short }: { long: ReactNode; short: ReactNode }) => <><span className={styles.long}>{long}</span><span className={styles.short} aria-hidden="true">{short}</span></>
const missing = (label: string) => <MissingValue reason="not_known" label={label} />

/** How many hours apart a label can be from the next one shown: the hours leave by halves. */
const levelOf = (index: number) => (index === 0 ? 1024 : index & -index)

function Track({ row, scale, now }: { row: NightRow; scale: TimeScale; now: Clock }) {
  const placed = row.runs.flatMap((run, index) => {
    const place = placeRun(run, scale)
    return place ? [{ run, place, index }] : []
  })
  const drawable = row.runs.filter(run => wordOnly(run) === null)
  // The last column says the word.
  if (row.runs.length > 0 && drawable.length === 0) return <span className={styles.track} />
  if (drawable.length > 0 && placed.length === 0) {
    const readable = drawable.some(run => formatTimestamp(run.start, { format: 'time', now }).state === 'ok')
    return <span className={styles.track}><Both long={missing(readable ? 'Outside this window' : 'Time not known')} short={missing(readable ? 'Outside' : 'Not known')} /></span>
  }
  const summary = row.runs.map(run => describeRun(run, now)).join('. ')
  return (
    <span className={styles.track} role="img" aria-label={summary || 'Last run not known'}>
      {placed.map(({ run, place, index }) => (
        <i
          key={index}
          className={styles.run}
          data-state={run.state}
          title={`${row.label}: ${describeRun(run, now)}`}
          style={{ left: percent(place.left), width: place.width === null ? undefined : percent(place.width) }}
        />
      ))}
    </span>
  )
}

function Ended({ row, scale, now }: { row: NightRow; scale: TimeScale; now: Clock }) {
  const run = lastRun(row.runs)
  if (!run) return <MissingValue reason="not_known" />
  // Inside the window the axis already says the day. Outside it the weekday stays.
  const clock = run.end && scale.at(run.end) !== null ? run.end : now
  const { state } = run
  if (wordOnly(run) !== null) return <span className={styles.word}>{wordOf(run)}</span>
  if (state === 'ran') return <Timestamp value={run.end} format="time" now={clock} />
  if (state === 'failed') {
    const end = formatTimestamp(run.end, { format: 'time', now: clock })
    return <span className={styles.word} data-bad>{wordOf(run)}{end.state === 'ok' ? ` ${end.text}` : null}</span>
  }
  if (state === 'unverified' && !run.word) {
    return <span className={styles.word}><Both long={WORDS.unverified} short="Not verified" /></span>
  }
  return <span className={styles.word}>{wordOf(run)}</span>
}

/** The names of the five shapes, for the heading of the section. */
export function NightKey({ className }: { className?: string }) {
  return <ChartKey items={KEY} className={className} />
}

/**
 * What ran, one row for each pipeline and one bar for each run, at the scale of its
 * duration. A run that was not seen has no length: its mark is 5 px wide everywhere.
 */
export default function NightTimeline({ rows, from, to, now, note }: NightTimelineProps) {
  const scale = timeScale(from, to)
  if (!scale) return <p className={styles.note}><MissingValue reason="not_known" label="Period not known" /></p>
  const step = scale.ticks.length > 1 ? scale.ticks[1].position - scale.ticks[0].position : 1
  return (
    <div className={styles.chart}>
      <div className={styles.figure}>
        <div className={styles.grid} aria-hidden="true">
          {scale.ticks.map(tick => <i key={tick.label} style={{ left: percent(tick.position) }} />)}
        </div>
        <div className={styles.axis} aria-hidden="true">
          <span className={styles.hours}>
            {scale.ticks.map((tick, index) => <span key={tick.label} style={{ left: percent(tick.position), '--share-width': Number((levelOf(index) * step).toFixed(4)) } as CSSProperties}>{tick.label}</span>)}
          </span>
          <span className={styles.ended}>Ended</span>
        </div>
        <ul className={styles.rows}>
          {byFirstRun(rows).map(row => {
            const content = <><span className={styles.label}>{row.label}</span><Track row={row} scale={scale} now={now} /><span className={styles.ended}><Ended row={row} scale={scale} now={now} /></span></>
            return <li key={row.key} className={styles.item}>{row.href ? <Link href={row.href} prefetch={false} className={styles.row}>{content}</Link> : <span className={styles.row}>{content}</span>}</li>
          })}
        </ul>
      </div>
      {note ? <p className={styles.note}>{note}</p> : null}
    </div>
  )
}
