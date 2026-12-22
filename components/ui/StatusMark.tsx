import type { ReactNode } from 'react'
import type { MarkName } from '@/lib/ui/status'
import styles from './StatusMark.module.css'

const ring = (className: string) => <circle className={className} cx="7" cy="7" r="6" />

// Circles are runs and objects, squares are data. Red only for a confirmed failure, gap or delay.
const SHAPES: Record<MarkName, ReactNode> = {
  failed: <><circle className={styles.badFill} cx="7" cy="7" r="7" /><path className={styles.cut} d="m4.7 4.7 4.6 4.6M9.3 4.7 4.7 9.3" /></>,
  stuck: <><circle className={styles.badFill} cx="7" cy="7" r="7" /><path className={styles.cut} d="M5.3 4.5v5M8.7 4.5v5" /></>,
  stuck_suspected: <>{ring(styles.dashed)}<path className={styles.ink} d="M5.5 4.9v4.2M8.5 4.9v4.2" /></>,
  missed: <>{ring(styles.bad)}<path className={styles.bad} d="M4.5 7h5" /></>,
  false_success: <>{ring(styles.bad)}<path className={styles.bad} d="m4.8 9.2 4.4-4.4" /></>,
  stale: <>{ring(styles.bad)}<path className={styles.bad} d="M7 4v3.2l2 1.3" /></>,
  missing: <rect className={styles.bad} x="1.8" y="1.8" width="10.4" height="10.4" rx="1.5" />,
  unknown: <>{ring(styles.dashed)}<path className={styles.ink} d="M5.4 5.5a1.7 1.7 0 1 1 2.5 1.6c-.7.4-.9.7-.9 1.2M7 10v.05" /></>,
  partial: <>{ring(styles.ink)}<path className={styles.inkFill} d="M7 1a6 6 0 0 0 0 12z" /></>,
  refused: <>{ring(styles.ink)}<path className={styles.ink} d="m2.9 2.9 8.2 8.2" /></>,
  running: <>{ring(styles.ink)}<path className={styles.inkFill} d="M5.6 4.3v5.4L10 7z" /></>,
  queued: ring(styles.muted),
}

/** The mark alone, decorative. A name without a drawing is `unknown`. Put the word beside it, visible or in VisuallyHidden. */
export default function StatusMark({ mark, size = 14 }: { mark: MarkName; size?: 12 | 14 }) {
  const name = Object.hasOwn(SHAPES, mark) ? mark : 'unknown'
  return (
    <svg className={styles.mark} viewBox="0 0 14 14" width={size} height={size} aria-hidden="true" focusable="false" data-mark={name}>
      {SHAPES[name]}
    </svg>
  )
}
