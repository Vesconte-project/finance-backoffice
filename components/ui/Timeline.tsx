import type { ReactNode } from 'react'
import type { Clock } from '@/lib/ui/format'
import { describeStatus, type StatusView } from '@/lib/ui/status'
import { TextLink } from './LinkButton'
import StatusMark from './StatusMark'
import Timestamp from './Timestamp'
import styles from './Timeline.module.css'

export type TimelineEvent = {
  key: string
  at: string | null
  /** What happened, in one line. */
  text: ReactNode
  /** Only for an event that needs a mark. The text says the state in words. */
  status?: StatusView
  link?: { href: string; label: string }
}

const markOf = (status: StatusView | undefined) => (status ? describeStatus(status).mark : null)

type TimelineProps = {
  events: readonly TimelineEvent[]
  now: Clock
  /** What was read, when nothing happened: "No repair job names MC.PA." */
  empty: string
  /** What may be missing at the end, as in "Older jobs may exist". */
  more?: string
}

/** Events in the order they are given, the newest first. */
export default function Timeline({ events, now, empty, more }: TimelineProps) {
  return (
    <>
      {events.length === 0 ? <p className={styles.note}>{empty}</p> : (
        <ol className={styles.line}>
          {events.map(event => {
            const mark = markOf(event.status)
            return (
              <li key={event.key} className={styles.event}>
                <span className={styles.time}><Timestamp value={event.at} format="datetime" now={now} missing="not_recorded" /></span>
                {mark ? <StatusMark mark={mark} /> : <span className={styles.dot} aria-hidden="true" />}
                <span className={styles.text}>{event.text}</span>
                {event.link ? <TextLink href={event.link.href} className={styles.link}>{event.link.label}</TextLink> : null}
              </li>
            )
          })}
        </ol>
      )}
      {more ? <p className={styles.note}>{more}</p> : null}
    </>
  )
}
