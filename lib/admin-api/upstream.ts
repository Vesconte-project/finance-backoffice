import { asRecord } from '../payload'
import type { Operation } from './operations'

// The only place of the server that calls finance-backend. It takes a line of the
// closed table and values already read by its rules, never a path.

type GetToken = (options?: { expiresInSeconds: number }) => Promise<string | null>
export type OperationValues = { params?: Record<string, string>; query?: URLSearchParams; body?: unknown }
type Options = OperationValues & { baseUrl: string; getToken: GetToken; signal?: AbortSignal; fetcher?: typeof fetch }

// A refusal with one of these statuses may carry a reason the backend wrote for the
// operator in a string `detail` (FastAPI HTTPException). Every other status, 5xx
// above all, keeps a fixed message so no upstream body reaches the page.
const REASON_STATUSES = new Set([400, 404, 409, 410, 422])
const REASON_MAX_BODY = 8192
const REASON_MAX_LENGTH = 500
const TIMEOUT_MS = 35000

function fixedMessage(status: number): string {
  if (status === 401) return 'Authentication required.'
  if (status === 403) return 'Administrative permission required.'
  if (status >= 400 && status < 500) return 'Administrative request was refused.'
  return 'Administrative service is unavailable.'
}

// SESSION_NOT_ACCEPTED: the identity provider gave a new token and the backend refused
// that one too. The session is alive, so to sign in again would change nothing.
export type AdminErrorCode = 'ADMINISTRATIVE_REQUEST_REFUSED' | 'SESSION_NOT_ACCEPTED' | 'INVALID_REQUEST' | 'UNKNOWN_OPERATION' | 'ORIGIN_REFUSED' | 'MALFORMED_RESPONSE'

export class AdminApiError extends Error {
  readonly code: AdminErrorCode
  readonly retryAfter: string | null
  // The registry does not say what this one listing is: the rest of the backend works.
  readonly listing: boolean

  // `message` must be safe to show: ours, or a reason read by readRefusalReason.
  constructor(readonly status: number, { message, code = 'ADMINISTRATIVE_REQUEST_REFUSED', retryAfter = null, listing = false }:
    { message?: string | null; code?: AdminErrorCode; retryAfter?: string | null; listing?: boolean } = {}) {
    super(message || fixedMessage(status))
    this.code = code
    this.retryAfter = retryAfter
    this.listing = listing
  }
}

// A rejection refused with 409 has an object. Only its codes pass, each by its own rule and in
// this order: the code, the reason, and the run in the way or the state of the ticker.
function removalRefusal(detail: unknown): string | null {
  const refusal = asRecord(detail)
  if (refusal?.error !== 'ticker_removal_not_allowed') return null
  const { reason, status, onboarding_run_name: run } = refusal
  if (reason === 'onboarding_not_over') return `ticker_removal_not_allowed ${reason}${typeof run === 'string' && /^onboard-[a-z0-9._-]{1,80}$/.test(run) ? ` ${run}` : ''}`
  if (reason === 'status_not_removable') return `ticker_removal_not_allowed ${reason}${typeof status === 'string' && /^[a-z_]{1,32}$/.test(status) ? ` ${status}` : ''}`
  return 'ticker_removal_not_allowed'
}

async function isListingUnavailable(response: Response): Promise<boolean> {
  if (response.status !== 503) return false
  try { return asRecord(await response.json())?.detail === 'listing_lifecycle_unavailable' } catch { return false }
}

async function readRefusalReason(response: Response): Promise<string | null> {
  if (!REASON_STATUSES.has(response.status)) return null
  if (!/json/i.test(response.headers.get('content-type') || '')) return null
  try {
    const text = await response.text()
    if (text.length > REASON_MAX_BODY) return null
    const payload: unknown = JSON.parse(text)
    const detail = payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as { detail?: unknown }).detail : null
    if (typeof detail !== 'string') return response.status === 409 ? removalRefusal(detail) : null
    const reason = detail.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim()
    return reason && reason.length <= REASON_MAX_LENGTH ? reason : null
  } catch { return null }
}

function readRetryAfter(response: Response): string | null {
  const value = response.headers.get('retry-after') ?? ''
  return response.status === 429 && /^\d{1,5}$/.test(value) ? value : null
}

function operationUrl(baseUrl: string, operation: Operation, params: Record<string, string>, query?: URLSearchParams): URL {
  try {
    const base = new URL(baseUrl)
    if (base.username || base.password || base.search || base.hash || base.pathname !== '/' ||
      !(base.protocol === 'https:' || (base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname)))) throw Error()
    const path = operation.path.replace(/\{(\w+)\}/g, (_, name: string) => {
      if (!params[name]) throw Error()
      return encodeURIComponent(params[name])
    })
    const url = new URL(base.origin + path)
    // The parser must not have rewritten the path, as it does with dot segments.
    if (url.pathname !== path) throw Error()
    for (const [key, value] of query ?? []) url.searchParams.append(key, value)
    for (const [key, value] of Object.entries(operation.fixed)) url.searchParams.set(key, value)
    return url
  } catch { throw new AdminApiError(503) }
}

// The identity provider refuses to renew a session that ended (4xx): the user has to
// sign in again. Its other failures say nothing about the session.
async function renewToken(getToken: GetToken): Promise<string | null> {
  try { return await getToken({ expiresInSeconds: 60 }) } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0
    throw new AdminApiError(status >= 400 && status < 500 && status !== 429 ? 401 : 503)
  }
}

export async function sendUpstream(operation: Operation, { baseUrl, params = {}, query, body, getToken, signal, fetcher = fetch }: Options): Promise<Response> {
  const url = operationUrl(baseUrl, operation, params, query)
  // Access only transports this server-side request through the origin gate.
  // API permissions continue to depend exclusively on Clerk JWT + backend RBAC.
  const accessId = process.env.CF_ACCESS_CLIENT_ID?.trim()
  const accessSecret = process.env.CF_ACCESS_CLIENT_SECRET?.trim()
  if (Boolean(accessId) !== Boolean(accessSecret)) throw new AdminApiError(503)
  for (let attempt = 0; attempt < 2; attempt++) {
    // A backend 401 renews the session token once.
    const token = attempt ? await renewToken(getToken) : await getToken()
    if (!token) throw new AdminApiError(401)
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
    if (accessId && accessSecret) {
      headers['CF-Access-Client-Id'] = accessId
      headers['CF-Access-Client-Secret'] = accessSecret
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const timeout = AbortSignal.timeout(TIMEOUT_MS)
    let response: Response
    try {
      response = await fetcher(url, { method: operation.method, headers, credentials: 'omit', cache: 'no-store', redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
    } catch { throw new AdminApiError(502) }
    if (response.status === 401) {
      if (attempt === 0) continue
      throw new AdminApiError(401, { code: 'SESSION_NOT_ACCEPTED', message: 'The backend did not accept this session.' })
    }
    if (!response.ok) throw new AdminApiError(response.status, { retryAfter: readRetryAfter(response), listing: await isListingUnavailable(response), message: await readRefusalReason(response) })
    return response
  }
  throw new AdminApiError(401)
}

// An answer that is empty or is not JSON is malformed, never an empty result.
export async function readUpstreamJson(response: Response): Promise<unknown> {
  try {
    if (!/\bjson\b/i.test(response.headers.get('content-type') ?? '')) throw Error()
    return JSON.parse(await response.text()) as unknown
  } catch { throw new AdminApiError(502, { code: 'MALFORMED_RESPONSE' }) }
}

// The declared fields of the answer of a write, and only plain values: an object could carry
// text inside. A field that did not come stays out, so the page sees that it is not known.
export function pickAnswer(payload: unknown, fields: readonly string[]): Record<string, unknown> {
  const answer = asRecord(payload)
  if (!answer) throw new AdminApiError(502, { code: 'MALFORMED_RESPONSE' })
  return Object.fromEntries(fields.filter(name => Object.hasOwn(answer, name) && (answer[name] === null || typeof answer[name] !== 'object')).map(name => [name, answer[name]]))
}
