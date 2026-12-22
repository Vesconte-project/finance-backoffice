import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, test, vi } from 'vitest'
import * as route from '../app/api/admin/[...operation]/route'
import { OPERATIONS, type Operation, type OperationId } from '../lib/admin-api/operations'

const BACKEND = 'https://backend.fixture.invalid'
const ORIGIN = 'https://backoffice.fixture.invalid'
const PRIVATE = 'private-credential-never-echo'
const JOB = { job_id: 'job-1', status: 'failed', analysis_type: 'data_ops_rebuild', params: { domain: 'market', mode: 'rebuild_missing_only', dry_run: true, scope: { scope_type: 'ticker', ticker: 'SPY' } } }

let session: string | null
let me: () => Response
let upstream: (path: string) => Response
let calls: string[]
let bodies: unknown[]

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: session, getToken: async () => 'fixture-token' }) }))

const admitted = () => Response.json({ user_id: randomUUID(), permissions: ['backoffice.access'] })
beforeEach(() => {
  session = 'fixture-user'; me = admitted; calls = []; bodies = []
  upstream = path => Response.json(path.endsWith('/rebuild-jobs/job-1') ? JOB : { ok: true })
  vi.stubEnv('BACKEND_BASE_URL', BACKEND)
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    const path = String(url).replace(BACKEND, '')
    calls.push(`${init.method} ${path}`)
    if (init.body) bodies.push(JSON.parse(String(init.body)))
    return path === '/v1/admin/me' ? me() : upstream(path)
  })
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const get = (path: string, init?: RequestInit) => route.GET(new Request(`${ORIGIN}/api/admin/${path}`, init))
const WRITE = { Origin: ORIGIN, Host: new URL(ORIGIN).host, 'Content-Type': 'application/json' }
const post = (path: string, body: BodyInit = '{}', headers: Record<string, string> = WRITE) =>
  route.POST(new Request(`${ORIGIN}/api/admin/${path}`, { method: 'POST', headers, body, duplex: 'half' } as RequestInit))

// The smallest valid input of the operations that need one.
const INPUT: Partial<Record<OperationId, { path?: string; body?: unknown }>> = {
  'resource-access': { body: { resource_type: 'ai_run', resource_id: 'one', reason: 'Fixture' } },
  'data-ops.coverage': { path: '?domain=market&entity_key=SPY' },
  'data-ops.coverage-gaps': { path: '?domain=market&entity_key=SPY' },
  'data-ops.jobs.detail': { path: '/job-1' },
  'data-ops.jobs.retry': { path: '/job-1' },
  'data-ops.jobs.create': { body: { domain: 'market', mode: 'rebuild_missing_only', dry_run: true, scope: { scope_type: 'ticker', ticker: 'SPY' } } },
  'entities.resolve': { path: '?symbol=SPY' },
  'tickers.status': { path: '?ticker=SPY' },
  'tickers.onboarding-preview': { path: '?q=spy' },
  'tickers.request': { body: { ticker: 'SPY' } },
  'tickers.backfill-bulk': { body: { tickers: ['SPY'] } },
  'tickers.remove': { body: { ticker: 'SPY' } },
  'market.technical-series': { path: '/SPY?indicators=sma_20' },
}
// Literal on purpose: a target read from the table would agree with a wrong path.
const TARGETS: Record<OperationId, string> = {
  'contracts.read': 'GET /v1/admin/contracts',
  'resource-access': 'POST /v1/admin/resource-access',
  'operational-state.read': 'GET /v1/admin/operational-state',
  'operational-state.restricted': 'GET /v1/admin/operational-state?level=restricted',
  'prefect.overview': 'GET /v1/admin/ops/prefect/overview',
  'data-control.coverage': 'GET /v1/admin/data-control/coverage',
  'data-control.sources': 'GET /v1/admin/data-control/sources',
  'data-control.domains': 'GET /v1/admin/data-control/domains',
  'data-control.calendar': 'GET /v1/admin/data-control/calendar',
  'data-control.disclosures': 'GET /v1/admin/data-control/disclosures',
  'data-ops.health': 'GET /v1/admin/analyst/data-ops/health',
  'data-ops.inventory': 'GET /v1/admin/analyst/data-ops/inventory',
  'data-ops.coverage': 'GET /v1/admin/analyst/data-ops/coverage?domain=market&entity_key=SPY',
  'data-ops.coverage-gaps': 'GET /v1/admin/analyst/data-ops/coverage-gaps?domain=market&entity_key=SPY',
  'data-ops.jobs.list': 'GET /v1/admin/analyst/data-ops/rebuild-jobs',
  'data-ops.jobs.detail': 'GET /v1/admin/analyst/data-ops/rebuild-jobs/job-1',
  'data-ops.jobs.create': 'POST /v1/admin/analyst/data-ops/rebuild-jobs',
  'data-ops.jobs.retry': 'POST /v1/admin/analyst/data-ops/rebuild-jobs/job-1/retry',
  'entities.resolve': 'GET /v1/admin/entities/resolve?symbol=SPY',
  'entity-layer.summary': 'GET /v1/admin/analyst/entity-layer/summary',
  'entity-layer.dedup': 'GET /v1/admin/analyst/entity-layer/dedup',
  'entity-layer.tail': 'GET /v1/admin/analyst/entity-layer/tail',
  'entity-layer.source-health': 'GET /v1/admin/analyst/entity-layer/source-health',
  'entity-layer.review': 'GET /v1/admin/analyst/entity-layer/review',
  'entity-layer.entities': 'GET /v1/admin/analyst/entity-layer/entities',
  'relationship-map.source-health': 'GET /v1/admin/relationship-map/source-health',
  'relationship-map.coverage': 'GET /v1/admin/analyst/relationship-map/coverage',
  'relationship-map.frontier': 'GET /v1/admin/analyst/relationship-map/frontier',
  'tickers.status': 'GET /v1/admin/tickers/status?ticker=SPY',
  'tickers.onboarding-preview': 'GET /v1/admin/tickers/onboarding-preview?q=spy',
  'tickers.request': 'POST /v1/admin/tickers/request',
  'tickers.backfill-bulk': 'POST /v1/admin/tickers/backfill-bulk',
  'tickers.remove': 'POST /v1/admin/tickers/remove',
  'models.active-pointers': 'GET /v1/admin/analyst/registry/active-pointers?environment=production',
  'models.daily-inference': 'GET /v1/admin/analyst/production/daily-inference?environment=production',
  'market.index': 'GET /v1/tickers/index',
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
const call = ({ operation, path, body }: typeof ALL[number]) => operation.method === 'GET' ? get(path) : post(path, JSON.stringify(body ?? {}))

test('the app has one operation route and one aggregate, and no other handler', () => {
  const files = readdirSync('app', { recursive: true, encoding: 'utf8' }).filter(file => /(?:^|\/)route\.[jt]sx?$/.test(file)).sort()
  assert.deepEqual(files, ['api/admin/[...operation]/route.ts', 'api/sidebar-state/route.ts'])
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
  const before = item.id === 'data-ops.jobs.retry' ? ['GET /v1/admin/analyst/data-ops/rebuild-jobs/job-1'] : []
  assert.deepEqual(calls, ['GET /v1/admin/me', ...before, item.target])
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

test('a hostile path never leaves the server', async () => {
  for (const path of ['', '/', 'me', 'nope', 'contracts.read/', 'contracts.read/extra', '/contracts.read', 'contracts.read//', '__proto__', 'constructor', 'toString',
    'v1/admin/contracts', '..%2f..%2fcontracts.read', '%2e%2e/contracts.read', 'market.filings', 'market.filings/', 'market.filings/%2e%2e', 'market.filings/%2E%2E%2Fadmin',
    'market.filings/SPY%2f..%2fadmin', 'market.filings/SPY%5cadmin', 'market.filings/SPY%252f', 'market.filings/SPY%00', 'market.filings/SP%0aY', 'market.filings//SPY',
    'market.filings/SPY/summary', 'market.filings/%EF%BC%8E%EF%BC%8E', 'market.filings/%E2%80%AESPY', 'market.filings/SPY%', 'market.filings/%ff', 'market.filings/SPY%3Fx=1', 'market.filings/SPY%23x',
    'data-ops.jobs.detail/..', 'data-ops.jobs.detail/a%2Fretry', 'data-ops.jobs.detail/a%20b', 'data-ops.jobs.detail/' + 'a'.repeat(129)]) {
    calls = []
    const response = await get(path)
    assert.ok([400, 404].includes(response.status), `${path} answered ${response.status}`)
    assert.deepEqual(calls.filter(entry => entry !== 'GET /v1/admin/me'), [], path)
  }
})

test('a query outside the table is refused and names the accepted parameters', async () => {
  for (const query of ['?unknown=1', '?limit=10&limit=20', '?limit=', '?limit=0', '?limit=501', '?limit=1e2', '?limit=-1', '?domain=%00', '?__proto__=1', `?domain=${'x'.repeat(201)}`]) {
    const response = await get(`data-control.sources${query}`)
    assert.equal(response.status, 400, query)
    assert.equal((await response.json()).error, 'INVALID_REQUEST')
  }
  assert.match((await (await get('data-control.sources?unknown=1')).json()).message, /accepts only: domain, limit/)
  assert.equal((await get('models.active-pointers?environment=staging')).status, 400, 'a fixed parameter is not a choice')
  assert.equal((await get('operational-state.read?level=restricted')).status, 400, 'the restricted level is its own operation')
  assert.equal((await get('data-ops.coverage?domain=market')).status, 400, 'a required parameter is missing')
  assert.ok(calls.every(entry => entry === 'GET /v1/admin/me'))
})

test('the wrong method is refused with the right one', async () => {
  const written = await get('tickers.request')
  assert.deepEqual([written.status, written.headers.get('allow')], [405, 'POST'])
  const read = await post('contracts.read')
  assert.deepEqual([read.status, read.headers.get('allow')], [405, 'GET'])
})

test('a write from anywhere else is refused before any call', async () => {
  const host = WRITE.Host
  for (const headers of [{ Host: host }, { Host: host, Origin: 'https://evil.example' }, { Host: host, Origin: 'null' }, { Host: host, Origin: `${ORIGIN}.evil.example` },
    { Host: host, Origin: `http://${host}` }, { Host: host, Origin: `${ORIGIN}:8443` }, { Origin: ORIGIN }, { Host: host, Origin: ORIGIN, 'Sec-Fetch-Site': 'cross-site' },
    { Host: host, Origin: ORIGIN, 'Sec-Fetch-Site': 'same-site' }, { Host: host, Origin: ORIGIN, 'Sec-Fetch-Site': 'none' }]) {
    const response = await post('tickers.request', '{"ticker":"SPY"}', { 'Content-Type': 'application/json', ...headers } as Record<string, string>)
    assert.equal(response.status, 403, JSON.stringify(headers))
    assert.equal((await response.json()).error, 'ORIGIN_REFUSED')
  }
  assert.deepEqual(calls, [])
  assert.equal((await post('tickers.request', '{"ticker":"SPY"}', { ...WRITE, 'Sec-Fetch-Site': 'same-origin' })).status, 200)
  assert.equal((await post('tickers.request', '{"ticker":"SPY"}', { ...WRITE, Host: 'internal.invalid', 'X-Forwarded-Host': host })).status, 200)
  assert.equal((await post('tickers.request', '{"ticker":"SPY"}', { ...WRITE, Host: 'localhost:3101', Origin: 'http://localhost:3101' })).status, 200)
})

test('a read from another site is refused before any call', async () => {
  for (const site of ['cross-site', 'same-site', 'none']) {
    const response = await get('contracts.read', { headers: { 'Sec-Fetch-Site': site } })
    assert.deepEqual([response.status, (await response.json()).error], [403, 'ORIGIN_REFUSED'])
  }
  assert.deepEqual(calls, [])
  assert.equal((await get('contracts.read', { headers: { 'Sec-Fetch-Site': 'same-origin' } })).status, 200)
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
  assert.equal((await post('tickers.remove', JSON.stringify({ ticker: 'SPY', reason: 'two\nlines' }))).status, 200)
})

test('a body that is not bounded, valid JSON of the operation is refused', async () => {
  const ticker = (value: unknown) => JSON.stringify(value)
  const cases: [string, number, Record<string, string>?][] = [
    ['private-body', 400], ['', 400], ['[]', 400], ['null', 400], ['"x"', 400], [ticker({}), 400], [ticker({ ticker: 1 }), 400], [ticker({ ticker: 'A/B' }), 400],
    [ticker({ ticker: 'SPY', extra: 1 }), 400], ['{"ticker":"SPY","__proto__":{"x":1}}', 400], [ticker({ ticker: 'SPY', history_limit: '5' }), 400],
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
  await get('tickers.status?ticker=%20spy%20&region=US&exchange=nyse')
  assert.equal(calls.at(-1), 'GET /v1/admin/tickers/status?ticker=SPY&region=us&exchange=NYSE')
  await get('market.filings/%5egspc?limit=5')
  assert.equal(calls.at(-1), 'GET /v1/tickers/%5EGSPC/filings?limit=5')
  await post('tickers.backfill-bulk', JSON.stringify({ tickers: ['spy', 'SPY ', 'qqq'], region: 'us', exchange: null }))
  assert.deepEqual(bodies, [{ tickers: ['SPY', 'QQQ'], region: 'us' }])
})

test('the largest bulk request fits the body limit', async () => {
  const tickers = Array.from({ length: 500 }, (_, index) => `ABCDEFGHIJKLM${String(index).padStart(3, '0')}`)
  assert.equal((await post('tickers.backfill-bulk', JSON.stringify({ tickers }))).status, 200)
  assert.equal((await post('tickers.backfill-bulk', JSON.stringify({ tickers: [...tickers, 'SPY'] }))).status, 400)
})

test('a repair states its scope and its dry run, and never wipes', async () => {
  const job = { domain: 'market', mode: 'rebuild_missing_only', dry_run: false, scope: { scope_type: 'ticker', ticker: 'SPY' } }
  const refusals = [{ ...job, mode: 'wipe_rebuild' }, { ...job, confirm_phrase: 'x' }, { ...job, domain: 'macro' }, { ...job, domain: 'release-calendar' },
    { ...job, dry_run: undefined }, { ...job, dry_run: 'true' }, { ...job, scope: undefined }, { ...job, scope: {} }, { ...job, scope: { scope_type: 'ticker' } },
    { ...job, scope: { scope_type: 'whole_domain', ticker: 'SPY' } }, { ...job, scope: { scope_type: 'series_key', series_key: 'X' } }, { ...job, scope: { scope_type: 'region' } },
    { ...job, scope: { scope_type: 'date_range', start_date: '2026-01-01' } }]
  for (const body of refusals) assert.equal((await post('data-ops.jobs.create', JSON.stringify(body))).status, 400, JSON.stringify(body))
  assert.deepEqual(bodies, [])
  assert.equal((await post('data-ops.jobs.create', JSON.stringify(job))).status, 200)
  assert.deepEqual(bodies, [job])
})

test('a retry is refused from the stored job, before the write', async () => {
  for (const [job, status, message] of [[{ ...JOB, params: { domain: 'market', mode: 'wipe_rebuild' } }, 409, /wipe job/],
    [{ ...JOB, params: { ...JOB.params, dry_run: false, scope: { scope_type: 'series_key', series_key: 'X' } } }, 409, /exact scope/], [{ ...JOB, status: 'running' }, 409, /Only failed/], [{}, 502, /unavailable/]] as const) {
    calls = []; upstream = () => Response.json(job)
    const response = await post('data-ops.jobs.retry/job-1')
    assert.equal(response.status, status)
    assert.match((await response.json()).message, message)
    assert.ok(calls.every(entry => entry.startsWith('GET ')))
  }
})

test('backend refusals keep their status, reason and wait; server errors keep nothing', async () => {
  upstream = () => Response.json({ detail: 'Job already running.' }, { status: 409 })
  assert.deepEqual(await (await get('contracts.read')).json(), { error: 'ADMINISTRATIVE_REQUEST_REFUSED', message: 'Job already running.', statusCode: 409 })
  upstream = () => Response.json({ detail: PRIVATE }, { status: 429, headers: { 'Retry-After': '17' } })
  const limited = await get('contracts.read')
  assert.deepEqual([limited.status, limited.headers.get('retry-after')], [429, '17'])
  me = () => Response.json({}, { status: 429, headers: { 'Retry-After': '9' } })
  assert.equal((await get('contracts.read')).headers.get('retry-after'), '9')
  me = admitted
  for (const [answer, status, code] of [[() => Response.json({ detail: PRIVATE }, { status: 403 }), 403, 'ADMINISTRATIVE_REQUEST_REFUSED'],
    [() => Response.json({ detail: PRIVATE }, { status: 500 }), 500, 'ADMINISTRATIVE_REQUEST_REFUSED'], [() => new Response(PRIVATE), 502, 'MALFORMED_RESPONSE'],
    [() => { throw Error(PRIVATE) }, 502, 'ADMINISTRATIVE_REQUEST_REFUSED']] as const) {
    upstream = answer
    const response = await get('contracts.read')
    const text = await response.text()
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(JSON.parse(text).error, code)
    assert.doesNotMatch(text, new RegExp(PRIVATE))
  }
})

test('a private resource passes through with its audit headers and no others', async () => {
  upstream = () => new Response('bytes', { headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment', 'X-Audit-Id': 'audit-1', 'Set-Cookie': 'a=b', 'X-Internal': PRIVATE } })
  const response = await post('resource-access', JSON.stringify(INPUT['resource-access']!.body))
  assert.equal(await response.text(), 'bytes')
  assert.deepEqual(Object.fromEntries(response.headers), { 'cache-control': 'private, no-store', 'content-disposition': 'attachment',
    'content-type': 'application/octet-stream', 'x-audit-id': 'audit-1', 'x-content-type-options': 'nosniff' })
})
