import { pipelineColumns } from '@/components/operations/PipelineList'
import ListPage from '@/components/ui/ListPage'

// In its own group: beside the other pages of Operations it would stand for them too.
export default function Loading() {
  return <ListPage caption="Pipelines by health" state="loading" columns={pipelineColumns('')} rows={[]} rowKey={row => row.key} empty={null} />
}
