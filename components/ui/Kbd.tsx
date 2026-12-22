import type { ReactNode } from 'react'
import styles from './Kbd.module.css'

/** A key. Only for shortcuts that work on the page. */
export default function Kbd({ children }: { children: ReactNode }) {
  return <kbd className={styles.key}>{children}</kbd>
}
