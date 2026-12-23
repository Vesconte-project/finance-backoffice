import type { ReactNode } from 'react'
import MessageScreen from '@/components/shell/MessageScreen'
import Timestamp from '@/components/ui/Timestamp'
import styles from './Reading.module.css'

/** The main reading of a page failed. `children`: what the page still knows without it. */
export function FailedPage({ reason, children }: { reason: ReactNode; children: ReactNode }) {
  return <div className={styles.page}><MessageScreen>{reason}</MessageScreen>{children}</div>
}

/** Where the status bar is not shown: when the answer was read, and the sources that were not. */
export function PhoneReading({ readAt, now, children }: { readAt: string | null; now: string; children?: ReactNode }) {
  return (
    <div className={styles.phone}>
      {readAt ? <p className={styles.readAt}>Read <Timestamp value={readAt} format="time" now={now} /></p> : null}
      {children ? <div data-notices>{children}</div> : null}
    </div>
  )
}
