import DataTable from '@/components/ui/DataTable'
import PageSection from '@/components/ui/PageSection'
import ObjectPage from '@/components/ui/ObjectPage'
import UsageFilters from '@/components/customers/UsageFilters'

const columns = ['Month', 'Plan', 'Accounts', 'Consumed'].map(label => ({ key: label, label, render: () => null }))

export default function Loading() {
  return (
    <ObjectPage header={<UsageFilters to="" months="3" latest="" note="" />}>
      {['Customers', 'Company work', 'Company quotas', 'Internal caps'].map(title => (
        <PageSection key={title} title={title}><DataTable embedded state="loading" caption={title} rows={[]} rowKey={() => ''} columns={columns} /></PageSection>
      ))}
    </ObjectPage>
  )
}
