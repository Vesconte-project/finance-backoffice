import type { Metadata } from 'next'
import AuditLog from '@/components/access/AuditLog'
import ReadPrompt from '@/components/customers/ReadPrompt'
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
  if (reading.state === 'ok') return <AuditLog {...shared} page={reading.data} />
  return <AuditLog {...shared} prompt={
    <ReadPrompt failure={reading} name="Audit log" now={shared.now} clearHref="/access/audit" unavailable="A shorter period may work." invalid={reading.state === 'invalid' ? auditRefusal(reading.message) : undefined} />
  } />
}
