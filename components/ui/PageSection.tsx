import { useId, type ReactNode } from 'react'
import styles from './ObjectPage.module.css'

type PageSectionProps = {
  title: string
  /** At the right of the title: what was read, or when. */
  note?: ReactNode
  children: ReactNode
}

/** A titled part of an object page, in the main column or beside it. */
export default function PageSection({ title, note, children }: PageSectionProps) {
  const id = useId()
  return (
    <section className={styles.part} aria-labelledby={id}>
      <div className={styles.heading}>
        <h2 id={id} className={styles.title}>{title}</h2>
        {note ? <span className={styles.note}>{note}</span> : null}
      </div>
      {children}
    </section>
  )
}
