import type { RunState, SessionState } from '@/lib/ui/scale'
import styles from './ChartKey.module.css'

export type KeyShape = RunState | SessionState | 'shown' | 'expected'

/** The names of what a chart draws. The same shapes are drawn in the chart itself. */
export default function ChartKey({ items, className }: { items: readonly { shape: KeyShape; label: string }[]; className?: string }) {
  return (
    <ul className={className ? `${styles.key} ${className}` : styles.key}>
      {items.map(item => <li key={item.shape} className={styles.item}><i className={styles.shape} data-shape={item.shape} aria-hidden="true" />{item.label}</li>)}
    </ul>
  )
}
