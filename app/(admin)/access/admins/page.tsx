import type { Metadata } from 'next'
import AdminList, { AdminListFailed } from '@/components/access/AdminList'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import { STATE_NAMES } from '@/lib/access/roles'
import { requireAdminUser } from '@/lib/admin-auth'
import { parseAccessRoles, type AccessRoles } from '@/lib/answers/access-roles'
import { readState, type ReadState } from '@/lib/ops/read'

export const metadata: Metadata = { title: 'Admins' }

export default async function AdminsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdminUser()
  const { state } = await searchParams
  const known = !state || typeof state === 'string' && Object.hasOwn(STATE_NAMES, state)
  const answer: ReadState<AccessRoles> = known ? await readState('access.roles', {}, parseAccessRoles, admin) : { state: 'invalid', status: 400, message: 'State is not one of the options.' }
  // The grants that ended are the first to be cut: a list of them would not be whole.
  const reading: typeof answer = answer.state === 'ok' && answer.data.grants_truncated && state && state !== 'active'
    ? { state: 'invalid', status: 400, message: 'Too many grants were found, so only active ones can be chosen.' } : answer
  return (
    <>
      <WaitAndRead readings={[reading]} />
      {reading.state === 'ok' ? <AdminList answer={reading.data} me={admin.userId} />
        : <AdminListFailed prompt={<Unread form="page" name="Roles and access" reading={reading} clearHref={state ? '/access/admins' : undefined} />} />}
    </>
  )
}
