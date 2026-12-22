import type { ReactNode } from 'react'
import styles from './ObjectPage.module.css'

type ObjectPageProps = {
  /** An ObjectHeader. */
  header: ReactNode
  /** PromptPanels of size "line". */
  notices?: ReactNode
  /** PageSections, the most useful first. */
  children: ReactNode
  /** PageSections of the right column. Without it the main column takes the width. */
  aside?: ReactNode
  /** Names the right column, as in "Identity and relations". */
  asideLabel?: string
}

/** The page of one ticker, job or account. Below 768 px the right column comes last. */
export default function ObjectPage({ header, notices, children, aside, asideLabel = 'Details' }: ObjectPageProps) {
  return (
    <div className={styles.page}>
      {header}
      {notices ? <div data-notices>{notices}</div> : null}
      <div className={styles.columns} data-aside={aside ? '' : undefined}>
        <div className={styles.main}>{children}</div>
        {aside ? <aside className={styles.aside} aria-label={asideLabel}>{aside}</aside> : null}
      </div>
    </div>
  )
}
