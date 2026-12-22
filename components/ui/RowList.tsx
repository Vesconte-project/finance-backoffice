import type { ReactNode } from 'react'
import { cn } from '@/lib/ui/cn'
import { TextLink } from './LinkButton'
import MissingValue, { type MissingReason } from './MissingValue'
import styles from './RowList.module.css'

export type RowListItem = {
  /** Only when two rows share a label. */
  key?: string
  label: string
  href?: string
  /** Null and undefined show as missing. Zero is a value. */
  value: ReactNode
  /** Why the value may be missing. */
  missing?: MissingReason
  /** Dates, hours and counts. */
  mono?: boolean
}

/** One fact a line, the name at the left and the value at the right. For the sections of Home. */
export default function RowList({ items }: { items: readonly RowListItem[] }) {
  return (
    <ul className={styles.list}>
      {items.map(({ key, label, href, value, missing = 'not_known', mono }) => (
        <li key={key ?? label} className={styles.row}>
          {href ? <TextLink kind="object" href={href}>{label}</TextLink> : <span>{label}</span>}
          <span className={cn(styles.value, mono && styles.mono)}>
            {value === null || value === undefined || value === '' || Number.isNaN(value) ? <MissingValue reason={missing} /> : value}
          </span>
        </li>
      ))}
    </ul>
  )
}
