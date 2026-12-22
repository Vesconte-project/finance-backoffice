import ListPage from '@/components/ui/ListPage'
import type { Column } from '@/components/ui/table-view'
import styles from '@/components/data/Data.module.css'

const COLUMNS: Column<never>[] = [
  { key: 'entity', label: 'Entity', phone: 'title', render: () => null }, { key: 'listings', label: 'Listings', width: 280, phone: 'start', render: () => null },
  { key: 'country', label: 'Country', width: 140, phone: 'start', render: () => null }, { key: 'reason', label: 'Reason', width: 240, phone: 'hidden', render: () => null },
]

export default function Loading() {
  return <ListPage mode="server" state="loading" caption="Entities" toolbarActions={<span className={styles.toolsWaiting} data-selects />} columns={COLUMNS} rows={[]} rowKey={() => ''} empty={null} />
}
