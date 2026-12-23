import assert from 'node:assert/strict'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { AdminApiError } from '../lib/admin-api/upstream'
import { UnavailableAnswer } from '../lib/answers/shape'
import { INVALID_CURSOR, readState } from '../lib/ops/read'

const PRIVATE = 'private-text-never-echo'
const ACCOUNT = '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b'
const admin = { userId: ACCOUNT, permissions: ['backoffice.access'] }
const identity = (payload: unknown) => payload

let session: string | null
let me: () => Response
let answer: () => Response
let calls: string[]
let sessionFailure: Error | null
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => { if (sessionFailure) throw sessionFailure; return { userId: session, getToken: async () => 'fixture' } } }))

beforeEach(() => {
  session = 'fixture'; sessionFailure = null; calls = []; me = () => Response.json({ user_id: ACCOUNT, permissions: admin.permissions }); answer = () => Response.json({ ok: true })
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('fetch', async (url: URL) => { calls.push(url.pathname + url.search); return url.pathname === '/v1/admin/me' ? me() : answer() })
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const refuse = (status: number, detail: unknown = PRIVATE, headers?: Record<string, string>) => () => Response.json({ detail }, { status, headers })

test('a reading is made without its permission in the admission, because only the answer explains it', async () => {
  assert.deepEqual(await readState('ops.pipelines', {}, identity, admin), { state: 'ok', data: { ok: true } })
  assert.deepEqual(calls, ['/v1/admin/ops/pipelines'])
  await readState('ops.pipelines', {}, identity)
  assert.deepEqual(calls.slice(1), ['/v1/admin/me', '/v1/admin/ops/pipelines'])
})

test('each failure has its own state and none carries text of the backend', async () => {
  const permission = 'GET /v1/admin/ops/pipelines'
  for (const [response, expected] of [
    [refuse(404, 'Not Found'), { state: 'not_served' }], [refuse(404), { state: 'not_served' }],
    [refuse(403), { state: 'no_permission', permissions: [permission] }],
    [refuse(429, PRIVATE, { 'Retry-After': '60' }), { state: 'rate_limited', retryAfter: 60 }], [refuse(429), { state: 'rate_limited', retryAfter: null }],
    [refuse(500), { state: 'unavailable' }], [refuse(502), { state: 'unavailable' }], [refuse(503), { state: 'unavailable' }], [() => { throw new TypeError(PRIVATE) }, { state: 'unavailable' }],
    [() => new Response(''), { state: 'malformed' }], [() => new Response(`<html>${PRIVATE}`, { headers: { 'Content-Type': 'text/html' } }), { state: 'malformed' }],
    [refuse(422, 'Invalid parameters: cursor, asOf'), { state: 'invalid', status: 422, message: 'Invalid parameters: cursor, asOf' }], [refuse(422), { state: 'invalid', status: 422, message: null }],
    [refuse(422, INVALID_CURSOR), { state: 'invalid', status: 422, message: 'Invalid cursor' }], [refuse(422, `Invalid cursor ${PRIVATE}`), { state: 'invalid', status: 422, message: null }],
    [refuse(409), { state: 'invalid', status: 409, message: null }],
  ] as const) {
    answer = response
    assert.deepEqual(await readState('ops.pipelines', {}, identity, admin), expected)
  }
})

test('a listing that the registry does not explain is not a backend that failed', async () => {
  answer = refuse(503, 'listing_lifecycle_unavailable')
  assert.deepEqual(await readState('tickers.summary', { params: { ticker: 'SPY' } }, identity, admin), { state: 'unavailable', listing: true })
})

test('an object that does not exist is not a route that is not served', async () => {
  const account = { params: { account_id: ACCOUNT } }
  answer = refuse(404, 'Account not found')
  assert.deepEqual(await readState('accounts.detail', account, identity, admin), { state: 'not_found' })
  answer = refuse(404, 'Not Found')
  assert.deepEqual(await readState('accounts.detail', account, identity, admin), { state: 'not_served' })
  answer = refuse(404, 'ticker_summary_not_found')
  assert.deepEqual(await readState('tickers.summary', { params: { ticker: 'SPY' } }, identity, admin), { state: 'not_found' })
  answer = refuse(404, 'Administrative operation unavailable or refused')
  assert.deepEqual(await readState('data-ops.jobs.detail', { params: { job_id: 'job-1' } }, identity, admin), { state: 'not_found' })
})

test('a 200 that was not read or cannot be read is not an empty answer', async () => {
  assert.deepEqual(await readState('ops.pipelines', {}, () => { throw new UnavailableAnswer(PRIVATE) }, admin), { state: 'unavailable' })
  assert.deepEqual(await readState('ops.pipelines', {}, () => { throw Error(PRIVATE) }, admin), { state: 'malformed' })
})

test('an input outside the table is refused before the backend, and says which', async () => {
  assert.deepEqual(await readState('access.audit', { query: { from: 'yesterday' } }, identity, admin), { state: 'invalid', status: 400, message: 'from must be a date and time with its time zone.' })
  assert.deepEqual(calls, [])
  await readState('tickers.requests', { query: { status: ['active', 'suspended'] } }, identity, admin)
  assert.deepEqual(calls, ['/v1/admin/tickers/requests?status=active&status=suspended'])
  // Without the key the backend would apply its own filter.
  const empty = await readState('tickers.requests', { query: { status: [] } }, identity, admin)
  assert.deepEqual([empty.state, calls.length], ['invalid', 1])
})

test('only a session that ended is thrown', async () => {
  session = null
  for (const given of [undefined, admin]) await assert.rejects(readState('ops.pipelines', {}, identity, given), error => error instanceof AdminApiError && error.status === 401)
  sessionFailure = Error(PRIVATE)
  assert.deepEqual(await readState('ops.pipelines', {}, identity, admin), { state: 'unavailable' })
  sessionFailure = Object.assign(Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/sign-in;307;' })
  await assert.rejects(readState('ops.pipelines', {}, identity, admin), /NEXT_REDIRECT/)
})

test('a live session that the backend refuses is not a session that ended', async () => {
  answer = refuse(401)
  assert.deepEqual(await readState('ops.pipelines', {}, identity, admin), { state: 'unavailable' })
  me = refuse(401)
  assert.deepEqual(await readState('ops.pipelines', {}, identity), { state: 'unavailable' })
})

test('a failure of the admission says nothing about the route', async () => {
  for (const [response, expected] of [[refuse(404, 'Not Found'), { state: 'unavailable' }], [refuse(503), { state: 'unavailable' }], [refuse(429, PRIVATE, { 'Retry-After': '9' }), { state: 'rate_limited', retryAfter: 9 }],
    [refuse(403), { state: 'no_permission', permissions: ['backoffice.access'] }], [() => Response.json({ user_id: ACCOUNT, permissions: [] }), { state: 'no_permission', permissions: ['backoffice.access'] }]] as const) {
    calls = []; me = response
    assert.deepEqual(await readState('ops.pipelines', {}, identity), expected)
    assert.deepEqual(calls, ['/v1/admin/me'])
  }
})
