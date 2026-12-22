import { formatTimestamp, type Clock } from '@/lib/ui/format'
import { percent } from '@/lib/ui/scale'
import ChartKey from './ChartKey'
import MissingValue from './MissingValue'
import styles from './SessionLag.module.css'

type SessionLagProps = {
  /** The last sessions, oldest first. The last closed one is among them. */
  sessions: readonly string[]
  rows: readonly {
    label: string
    /** The session readers see now. Null when it was not served. */
    shown: string | null
    /** The last closed session. Null when it was not served. */
    expected: string | null
  }[]
  now: Clock
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** "What readers see": the session on screen against the last one that closed. */
export default function SessionLag({ sessions, rows, now }: SessionLagProps) {
  const day = (date: string) => {
    const text = formatTimestamp(date, { format: 'day', now })
    return text.state === 'ok' ? text.text : 'date not known'
  }
  // The month is written once, and again when it changes.
  const axis = sessions.map((date, index) => {
    const previous = sessions[index - 1]
    return DAY.test(date) && previous?.slice(0, 7) === date.slice(0, 7) ? String(Number(date.slice(8))) : day(date)
  })
  const at = (date: string) => {
    const index = sessions.indexOf(date)
    return index === -1 ? null : (index + 0.5) / sessions.length
  }
  if (sessions.length === 0) return <MissingValue reason="not_known" label="Sessions not known" />

  return (
    <div>
      <div className={styles.grid}>
        <span className={styles.axis} aria-hidden="true">
          {axis.map((label, index) => <span key={sessions[index]} style={{ left: percent((index + 0.5) / sessions.length) }}>{label}</span>)}
        </span>
        {rows.map(row => {
          const shown = row.shown === null ? null : at(row.shown)
          const expected = row.expected === null ? null : at(row.expected)
          const behind = shown !== null && expected !== null && expected > shown
          return (
            <div key={row.label} className={styles.row}>
              <span className={styles.label}>{row.label}</span>
              {row.shown === null || shown === null ? (
                <span className={styles.track}>
                  {row.shown === null ? <MissingValue reason="not_known" /> : <span className={styles.outside}>Shows {day(row.shown)}, outside these sessions</span>}
                </span>
              ) : (
                <span
                  className={styles.track}
                  role="img"
                  aria-label={`${row.label} show ${day(row.shown)}, ${row.expected === null ? 'last closed session not known' : row.shown === row.expected ? 'the last closed session' : `last closed session ${day(row.expected)}`}`}
                >
                  <i className={styles.reach} style={{ width: percent(shown) }} />
                  {behind ? <i className={styles.gap} style={{ left: percent(shown), width: percent(expected - shown) }} /> : null}
                  {expected !== null && expected !== shown ? <i className={styles.expected} style={{ left: percent(expected) }} /> : null}
                  <i className={styles.shown} style={{ left: percent(shown) }} />
                </span>
              )}
            </div>
          )
        })}
      </div>
      <ChartKey className={styles.key} items={[{ shape: 'shown', label: 'Shown now' }, { shape: 'expected', label: 'Last closed session' }]} />
    </div>
  )
}
