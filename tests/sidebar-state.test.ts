import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { GET } from '../app/api/sidebar-state/route'
import { dotForDataHealth } from '../lib/sidebar-state'

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))

const day = (market: unknown, macro: unknown = 'ok', calendar: unknown = 'ok') =>
  ({ date: '2026-12-01', domains: { market: { status: market }, macro: { status: macro }, 'release-calendar': { status: calendar } } })

test('data health is green only with proof for every requested domain', () => {
  assert.equal(dotForDataHealth({ rows: [day('ok')] }), 'green')
  assert.equal(dotForDataHealth({ rows: [day('n/a', 'n/a', 'n/a'), day('ok')] }), 'green')
  assert.equal(dotForDataHealth({ rows: [day('n/a')] }), 'gray')
})

test('malformed or empty data health is unknown, never green', () => {
  for (const payload of [null, {}, [], 'ok', { rows: null }, { rows: [] }, { rows: ['x'] }, { rows: [{}] }, { rows: [{ domains: {} }] },
    { rows: [{ domains: { market: { status: 'ok' } } }] }, { rows: [day('ok'), 'x'] }, { rows: [day('OKAY')] }, { rows: [day(undefined)] }])
    assert.equal(dotForDataHealth(payload), 'gray', JSON.stringify(payload))
})

test('a missing day is red, even next to unreadable rows', () => {
  assert.equal(dotForDataHealth({ rows: [day('ok'), day('missing')] }), 'red')
  assert.equal(dotForDataHealth({ rows: [day('missing'), {}] }), 'red')
})

const request = (headers?: HeadersInit) => new Request('https://backoffice.fixture.invalid/api/sidebar-state', { headers })
let health: unknown
let pointers: () => Response
let admissions: number
beforeEach(() => {
  admissions = 0
  pointers = () => Response.json({}, { status: 503 })
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/v1/admin/me') { admissions++; return Response.json({ user_id: randomUUID(), permissions: ['backoffice.access'] }) }
    if (url.pathname === '/v1/admin/analyst/data-ops/health') {
      assert.equal(url.searchParams.get('domains'), 'market,macro,release-calendar')
      return health === 'refused' ? Response.json({}, { status: 403 }) : Response.json(health)
    }
    assert.equal(url.pathname, '/v1/admin/analyst/registry/active-pointers')
    assert.equal(url.search, '?environment=production')
    return pointers()
  })
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

test('the navigation state reports each reading on its own', async () => {
  for (const [payload, dot] of [[{ rows: [day('ok')] }, 'green'], [{ unexpected: true }, 'gray'], ['refused', 'gray']] as const) {
    health = payload
    assert.deepEqual(await (await GET(request())).json(), { health: { data: dot, production: 'gray', system: 'green' } })
  }
})

test('the state costs one admission, and pointers are green only when they were read', async () => {
  health = { rows: [day('ok')] }
  for (const [answer, dot] of [[{ active_pointers: [] }, 'green'], [{}, 'gray']] as const) {
    admissions = 0
    pointers = () => Response.json(answer)
    assert.equal((await (await GET(request())).json()).health.production, dot)
    assert.equal(admissions, 1)
  }
})

test('a request from another site is refused before any call', async () => {
  for (const site of ['cross-site', 'same-site', 'none']) assert.equal((await GET(request({ 'Sec-Fetch-Site': site }))).status, 403)
  assert.equal(admissions, 0)
  assert.equal((await GET(request({ 'Sec-Fetch-Site': 'same-origin' }))).status, 200)
})
