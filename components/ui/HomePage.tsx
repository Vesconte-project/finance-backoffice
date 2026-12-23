import { useId, type ReactNode } from 'react'
import styles from './HomePage.module.css'

type HomePageProps = {
  /** The fact of the page, and its h1: "2 pipeline problems, 2 not verified". */
  title: string
  /** What the title leaves out, as in "9 ran, freshness not proven". Without the parts that are zero. */
  parts?: readonly string[]
  /** PromptPanels of size "line". */
  notices?: ReactNode
  /** A ProblemList, or a PromptPanel when its source was not read. */
  problems?: ReactNode
  /** HomeSections. The first column takes what the other two leave. */
  columns: readonly [ReactNode, ReactNode, ReactNode]
}

/** Three columns from 1200 px, two from 768 px with the third below, one on the phone. */
export default function HomePage({ title, parts = [], notices, problems, columns }: HomePageProps) {
  const [first, second, third] = columns
  return (
    <div className={styles.page}>
      <header className={styles.lead}>
        <h1 className={styles.title}>{title}</h1>
        {parts.length > 0 ? <p className={styles.parts}>{parts.map(part => <span key={part}>{part}</span>)}</p> : null}
      </header>
      {notices ? <div data-notices>{notices}</div> : null}
      {problems}
      <div className={styles.columns}>
        <div className={styles.column}>{first}</div>
        <div className={styles.column}>{second}</div>
        <div className={styles.column}>{third}</div>
      </div>
    </div>
  )
}

type HomeSectionProps = {
  title: string
  /** At the right of the title: what was read, when, or a chart key. */
  note?: ReactNode
  /** Its place on the phone, where the columns become one. */
  phone: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
  children: ReactNode
}

export function HomeSection({ title, note, phone, children }: HomeSectionProps) {
  const id = useId()
  return (
    <section className={styles.section} aria-labelledby={id} data-phone={phone}>
      <div className={styles.heading}>
        <h2 id={id} className={styles.name}>{title}</h2>
        {note ? <div className={styles.note}>{note}</div> : null}
      </div>
      {children}
    </section>
  )
}
