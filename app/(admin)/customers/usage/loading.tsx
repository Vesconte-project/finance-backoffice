import UsageFilters from '@/components/customers/UsageFilters'
import { UsageLoading } from '@/components/customers/UsageSections'
import ObjectPage from '@/components/ui/ObjectPage'

export default function Loading() {
  return <ObjectPage header={<UsageFilters to="" months="3" latest="" note="" />}><UsageLoading /></ObjectPage>
}
