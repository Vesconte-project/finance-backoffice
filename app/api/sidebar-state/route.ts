import { errorResponse, jsonResponse, refuseOtherSites } from '@/lib/admin-api/http'
import { requireAdminUser } from '@/lib/admin-auth'
import { loadSidebarState } from '@/lib/sidebar-state'

export async function GET(request: Request): Promise<Response> {
  try {
    refuseOtherSites(request)
    return jsonResponse(await loadSidebarState(await requireAdminUser()))
  } catch (error) { return errorResponse(error) }
}
