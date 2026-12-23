import type { ReactNode } from 'react'
import { describeAction, isFinalPhase, parseActionPhase, type ActionPhase } from '@/lib/ui/action'
import type { Clock } from '@/lib/ui/format'
import FactList, { type Fact } from './FactList'
import type { MissingReason } from './MissingValue'
import StatusBadge from './StatusBadge'
import Timestamp from './Timestamp'
import styles from './ActionStatus.module.css'

type ActionStatusProps = {
  /** The write, as a person says it: "Dry run of MC.PA". */
  subject: string
  phase: ActionPhase
  /** Replaces the sentence of the phase when the page knows more: "MC.PA is suspended. No data was loaded." */
  message?: string
  /** `MAINTENANCE_*` or another backend code. Expected on a refusal: without it, it shows as not recorded. */
  code?: string | null
  acceptedAt?: string | null
  startedAt?: string | null
  endedAt?: string | null
  /** When this state was read. Always shown, because a state can be out of date. Null: nothing was read. */
  readAt: string | null
  now: Clock
  details?: readonly Fact[]
  /** The run or the job, or a button that reads again. This component asks for nothing. */
  action?: ReactNode
}

/** Follows one write until its final state. The page reads the state and passes it in. */
export default function ActionStatus({
  subject, phase: given, message, code, acceptedAt, startedAt, endedAt, readAt, now, details = [], action,
}: ActionStatusProps) {
  const { phase, raw } = parseActionPhase(given)
  const { status, sentence } = describeAction(phase)
  const time = (label: string, value: string | null | undefined, missing: MissingReason = 'not_recorded'): Fact[] =>
    value === undefined ? [] : [{ label, value: <Timestamp value={value} format="datetime" zone="utc" now={now} missing={missing} /> }]
  const facts: Fact[] = [
    ...(code || phase === 'refused' ? [{ label: 'Code', value: code, mono: true, missing: 'not_recorded' as const }] : []),
    ...(raw === null ? [] : [{ label: 'Reported as', value: raw, mono: true }]),
    ...time('Accepted', acceptedAt),
    ...time('Started', startedAt),
    ...(isFinalPhase(phase) ? time('Ended', endedAt) : []),
    ...details,
    ...time('Last read', readAt, 'not_known'),
  ]
  return (
    <section className={styles.panel} aria-label={subject} data-phase={phase}>
      <div className={styles.head}>
        <div className={styles.words} role="status">
          <p className={styles.subject}>{subject} <StatusBadge {...status} /></p>
          <p className={styles.sentence}>{raw === null && message ? message : sentence}</p>
        </div>
        {action ? <div className={styles.action}>{action}</div> : null}
      </div>
      <div className={styles.facts}><FactList items={facts} /></div>
    </section>
  )
}
