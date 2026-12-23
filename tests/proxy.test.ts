import assert from 'node:assert/strict'
import { NextRequest, NextResponse, type NextFetchEvent } from 'next/server'
import { beforeEach, test, vi } from 'vitest'
import proxy from '../proxy'

let userId: string | null
let handshake: boolean
let protectedPaths: string[]

// Clerk runs the handler of the proxy, unless it must renew the session by redirect.
vi.mock('@clerk/nextjs/server', () => ({
  createRouteMatcher: (patterns: string[]) => (request: NextRequest) => patterns.some(pattern => new RegExp(`^${pattern}$`).test(request.nextUrl.pathname)),
  clerkMiddleware: (handler: (auth: unknown, request: NextRequest) => Promise<Response | undefined>) => async (request: NextRequest) => {
    if (handshake) return NextResponse.redirect('https://clerk.fixture.invalid/handshake')
    const auth = Object.assign(async () => ({ userId }), { protect: async () => { protectedPaths.push(request.nextUrl.pathname) } })
    return await handler(auth, request) ?? NextResponse.next()
  },
}))

const run = (path: string, method = 'GET') => proxy(new NextRequest(`https://backoffice.fixture.invalid${path}`, { method }), {} as NextFetchEvent)
beforeEach(() => { userId = null; handshake = false; protectedPaths = [] })

test('an API route without a session answers 401 in JSON and never redirects', async () => {
  for (const renewing of [false, true]) for (const [path, method] of [['/api/admin/contracts.read', 'GET'], ['/api/admin/tickers.request', 'POST'], ['/api/admin/market.index', 'GET'], ['/api', 'GET']]) {
    handshake = renewing
    const response = await run(path, method)
    assert.equal(response?.status, 401)
    assert.equal(response?.headers.get('location'), null)
    assert.equal(response?.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await response?.json(), { error: 'ADMINISTRATIVE_REQUEST_REFUSED', message: 'Authentication required.', statusCode: 401 })
  }
})

test('pages stay protected by Clerk, except sign-in', async () => {
  for (const path of ['/', '/data', '/apis', '/sign-in', '/sign-in/factor-one']) await run(path)
  assert.deepEqual(protectedPaths, ['/', '/data', '/apis'])
  handshake = true
  assert.equal((await run('/data'))?.status, 307)
})

test('an API route with a session goes on', async () => {
  userId = 'fixture-user'
  assert.equal((await run('/api/admin/market.index'))?.headers.get('x-middleware-next'), '1')
})
