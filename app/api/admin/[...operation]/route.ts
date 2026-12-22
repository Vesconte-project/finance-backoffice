import { errorResponse, jsonResponse, readJsonBody, refuseOtherSites, requireSameOrigin, streamResponse } from '@/lib/admin-api/http'
import { findOperation } from '@/lib/admin-api/operations'
import { runOperation } from '@/lib/admin-api/server'
import { AdminApiError, pickAnswer, readUpstreamJson } from '@/lib/admin-api/upstream'
import { requireAdminUser } from '@/lib/admin-auth'

// The one door between the browser and finance-backend:
// /api/admin/<operation id>[/<path parameter>]?<query>. The first segment is looked
// up in the closed table and is never part of an upstream path.
const PREFIX = '/api/admin/'

async function handle(request: Request): Promise<Response> {
  try {
    refuseOtherSites(request)
    if (request.method !== 'GET') requireSameOrigin(request)
    const admin = await requireAdminUser()
    const { pathname, searchParams } = new URL(request.url)
    const [id, ...params] = decodeSegments(pathname)
    const operation = findOperation(id)
    if (!operation?.browser) throw unknownOperation()
    if (operation.method !== request.method) return errorResponse(new AdminApiError(405), { Allow: operation.method })
    const body = operation.access === 'write' ? await readJsonBody(request, operation.maxBodyBytes) : undefined
    const upstream = await runOperation(admin, operation, { params, query: searchParams, body }, request.signal)
    if (operation.stream) return streamResponse(upstream)
    const answer = await readUpstreamJson(upstream)
    return jsonResponse(operation.access === 'write' ? pickAnswer(answer, operation.answer) : answer, upstream.status)
  } catch (error) { return errorResponse(error) }
}

// Read from the URL itself and decoded once, so the result does not depend on how
// the framework treats encoded separators.
function decodeSegments(pathname: string): string[] {
  try {
    if (!pathname.startsWith(PREFIX)) throw Error()
    return pathname.slice(PREFIX.length).split('/').map(decodeURIComponent)
  } catch { throw unknownOperation() }
}

const unknownOperation = () => new AdminApiError(404, { code: 'UNKNOWN_OPERATION', message: 'This operation does not exist.' })

export { handle as GET, handle as POST }
