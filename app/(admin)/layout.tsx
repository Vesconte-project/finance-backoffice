import { Suspense, type ReactNode } from 'react'
import { cookies } from 'next/headers'
import AccessAction from '@/components/shell/AccessAction'
import AccessScreen from '@/components/shell/AccessScreen'
import { resolveAdminAccess } from '@/lib/admin-access'

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const access = await resolveAdminAccess()
  if (access.status !== 'authorized') return <AccessScreen situation={access.status} action={<AccessAction situation={access.status} />} />
  // Import the panel navigation only after the backend confirms administration.
  const [{ default: AdminShell }, { default: ShellReadings }, { AdminPermissionsProvider }, { permittedOperations }, { awaitedSources }, { environmentName }, { parseSidebarCollapsed, SIDEBAR_COOKIE }] = await Promise.all([
    import('@/components/shell/LazyShell'), import('@/components/shell/ShellReadings'), import('@/components/admin/AdminPermissions'),
    import('@/lib/admin-api/operations'), import('@/lib/ops/shell-readings'), import('@/lib/ui/environment'), import('@/lib/ui/sidebar')])
  const now = new Date().toISOString()
  return <AdminPermissionsProvider operations={permittedOperations(access.permissions)}>
    <AdminShell
      permissions={access.permissions} environment={environmentName()} now={now} sources={awaitedSources(access.permissions)}
      initialCollapsed={parseSidebarCollapsed((await cookies()).get(SIDEBAR_COOKIE)?.value)}
    >
      {/* No page waits for the counters. Without a new key a refresh would: React keeps the old screen while a boundary already shown waits. */}
      <Suspense key={now} fallback={null}><ShellReadings permissions={access.permissions} now={now} /></Suspense>
      {children}
    </AdminShell>
  </AdminPermissionsProvider>
}
