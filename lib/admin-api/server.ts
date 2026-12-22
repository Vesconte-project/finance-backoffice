import { auth } from '@clerk/nextjs/server'
import { requireAdminUser, type AdminContext } from '../admin-auth'
import { AdminInputError, parseParams, parseQuery, parseShape } from './input'
import { findOperation, isPermitted, type Operation, type OperationId, type OperationInput, type ReadOperationId } from './operations'
import { AdminApiError, readUpstreamJson, sendUpstream } from './upstream'

// The core shared by the browser route and by server components.

// Untrusted input of one operation, before its rules read it.
export type RawInput = { params?: string[]; query?: URLSearchParams; body?: unknown }

export function backendBaseUrlConfigured(): boolean {
  return Boolean((process.env.BACKEND_BASE_URL || '').trim())
}

// `admin` is the proof of admission. Market reads have no administrative permission
// of their own, so nothing else would stop them.
export async function runOperation(admin: AdminContext, operation: Operation, raw: RawInput, signal?: AbortSignal): Promise<Response> {
  if (!admin.permissions.includes('backoffice.access')) throw new AdminApiError(403)
  const values = parseInput(operation, raw)
  if (operation.precondition) {
    const { operation: id, refusal } = operation.precondition
    const payload = await readUpstreamJson(await runOperation(admin, findOperation(id)!, { params: raw.params }))
    let reason: string | null
    try { reason = refusal(payload) } catch { throw new AdminApiError(502, { code: 'MALFORMED_RESPONSE' }) }
    if (reason) throw new AdminApiError(409, { message: reason })
  }
  const session = await auth()
  if (!session.userId) throw new AdminApiError(401)
  // A write is not cancelled with the browser: once sent, its result must be known.
  return sendUpstream(operation, { ...values, baseUrl: (process.env.BACKEND_BASE_URL || '').trim(), getToken: options => session.getToken(options),
    signal: operation.access === 'read' ? signal : undefined })
}

function parseInput(operation: Operation, raw: RawInput) {
  try {
    const params = parseParams(operation.params, raw.params ?? [])
    const query = parseQuery(operation.query, raw.query ?? new URLSearchParams())
    if (operation.access === 'read') return { params, query }
    const body = parseShape(operation.body, raw.body)
    return { params, query, body: Object.keys(operation.body).length ? body : undefined }
  } catch (error) {
    if (error instanceof AdminInputError) throw new AdminApiError(400, { code: 'INVALID_REQUEST', message: error.message })
    throw error
  }
}

// Reads one operation from a server component. Throws AdminApiError. A route
// handler passes the admission it already holds.
export async function readOperation<Id extends ReadOperationId>(id: Id, input: OperationInput<Id>, admin?: AdminContext): Promise<unknown> {
  const { params, query } = input as { params?: Record<string, string>; query?: Record<string, unknown> }
  const operation = findOperation(id)!
  return readUpstreamJson(await runOperation(admin ?? await requireAdminUser(), operation, {
    params: Object.keys(operation.params).map(name => params?.[name] ?? ''),
    query: new URLSearchParams(Object.entries(query ?? {}).flatMap(([key, value]) => value === undefined || value === null ? [] : [[key, String(value)]])),
  }))
}

// Whether the interface may offer the operation. The backend still decides.
export async function can(id: OperationId): Promise<boolean> {
  return isPermitted(id, (await requireAdminUser()).permissions)
}
