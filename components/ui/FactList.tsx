import type { ReactNode } from 'react'
import { cn } from '@/lib/ui/cn'
import CopyButton from './CopyButton'
import MissingValue, { type MissingReason } from './MissingValue'
import styles from './FactList.module.css'

export type Fact = {
  label: string
  /** Null, undefined, an empty string and NaN show as missing. Zero is a value. */
  value: ReactNode
  /** Why the value may be missing. */
  missing?: MissingReason
  /** The whole text to copy. */
  copy?: string | null
  /** Dates, symbols, identifiers and counts. */
  mono?: boolean
}

type FactListProps = { items: readonly Fact[]; /** 96 is the column of a dialog. */ labelWidth?: 96 | 112 }

const isMissing = (value: ReactNode) =>
  value === null || value === undefined || typeof value === 'boolean' || Number.isNaN(value) || (typeof value === 'string' && value.trim() === '')

export default function FactList({ items, labelWidth = 112 }: FactListProps) {
  return (
    <dl className={styles.list} data-label-width={labelWidth}>
      {items.map(({ label, value, missing = 'not_known', copy, mono }) => (
        <div key={label} className={styles.row}>
          <dt className={styles.label}>{label}</dt>
          <dd className={styles.value}>
            {isMissing(value) ? <MissingValue reason={missing} /> : <span className={cn(styles.text, mono && styles.mono)}>{value}</span>}
            {copy && !isMissing(value) ? <CopyButton text={copy} subject={label} /> : null}
          </dd>
        </div>
      ))}
    </dl>
  )
}
