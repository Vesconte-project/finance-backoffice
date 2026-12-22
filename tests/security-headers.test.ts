import assert from 'node:assert/strict'
import { test } from 'vitest'
import nextConfig from '../next.config'

test('every answer forbids framing, sniffing and shared caching of the API', async () => {
  const [all, api] = await nextConfig.headers!()
  assert.equal(all.source, '/:path*')
  const headers = Object.fromEntries(all.headers.map(({ key, value }) => [key, value]))
  assert.match(headers['Content-Security-Policy'], /frame-ancestors 'none'; object-src 'none'; base-uri 'self'/)
  assert.deepEqual([headers['X-Frame-Options'], headers['X-Content-Type-Options'], headers['Referrer-Policy']], ['DENY', 'nosniff', 'strict-origin-when-cross-origin'])
  assert.match(headers['Permissions-Policy'], /camera=\(\)/)
  assert.deepEqual(api, { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] })
})
