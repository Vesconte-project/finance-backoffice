import type { Metadata } from 'next'
import AuditLog from '@/components/access/AuditLog'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import { auditRefusal, auditRequest, parseAudit, type AuditPage, type AuditSearch } from '@/lib/access/audit'
import { requireAdminUser } from '@/lib/admin-auth'
import { readState, type ReadState } from '@/lib/ops/read'

export const metadata: Metadata = { title: 'Audit log' }

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<AuditSearch> }) {
  const admin = await requireAdminUser()
  const now = new Date()
  const asked = await searchParams
  const request = auditRequest(asked, now)
  const reading: ReadState<AuditPage> = request.invalid ? { state: 'invalid', status: 400, message: request.invalid } : await readState('access.audit', request.input, parseAudit, admin)
  const shared = { asked, request, now: now.toISOString(), me: admin.userId }
  return (
    <>
      <WaitAndRead readings={[reading]} />
      {reading.state === 'ok' ? <AuditLog {...shared} page={reading.data} /> : <AuditLog {...shared} prompt={
        <Unread form="page" name="Audit log" reading={reading} clearHref={Object.values(asked).some(Boolean) ? '/access/audit' : undefined} unavailable="A shorter period may work." invalid={reading.state === 'invalid' ? auditRefusal(reading.message) : undefined} />
      } />}
    </>
  )
}
