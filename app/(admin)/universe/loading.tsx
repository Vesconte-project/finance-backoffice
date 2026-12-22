import ListPage from '@/components/ui/ListPage'
import { tickerColumns } from '@/components/universe/ticker-columns'

export default function Loading() {
  return <ListPage state="loading" density={28} caption="Tracked tickers" columns={tickerColumns({ counts: null, sortable: false, now: '' })} rows={[]} rowKey={({ symbol }) => symbol} empty={null} />
}
