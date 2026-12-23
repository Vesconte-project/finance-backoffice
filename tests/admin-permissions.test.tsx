import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, vi } from 'vitest'
import { AdminPermissionsProvider, useCan } from '../components/admin/AdminPermissions'
import { can } from '../lib/admin-api/server'

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))

test('the interface asks the same question on the client and on the server', async () => {
  function Buttons() { const allowed = useCan(); return <p>{String(allowed('contracts.read'))} {String(allowed('tickers.request'))}</p> }
  assert.equal(renderToStaticMarkup(<AdminPermissionsProvider operations={['contracts.read']}><Buttons /></AdminPermissionsProvider>), '<p>true false</p>')
  assert.equal(renderToStaticMarkup(<Buttons />), '<p>false false</p>')
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('fetch', async () => Response.json({ user_id: randomUUID(), permissions: ['backoffice.access', 'GET /v1/admin/contracts'] }))
  try { assert.deepEqual([await can('contracts.read'), await can('tickers.request')], [true, false]) }
  finally { vi.unstubAllGlobals(); vi.unstubAllEnvs() }
})
