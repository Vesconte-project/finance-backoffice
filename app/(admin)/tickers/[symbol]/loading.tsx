import ObjectPage from '@/components/ui/ObjectPage'
import PageSection from '@/components/ui/PageSection'
import Skeleton from '@/components/ui/Skeleton'
import styles from '@/components/tickers/Tickers.module.css'

const Lines = () => <div className={styles.stack}><Skeleton width="long" /><Skeleton /><Skeleton width="long" /></div>

export default function Loading() {
  return (
    <div className={styles.waiting} aria-busy="true">
      <ObjectPage header={<div className={styles.waitingHeader}><Skeleton width="medium" /></div>} aside={<><PageSection title="Identity"><Lines /></PageSection><PageSection title="Relations"><Lines /></PageSection></>} asideLabel="Identity and relations">
        <PageSection title="Close"><Lines /></PageSection><PageSection title="Coverage"><Lines /></PageSection><PageSection title="Timeline"><Lines /></PageSection>
      </ObjectPage>
    </div>
  )
}
