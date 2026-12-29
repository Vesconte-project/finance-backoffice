import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, test, vi } from 'vitest'
import * as route from '../app/api/admin/[...operation]/route'
import { errorResponse, jsonResponse } from '../lib/admin-api/http'
import { findOperation, OPERATIONS, type Operation, type OperationId } from '../lib/admin-api/operations'
import { runOperation } from '../lib/admin-api/server'
import { readUpstreamJson } from '../lib/admin-api/upstream'
import { requireAdminUser } from '../lib/admin-auth'

const BACKEND = 'https://backend.fixture.invalid'
const ORIGIN = 'https://backoffice.fixture.invalid'
const ACCOUNT = '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b'
const PRIVATE = 'private-credential-never-echo'

let session: string | null
let me: () => Response
let upstream: () => Response
let calls: string[]
let bodies: unknown[]

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: session, getToken: async () => 'fixture-token' }) }))

const admitted = () => Response.json({ user_id: randomUUID(), permissions: ['backoffice.access'] })
beforeEach(() => {
  session = 'fixture-user'; me = admitted; calls = []; bodies = []
  upstream = () => Response.json({ ok: true })
  vi.stubEnv('BACKEND_BASE_URL', BACKEND)
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    const path = String(url).replace(BACKEND, '')
    calls.push(`${init.method} ${path}`)
    if (init.body) bodies.push(JSON.parse(String(init.body)))
    return path === '/v1/admin/me' ? me() : upstream()
  })
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const get = (path: string, init?: RequestInit) => route.GET(new Request(`${ORIGIN}/api/admin/${path}`, init))
// The same input for a read that the route does not answer: a server page makes it.
const onServer = async (path: string): Promise<Response> => {
  try {
    const { pathname, searchParams } = new URL(`${ORIGIN}/${path}`)
    const [id, ...params] = pathname.slice(1).split('/').map(decodeURIComponent)
    return jsonResponse(await readUpstreamJson(await runOperation(await requireAdminUser(), findOperation(id)!, { params, query: searchParams })))
  } catch (error) { return errorResponse(error) }
}
const WRITE = { Origin: ORIGIN, Host: new URL(ORIGIN).host, 'Content-Type': 'application/json' }
const post = (path: string, body: BodyInit = '{}', headers: Record<string, string> = WRITE) =>
  route.POST(new Request(`${ORIGIN}/api/admin/${path}`, { method: 'POST', headers, body, duplex: 'half' } as RequestInit))

// The smallest valid input of the operations that need one.
const INPUT: Partial<Record<OperationId, { path?: string; body?: unknown }>> = {
  'resource-access': { body: { resource_type: 'ai_run', resource_id: 'one', reason: 'Fixture' } },
  'data-ops.coverage': { path: '?domain=market&entity_key=SPY' },
  'data-ops.jobs.detail': { path: '/job-1' },
  'data-ops.history-restorations.decide': { body: { symbol: 'AF.PA', plan_digest: 'a'.repeat(64), decision: 'approve', reason: 'Checked.' } },
  'data-ops.jobs.create': { body: { domain: 'market', mode: 'rebuild_from_start_date', dry_run: true, scope: { scope_type: 'ticker', ticker: 'SPY', start_date: '2026-01-02', end_date: '2026-01-02' } } },
  'entities.resolve': { path: '?symbol=SPY' },
  'tickers.onboarding-preview': { path: '?q=spy' },
  'accounts.detail': { path: `/${ACCOUNT}` },
  'ai-access.turn': { body: { channel: 'connector', kind: 'tool', key: 'company_brief', on: false } },
  'tickers.request': { body: { ticker: 'SPY', region: 'us' } },
  'tickers.backfill-bulk': { body: { tickers: ['SPY'], region: 'us' } },
  'tickers.remove': { body: { ticker: 'SPY', region: 'us', reason: 'removed_by_request' } },
  'market.technical-series': { path: '/SPY?indicators=sma_20' },
}
// Literal on purpose: a target read from the table would agree with a wrong path.
const TARGETS: Record<OperationId, string> = {
  'contracts.read': 'GET /v1/admin/contracts',
  'resource-access': 'POST /v1/admin/resource-access',
  'operational-state.read': 'GET /v1/admin/operational-state',
  'prefect.overview': 'GET /v1/admin/ops/prefect/overview',
  'ops.pipelines': 'GET /v1/admin/ops/pipelines',
  'ops.configuration': 'GET /v1/admin/ops/configuration',
  'access.audit': 'GET /v1/admin/access/audit',
  'access.roles': 'GET /v1/admin/access/roles',
  'ai-access.switches': 'GET /v1/admin/ai-access/switches',
  'ai-access.turn': 'POST /v1/admin/ai-access/switches',
  'accounts.list': 'GET /v1/admin/accounts',
  'accounts.detail': `GET /v1/admin/accounts/${ACCOUNT}`,
  'usage.monthly': 'GET /v1/admin/usage/monthly',
  'data-control.coverage': 'GET /v1/admin/data-control/coverage',
  'data-control.domains': 'GET /v1/admin/data-control/domains',
  'data-control.quality': 'GET /v1/admin/data-control/quality',
  'data-control.sources': 'GET /v1/admin/data-control/sources',
  'data-ops.coverage': 'GET /v1/admin/analyst/data-ops/coverage?domain=market&entity_key=SPY',
  'data-ops.jobs.list': 'GET /v1/admin/analyst/data-ops/rebuild-jobs',
  'data-ops.jobs.detail': 'GET /v1/admin/analyst/data-ops/rebuild-jobs/job-1',
  'data-ops.jobs.create': 'POST /v1/admin/analyst/data-ops/rebuild-jobs',
  'data-ops.history-restorations.decide': 'POST /v1/admin/analyst/data-ops/history-restorations',
  'data-ops.duplicates': 'GET /v1/admin/analyst/data-ops/duplicates',
  'entities.resolve': 'GET /v1/admin/entities/resolve?symbol=SPY',
  'entity-layer.tail': 'GET /v1/admin/analyst/entity-layer/tail',
  'entity-layer.source-health': 'GET /v1/admin/analyst/entity-layer/source-health',
  'entity-layer.review': 'GET /v1/admin/analyst/entity-layer/review',
  'entity-layer.entities': 'GET /v1/admin/analyst/entity-layer/entities',
  'relationship-map.source-health': 'GET /v1/admin/relationship-map/source-health',
  'relationship-map.coverage': 'GET /v1/admin/analyst/relationship-map/coverage',
  'relationship-map.frontier': 'GET /v1/admin/analyst/relationship-map/frontier',
  'tickers.onboarding-preview': 'GET /v1/admin/tickers/onboarding-preview?q=spy',
  'tickers.requests': 'GET /v1/admin/tickers/requests',
  'tickers.lifecycle': 'GET /v1/admin/tickers/lifecycle',
  'tickers.summary': 'GET /v1/admin/tickers/SPY/summary',
  'tickers.ohlc': 'GET /v1/admin/tickers/SPY/ohlc',
  'tickers.market-metrics': 'GET /v1/admin/tickers/SPY/market-metrics',
  'tickers.financial-statements': 'GET /v1/admin/tickers/SPY/financial-statements',
  'tickers.filings': 'GET /v1/admin/tickers/SPY/filings',
  'tickers.corporate-actions': 'GET /v1/admin/tickers/SPY/corporate-actions',
  'tickers.earnings-events': 'GET /v1/admin/tickers/SPY/earnings-events',
  'tickers.earnings-events.latest': 'GET /v1/admin/tickers/SPY/earnings-events/latest',
  'tickers.request': 'POST /v1/admin/tickers/request',
  'tickers.backfill-bulk': 'POST /v1/admin/tickers/backfill-bulk',
  'tickers.remove': 'POST /v1/admin/tickers/remove',
  'market.index': 'GET /v1/instruments/index',
  'market.profile': 'GET /v1/tickers/SPY/profile',
  'market.summary': 'GET /v1/tickers/SPY/summary',
  'market.readings': 'GET /v1/tickers/SPY/readings',
  'market.scorecard': 'GET /v1/tickers/SPY/scorecard',
  'market.history': 'GET /v1/tickers/SPY/history',
  'market.ohlc': 'GET /v1/tickers/SPY/ohlc',
  'market.technical-series': 'GET /v1/tickers/SPY/technical-series?indicators=sma_20',
  'market.events': 'GET /v1/tickers/SPY/events',
  'market.disclosures': 'GET /v1/tickers/SPY/disclosures',
  'market.filings': 'GET /v1/tickers/SPY/filings',
  'market.corporate-actions': 'GET /v1/tickers/SPY/corporate-actions',
  'market.earnings-events': 'GET /v1/tickers/SPY/earnings-events',
  'market.earnings-events.latest': 'GET /v1/tickers/SPY/earnings-events/latest',
  'market.financial-statements': 'GET /v1/tickers/SPY/financial-statements',
  'market.market-metrics': 'GET /v1/tickers/SPY/market-metrics',
}
const ALL = (Object.entries(OPERATIONS) as [OperationId, Operation][]).map(([id, operation]) => {
  const { path = operation.params.ticker ? '/SPY' : '', body } = INPUT[id] ?? {}
  return { id, operation, path: id + path, body, target: TARGETS[id] }
})
const call = ({ operation, path, body }: typeof ALL[number]) => !operation.browser ? onServer(path) : operation.method === 'GET' ? get(path) : post(path, JSON.stringify(body ?? {}))

test('the app has one operation route and no other handler', () => {
  const files = readdirSync('app', { recursive: true, encoding: 'utf8' }).filter(file => /(?:^|\/)route\.[jt]sx?$/.test(file)).sort()
  assert.deepEqual(files, ['api/admin/[...operation]/route.ts'])
  assert.deepEqual(Object.keys(route).sort(), ['GET', 'POST'])
})

test('nothing else in the code calls the network', () => {
  const files = ['app', 'components', 'lib'].flatMap(root => readdirSync(root, { recursive: true, encoding: 'utf8' }).map(file => `${root}/${file}`))
    .filter(file => /\.tsx?$/.test(file) && /(?<!sec-)\bfetch\b|XMLHttpRequest|sendBeacon|'use server'|"use server"/.test(readFileSync(file, 'utf8')))
  assert.deepEqual(files.sort(), ['lib/admin-api/client.ts', 'lib/admin-api/upstream.ts'])
})

test('no identity shortcut or shared credential exists', () => {
  const source = ['lib/admin-auth.ts', 'proxy.ts', ...readdirSync('lib/admin-api').map(file => `lib/admin-api/${file}`)].map(path => readFileSync(path, 'utf8')).join('\n')
  assert.doesNotMatch(source, /ADMIN_EMAIL_ALLOWLIST|ADMIN_AUTH_BYPASS|BACKOFFICE_AUTH_MODE|BACKEND_SERVICE_TOKEN|BACKEND_SHARED_SECRET|currentUser/)
})

test.each(ALL)('$id is admitted, then reaches one backend operation', async item => {
  const response = await call(item)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(calls, ['GET /v1/admin/me', item.target])
})

test.each(ALL)('$id never reaches its operation without admission', async item => {
  session = null
  assert.equal((await call(item)).status, 401)
  assert.deepEqual(calls, [])
  session = 'fixture-user'
  for (const [answer, status] of [[() => Response.json({}, { status: 403 }), 403], [() => Response.json({ user_id: randomUUID(), permissions: ['other'] }), 403],
    [() => Response.json({ user_id: randomUUID(), permissions: 'backoffice.access' }), 503], [() => Response.json({ user_id: randomUUID(), permissions: ['backoffice.access', 1] }), 503],
    [() => Response.json({ permissions: ['backoffice.access'] }), 503], [() => new Response('{', { headers: { 'Content-Type': 'application/json' } }), 503],
    [() => new Response(PRIVATE, { status: 500 }), 500]] as const) {
    calls = []; me = answer
    const response = await call(item)
    assert.equal(response.status, status)
    assert.doesNotMatch(await response.text(), new RegExp(PRIVATE))
    assert.deepEqual(calls, ['GET /v1/admin/me'])
  }
})

test.each(ALL.filter(({ operation }) => !operation.browser))('$id does not go to the browser', async ({ path }) => {
  upstream = () => Response.json({ items: [{ validation_reason: PRIVATE }] })
  const response = await get(path)
  assert.deepEqual([response.status, (await response.json()).error], [404, 'UNKNOWN_OPERATION'])
  assert.deepEqual(calls, ['GET /v1/admin/me'])
})

test('a hostile path never leaves the server', async () => {
  for (const path of ['', '/', 'me', 'nope', 'market.index/', 'market.index/extra', '/market.index', 'market.index//', '__proto__', 'constructor', 'toString',
    'v1/admin/contracts', '..%2f..%2fmarket.index', '%2e%2e/market.index', 'market.filings', 'market.filings/', 'market.filings/%2e%2e', 'market.filings/%2E%2E%2Fadmin',
    'market.filings/SPY%2f..%2fadmin', 'market.filings/SPY%5cadmin', 'market.filings/SPY%252f', 'market.filings/SPY%00', 'market.filings/SP%0aY', 'market.filings//SPY',
    'market.filings/SPY/summary', 'market.filings/%EF%BC%8E%EF%BC%8E', 'market.filings/%E2%80%AESPY', 'market.filings/SPY%', 'market.filings/%ff', 'market.filings/SPY%3Fx=1', 'market.filings/SPY%23x',
    'data-ops.jobs.detail/..', 'data-ops.jobs.detail/a%2Fretry', 'data-ops.jobs.detail/a%20b', 'data-ops.jobs.detail/' + 'a'.repeat(129)]) {
    calls = []
    const response = await get(path)
    assert.ok([400, 404].includes(response.status), `${path} answered ${response.status}`)
    assert.deepEqual(calls.filter(entry => entry !== 'GET /v1/admin/me'), [], path)
  }
})

test('a job identifier is one plain segment', async () => {
  for (const path of ['a%2Fretry', 'a%20b', 'a'.repeat(129), 'a/retry', '%2e%2e%2f']) assert.equal((await onServer(`data-ops.jobs.detail/${path}`)).status, 400, path)
  assert.ok(calls.every(entry => entry === 'GET /v1/admin/me'))
})

test('a query outside the table is refused and names the accepted parameters', async () => {
  for (const query of ['?unknown=1', '?limit=10&limit=20', '?limit=', '?limit=0', '?limit=501', '?limit=1e2', '?limit=-1', '?formType=%00', '?__proto__=1', `?formType=${'x'.repeat(201)}`]) {
    const response = await get(`market.filings/SPY${query}`)
    assert.equal(response.status, 400, query)
    assert.equal((await response.json()).error, 'INVALID_REQUEST')
  }
  assert.match((await (await get('market.filings/SPY?unknown=1')).json()).message, /accepts only: formType, asOf/)
  assert.equal((await onServer('operational-state.read?level=restricted')).status, 400, 'no page reads the restricted level')
  assert.equal((await onServer('data-ops.coverage?domain=market')).status, 400, 'a required parameter is missing')
  assert.ok(calls.every(entry => entry === 'GET /v1/admin/me'))
})

test('the wrong method is refused with the right one', async () => {
  const written = await get('tickers.request')
  assert.deepEqual([written.status, written.headers.get('allow')], [405, 'POST'])
  const read = await post('market.index')
  assert.deepEqual([read.status, read.headers.get('allow')], [405, 'GET'])
})

test('a write from anywhere else is refused before any call', async () => {
  const host = WRITE.Host
  for (const headers of [{ Host: host }, { Host: host, Origin: 'https://evil.example' }, { Host: host, Origin: 'null' }, { Host: host, Origin: `${ORIGIN}.evil.example` },
    { Host: host, Origin: `http://${host}` }, { Host: host, Origin: `${ORIGIN}:8443` }, { Origin: ORIGIN }, { Host: host, Origin: ORIGIN, 'Sec-Fetch-Site': 'cross-site' },
    { Host: host, Origin: ORIGIN, 'Sec-Fetch-Site': 'same-site' }, { Host: host, Origin: ORIGIN, 'Sec-Fetch-Site': 'none' }]) {
    const response = await post('tickers.request', '{"ticker":"SPY","region":"us"}', { 'Content-Type': 'application/json', ...headers } as Record<string, string>)
    assert.equal(response.status, 403, JSON.stringify(headers))
    assert.equal((await response.json()).error, 'ORIGIN_REFUSED')
  }
  assert.deepEqual(calls, [])
  assert.equal((await post('tickers.request', '{"ticker":"SPY","region":"us"}', { ...WRITE, 'Sec-Fetch-Site': 'same-origin' })).status, 200)
  assert.equal((await post('tickers.request', '{"ticker":"SPY","region":"us"}', { ...WRITE, Host: 'internal.invalid', 'X-Forwarded-Host': host })).status, 200)
  assert.equal((await post('tickers.request', '{"ticker":"SPY","region":"us"}', { ...WRITE, Host: 'localhost:3101', Origin: 'http://localhost:3101' })).status, 200)
})

test('a read from another site is refused before any call', async () => {
  for (const site of ['cross-site', 'same-site', 'none']) {
    const response = await get('market.index', { headers: { 'Sec-Fetch-Site': site } })
    assert.deepEqual([response.status, (await response.json()).error], [403, 'ORIGIN_REFUSED'])
  }
  assert.deepEqual(calls, [])
  assert.equal((await get('market.index', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).status, 200)
})

test('a written reason may have lines and tabs, and goes on as written', async () => {
  const access = { resource_type: 'ai_run', resource_id: 'one' }
  for (const reason of ['two\nlines', 'two\r\nlines', 'tab\there', 'x'.repeat(500)]) {
    bodies = []
    assert.equal((await post('resource-access', JSON.stringify({ ...access, reason }))).status, 200, JSON.stringify(reason))
    assert.deepEqual(bodies, [{ ...access, reason }])
  }
  bodies = []
  for (const reason of ['', ' \n\t', 'x'.repeat(501), 'nul\u0000', 'escape\u001b[31m', 'next\u0085line']) {
    const response = await post('resource-access', JSON.stringify({ ...access, reason }))
    assert.equal(response.status, 400, JSON.stringify(reason))
    assert.match((await response.json()).message, /^reason must be text of 1 to 500 characters/)
  }
  assert.deepEqual(bodies, [])
})

test('a body that is not bounded, valid JSON of the operation is refused', async () => {
  const ticker = (value: unknown) => JSON.stringify(value)
  const cases: [string, number, Record<string, string>?][] = [
    ['private-body', 400], ['', 400], ['[]', 400], ['null', 400], ['"x"', 400], [ticker({}), 400], [ticker({ ticker: 1, region: 'us' }), 400], [ticker({ ticker: 'A/B', region: 'us' }), 400],
    [ticker({ ticker: 'SPY', region: 'us', extra: 1 }), 400], ['{"ticker":"SPY","region":"us","__proto__":{"x":1}}', 400], [ticker({ ticker: 'SPY', region: 'us', start: '2026-01-01' }), 400], [ticker({ ticker: 'SPY', region: 'us', history_limit: 5 }), 400], [ticker({ ticker: 'SPY', region: 'us', instrument_type_hint: 'x' }), 400],
    [ticker({ ticker: 'SPY', padding: 'x'.repeat(9000) }), 413], ['é'.repeat(4097), 413],
    [ticker({ ticker: 'SPY' }), 415, { ...WRITE, 'Content-Type': 'text/plain' }], [ticker({ ticker: 'SPY' }), 415, { ...WRITE, 'Content-Type': 'application/json-patch+json' }],
    [ticker({ ticker: 'SPY' }), 413, { ...WRITE, 'Content-Length': '8193' }],
  ]
  for (const [body, status, headers] of cases) {
    const response = await post('tickers.request', body, headers)
    assert.equal(response.status, status, body.slice(0, 60))
    assert.doesNotMatch(await response.text(), /private-body/)
  }
  assert.equal((await post('tickers.request', new Uint8Array([0x22, 0xff, 0x22]))).status, 400, 'invalid UTF-8')
  assert.ok(calls.every(entry => entry === 'GET /v1/admin/me'))
})

test('a body without Content-Length is stopped at the byte limit', async () => {
  let reads = 0, cancelled = false
  const body = new ReadableStream<Uint8Array>({ pull(controller) { reads++; controller.enqueue(new Uint8Array(4096)) }, cancel() { cancelled = true } }, { highWaterMark: 0 })
  assert.equal((await post('tickers.request', body)).status, 413)
  assert.equal(reads, 3)
  assert.equal(cancelled, true)
})

test('the values that leave are the normalized ones', async () => {
  await onServer('tickers.onboarding-preview?q=spy&region_hint=US')
  assert.equal(calls.at(-1), 'GET /v1/admin/tickers/onboarding-preview?q=spy&region_hint=us')
  await onServer('entities.resolve?symbol=%20spy%20')
  assert.equal(calls.at(-1), 'GET /v1/admin/entities/resolve?symbol=SPY')
  await get('market.filings/%5egspc?limit=5')
  assert.equal(calls.at(-1), 'GET /v1/tickers/%5EGSPC/filings?limit=5')
  await post('tickers.backfill-bulk', JSON.stringify({ tickers: ['spy', 'SPY ', 'qqq'], region: 'us', exchange: null }))
  await post('tickers.request', JSON.stringify({ ticker: ' spy ', region: 'us', exchange: 'nyse' }))
  assert.deepEqual(bodies, [{ tickers: ['SPY', 'QQQ'], region: 'us' }, { ticker: 'SPY', region: 'us', exchange: 'NYSE' }])
})

test('a request about a ticker states its region, and never falls to us', async () => {
  for (const [id, body] of [['tickers.request', { ticker: 'SPY' }], ['tickers.backfill-bulk', { tickers: ['SPY'] }], ['tickers.remove', { ticker: 'SPY', reason: 'removed_by_request' }]] as const)
    for (const region of [undefined, null, '', ' ', 'u/s']) {
      const response = await post(id, JSON.stringify({ ...body, region }))
      assert.equal(response.status, 400, `${id} ${region}`)
      assert.match((await response.json()).message, /^region /)
    }
  assert.equal((await onServer('tickers.onboarding-preview?q=spy&region_hint=')).status, 400)
  assert.deepEqual(bodies, [])
})

test('a new ticker goes to a region with a daily run, and any entry can be removed', async () => {
  for (const region of ['moon-1', 'global']) {
    assert.equal((await post('tickers.request', JSON.stringify({ ticker: 'SPY', region }))).status, 400)
    assert.equal((await post('tickers.backfill-bulk', JSON.stringify({ tickers: ['SPY'], region }))).status, 400)
  }
  assert.deepEqual(bodies, [])
  for (const region of ['us', 'eu', 'apac']) assert.equal((await post('tickers.request', JSON.stringify({ ticker: 'SPY', region }))).status, 200)
  assert.equal((await post('tickers.remove', JSON.stringify({ ticker: 'SPY', region: 'global', reason: 'removed_by_request' }))).status, 200)
})

test('a bulk request takes 60 tickers', async () => {
  const tickers = Array.from({ length: 60 }, (_, index) => `ABCDEFGHIJKLM${String(index).padStart(3, '0')}`)
  assert.equal((await post('tickers.backfill-bulk', JSON.stringify({ tickers, region: 'us' }))).status, 200)
  assert.equal((await post('tickers.backfill-bulk', JSON.stringify({ tickers: [...tickers, 'SPY'], region: 'us' }))).status, 400)
  assert.equal((await post('tickers.backfill-bulk', JSON.stringify({ tickers: [], region: 'us' }))).status, 400)
})

test('a removal gives the one reason the backoffice may store', async () => {
  for (const reason of [undefined, null, '', 'operator_removed_before_daily_build', 'asked by a person'])
    assert.equal((await post('tickers.remove', JSON.stringify({ ticker: 'SPY', region: 'us', reason }))).status, 400, String(reason))
  assert.deepEqual(bodies, [])
})

test('a repair is a dry run with its scope and dates, and never wipes', async () => {
  const scope = { scope_type: 'ticker', ticker: 'SPY', start_date: '2026-01-01', end_date: '2026-01-31' }
  const dates = { start_date: '2026-01-01', end_date: '2026-01-31' }
  const job = { domain: 'market', mode: 'rebuild_from_start_date', dry_run: true, scope }
  const refusals = [{ ...job, mode: 'wipe_rebuild' }, { ...job, mode: 'rebuild_missing_only' }, { ...job, confirm_phrase: 'x' }, { ...job, domain: 'macro' }, { ...job, domain: 'release-calendar' },
    { ...job, dry_run: undefined }, { ...job, dry_run: false }, { ...job, dry_run: 'true' }, { ...job, scope: undefined }, { ...job, scope: {} }, { ...job, scope: { ...scope, ticker: undefined } },
    { ...job, scope: { ...scope, scope_type: 'whole_domain' } }, { ...job, scope: { ...dates, scope_type: 'series_key', series_key: 'X' } }, { ...job, scope: { ...dates, scope_type: 'region' } },
    { ...job, scope: { ...dates, scope_type: 'date_range' } }, { ...job, scope: { ...scope, start_date: undefined } }, { ...job, scope: { ...scope, end_date: null } },
    { ...job, scope: { ...scope, start_date: '2026-02-01' } }, { ...job, scope: { ...scope, end_date: '2026-02-31' } }, { ...job, scope: { ...scope, end_date: '2026-99-99' } }, { ...job, scope: { ...scope, start_date: '2025-02-29' } },
    { ...job, scope: { ...dates, scope_type: 'region', region: 'mars' } }]
  for (const body of refusals) assert.equal((await post('data-ops.jobs.create', JSON.stringify(body))).status, 400, JSON.stringify(body))
  assert.deepEqual(bodies, [])
  const accepted = [job, { ...job, scope: { ...dates, scope_type: 'region', region: 'eu' } }, { ...job, scope: { ...dates, scope_type: 'whole_domain' } }, { ...job, scope: { ...scope, start_date: '2024-02-29' } }]
  for (const body of accepted) assert.equal((await post('data-ops.jobs.create', JSON.stringify(body))).status, 200)
  assert.deepEqual(bodies, accepted)
  assert.equal((await post('data-ops.jobs.retry/job-1')).status, 404)
})

test('a decision about a cut history names one plan, one answer and why', async () => {
  const decision = { symbol: 'AF.PA', plan_digest: 'a'.repeat(64), decision: 'approve', reason: 'Checked against\nthe filing.' }
  for (const changed of [{ symbol: '../x' }, { symbol: undefined }, { plan_digest: 'A'.repeat(64) }, { plan_digest: 'a'.repeat(63) }, { plan_digest: undefined }, { decision: 'yes' }, { decision: undefined }, { reason: '  ' }, { reason: 'x'.repeat(501) }, { reason: undefined }, { attempt: 2 }])
    assert.equal((await post('data-ops.history-restorations.decide', JSON.stringify({ ...decision, ...changed }))).status, 400, JSON.stringify(changed))
  assert.deepEqual(bodies, [])
  assert.equal((await post('data-ops.history-restorations.decide', JSON.stringify(decision))).status, 200)
  assert.deepEqual(bodies, [decision])
})

test('only the status of the requests is a list, and each value is read', async () => {
  await onServer('tickers.requests?status=active&status=suspended&status=active&region=us')
  assert.equal(calls.at(-1), 'GET /v1/admin/tickers/requests?status=active&status=suspended&region=us')
  await onServer('tickers.requests?review=overdue')
  assert.equal(calls.at(-1), 'GET /v1/admin/tickers/requests?review=overdue')
  for (const query of ['status=active&status=other', 'status=', 'region=us&region=eu', 'region=u1', `q=${'x'.repeat(33)}`, 'limit=201', 'review=late', 'review=overdue&review=overdue'])
    assert.equal((await onServer(`tickers.requests?${query}`)).status, 400, query)
})

test('identifiers, instants and months are exact', async () => {
  await onServer(`accounts.detail/${ACCOUNT.toUpperCase()}`)
  assert.equal(calls.at(-1), `GET /v1/admin/accounts/${ACCOUNT}`)
  await onServer('access.audit?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00.123456%2B01:00')
  assert.equal(calls.at(-1), 'GET /v1/admin/access/audit?from=2026-12-01T00%3A00%3A00Z&to=2026-12-02T00%3A00%3A00.123456%2B01%3A00')
  await onServer('usage.monthly?to_month=2026-11&months=12')
  assert.equal(calls.at(-1), 'GET /v1/admin/usage/monthly?to_month=2026-11&months=12')
  calls = []
  for (const path of ['accounts.detail/one', `accounts.detail/${ACCOUNT}0`, 'access.audit?from=2026-12-01', 'access.audit?from=2026-12-01T00:00:00', 'access.audit?from=2026-02-31T00:00:00Z', 'access.audit?from=2026-12-01T25:00:00Z', 'access.audit?actor_user_id=1',
    'usage.monthly?to_month=2026-13', 'usage.monthly?to_month=2026-1', 'usage.monthly?months=13', 'tickers.summary/%5EGSPC', 'tickers.summary/A_B', 'tickers.ohlc/SPY?page=1', 'tickers.ohlc/SPY?startDate=2026-01-01'])
    assert.equal((await onServer(path)).status, 400, path)
  assert.ok(calls.every(entry => entry === 'GET /v1/admin/me'))
})

test('backend refusals keep their status, reason and wait; server errors keep nothing', async () => {
  upstream = () => Response.json({ detail: 'Job already running.' }, { status: 409 })
  assert.deepEqual(await (await get('market.index')).json(), { error: 'ADMINISTRATIVE_REQUEST_REFUSED', message: 'Job already running.', statusCode: 409 })
  upstream = () => Response.json({ detail: PRIVATE }, { status: 429, headers: { 'Retry-After': '17' } })
  const limited = await get('market.index')
  assert.deepEqual([limited.status, limited.headers.get('retry-after')], [429, '17'])
  me = () => Response.json({}, { status: 429, headers: { 'Retry-After': '9' } })
  assert.equal((await get('market.index')).headers.get('retry-after'), '9')
  me = admitted
  for (const [answer, status, code] of [[() => Response.json({ detail: PRIVATE }, { status: 403 }), 403, 'ADMINISTRATIVE_REQUEST_REFUSED'],
    [() => Response.json({ detail: PRIVATE }, { status: 401 }), 401, 'SESSION_NOT_ACCEPTED'],
    [() => Response.json({ detail: PRIVATE }, { status: 500 }), 500, 'ADMINISTRATIVE_REQUEST_REFUSED'], [() => new Response(PRIVATE), 502, 'MALFORMED_RESPONSE'],
    [() => { throw Error(PRIVATE) }, 502, 'ADMINISTRATIVE_REQUEST_REFUSED']] as const) {
    upstream = answer
    const response = await get('market.index')
    const text = await response.text()
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(JSON.parse(text).error, code)
    assert.doesNotMatch(text, new RegExp(PRIVATE))
  }
})

// The answer of each write as the backend writes it (app/models.py at 4dbdef4), with free
// text where it may come, and what the browser gets of it.
const ENTRY = { registry_key: 'ABC|us|default', ticker: 'ABC', region: 'us', exchange: null, normalized_symbol: 'ABC', validation_flow_run_id: 'run-1', backfill_flow_run_id: null }
const WRITTEN: Partial<Record<OperationId, { sent: Record<string, unknown>; kept: Record<string, unknown> }>> = {
  'tickers.request': { sent: { validation_reason: PRIVATE }, kept: { ...ENTRY, result: 'scheduled', status: 'pending_validation', onboarding_flow_run_id: 'run-2' } },
  'tickers.remove': { sent: { validation_reason: PRIVATE }, kept: { ...ENTRY, result: 'scheduled', status: 'pending_removal', removal_flow_run_id: 'run-3' } },
  'tickers.backfill-bulk': { sent: {}, kept: { result: 'scheduled', requested_count: 1, flow_run_id: null, region: 'us' } },
  'data-ops.jobs.create': { sent: { ticker: 'MARKET', analysis_type: 'data_ops_rebuild', error_message: PRIVATE, worker_job_id: 'w', params: { note: PRIVATE }, result: { summary: PRIVATE } }, kept: { job_id: 'dataops-1', status: 'queued' } },
  'data-ops.history-restorations.decide': { sent: { reason: PRIVATE }, kept: { job_id: 'dataops-1', symbol: 'AF.PA', plan_digest: 'a'.repeat(64), decision: 'approve', attempt: 1, status: 'queued' } },
  'ai-access.turn': { sent: { note: PRIVATE }, kept: { channel: 'connector', kind: 'tool', key: 'company_brief', on: false } },
}

test.each(ALL.filter(({ operation }) => operation.access === 'write' && !operation.stream))('$id sends the browser only the declared fields of its answer', async item => {
  const written = WRITTEN[item.id]
  assert.ok(written, 'a new write needs its answer here')
  upstream = () => Response.json({ ...written.sent, ...written.kept, a_later_field: PRIVATE })
  const response = await call(item)
  assert.deepEqual([response.status, await response.json()], [200, written.kept])
  // A declared field with something inside does not go on, and one that is missing stays missing.
  const [first, ...others] = Object.keys(written.kept)
  upstream = () => Response.json({ [first]: { text: PRIVATE }, [others[0]]: [PRIVATE] })
  assert.deepEqual(await (await call(item)).json(), {})
  for (const answer of [[PRIVATE], PRIVATE, null]) {
    upstream = () => Response.json(answer)
    const malformed = await call(item), body = await malformed.text()
    assert.deepEqual([malformed.status, JSON.parse(body).error], [502, 'MALFORMED_RESPONSE'])
    assert.doesNotMatch(body, new RegExp(PRIVATE))
  }
})

test.each(ALL.filter(({ operation }) => operation.access === 'write'))('a refusal of $id gives only a reason written as one text', async item => {
  // The removal answers 409 with an object, and the validation 422 with a list that repeats the input.
  for (const [status, detail] of [[409, { error: 'ticker_removal_not_allowed', message: PRIVATE }], [422, [{ msg: PRIVATE, input: PRIVATE }]], [403, PRIVATE], [429, PRIVATE], [500, PRIVATE], [503, PRIVATE]] as const) {
    upstream = () => Response.json({ detail, message: PRIVATE, validation_reason: PRIVATE }, { status })
    const response = await call(item)
    assert.equal(response.status, status)
    assert.doesNotMatch(await response.text(), new RegExp(PRIVATE), String(status))
  }
  upstream = () => Response.json({ detail: 'Written for the operator.', result: PRIVATE }, { status: 409 })
  assert.deepEqual(await (await call(item)).json(), { error: 'ADMINISTRATIVE_REQUEST_REFUSED', message: 'Written for the operator.', statusCode: 409 })
})

test('a private resource passes through with its audit headers and no others', async () => {
  upstream = () => new Response('bytes', { headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment', 'X-Audit-Id': 'audit-1', 'Set-Cookie': 'a=b', 'X-Internal': PRIVATE } })
  const response = await post('resource-access', JSON.stringify(INPUT['resource-access']!.body))
  assert.equal(await response.text(), 'bytes')
  assert.deepEqual(Object.fromEntries(response.headers), { 'cache-control': 'private, no-store', 'content-disposition': 'attachment',
    'content-type': 'application/octet-stream', 'x-audit-id': 'audit-1', 'x-content-type-options': 'nosniff' })
})
