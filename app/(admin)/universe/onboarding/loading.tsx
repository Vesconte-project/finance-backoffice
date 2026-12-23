import ListPage from '@/components/ui/ListPage'
import { candidateColumns } from '@/components/universe/onboarding-columns'

export default function Loading() {
  return <ListPage state="loading" caption="Companies that can be added" columns={candidateColumns(false)} rows={[]} rowKey={({ key }) => key} empty={null} />
}
