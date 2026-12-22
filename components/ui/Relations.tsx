import type { StatusView } from '@/lib/ui/status'
import StatusBadge from './StatusBadge'
import { TextLink } from './LinkButton'
import { cn } from '@/lib/ui/cn'
import styles from './Relations.module.css'

export type Relation = {
  /** Said before the object, as in "Started by" or "Same company". */
  relation: string
  href: string
  label: string
  status?: StatusView
  note?: string
  /** The label is a symbol or an identifier. */
  mono?: boolean
}

/** Typed links to other objects. Only relations the backend serves. */
export default function Relations({ items }: { items: readonly Relation[] }) {
  if (items.length === 0) return null
  return (
    <ul className={styles.trunk}>
      {items.map(({ relation, href, label, status, note, mono }) => (
        <li key={`${relation} ${href}`} className={styles.branch}>
          <span className={styles.relation}>{relation}</span>
          <span className={styles.object}>
            <TextLink kind="object" href={href} className={cn(mono && styles.mono)}>{label}</TextLink>
            {status ? <StatusBadge {...status} /> : null}
            {note ? <span className={styles.note}>{note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  )
}
