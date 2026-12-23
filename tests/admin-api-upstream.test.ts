import assert from 'node:assert/strict'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { ADMISSION, OPERATIONS, type Operation } from '../lib/admin-api/operations'
import { AdminApiError, readUpstreamJson, sendUpstream } from '../lib/admin-api/upstream'

const BASE = 'https://api.example.com'
const PRIVATE = 'private-credential-never-echo'
const getToken = async () => 'session-fixture'
const json = (body: unknown, status = 200) => Response.json(body, { status })
const refused = (status: number, message?: string) => (error: unknown) =>
  error instanceof AdminApiError && error.status === status && !error.message.includes(PRIVATE) && (message === undefined || error.message === message)

beforeEach(() => {
  vi.stubEnv('CF_ACCESS_CLIENT_ID', undefined)
  vi.stubEnv('CF_ACCESS_CLIENT_SECRET', undefined)
})
afterEach(() => vi.unstubAllEnvs())

test('a request carries only the session identity', async () => {
  let tokens = 0
  await sendUpstream(OPERATIONS['contracts.read'], { baseUrl: 'http://127.0.0.1:18095', getToken: async () => { tokens++; return 'session-fixture' },
    fetcher: async (url, options) => {
      assert.equal(String(url), 'http://127.0.0.1:18095/v1/admin/contracts')
      assert.deepEqual(options?.headers, { Authorization: 'Bearer session-fixture' })
      assert.equal(options?.credentials, 'omit'); assert.equal(options?.cache, 'no-store'); assert.equal(options?.redirect, 'error')
      return json({})
    } })
  assert.equal(tokens, 1)
})

test('a 401 renews the session once and then stops', async () => {
  for (const second of [200, 401]) {
    const options: unknown[] = []
    const send = sendUpstream(ADMISSION, { baseUrl: BASE, getToken: async value => { options.push(value); return 'fixture' },
      fetcher: async () => options.length === 1 ? new Response(PRIVATE, { status: 401 }) : json({}, second) })
    if (second === 200) assert.equal((await send).status, 200)
    else await assert.rejects(send, error => refused(401, 'The backend did not accept this session.')(error) && error instanceof AdminApiError && error.code === 'SESSION_NOT_ACCEPTED')
    assert.deepEqual(options, [undefined, { expiresInSeconds: 60 }])
  }
})

test('a session that cannot be renewed asks to sign in, and a failure of the provider does not', async () => {
  const renewal = (failure: Error) => sendUpstream(ADMISSION, { baseUrl: BASE, fetcher: async () => new Response(PRIVATE, { status: 401 }),
    getToken: async options => { if (options) throw failure; return 'fixture' } })
  for (const [status, expected] of [[404, 401], [401, 401], [429, 503], [500, 503]])
    await assert.rejects(renewal(Object.assign(new Error(PRIVATE), { status })), refused(expected))
  await assert.rejects(renewal(new TypeError(PRIVATE)), refused(503, 'Administrative service is unavailable.'))
})

test('only an https origin, or a local one, receives a session token', async () => {
  for (const baseUrl of ['', 'http://api.example.com', 'https://user:secret@api.example.com', 'https://api.example.com/v2', 'https://api.example.com?x=1', 'ftp://localhost'])
    await assert.rejects(sendUpstream(ADMISSION, { baseUrl, getToken, fetcher: async () => { throw Error('must not fetch') } }), refused(503))
})

test('a path parameter can never leave its segment', async () => {
  const seen: string[] = []
  const send = (ticker: string) => sendUpstream(OPERATIONS['market.filings'], { baseUrl: BASE, params: { ticker }, getToken,
    fetcher: async url => { seen.push(String(url)); return json({}) } })
  await send('a/../../admin?x#y')
  assert.deepEqual(seen, [`${BASE}/v1/tickers/a%2F..%2F..%2Fadmin%3Fx%23y/filings`])
  for (const ticker of ['..', '.', '']) await assert.rejects(send(ticker), refused(503))
  assert.equal(seen.length, 1)
})

test('fixed parameters win over any other value', async () => {
  await sendUpstream(OPERATIONS['models.active-pointers'], { baseUrl: BASE, getToken, query: new URLSearchParams({ environment: 'staging', universe: 'us' }),
    fetcher: async url => { assert.equal(new URL(String(url)).search, '?environment=production&universe=us'); return json({}) } })
})

test('a repeated parameter reaches the backend with every value', async () => {
  await sendUpstream(OPERATIONS['tickers.requests'], { baseUrl: BASE, getToken, query: new URLSearchParams('status=active&status=suspended'),
    fetcher: async url => { assert.equal(new URL(String(url)).search, '?status=active&status=suspended'); return json({}) } })
})

test('a body is sent as JSON', async () => {
  await sendUpstream(OPERATIONS['tickers.request'], { baseUrl: BASE, getToken, body: { ticker: 'ACME' }, fetcher: async (_url, options) => {
    assert.equal(options?.method, 'POST')
    assert.deepEqual(options?.headers, { Authorization: 'Bearer session-fixture', 'Content-Type': 'application/json' })
    assert.equal(options?.body, '{"ticker":"ACME"}')
    return json({})
  } })
})

test('a missing session never makes a request', async () => {
  await assert.rejects(sendUpstream(ADMISSION, { baseUrl: BASE, getToken: async () => null, fetcher: async () => { throw Error('must not fetch') } }), refused(401))
})

test('the origin gate transports a request but never replaces a session', async () => {
  vi.stubEnv('CF_ACCESS_CLIENT_ID', 'synthetic-access-id')
  vi.stubEnv('CF_ACCESS_CLIENT_SECRET', 'synthetic-access-secret')
  await sendUpstream(ADMISSION, { baseUrl: BASE, getToken, fetcher: async (_url, options) => {
    assert.deepEqual(options?.headers, { Authorization: 'Bearer session-fixture',
      'CF-Access-Client-Id': 'synthetic-access-id', 'CF-Access-Client-Secret': 'synthetic-access-secret' })
    return json({})
  } })
  const never = async () => { throw Error('must not fetch') }
  await assert.rejects(sendUpstream(ADMISSION, { baseUrl: BASE, getToken: async () => null, fetcher: never }), refused(401))
  vi.stubEnv('CF_ACCESS_CLIENT_SECRET', undefined)
  await assert.rejects(sendUpstream(ADMISSION, { baseUrl: BASE, getToken, fetcher: never }), refused(503))
})

const answer = (response: Response, operation: Operation = OPERATIONS['data-ops.inventory']) =>
  sendUpstream(operation, { baseUrl: BASE, getToken, fetcher: async () => response.clone() })

test('a refusal shows the reason the backend wrote in detail (ENG-1255)', async () => {
  for (const status of [400, 404, 409, 410, 422]) await assert.rejects(answer(json({ detail: 'This job is retired.' }, status)), refused(status, 'This job is retired.'))
  await assert.rejects(answer(json({ detail: 'Job\u0000 already\n\trunning.' }, 409)), refused(409, 'Job already running.'))
})

test('session, permission and server errors keep fixed messages', async () => {
  for (const [status, message] of [[401, 'The backend did not accept this session.'], [403, 'Administrative permission required.'], [429, 'Administrative request was refused.'],
    [500, 'Administrative service is unavailable.'], [502, 'Administrative service is unavailable.'], [503, 'Administrative service is unavailable.']] as const)
    await assert.rejects(answer(json({ detail: PRIVATE }, status)), refused(status, message))
  await assert.rejects(sendUpstream(ADMISSION, { baseUrl: BASE, getToken, fetcher: async () => { throw Error(PRIVATE) } }), refused(502, 'Administrative service is unavailable.'))
})

test('an unreadable refusal keeps a fixed message', async () => {
  for (const [body, contentType] of [
    [JSON.stringify({ detail: [{ msg: PRIVATE }] }), 'application/json'],
    [JSON.stringify({ message: PRIVATE }), 'application/json'],
    [JSON.stringify({ detail: PRIVATE }), 'text/html'],
    [JSON.stringify({ detail: 'x'.repeat(501) }), 'application/json'],
    [JSON.stringify({ detail: 'x', other: 'x'.repeat(9000) }), 'application/json'],
    [`{not-json ${PRIVATE}`, 'application/json'],
    [JSON.stringify({ detail: '   ' }), 'application/json'],
  ]) await assert.rejects(answer(new Response(body, { status: 410, headers: { 'Content-Type': contentType } })), refused(410, 'Administrative request was refused.'))
})

test('a rejection refused with an object passes only its codes', async () => {
  const removal = (overrides: object) => answer(json({ detail: { error: 'ticker_removal_not_allowed', message: PRIVATE, registry_key: PRIVATE, status: 'active', reason: 'status_not_removable', onboarding_run_name: null, ...overrides } }, 409))
  await assert.rejects(removal({}), refused(409, 'ticker_removal_not_allowed status_not_removable active'))
  await assert.rejects(removal({ reason: 'onboarding_not_over', onboarding_run_name: 'onboard-arm-us-nasdaq' }), refused(409, 'ticker_removal_not_allowed onboarding_not_over onboard-arm-us-nasdaq'))
  await assert.rejects(removal({ reason: 'onboarding_not_over', onboarding_run_name: `${PRIVATE} x` }), refused(409, 'ticker_removal_not_allowed onboarding_not_over'))
  await assert.rejects(removal({ status: `${PRIVATE} x` }), refused(409, 'ticker_removal_not_allowed status_not_removable'))
  await assert.rejects(removal({ reason: PRIVATE }), refused(409, 'ticker_removal_not_allowed'))
  await assert.rejects(removal({ error: PRIVATE }), refused(409, 'Administrative request was refused.'))
})

test('only one code of a 503 is told apart, and its message stays fixed', async () => {
  const listing = (detail: unknown, status = 503) => answer(json({ detail }, status)).then(() => null, (error: AdminApiError) => [error.message, error.listing])
  const fixed = 'Administrative service is unavailable.'
  assert.deepEqual([await listing('listing_lifecycle_unavailable'), await listing(PRIVATE), await listing({ code: 'listing_lifecycle_unavailable' }), await listing('listing_lifecycle_unavailable', 500)], [[fixed, true], [fixed, false], [fixed, false], [fixed, false]])
})

test('Retry-After is kept only when it is a short number of seconds', async () => {
  for (const [value, kept] of [['60', '60'], ['Wed, 21 Oct 2026 07:28:00 GMT', null], ['999999', null], [PRIVATE, null]] as const)
    await assert.rejects(answer(new Response(PRIVATE, { status: 429, headers: { 'Retry-After': value } })),
      error => error instanceof AdminApiError && error.status === 429 && error.retryAfter === kept)
})

test('a successful answer that is empty or is not JSON is malformed', async () => {
  assert.deepEqual(await readUpstreamJson(json({ rows: [] })), { rows: [] })
  for (const response of [new Response(PRIVATE, { headers: { 'Content-Type': 'application/json' } }), new Response('', { headers: { 'Content-Type': 'application/json' } }),
    new Response('{}', { headers: { 'Content-Type': 'text/html' } })])
    await assert.rejects(readUpstreamJson(response), error => refused(502)(error) && (error as AdminApiError).code === 'MALFORMED_RESPONSE')
})
