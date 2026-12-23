import { Lines, Tables } from '@/components/data/SectionsLoading'
import styles from '@/components/data/Data.module.css'
import PageSection from '@/components/ui/PageSection'

// The group keeps it to this page: beside `entities` it would show there first. The queues come first on a phone, as in the page.
export default function Loading() {
  return (
    <div className={styles.frame} aria-busy="true">
      <div className={styles.work}>
        <div className={styles.columns}>
          <div className={styles.aside}><PageSection title="Queues"><Lines /></PageSection></div>
          <div className={styles.main}><Tables titles={['Rows per day', 'Coverage by exchange and session', 'Active tickers with a price', 'Cut histories', 'Domains']} /></div>
        </div>
      </div>
    </div>
  )
}
