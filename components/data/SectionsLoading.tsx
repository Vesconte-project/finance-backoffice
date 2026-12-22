import DataTable from '@/components/ui/DataTable'
import ObjectPage from '@/components/ui/ObjectPage'
import PageSection from '@/components/ui/PageSection'
import Skeleton from '@/components/ui/Skeleton'
import styles from './Data.module.css'

const COLUMNS = ['a', 'b', 'c', 'd'].map(key => ({ key, label: '', render: () => null }))

export const Lines = () => <div className={styles.waiting}>{['short', 'medium', 'short', 'long', 'medium'].map((width, index) => <Skeleton key={index} width={width as 'short'} />)}</div>

export const Tables = ({ titles }: { titles: readonly string[] }) => titles.map(title => <PageSection key={title} title={title}><DataTable embedded state="loading" caption={title} columns={COLUMNS} rows={[]} rowKey={() => ''} /></PageSection>)

/** A page of sections before its first answer. */
export default function SectionsLoading({ facts, tables, aside }: { /** Titles of the sections. */ facts: readonly string[]; tables: readonly string[]; aside: string }) {
  return (
    <div className={styles.loading} aria-busy="true">
      <ObjectPage header={null} aside={<PageSection title={aside}><Lines /></PageSection>} asideLabel={aside}>
        {facts.map(title => <PageSection key={title} title={title}><Lines /></PageSection>)}
        <Tables titles={tables} />
      </ObjectPage>
    </div>
  )
}
