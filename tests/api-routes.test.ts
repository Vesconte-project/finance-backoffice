import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, test, vi } from 'vitest'

const BACKEND = 'https://backend.fixture.invalid'
type Handler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>
type Route = { file: string; method: 'GET' | 'POST'; query?: string; body?: unknown; params?: Record<string, string>; target: string }

// Every route handler and the one backend operation it reaches.
const ROUTES: Route[] = [
  { file: 'admin/resource-access', method: 'POST', body: { resource_type: 'ai_run', resource_id: 'one', reason: 'Fixture' }, target: '/v1/admin/resource-access' },
  { file: 'corporate-actions', method: 'GET', query: '?symbol=spy', target: '/v1/tickers/SPY/corporate-actions' },
  { file: 'data-control/calendar', method: 'GET', target: '/v1/admin/data-control/calendar' },
  { file: 'data-control/coverage', method: 'GET', query: '?limit=50', target: '/v1/admin/data-control/coverage?limit=50' },
  { file: 'data-control/disclosures', method: 'GET', target: '/v1/admin/data-control/disclosures' },
  { file: 'data-control/domains', method: 'GET', target: '/v1/admin/data-control/domains' },
  { file: 'data-control/sources', method: 'GET', target: '/v1/admin/data-control/sources' },
  { file: 'data-ops/coverage', method: 'GET', query: '?domain=market', target: '/v1/admin/analyst/data-ops/coverage?domain=market' },
  { file: 'data-ops/coverage-gaps', method: 'GET', target: '/v1/admin/analyst/data-ops/coverage-gaps' },
  { file: 'data-ops/inventory', method: 'GET', target: '/v1/admin/analyst/data-ops/inventory' },
  { file: 'data-ops/rebuild-jobs', method: 'GET', query: '?limit=80', target: '/v1/admin/analyst/data-ops/rebuild-jobs?limit=80' },
  { file: 'data-ops/rebuild-jobs', method: 'POST', body: { domain: 'market' }, target: '/v1/admin/analyst/data-ops/rebuild-jobs' },
  { file: 'data-ops/rebuild-jobs/[jobId]', method: 'GET', params: { jobId: 'job-1' }, target: '/v1/admin/analyst/data-ops/rebuild-jobs/job-1' },
  { file: 'data-ops/rebuild-jobs/[jobId]/retry', method: 'POST', params: { jobId: 'job-1' }, target: '/v1/admin/analyst/data-ops/rebuild-jobs/job-1/retry' },
  { file: 'earnings-events', method: 'GET', query: '?symbol=spy', target: '/v1/tickers/SPY/earnings-events' },
  { file: 'earnings-events/latest', method: 'GET', query: '?symbol=spy', target: '/v1/tickers/SPY/earnings-events/latest' },
  { file: 'entity-layer/dedup', method: 'GET', target: '/v1/admin/analyst/entity-layer/dedup' },
  { file: 'entity-layer/entities', method: 'GET', query: '?entityId=ent-1', target: '/v1/admin/analyst/entity-layer/entities?entityId=ent-1' },
  { file: 'entity-layer/review', method: 'GET', target: '/v1/admin/analyst/entity-layer/review' },
  { file: 'entity-layer/source-health', method: 'GET', target: '/v1/admin/analyst/entity-layer/source-health' },
  { file: 'entity-layer/summary', method: 'GET', target: '/v1/admin/analyst/entity-layer/summary' },
  { file: 'entity-layer/tail', method: 'GET', target: '/v1/admin/analyst/entity-layer/tail' },
  { file: 'filings', method: 'GET', query: '?symbol=spy&page=2', target: '/v1/tickers/SPY/filings?page=2' },
  { file: 'financial-statements', method: 'GET', query: '?symbol=spy', target: '/v1/tickers/SPY/financial-statements' },
  { file: 'market-metrics', method: 'GET', query: '?symbol=spy', target: '/v1/tickers/SPY/market-metrics' },
  { file: 'production/daily-inference', method: 'GET', query: '?environment=staging&limit=5', target: '/v1/admin/analyst/production/daily-inference?environment=production&limit=5' },
  { file: 'production/daily-inference/[jobId]', method: 'GET', params: { jobId: 'job-1' }, target: '/v1/admin/analyst/production/daily-inference/job-1' },
  { file: 'relationship-map/coverage', method: 'GET', target: '/v1/admin/analyst/relationship-map/coverage' },
  { file: 'relationship-map/frontier', method: 'GET', target: '/v1/admin/analyst/relationship-map/frontier' },
  { file: 'relationship-map/source-health', method: 'GET', target: '/v1/admin/relationship-map/source-health' },
  { file: 'tickers/backfill-bulk', method: 'POST', body: { tickers: ['spy'] }, target: '/v1/admin/tickers/backfill-bulk' },
  { file: 'tickers/onboarding-preview', method: 'GET', query: '?q=spy', target: '/v1/admin/tickers/onboarding-preview?q=spy' },
  { file: 'tickers/remove', method: 'POST', body: { ticker: 'spy' }, target: '/v1/admin/tickers/remove' },
  { file: 'tickers/request', method: 'POST', body: { ticker: 'spy' }, target: '/v1/admin/tickers/request' },
  { file: 'tickers/status', method: 'GET', query: '?ticker=spy', target: '/v1/admin/tickers/status?ticker=SPY&region=us' },
]
// The navigation state reads several operations; tests/sidebar-state.test.ts covers it.
const AGGREGATES = ['sidebar-state']

let session: string | null
let meStatus: number
let calls: string[]

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: session, getToken: async () => 'fixture-token' }) }))

beforeEach(() => {
  session = 'fixture-user'; meStatus = 200; calls = []
  vi.stubEnv('BACKEND_BASE_URL', BACKEND)
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    const path = String(url).replace(BACKEND, '')
    calls.push(`${init.method} ${path}`)
    return path === '/v1/admin/me'
      ? Response.json({ user_id: randomUUID(), permissions: ['backoffice.access'] }, { status: meStatus })
      : Response.json({ ok: true })
  })
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

async function load(file: string): Promise<Record<string, Handler>> {
  return import(/* @vite-ignore */ resolve('app/api', file, 'route.ts'))
}

async function call(route: Route): Promise<Response> {
  const handlers = await load(route.file)
  return handlers[route.method](new NextRequest(`https://backoffice.fixture.invalid/api/${route.file}${route.query ?? ''}`, {
    method: route.method, ...(route.body ? { body: JSON.stringify(route.body), headers: { 'Content-Type': 'application/json' } } : {}),
  }), { params: Promise.resolve(route.params ?? {}) })
}

test('the table names every route handler of the app and the methods it exports', async () => {
  const files = readdirSync('app/api', { recursive: true, encoding: 'utf8' }).filter(file => /(?:^|\/)route\.tsx?$/.test(file))
    .map(file => file.replace(/\/route\.tsx?$/, '')).filter(file => !AGGREGATES.includes(file)).sort()
  const exported: string[] = []
  for (const file of files) for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
    if (method in await load(file)) exported.push(`${method} ${file}`)
  assert.deepEqual(exported.sort(), [...new Set(ROUTES.map(route => `${route.method} ${route.file}`))].sort())
})

test.each(ROUTES)('$method $file is admitted, then reaches one backend operation', async (route) => {
  const response = await call(route)
  assert.equal(response.status, 200)
  assert.deepEqual(calls, ['GET /v1/admin/me', `${route.method} ${route.target}`])
})

test.each(ROUTES)('$method $file never reaches its operation without admission', async (route) => {
  session = null
  assert.equal((await call(route)).status, 401)
  assert.deepEqual(calls, [])
  session = 'fixture-user'; meStatus = 403
  assert.equal((await call(route)).status, 403)
  assert.deepEqual(calls, ['GET /v1/admin/me'])
})
