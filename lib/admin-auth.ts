import { cache } from 'react'
import { auth } from '@clerk/nextjs/server'
import { ADMISSION } from './admin-api/operations'
import { AdminApiError, readUpstreamJson, sendUpstream } from './admin-api/upstream'

// Proof that the backend admitted this request. Permissions only shape the
// interface: the backend decides every operation again.
export type AdminContext = { userId: string; permissions: readonly string[] }

// One backend call for each page render. React does not memoize inside route
// handlers, so there the caller keeps the result and passes it on.
export const requireAdminUser = cache(async (): Promise<AdminContext> => {
  const session = await auth()
  if (!session.userId) throw new AdminApiError(401)
  const response = await sendUpstream(ADMISSION, { baseUrl: process.env.BACKEND_BASE_URL || '', getToken: options => session.getToken(options) })
  let access: unknown
  try { access = await readUpstreamJson(response) } catch { throw new AdminApiError(503) }
  if (!access || typeof access !== 'object' || !('user_id' in access) || !('permissions' in access) ||
      typeof access.user_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(access.user_id) ||
      !Array.isArray(access.permissions) || !access.permissions.every(value => typeof value === 'string')) throw new AdminApiError(503)
  if (!access.permissions.includes('backoffice.access')) throw new AdminApiError(403)
  // The backend returns the verified internal actor. No email lookup is needed.
  return { userId: access.user_id, permissions: access.permissions }
})
