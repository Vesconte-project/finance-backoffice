import { describeStatus, type StatusView } from '@/lib/ui/status'
import StatusMark from './StatusMark'
import styles from './StatusBadge.module.css'

type StatusBadgeProps = StatusView & { /** Side of the mark. */ size?: 12 | 14 }

/** A state: its mark and its word, with no background. `normal` has no mark and must bring its word. */
export default function StatusBadge({ size = 14, ...view }: StatusBadgeProps) {
  const { status, word, tone, mark } = describeStatus(view)
  return (
    <span className={styles.badge} data-status={status} data-tone={tone}>
      {mark ? <StatusMark mark={mark} size={size} /> : null}
      {word}
    </span>
  )
}
