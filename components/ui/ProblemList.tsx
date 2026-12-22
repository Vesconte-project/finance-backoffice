import type { ReactNode } from 'react'
import type { MarkName } from '@/lib/ui/status'
import MissingValue from './MissingValue'
import StatusMark from './StatusMark'
import VisuallyHidden from './VisuallyHidden'
import styles from './ProblemList.module.css'

export type Problem = {
  key: string
  mark: MarkName
  /** What readers may see: "Rankings and scorecards may be a session behind". */
  effect: string
  /** The pipeline, or what else has the problem. */
  subject: string
  /** The confirmed failure, in red: "failed". Leave it out when nothing is proven. */
  failure?: string
  /** What follows the subject. One that starts with a comma joins it. */
  text: string
  /** A Timestamp. */
  since: ReactNode
  /** "9 h 30 min". */
  elapsed?: string | null
  owner: string | null
  /** The condition alone: "A full run completes". Null when it is not known. */
  clearsWhen: string | null
  /** A TextLink, or a Button when the step reads the page again. */
  action: ReactNode
  /** Draws the line from the problem above. Only when the cause is proven. */
  causedByPrevious?: boolean
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

/** What needs attention, the effect on readers first. */
export default function ProblemList({ items, label = 'Needs attention' }: { items: readonly Problem[]; label?: string }) {
  if (items.length === 0) return null
  return (
    <div className={styles.frame}>
      <div className={styles.header} aria-hidden="true">
        <span /><span>Effect on readers</span><span>Since</span><span>Owner</span><span>Clears when</span><span>Next step</span>
      </div>
      <ol className={styles.list} aria-label={label}>
        {items.map((item, index) => (
          <li key={item.key} className={styles.row} data-cause={items[index + 1]?.causedByPrevious || undefined}>
            <span className={styles.mark}><StatusMark mark={item.mark} /></span>
            <div className={styles.what}>
              <h2 className={styles.effect}>{item.effect}</h2>
              <p className={styles.detail}>
                <span className={styles.subject}>{item.subject}</span>
                {item.failure ? <> <span className={styles.failure}>{item.failure}</span></> : null}
                {item.text.startsWith(',') ? item.text : ` ${item.text}`}
              </p>
              {/* Where there is no room for the two columns. */}
              <p className={styles.narrow}>
                {item.owner ?? 'Owner not known'}, {item.clearsWhen === null ? 'what clears it is not known' : `clears when ${lowerFirst(item.clearsWhen)}`}
              </p>
            </div>
            <div className={styles.since}>
              <VisuallyHidden>Since </VisuallyHidden>{item.since}
              {item.elapsed ? <span className={styles.elapsed}> {item.elapsed}</span> : null}
            </div>
            <div className={styles.owner}><VisuallyHidden>Owner </VisuallyHidden>{item.owner ?? <MissingValue reason="not_known" />}</div>
            <div className={styles.clears}><VisuallyHidden>Clears when </VisuallyHidden>{item.clearsWhen ?? <MissingValue reason="not_known" />}</div>
            <div className={styles.action}>{item.action}</div>
          </li>
        ))}
      </ol>
    </div>
  )
}
