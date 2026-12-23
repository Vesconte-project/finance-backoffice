import ListPage from '@/components/ui/ListPage'
import type { Column } from '@/components/ui/table-view'
import styles from '@/components/data/Data.module.css'

const COLUMNS: Column<never>[] = [
  { key: 'state', label: 'State', width: 120, phone: 'badge', render: () => null }, { key: 'domain', label: 'Domain', width: 124, rowHeader: true, phone: 'title', render: () => null },
  { key: 'target', label: 'Target', phone: 'hidden', render: () => null }, { key: 'mode', label: 'Mode', width: 128, hideBelow: 840, phone: 'start', phoneLabel: '', render: () => null },
  { key: 'created', label: 'Created', width: 120, phone: 'end', phoneLabel: '', render: () => null }, { key: 'took', label: 'Took', width: 88, phone: 'start', phoneLabel: '', render: () => null },
  { key: 'rows', label: 'Rows', width: 104, align: 'end', phone: 'end', phoneLabel: '', render: () => null },
]

export default function Loading() {
  return <ListPage mode="server" state="loading" caption="Repair jobs" toolbarActions={<span className={styles.toolsWaiting} />} columns={COLUMNS} rows={[]} rowKey={() => ''} empty={null} />
}
