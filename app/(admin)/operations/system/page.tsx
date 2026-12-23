import { Suspense } from 'react'
import type { Metadata } from 'next'
import { ContractSection, ConfigurationSection } from '@/components/operations/Backend'
import { HostAside, HostSections } from '@/components/operations/HostSections'
import { Readings, WorkPoolsSection } from '@/components/operations/SystemSources'
import { SectionLoading, SystemPage, type SystemPart } from '@/components/operations/SystemLoading'
import { WaitAndReadLater } from '@/components/ui/WaitAndRead'
import { requireAdminUser } from '@/lib/admin-auth'
import { readConfiguration, readContract, readSystemState, readWorkPools } from '@/lib/operations/readings'

export const metadata: Metadata = { title: 'System' }

export default async function Page() {
  const { permissions } = await requireAdminUser()
  const now = new Date().toISOString()
  // Each source fails, and is waited for, alone.
  const waitFor = (...parts: SystemPart[]) => parts.map(part => <SectionLoading key={part} part={part} />)
  return (<>
    <Suspense fallback={null}><WaitAndReadLater readings={[readSystemState(), readWorkPools(), readContract(), readConfiguration()]} /></Suspense>
    <SystemPage
      aside={<>
        <Suspense fallback={waitFor('readings')}><Readings now={now} /></Suspense>
        <Suspense fallback={waitFor('capacity', 'schemas')}><HostAside now={now} /></Suspense>
      </>}
    >
      <Suspense fallback={waitFor('units', 'alarms', 'recovery', 'releases', 'components')}><HostSections now={now} /></Suspense>
      <Suspense fallback={waitFor('pools')}><WorkPoolsSection now={now} /></Suspense>
      <Suspense fallback={waitFor('contract')}><ContractSection permissions={permissions} /></Suspense>
      <Suspense fallback={waitFor('configuration')}><ConfigurationSection /></Suspense>
    </SystemPage>
  </>)
}
