import SectionsLoading from '@/components/data/SectionsLoading'

// The group keeps it to this page: beside `entities` it would show there first.

export default function Loading() {
  return <SectionsLoading facts={[]} tables={['Rows per day', 'Coverage by exchange and session', 'Active tickers with a price']} aside="Queues" />
}
