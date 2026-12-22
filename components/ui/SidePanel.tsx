import type { ReactNode } from 'react'
import type { StatusView } from '@/lib/ui/status'
import { PanelCloseButton } from './PanelButton'
import StatusBadge from './StatusBadge'
import styles from './SidePanel.module.css'

type SidePanelProps = {
  title: string
  /** Symbol or short id, on a plate. */
  identifier?: string
  status?: StatusView
  /** Beside the identifier when there is one, after the state otherwise, as in "last run Mon 23:10". */
  meta?: ReactNode
  next?: {
    text: string
    /** The condition alone: "A full run completes". Null when it is not known. */
    clearsWhen?: string | null
    /** A primary Button or LinkButton. */
    action?: ReactNode
    secondary?: ReactNode
  }
  /** PanelSections, in the order the page always uses. */
  children?: ReactNode
  /** Only without a ListPage around, which closes its own panel. */
  onClose?: () => void
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

/**
 * The detail beside a list. It is not a dialog: the list stays in use. Docked from 1440 px,
 * over the table from 768 px and the whole sheet below that.
 */
export default function SidePanel({ title, identifier, status, meta, next, children, onClose }: SidePanelProps) {
  return (
    <aside className={styles.panel} aria-label="Detail">
      <header className={styles.head}>
        <div className={styles.first}>
          <h2 className={styles.title} tabIndex={-1} data-panel-title>{title}</h2>
          <PanelCloseButton onClose={onClose} className={styles.close} />
        </div>
        {identifier || status || meta ? (
          <div className={styles.second}>
            {identifier ? <span className={styles.plate}>{identifier}</span> : null}
            {identifier && meta ? <span>{meta}</span> : null}
            {status ? <StatusBadge {...status} /> : null}
            {!identifier && meta ? <span>{meta}</span> : null}
          </div>
        ) : null}
      </header>
      {next ? (
        <div className={styles.next}>
          <p>{next.text}</p>
          {next.clearsWhen === undefined ? null : (
            <p className={styles.clears}>{next.clearsWhen === null ? 'What clears it is not known.' : `Clears when ${lowerFirst(next.clearsWhen)}.`}</p>
          )}
          {next.action || next.secondary ? <div className={styles.actions}>{next.action}{next.secondary}</div> : null}
        </div>
      ) : null}
      {children}
    </aside>
  )
}

type SectionProps = { title: string; /** At the right of the title, as in "Read 08:58". */ note?: ReactNode; children: ReactNode }

export function PanelSection({ title, note, children }: SectionProps) {
  return (
    <section className={styles.section}>
      <h3 className={styles.label}>{title}{note ? <span>{note}</span> : null}</h3>
      {children}
    </section>
  )
}
