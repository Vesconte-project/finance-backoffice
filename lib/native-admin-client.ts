import { readJsonResponse } from './http-json'

type GetToken = (options?: { skipCache?: boolean }) => Promise<string | null>
type Options = { baseUrl: string; path: string; method?: 'GET' | 'POST'; searchParams?: URLSearchParams;
  body?: unknown; getToken: GetToken; fetcher?: typeof fetch }
// A refusal with one of these statuses may carry a reason the backend wrote for the
// operator in a string `detail` (FastAPI HTTPException). Every other status, 5xx
// above all, keeps a fixed message so no upstream body reaches the page.
const REASON_STATUSES = new Set([400, 404, 409, 410, 422])
const REASON_MAX_BODY = 8192
const REASON_MAX_LENGTH = 500

function fixedMessage(status: number): string {
  if (status === 401) return 'Authentication required.'
  if (status === 403) return 'Administrative permission required.'
  if (status >= 400 && status < 500) return 'Administrative request was refused.'
  return 'Administrative service is unavailable.'
}

export class NativeAdminError extends Error {
  constructor(readonly status: number, readonly retryAfter?: string | null, reason?: string | null) {
    super(reason && REASON_STATUSES.has(status) ? reason : fixedMessage(status))
  }
}

async function readRefusalReason(response: Response): Promise<string | null> {
  if (!REASON_STATUSES.has(response.status)) return null
  if (!/json/i.test(response.headers.get('content-type') || '')) return null
  try {
    const text = await response.text()
    if (text.length > REASON_MAX_BODY) return null
    const payload: unknown = JSON.parse(text)
    const detail = payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as { detail?: unknown }).detail : null
    if (typeof detail !== 'string') return null
    const reason = detail.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim()
    return reason && reason.length <= REASON_MAX_LENGTH ? reason : null
  } catch { return null }
}
// Closed read contracts shared with the frontoffice; administrative mutations
// keep their canonical /v1/admin paths and the backend still decides all access.
export function backendRoutePath(path: string, method = 'GET'): string {
  const marketRead = method === 'GET' && (
    /^\/tickers\/[^/]+\/(?:ohlc|history|technical-series|profile|summary|readings|scorecard|events|disclosures|earnings-events(?:\/latest)?|corporate-actions|filings|financial-statements|market-metrics)$/.test(path) ||
    path === '/tickers/index' || path === '/signals/cross-sectional' || path === '/screener/rankings' ||
    path === '/calendar' || /^\/network(?:\/atlas|\/communities\/[^/]+|\/neighborhoods\/[^/]+)?$/.test(path) || /^\/relationships\/[^/]+$/.test(path))
  return `/v1${marketRead ? '' : '/admin'}${path}`
}

export async function nativeAdminRequest({ baseUrl, path, method = 'GET', searchParams, body, getToken, fetcher = fetch }: Options) {
  let url: URL
  try {
    const base = new URL(baseUrl)
    if (base.username || base.password || base.search || base.hash || base.pathname !== '/' ||
      !(base.protocol === 'https:' || (base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname)))) throw Error()
    const decoded = decodeURIComponent(path)
    if (decoded.includes('\\') || decoded.includes('?') || decoded.includes('#') ||
      /(?:^|\/)\.{1,2}(?:\/|$)/.test(decoded) || /%2f|%5c/i.test(path) ||
      !(['/me', '/contracts', '/resource-access'].includes(path) || /^\/(?:analyst|tickers|signals|screener|relationships|relationship-map|entities|data-control|ops)\//.test(path) || /^\/network(?:\/|$)/.test(path)) ||
      path.startsWith('/site/research/synthetic')) throw Error()
    url = new URL(`${base.origin}${backendRoutePath(path,method)}`)
    if (searchParams) for (const [key, value] of searchParams) url.searchParams.append(key, value)
  } catch { throw new NativeAdminError(503) }
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await getToken(attempt ? { skipCache: true } : undefined)
    if (!token) throw new NativeAdminError(401)
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
    // Access only transports this server-side request through the origin gate.
    // API permissions continue to depend exclusively on Clerk JWT + backend RBAC.
    const accessId = process.env.CF_ACCESS_CLIENT_ID?.trim()
    const accessSecret = process.env.CF_ACCESS_CLIENT_SECRET?.trim()
    if (Boolean(accessId) !== Boolean(accessSecret)) throw new NativeAdminError(503)
    if (accessId && accessSecret) {
      headers['CF-Access-Client-Id'] = accessId
      headers['CF-Access-Client-Secret'] = accessSecret
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    let response: Response
    try {
      response = await fetcher(url, { method, headers, credentials: 'omit', cache: 'no-store', redirect: 'error',
        signal: AbortSignal.timeout(35000), ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
    } catch { throw new NativeAdminError(502) }
    if (response.status === 401 && attempt === 0) continue
    if (!response.ok) throw new NativeAdminError(response.status,
      response.status === 429 && /^\d{1,5}$/.test(response.headers.get('retry-after') || '') ? response.headers.get('retry-after') : null,
      await readRefusalReason(response))
    return response
  }
  throw new NativeAdminError(401)
}

export async function nativeAdminJson(options: Options): Promise<{ payload: unknown; upstream: Response }> {
  const upstream = await nativeAdminRequest(options)
  try { return { payload: await readJsonResponse(upstream), upstream } }
  catch { throw new NativeAdminError(502) }
}
