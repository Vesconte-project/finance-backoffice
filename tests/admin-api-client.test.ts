import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { AdminRequestError, loadOperation, openResource, readOperation, writeOperation } from '../lib/admin-api/client'

afterEach(() => vi.unstubAllGlobals())
const respond = (response: () => Response) => vi.stubGlobal('fetch', async () => response())
const identity = (payload: unknown) => payload

test('a read names the operation, its parameter and only the filled query', async () => {
  const seen: [string, RequestInit][] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { seen.push([url, init]); return Response.json({ ok: true }) })
  assert.deepEqual(await readOperation('market.filings', { params: { ticker: '^G/S' }, query: { limit: 5, formType: '', asOf: undefined, latestOnly: false } }), { ok: true })
  assert.equal(seen[0][0], '/api/admin/market.filings/%5EG%2FS?limit=5&latestOnly=false')
  assert.equal(seen[0][1].method, 'GET')
  assert.equal(seen[0][1].body, undefined)
  await writeOperation('tickers.request', { body: { ticker: 'SPY', region: 'us' } })
  assert.deepEqual([seen[1][0], seen[1][1].method, seen[1][1].body], ['/api/admin/tickers.request', 'POST', '{"ticker":"SPY","region":"us"}'])
})

test('every failure has its own state', async () => {
  for (const [status, error, state] of [[401, 'x', 'unauthorized'], [403, 'x', 'forbidden'], [404, 'x', 'not-found'], [429, 'x', 'rate-limited'], [400, 'x', 'invalid'],
    [409, 'x', 'invalid'], [410, 'x', 'invalid'], [422, 'x', 'invalid'], [500, 'x', 'unavailable'], [502, 'x', 'unavailable'], [502, 'MALFORMED_RESPONSE', 'malformed']] as const) {
    respond(() => Response.json({ error, message: 'Nope', statusCode: status }, { status, headers: { 'Retry-After': '30' } }))
    const result = await loadOperation('relationship-map.coverage', {}, identity)
    assert.equal(result.state, state)
    assert.ok('error' in result)
    assert.deepEqual([result.error.message, result.error.statusCode, result.error.retryAfter], ['Nope', status, 30])
  }
})

test('a live session that the backend refuses is not a session that ended', async () => {
  respond(() => Response.json({ error: 'SESSION_NOT_ACCEPTED', message: 'Nope', statusCode: 401 }, { status: 401 }))
  const refused = (error: unknown) => error instanceof AdminRequestError && error.state === 'unavailable' && error.statusCode === 401
  assert.equal((await loadOperation('relationship-map.coverage', {}, identity)).state, 'unavailable')
  await assert.rejects(writeOperation('tickers.remove', { body: { ticker: 'SPY', region: 'us', reason: 'removed_by_request' } }), refused)
  await assert.rejects(openResource({ resource_type: 'ai_run', resource_id: 'one', reason: 'Fixture' }), refused)
})

test('an answer that is not the expected JSON is malformed, never empty', async () => {
  respond(() => new Response('<!DOCTYPE html>'))
  assert.equal((await loadOperation('relationship-map.coverage', {}, identity)).state, 'malformed')
  respond(() => Response.json({}))
  assert.equal((await loadOperation('relationship-map.coverage', {}, () => { throw Error('shape') })).state, 'malformed')
  assert.deepEqual(await loadOperation('relationship-map.coverage', {}, identity), { state: 'ok', data: {} })
  respond(() => new Response('<!DOCTYPE html>', { status: 500 }))
  await assert.rejects(readOperation('relationship-map.coverage', {}), error => error instanceof AdminRequestError && error.state === 'unavailable' && !error.message.includes('DOCTYPE'))
})

test('a lost connection is unavailable and a cancelled request is not a failure', async () => {
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => { init.signal?.throwIfAborted(); throw new TypeError('network') })
  assert.equal((await loadOperation('relationship-map.coverage', {}, identity)).state, 'unavailable')
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(readOperation('relationship-map.coverage', {}, controller.signal), error => !(error instanceof AdminRequestError))
})

test('a private resource keeps its headers for the audit record', async () => {
  respond(() => new Response('bytes', { headers: { 'X-Audit-Id': 'audit-1' } }))
  const response = await openResource({ resource_type: 'ai_run', resource_id: 'one', reason: 'Fixture' })
  assert.equal(response.headers.get('X-Audit-Id'), 'audit-1')
})
