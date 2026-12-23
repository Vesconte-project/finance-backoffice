import { AdminApiError } from './upstream'

// HTTP rules of the /api routes: origin, bounded body and answers.

const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

export function jsonResponse(payload: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(payload, { status, headers: { ...PRIVATE, ...headers } })
}

export function errorPayload(error: unknown): { error: string; message: string; statusCode: number } {
  const known = error instanceof AdminApiError ? error : new AdminApiError(502)
  return { error: known.code, message: known.message, statusCode: known.status }
}

export function errorResponse(error: unknown, headers: Record<string, string> = {}): Response {
  const payload = errorPayload(error)
  return jsonResponse(payload, payload.statusCode, { ...headers, ...(error instanceof AdminApiError && error.retryAfter ? { 'Retry-After': error.retryAfter } : {}) })
}

// The answer of a stream operation, with the headers of its audit record.
export function streamResponse(upstream: Response): Response {
  const headers = new Headers(PRIVATE)
  for (const name of ['Content-Type', 'Content-Length', 'Content-Disposition', 'X-Audit-Id']) {
    const value = upstream.headers.get(name)
    if (value) headers.set(name, value)
  }
  return new Response(upstream.body, { status: upstream.status, headers })
}

const originRefused = () => new AdminApiError(403, { code: 'ORIGIN_REFUSED', message: 'The request did not come from this backoffice.' })

// Every /api route is called by a page of this backoffice. A link from another site
// cannot read the answer, but would spend backend calls and audit records. Clients
// that send no Sec-Fetch-Site are left to requireSameOrigin, for writes.
export function refuseOtherSites(request: Request): void {
  const site = request.headers.get('sec-fetch-site')
  if (site !== null && site !== 'same-origin') throw originRefused()
}

// A write must come from a page of this same host. Browsers send Origin on every
// POST, so a request without it is refused too.
export function requireSameOrigin(request: Request): void {
  const host = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '').split(',')[0].trim().toLowerCase()
  let origin: URL | null = null
  try { origin = new URL(request.headers.get('origin') ?? '') } catch { /* refused below */ }
  const secure = origin?.protocol === 'https:' || (origin?.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))
  if (!origin || !secure || !host || origin.host !== host) throw originRefused()
}

export async function readJsonBody(request: Request, maximum: number): Promise<unknown> {
  const invalid = (status: 400 | 413 | 415, message: string) => new AdminApiError(status, { code: 'INVALID_REQUEST', message })
  const tooLarge = () => invalid(413, 'The request body is too large.')
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw invalid(415, 'The request body must be JSON.')
  if (Number(request.headers.get('content-length')) > maximum) throw tooLarge()
  if (!request.body) throw invalid(400, 'The request body is not valid JSON.')
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    // Content-Length may be absent or wrong, so the bytes are counted as they arrive.
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maximum) { await reader.cancel(); throw tooLarge() }
      chunks.push(value)
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))) as unknown
  } catch (error) {
    if (error instanceof AdminApiError) throw error
    throw invalid(400, 'The request body is not valid JSON.')
  } finally { reader.releaseLock() }
}
