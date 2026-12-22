import DataTable from '@/components/ui/DataTable'
import ObjectPage from '@/components/ui/ObjectPage'
import PageSection from '@/components/ui/PageSection'
import Skeleton from '@/components/ui/Skeleton'
import styles from './Data.module.css'

const COLUMNS = ['a', 'b', 'c', 'd'].map(key => ({ key, label: '', render: () => null }))

const Lines = () => <div className={styles.waiting}>{['short', 'medium', 'short', 'long', 'medium'].map((width, index) => <Skeleton key={index} width={width as 'short'} />)}</div>

/** A page of sections before its first answer. */
export default function SectionsLoading({ facts, tables, aside }: { /** Titles of the sections. */ facts: readonly string[]; tables: readonly string[]; aside: string }) {
  return (
    <div className={styles.loading} aria-busy="true">
      <ObjectPage header={null} aside={<PageSection title={aside}><Lines /></PageSection>} asideLabel={aside}>
        {facts.map(title => <PageSection key={title} title={title}><Lines /></PageSection>)}
        {tables.map(title => <PageSection key={title} title={title}><DataTable embedded state="loading" caption={title} columns={COLUMNS} rows={[]} rowKey={() => ''} /></PageSection>)}
      </ObjectPage>
    </div>
  )
}
