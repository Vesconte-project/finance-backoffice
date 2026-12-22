import { errorResponse, jsonResponse } from '@/lib/admin-api/http'
import { requireAdminUser } from '@/lib/admin-auth'
import { loadSidebarState } from '@/lib/sidebar-state'

export async function GET(): Promise<Response> {
  try { return jsonResponse(await loadSidebarState(await requireAdminUser())) } catch (error) { return errorResponse(error) }
}
