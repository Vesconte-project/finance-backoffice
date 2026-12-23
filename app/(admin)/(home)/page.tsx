import { Suspense, type ReactNode } from 'react'
import type { Metadata } from 'next'
import HomeLoading, { SectionLoading, type HomeSectionName } from '@/components/home/HomeLoading'
import Lead from '@/components/home/Lead'
import { LastNight, LaterToday, Markets } from '@/components/home/Pipelines'
import { Coverage, OutsidePipelines, RecoverySection } from '@/components/home/Sources'
import Waiting from '@/components/home/Waiting'
import { WaitAndReadLater } from '@/components/ui/WaitAndRead'
import { requireAdminUser } from '@/lib/admin-auth'
import { readAccessRoles, readCoverage, readQuality, readSuspended } from '@/lib/home/readings'
import { readAtlas, readHostState } from '@/lib/operations/readings'
import { readPendingRequests, readPipelines, readRecentJobs } from '@/lib/ops/shell-readings'

export const metadata: Metadata = { title: 'Home' }

export default async function Page() {
  const { userId } = await requireAdminUser()
  // One clock for the whole page.
  const now = new Date().toISOString()
  // Each source fails, and is waited for, alone.
  const block = (name: HomeSectionName, content: ReactNode) => <Suspense key={name} fallback={<SectionLoading name={name} />}>{content}</Suspense>
  const columns = [
    block('night', <LastNight now={now} />),
    [block('coverage', <Coverage />), block('markets', <Markets now={now} />), block('recovery', <RecoverySection now={now} />), block('outside', <OutsidePipelines now={now} />)],
    [block('waiting', <Waiting userId={userId} now={now} />), block('later', <LaterToday now={now} />)],
  ] as const
  const readings = [readPipelines(), readCoverage(), readHostState(), readAtlas(), readRecentJobs(), readPendingRequests(), readSuspended(), readAccessRoles(), readQuality()]
  return (
    <>
      <Suspense fallback={null}><WaitAndReadLater readings={readings} /></Suspense>
      <Suspense fallback={<HomeLoading columns={columns} />}><Lead now={now} columns={columns} /></Suspense>
    </>
  )
}
