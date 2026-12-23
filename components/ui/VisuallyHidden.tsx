import type { ReactNode } from 'react'
import styles from './VisuallyHidden.module.css'

type VisuallyHiddenProps = { children: ReactNode; /** For announcements that change in place. */ live?: boolean }

/** Text for screen readers only. */
export default function VisuallyHidden({ children, live = false }: VisuallyHiddenProps) {
  return <span className={styles.hidden} aria-live={live ? 'polite' : undefined}>{children}</span>
}
