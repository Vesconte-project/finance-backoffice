import { runColumns } from '@/components/operations/RunList'
import ListPage from '@/components/ui/ListPage'

export default function Loading() {
  return <ListPage caption="Runs, newest first" state="loading" columns={runColumns('')} rows={[]} rowKey={run => run.id} empty={null} />
}
