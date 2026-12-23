// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import OnboardingPage from '@/app/(admin)/universe/onboarding/page'
import RequestsPage from '@/app/(admin)/universe/requests/page'
import { AdminPermissionsProvider } from '@/components/admin/AdminPermissions'
import { keepRequest, keptRequest, parseRequest } from '@/lib/universe/follow'

// Synthetic answers of the backend.
type Row = Record<string, unknown>
const KEY = 'ARM|us|NASDAQ', OTHER = 'ANET|us|NASDAQ', OLD = '2026-12-22T08:00:00Z', NOW = '2026-12-22T09:00:00Z'
const entry = (symbol: string): Row => ({
  registry_key: `${symbol}|us|NASDAQ`, input_symbol: symbol, normalized_symbol: symbol, exchange: 'NASDAQ', exchange_mic: 'XNAS', currency: 'USD', region: 'us', instrument_type: 'equity',
  status: 'pending_validation', validation_status: 'x', promotion_status: 'x', validation_reason: null, last_validated_at: null, updated_at: OLD,
  suspension_reason: null, suspended_at: null, review_by: null, validation_flow_run_id: null, backfill_flow_run_id: null, onboarding_flow_run_id: null, review_overdue: null })
const found = { display_symbol: 'ARM', source_symbol: 'ARM', name: 'ARM Holdings', provider_symbol: 'ARM', onboard_symbol: 'ARM', onboard_region: 'us', onboard_exchange: 'NASDAQ', country: 'US', home_country: 'US', source_exchange: 'NASDAQ',
  source_isin: null, source_etf: 'SMH', theme: 'Semiconductors', resolution_source: 'provider', resolution_confidence: 0.914, is_onboardable: true, not_onboardable_reason: null, already_tracked: false, readiness_state: null }
const run = (stateType: string): Row => ({ id: 'run-1', name: 'remove', deploymentName: 'x/ticker-removal', state: stateType, stateType, stateName: stateType, startTime: '2026-12-22T08:31:00Z', endTime: stateType === 'RUNNING' ? null : '2026-12-22T08:33:00Z', url: null })
let runs: Row[]

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture', getToken: async () => 'fixture' }) }))
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }
vi.mock('next/navigation', async original => ({
  ...await original<typeof import('next/navigation')>(),
  redirect: (href: string) => { throw new Error(`redirect ${href}`) },
  useRouter: () => router, usePathname: () => window.location.pathname, useSearchParams: () => new URLSearchParams(window.location.search),
}))

beforeEach(() => {
  runs = [run('RUNNING')]; sessionStorage.clear()
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  // Between the phone and the wide screen: nothing opens by itself.
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal('fetch', async (url: URL) => {
    const { pathname, searchParams } = new URL(url), q = searchParams.get('q')
    if (pathname === '/v1/admin/me') return Response.json({ user_id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', permissions: ['backoffice.access', 'POST /v1/admin/tickers/remove'] })
    if (pathname.endsWith('/tickers/requests')) return Response.json({ items: ['ARM', 'ANET'].filter(symbol => !q || symbol === q).map(entry), next_cursor: null, evaluated_at: NOW })
    if (pathname.endsWith('/onboarding-preview')) return Response.json({ query: 'a', region_hint: null, candidates: [found], reason: null })
    if (pathname.endsWith('/prefect/overview')) return Response.json({ uiUrl: null, generatedAt: NOW, workPools: [], scheduledRuns: [], recentRuns: runs, recentFailures: [], errors: [], deployments: [] })
    return Response.json({ detail: 'Not Found' }, { status: 404 })
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const keep = (action: 'reject' | 'onboard') => keepRequest({ action, registryKey: KEY, updatedAt: OLD, readAt: '2026-12-22T08:30:00Z', runId: 'run-1', answered: true })
async function page(Page: typeof RequestsPage, path: string, params: Record<string, string>) {
  window.history.replaceState(null, '', `${path}?${new URLSearchParams(params)}`)
  return <AdminPermissionsProvider operations={['tickers.remove']}>{await Page({ searchParams: Promise.resolve(params) })}</AdminPermissionsProvider>
}
const requests = (params: Record<string, string>) => page(RequestsPage, '/universe/requests', params)
const detail = () => within(screen.getByRole('complementary', { name: 'Detail' }))
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })

test('a followed rejection is said once: in the open detail of its entry, or in the list', async () => {
  keep('reject')
  const view = render(await requests({ follow: KEY, selected: KEY }))
  expect(screen.getAllByRole('region', { name: 'Reject ARM' })).toHaveLength(1)
  const block = detail().getByRole('region', { name: 'Reject ARM' })
  // Above everything else of the detail.
  expect(block.compareDocumentPosition(button('Reject ticker')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(button('Reject ticker').disabled).toBe(true)

  view.rerender(await requests({ follow: KEY, selected: OTHER }))
  expect(screen.getAllByRole('region', { name: 'Reject ARM' })).toHaveLength(1)
  expect(detail().queryByRole('region', { name: 'Reject ARM' })).toBeNull()
  expect(button('Reject ticker').disabled).toBe(false)

  view.rerender(await requests({ follow: KEY }))
  expect(screen.queryByRole('complementary', { name: 'Detail' })).toBeNull()
  expect(screen.getAllByRole('region', { name: 'Reject ARM' })).toHaveLength(1)
})

test('once its end was read it can be sent again, also after the block closes', async () => {
  keep('reject'); runs = [run('FAILED')]
  const view = render(await requests({ follow: KEY, selected: KEY }))
  expect(detail().getByRole('region', { name: 'Reject ARM' }).textContent).toContain('The run failed.')
  await waitFor(() => expect(button('Reject ticker').disabled).toBe(false))
  expect(parseRequest(keptRequest(KEY), KEY)?.settled).toBe(true)
  detail().getByRole('link', { name: 'Close' }).focus()
  view.rerender(await requests({ selected: KEY }))
  expect(button('Reject ticker').disabled).toBe(false)
  // The button that closed it is gone, and the focus stays in the detail.
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'ARM' })))
})

test('a run that was cancelled is over too', async () => {
  keep('reject'); runs = [run('CANCELLED')]
  render(await requests({ follow: KEY, selected: KEY }))
  await waitFor(() => expect(button('Reject ticker').disabled).toBe(false))
})

test('a followed onboarding is in the open detail of its company, or in the list', async () => {
  keep('onboard')
  const onboarding = (params: Record<string, string>) => page(OnboardingPage, '/universe/onboarding', { q: 'a', follow: KEY, ...params })
  const view = render(await onboarding({ selected: KEY }))
  expect(screen.getAllByRole('region', { name: 'Onboard ARM' })).toHaveLength(1)
  expect(detail().getByRole('region', { name: 'Onboard ARM' })).toBeTruthy()
  view.rerender(await onboarding({}))
  expect(screen.queryByRole('complementary', { name: 'Detail' })).toBeNull()
  expect(screen.getAllByRole('region', { name: 'Onboard ARM' })).toHaveLength(1)
})
