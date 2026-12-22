import ListPage from '@/components/ui/ListPage'

const COLUMNS = ['Entity', 'Listings', 'Country', 'Reason'].map(label => ({ key: label, label, render: () => null }))

export default function Loading() {
  return <ListPage mode="server" state="loading" caption="Entities" columns={COLUMNS} rows={[]} rowKey={() => ''} empty={null} />
}
