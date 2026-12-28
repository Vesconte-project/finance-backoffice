import type { Metadata } from 'next'
import SourceRegister from '@/components/data/SourceRegister'
import { ShellData } from '@/components/shell/ShellContext'
import ReadAgain from '@/components/ui/ReadAgain'
import WaitAndRead from '@/components/ui/WaitAndRead'
import { requireAdminUser } from '@/lib/admin-auth'
import { parseSources } from '@/lib/data/sources'
import { readState } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import { waitsOf } from '@/lib/ui/unread'

export const metadata: Metadata = { title: 'Sources' }

export default async function SourcesPage() {
  const admin = await requireAdminUser()
  const reading = await readState('data-control.sources', {}, parseSources, admin)
  return (
    <>
      <ShellData sources={[reading.state === 'ok' ? { id: 'sources', label: 'Sources', state: 'read', readAt: reading.data.generatedAt } : answerSource('sources', 'Sources', reading)]} />
      <WaitAndRead readings={[reading]} />
      <SourceRegister reading={reading} actions={<ReadAgain waits={waitsOf([reading])} />} now={new Date().toISOString()} />
    </>
  )
}
