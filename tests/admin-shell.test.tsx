import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { AppShellProps } from '@/components/shell/AppShell'
import { afterEach, beforeEach, test, vi } from 'vitest'

const scenarios = ['admin', 'denied', 'missing-permission', 'malformed', 'signed-out', 'token-refused', 'unavailable'] as const
type Scenario = typeof scenarios[number]

const counts = { sessionReads: 0, backendCalls: 0, navigationImports: 0 }
let shell: Partial<AppShellProps>

// Only Clerk, the backend and the navigation are replaced: the layout, the
// admission and the backend client under test are the real modules.
function arrange(scenario: Scenario) {
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.doMock('@clerk/nextjs/server', () => ({ auth: async () => {
    counts.sessionReads++
    return { userId: scenario === 'signed-out' ? null : 'fixture-user', getToken: async () => 'fixture-token' }
  } }))
  vi.doMock('@clerk/nextjs', () => ({
    SignInButton: ({ children }: { children: ReactNode }) => <div data-sign-in="">{children}</div>,
    SignOutButton: ({ children }: { children: ReactNode }) => <div data-sign-out="">{children}</div>,
  }))
  vi.doMock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => ({ value: name === 'vesconte_sidebar' ? 'rail' : 'other' }) }) }))
  vi.doMock('@/components/shell/LazyShell', () => {
    counts.navigationImports++
    return { default: ({ children, ...props }: AppShellProps) => { shell = props; return <><nav>Administrative navigation</nav>{children}</> } }
  })
  vi.doMock('@/components/shell/ShellReadings', () => ({ default: () => <i>Readings</i> }))
  vi.stubGlobal('fetch', async (url: URL) => {
    counts.backendCalls++
    assert.equal(String(url), 'https://backend.fixture.invalid/v1/admin/me')
    if (scenario === 'denied') return Response.json({}, { status: 403 })
    if (scenario === 'token-refused') return Response.json({}, { status: 401 })
    if (scenario === 'unavailable') return Response.json({}, { status: 503 })
    if (scenario === 'malformed') return Response.json({})
    return Response.json({ user_id: randomUUID(), permissions: scenario === 'admin' ? ['backoffice.access'] : [] })
  })
}

beforeEach(() => {
  vi.resetModules()
  Object.assign(counts, { sessionReads: 0, backendCalls: 0, navigationImports: 0 })
})
// A 401 is tried once more with a new token.
const expectedCalls = (scenario: Scenario) => ({ 'signed-out': 0, 'token-refused': 2 } as Partial<Record<Scenario, number>>)[scenario] ?? 1

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  for (const id of ['@clerk/nextjs/server', '@clerk/nextjs', 'next/headers', '@/components/shell/LazyShell', '@/components/shell/ShellReadings']) vi.doUnmock(id)
})

test.each(scenarios)('admin shell: %s', async (scenario) => {
  arrange(scenario)
  let panelRenders = 0
  function PrivatePanel() { panelRenders++; return <section>Private panel</section> }

  const { default: AdminLayout } = await import('@/app/(admin)/layout')
  assert.equal(counts.navigationImports, 0, 'loading the layout must not import panel navigation')
  const html = renderToStaticMarkup(await AdminLayout({ children: <PrivatePanel /> }))

  const admitted = scenario === 'admin'
  assert.equal(counts.sessionReads, 1)
  assert.equal(counts.backendCalls, expectedCalls(scenario))
  assert.equal(counts.navigationImports, admitted ? 1 : 0, 'denial must not import panel navigation')
  assert.equal(panelRenders, admitted ? 1 : 0)
  if (admitted) {
    assert.match(html, /Administrative navigation.*Readings.*Private panel/)
    assert.deepEqual(shell.permissions, ['backoffice.access'])
    assert.equal(shell.initialCollapsed, true)
    assert.equal(shell.environment, null)
    assert.deepEqual(shell.sources, [])
    return
  }
  assert.doesNotMatch(html, /Administrative navigation|Private panel|Readings/)
  // A backend that refuses a live session is not a signed-out person.
  assert.match(html, new RegExp(`data-admin-refusal="${{ 'signed-out': 'signed-out', denied: 'denied', 'missing-permission': 'denied' }[scenario as string] ?? 'unavailable'}"`))
  assert.match(html, scenario === 'signed-out' ? /Sign in<\/button>/ : /Sign out<\/button>/)
  assert.match(html, ['unavailable', 'malformed', 'token-refused'].includes(scenario) ? /temporarily unavailable/ : /Administrative access required/)
})

test('the layout loads nothing but the admission before the decision', () => {
  const source = readFileSync('app/(admin)/layout.tsx', 'utf8')
  assert.deepEqual([...source.matchAll(/^import .* from '([^']+)'$/gm)].map(match => match[1]).sort(),
    ['@/components/shell/AccessAction', '@/components/shell/AccessScreen', '@/lib/admin-access', 'next/headers', 'react'])
})

test('server verifier distinguishes missing permission, malformed data, and no session', async () => {
  const expectedStatus = { admin: 200, denied: 403, 'missing-permission': 403, malformed: 503, 'signed-out': 401, 'token-refused': 401, unavailable: 503 }
  for (const scenario of scenarios) {
    vi.resetModules()
    counts.backendCalls = 0
    arrange(scenario)
    const { requireAdminUser } = await import('@/lib/admin-auth')
    const { AdminApiError } = await import('@/lib/admin-api/upstream')
    if (scenario === 'admin') {
      const admin = await requireAdminUser()
      assert.ok(admin.userId)
      assert.deepEqual(admin.permissions, ['backoffice.access'])
    }
    else await assert.rejects(requireAdminUser(), error => error instanceof AdminApiError && error.status === expectedStatus[scenario])
    assert.equal(counts.backendCalls, expectedCalls(scenario))
  }
})
