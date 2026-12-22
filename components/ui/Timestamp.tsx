import { formatTimestamp, type Clock, type TimestampFormat, type TimestampZone } from '@/lib/ui/format'
import { cn } from '@/lib/ui/cn'
import MissingValue, { type MissingReason } from './MissingValue'
import styles from './Timestamp.module.css'

type TimestampProps = {
  /** An ISO instant with its offset, or a session date (`2026-12-21`), which has no zone. */
  value: string | null | undefined
  format: TimestampFormat
  /** The clock of the reading, one per page, so every time on it agrees. */
  now: Clock
  zone?: TimestampZone
  withYear?: boolean
  /** What to say when there is no value. */
  missing?: MissingReason
  muted?: boolean
}

export default function Timestamp({ value, format, now, zone, withYear, missing = 'not_known', muted = false }: TimestampProps) {
  const time = formatTimestamp(value, { format, now, zone, withYear })
  if (time.state === 'absent') return <MissingValue reason={missing} />
  if (time.state === 'invalid') return <MissingValue reason="not_known" label="Not readable" />
  return (
    <time className={cn(styles.time, muted && styles.muted)} dateTime={time.dateTime} title={time.title ?? undefined}>
      {time.text}
    </time>
  )
}
