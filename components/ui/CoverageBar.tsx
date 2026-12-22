import type { ReactNode } from 'react'
import { coverage, percent } from '@/lib/ui/scale'
import MissingValue from './MissingValue'
import styles from './CoverageBar.module.css'

type CoverageBarProps = {
  label: ReactNode
  /** How many have a record. Null when the domain was not read. */
  covered: number | null | undefined
  total: number | null | undefined
  /** What is counted, for the spoken summary. */
  unit?: string
}

/** One domain at its real scale. Counts that were not read, or that contradict each other, draw nothing. */
export default function CoverageBar({ label, covered, total, unit = 'tickers' }: CoverageBarProps) {
  const known = coverage(covered, total)
  return (
    <div className={styles.row}>
      <span className={styles.label}>{label}</span>
      <span
        className={styles.bar}
        role="img"
        aria-label={known ? `${covered} of ${total} ${unit}` : 'Coverage not known'}
        data-unknown={known ? undefined : ''}
      >
        {/* While something is missing, the end of the bar stays open. */}
        {known ? <i className={styles.fill} data-gap={known.missing > 0 || undefined} data-none={known.share === 0 || undefined} style={{ width: known.missing > 0 ? percent(known.share) : undefined }} /> : null}
      </span>
      <span className={styles.value}>{known ? `${known.missing} missing` : <MissingValue reason="not_known" />}</span>
    </div>
  )
}
