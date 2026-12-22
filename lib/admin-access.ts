import { AdminApiError } from './admin-api/upstream'
import { requireAdminUser, type AdminContext } from './admin-auth'

export type AdminAccess =
  | { status: 'authorized' } & AdminContext
  | { status: 'signed-out' }
  | { status: 'denied' }
  | { status: 'unavailable' }

export async function resolveAdminAccess(check = requireAdminUser): Promise<AdminAccess> {
  try { return { status: 'authorized', ...(await check()) } }
  catch (error) {
    if (error instanceof AdminApiError && error.status === 401 && error.code !== 'SESSION_NOT_ACCEPTED') return { status: 'signed-out' }
    if (error instanceof AdminApiError && error.status === 403) return { status: 'denied' }
    return { status: 'unavailable' }
  }
}
