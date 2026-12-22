import type { Metadata } from 'next'
import AdminList, { AdminListFailed } from '@/components/access/AdminList'
import ReadPrompt from '@/components/customers/ReadPrompt'
import { STATE_NAMES } from '@/lib/access/roles'
import { requireAdminUser } from '@/lib/admin-auth'
import { parseAccessRoles } from '@/lib/answers/access-roles'
import { readState } from '@/lib/ops/read'

export const metadata: Metadata = { title: 'Admins' }

export default async function AdminsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdminUser()
  const now = new Date().toISOString()
  const { state } = await searchParams
  const known = !state || typeof state === 'string' && Object.hasOwn(STATE_NAMES, state)
  const reading = known ? await readState('access.roles', {}, parseAccessRoles, admin) : { state: 'invalid' as const, status: 400, message: 'State is not one of the options.' }
  // The grants that ended are the first to be cut: a list of them would not be whole.
  if (reading.state === 'ok' && reading.data.grants_truncated && state && state !== 'active') return <AdminListFailed prompt={
    <ReadPrompt failure={{ state: 'invalid', status: 400, message: 'Too many grants were found, so only active ones can be chosen.' }} name="Roles and access" now={now} clearHref="/access/admins" />
  } />
  if (reading.state === 'ok') return <AdminList answer={reading.data} me={admin.userId} />
  return <AdminListFailed prompt={<ReadPrompt failure={reading} name="Roles and access" now={now} clearHref="/access/admins" />} />
}
