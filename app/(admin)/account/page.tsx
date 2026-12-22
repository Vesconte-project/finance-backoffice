import { Suspense } from 'react'
import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import AccountPage, { AccessFacts, AccessFactsLoading } from '@/components/account/AccountPage'
import { requireAdminUser, type AdminContext } from '@/lib/admin-auth'
import { parseAccessRoles } from '@/lib/answers/access-roles'
import { readState } from '@/lib/ops/read'
import { parseTheme, THEME_COOKIE } from '@/lib/ui/theme'

export const metadata: Metadata = { title: 'Account' }

export default async function YourAccountPage() {
  const admin = await requireAdminUser()
  const now = new Date().toISOString()
  // The way out does not wait for the roles. Without a key: another reading keeps what is on
  // screen, and with it the memory that it was already repeated.
  return <AccountPage admin={admin} theme={parseTheme((await cookies()).get(THEME_COOKIE)?.value)}>
    <Suspense fallback={<AccessFactsLoading />}><OwnAccess admin={admin} now={now} /></Suspense>
  </AccountPage>
}

async function OwnAccess({ admin, now }: { admin: AdminContext; now: string }) {
  return <AccessFacts reading={await readState('access.roles', {}, parseAccessRoles, admin)} userId={admin.userId} now={now} />
}
