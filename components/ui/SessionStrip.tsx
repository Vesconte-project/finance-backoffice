import { formatTimestamp, type Clock } from '@/lib/ui/format'
import { axisIndexes, sessionState, type Session, type SessionState } from '@/lib/ui/scale'
import ChartKey from './ChartKey'
import MissingValue from './MissingValue'
import styles from './SessionStrip.module.css'

export type { Session, SessionState } from '@/lib/ui/scale'

type SessionStripProps = {
  /** Every expected session, oldest first. One left out would hide a gap. */
  sessions: readonly Session[]
  now: Clock
}

const WORDS: Record<SessionState, string> = { stored: 'stored', missing: 'missing', unknown: 'not verified' }

function dayText(date: string, now: Clock): string {
  const day = formatTimestamp(date, { format: 'day', now })
  return day.state === 'ok' ? day.text : 'date not known'
}

/** "Dec 18, Dec 21" up to three days, a number above that. */
function listDays(sessions: readonly Session[], now: Clock): string {
  return sessions.length <= 3 ? sessions.map(session => dayText(session.date, now)).join(', ') : String(sessions.length)
}

export function describeSessions(sessions: readonly Session[], now: Clock): string {
  const of = (state: SessionState) => sessions.filter(session => sessionState(session.state) === state)
  const missing = of('missing')
  const unknown = of('unknown')
  return [
    `${of('stored').length} of ${sessions.length} sessions stored`,
    missing.length > 0 ? `${listDays(missing, now)} missing` : null,
    unknown.length > 0 ? `${listDays(unknown, now)} not verified` : null,
  ].filter(Boolean).join(', ')
}

/** One square for each session: full when stored, empty and red when missing, dashed when not verified. */
export default function SessionStrip({ sessions, now }: SessionStripProps) {
  if (sessions.length === 0) return <MissingValue reason="not_known" label="Sessions not known" />
  return (
    <>
      <div className={styles.strip} role="img" aria-label={describeSessions(sessions, now)}>
        {sessions.map((session, index) => {
          const state = sessionState(session.state)
          return <i key={`${session.date} ${index}`} className={styles.session} data-state={state} title={`${dayText(session.date, now)}, ${WORDS[state]}`} />
        })}
      </div>
      <div className={styles.axis} aria-hidden="true">
        {axisIndexes(sessions.length).map(index => <span key={index}>{dayText(sessions[index].date, now)}</span>)}
      </div>
    </>
  )
}

/** The names of the squares. "Not verified" only appears when there is one. */
export function SessionKey({ sessions, className }: { sessions: readonly Session[]; className?: string }) {
  const unknown = sessions.some(session => sessionState(session.state) === 'unknown')
  return (
    <ChartKey
      className={className}
      items={[
        { shape: 'stored', label: 'Session stored' },
        { shape: 'missing', label: 'Session missing' },
        ...(unknown ? [{ shape: 'unknown', label: 'Not verified' } as const] : []),
      ]}
    />
  )
}
