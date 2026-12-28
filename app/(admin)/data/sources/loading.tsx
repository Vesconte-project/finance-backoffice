import ListPage from '@/components/ui/ListPage'
import type { Column } from '@/components/ui/table-view'
import styles from '@/components/data/Data.module.css'

const COLUMNS: Column<never>[] = [
  { key: 'data', label: 'Data', phone: 'title', render: () => null }, { key: 'source', label: 'Source today', phone: 'start', render: () => null },
  { key: 'standing', label: 'Standing', width: 120, phone: 'badge', render: () => null }, { key: 'since', label: 'Since', width: 116, hideBelow: 720, phone: 'hidden', render: () => null },
  { key: 'newest', label: 'Newest data', width: 190, phone: 'start', render: () => null },
]

export default function Loading() {
  return <ListPage state="loading" caption="Kinds of data and their sources" toolbarActions={<span className={styles.toolsWaiting} />} columns={COLUMNS} rows={[]} rowKey={() => ''} empty={null} />
}
