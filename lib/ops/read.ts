import { unstable_rethrow } from 'next/navigation'
import { requireAdminUser, type AdminContext } from '../admin-auth'
import { OPERATIONS, type OperationId, type OperationInput, type ReadOperationId } from '../admin-api/operations'
import { readOperation } from '../admin-api/server'
import { AdminApiError } from '../admin-api/upstream'
import { UnavailableAnswer } from '../answers/shape'

// One reading of a page, as one of the states a page can show (server only). It never
// throws, except when the session ended: then the page goes to the sign-in.

export type ReadFailure =
  // This backend does not have the route yet.
  | { state: 'not_served' }
  // The route exists and the object does not.
  | { state: 'not_found' }
  | { state: 'no_permission'; permissions: readonly string[] }
  // `listing`: the registry does not say what this one listing is. The rest answers.
  | { state: 'unavailable'; listing?: true }
  | { state: 'malformed' }
  // Seconds, or null when the backend did not say.
  | { state: 'rate_limited'; retryAfter: number | null }
  // The backend refused the input. `message` is a fixed text: it names the parameters, or is
  // INVALID_CURSOR. Null when the backend wrote something else.
  | { state: 'invalid'; status: number; message: string | null }
export type ReadState<T> = { state: 'ok'; data: T } | ReadFailure

// The link of a page of a list that no longer works.
export const INVALID_CURSOR = 'Invalid cursor'
// The texts of a 404 that is about the object. A route that does not exist says "Not Found".
const OBJECT_NOT_FOUND = ['Account not found', 'ticker_summary_not_found']
// This one has the same text for both, and every backend has the route.
const ALWAYS_SERVED: readonly OperationId[] = ['data-ops.jobs.detail']

// Call it even when the permission is not in `/v1/admin/me`: only the answer tells a
// missing permission from a missing route. `parse` throws what it cannot read, and
// UnavailableAnswer when a 200 says that the source was not read.
export async function readState<Id extends ReadOperationId, T>(id: Id, input: OperationInput<Id>, parse: (payload: unknown) => T, admin?: AdminContext): Promise<ReadState<T>> {
  let admitted = admin
  try { admitted ??= await requireAdminUser() } catch (error) {
    // About the admission, not about this operation: its 404 is not a missing route.
    const failure = readFailure(error, id)
    if (failure.state === 'no_permission') return { state: 'no_permission', permissions: ['backoffice.access'] }
    return failure.state === 'rate_limited' ? failure : { state: 'unavailable' }
  }
  let payload: unknown
  try { payload = await readOperation(id, input, admitted) } catch (error) { return readFailure(error, id) }
  try { return { state: 'ok', data: parse(payload) } } catch (error) {
    return { state: error instanceof UnavailableAnswer ? 'unavailable' : 'malformed' }
  }
}

function readFailure(error: unknown, id: ReadOperationId): ReadFailure {
  // What Next throws to redirect or to stop a prerender is not a failure.
  unstable_rethrow(error)
  if (!(error instanceof AdminApiError)) return { state: 'unavailable' }
  const { status, code, message, retryAfter } = error
  // The sign-in would send a live session straight back here.
  if (code === 'SESSION_NOT_ACCEPTED') return { state: 'unavailable' }
  if (status === 401) throw error
  if (code === 'MALFORMED_RESPONSE') return { state: 'malformed' }
  if (status === 403) return { state: 'no_permission', permissions: OPERATIONS[id].permissions }
  if (status === 404) return { state: ALWAYS_SERVED.includes(id) || OBJECT_NOT_FOUND.includes(message) ? 'not_found' : 'not_served' }
  if (status === 429) return { state: 'rate_limited', retryAfter: retryAfter === null ? null : Number(retryAfter) }
  if (status >= 500) return { state: 'unavailable', ...(error.listing ? { listing: true as const } : {}) }
  const fixed = code === 'INVALID_REQUEST' || message === INVALID_CURSOR || /^Invalid parameters(?:: [\w, ]+)?$/.test(message)
  return { state: 'invalid', status, message: fixed ? message : null }
}
