import { formatDuration } from '@/lib/ui/format'
import { cn } from '@/lib/ui/cn'
import MissingValue, { type MissingReason } from './MissingValue'
import styles from './Timestamp.module.css'

type DurationProps = {
  /** From the backend, or `elapsedSeconds(from, to)`. Null, negative and NaN are not durations. */
  seconds: number | null | undefined
  missing?: MissingReason
  muted?: boolean
}

export default function Duration({ seconds, missing = 'not_known', muted = false }: DurationProps) {
  const text = formatDuration(seconds)
  if (text === null) return <MissingValue reason={missing} />
  return <time className={cn(styles.time, muted && styles.muted)} dateTime={`PT${seconds}S`}>{text}</time>
}
