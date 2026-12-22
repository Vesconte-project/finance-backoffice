import ListPage from '@/components/ui/ListPage'

const COLUMNS = ['State', 'Domain', 'Target', 'Mode', 'Created', 'Took', 'Rows'].map(label => ({ key: label, label, render: () => null }))

export default function Loading() {
  return <ListPage mode="server" state="loading" caption="Repair jobs" columns={COLUMNS} rows={[]} rowKey={() => ''} empty={null} />
}
