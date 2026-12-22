import ListPage from '@/components/ui/ListPage'
import { requestColumns } from '@/components/universe/request-columns'

export default function Loading() {
  return <ListPage state="loading" caption="Ticker requests" columns={requestColumns('open', '')} rows={[]} rowKey={entry => entry.registry_key} empty={null} />
}
